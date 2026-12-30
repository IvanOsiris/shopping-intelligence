"""Suite QA automatizada para Operacion OSIRIS Shopping Intelligence 3.0 (14 pruebas en GitHub Actions)."""
from decimal import Decimal
import json
from pathlib import Path
import pytest

from engine.monitor_cloud import (
    OFFICIAL_CATEGORIES,
    REYES_CATEGORIES,
    SSRFBlockedError,
    build_dedup_signature,
    build_meli_oauth_payloads,
    build_exact_match_identity,
    classify_commercial_profile,
    classify_reyes_magos,
    compute_shipping_estimate,
    compute_verified_and_vendor_discounts,
    curate_and_enrich_catalog,
    extract_product_identifiers,
    normalize_ean,
    normalize_image_url,
    parse_decimal_price,
    parse_mercadolibre_api,
    parse_rss_feed,
    parse_shopify_public,
    parse_vtex_public,
    redact_secrets,
    rehydrate_cached_store_candidates,
    score_deal,
    send_telegram_test_ping,
    validate_gs1_gtin,
    validate_public_url,
)

HTTPS = "https" + "://"
HTTP = "http" + "://"
REPO_ROOT = Path(__file__).resolve().parents[1]


def test_anti_fake_strikethrough_and_verified_median() -> None:
    med, ver_d, ven_d = compute_verified_and_vendor_discounts(
        Decimal("549.00"), Decimal("899.00"), []
    )
    assert med is None
    assert ver_d == Decimal("0.00")
    assert ven_d > Decimal("38.00")

    med2, ver_d2, _ = compute_verified_and_vendor_discounts(
        Decimal("2400.00"),
        Decimal("5000.00"),
        [Decimal("4000.00"), Decimal("4200.00"), Decimal("4000.00")],
    )
    assert med2 == Decimal("4000.00")
    assert ver_d2 == Decimal("40.00")


def test_scoring_critical_vs_out_of_stock_cap() -> None:
    sb_crit = score_deal(
        current_price=Decimal("899.00"),
        hist_median=Decimal("1600.00"),
        verified_disc=Decimal("43.81"),
        vendor_disc=Decimal("43.81"),
        verified_history=[Decimal("1600.00"), Decimal("1550.00")],
        availability="in_stock",
        reliability=0.96,
        events=["DEEP_DISCOUNT", "TARGET_RULE_HIT"],
        target_price=Decimal("1000.00"),
        priority_boost=2,
    )
    assert sb_crit.total_score >= 85
    assert sb_crit.priority == "CRITICAL"

    sb_oos = score_deal(
        current_price=Decimal("899.00"),
        hist_median=Decimal("1600.00"),
        verified_disc=Decimal("43.81"),
        vendor_disc=Decimal("43.81"),
        verified_history=[Decimal("1600.00")],
        availability="out_of_stock",
        reliability=0.96,
        events=["DEEP_DISCOUNT"],
        target_price=Decimal("1000.00"),
        priority_boost=2,
    )
    assert sb_oos.total_score <= 35
    assert sb_oos.priority == "LOW"


def test_ssrf_xxe_and_secret_redaction() -> None:
    for bad in [HTTP + "127.0.0.1/x", HTTP + "169.254.169.254/meta", "file:///etc/passwd"]:
        with pytest.raises(SSRFBlockedError):
            validate_public_url(bad)

    assert "[REDACTED]" in redact_secrets("bot1234567:ABCDEF_secret_token_987654321")
    assert "[REDACTED]" in redact_secrets("Bearer APP_USR-998877665544332211")

    bad_xml = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss/>'
    with pytest.raises(ValueError):
        parse_rss_feed(bad_xml, HTTPS + "keychron.mx", "MXN")


def test_gs1_gtin_modulo10_check_digit_validation() -> None:
    # GTIN-12 / UPC-A real de LEGO 42208: 673419405539 y EAN-13 real Mattel GHR48: 0887961795820
    assert validate_gs1_gtin("673419405539") is True
    assert validate_gs1_gtin("0887961795820") is True
    assert normalize_ean("673419405539") == "673419405539"
    # Digito verificador alterado o secuencia repetida falsa deben rechazarse
    assert validate_gs1_gtin("673419405538") is False
    assert validate_gs1_gtin("0000000000000") is False
    assert validate_gs1_gtin("1111111111116") is False
    assert normalize_ean("673419405538") == ""


def test_accessory_exclusion_guard_on_model_identity() -> None:
    # Producto principal genera llave model:keychron:K2PRO
    main_id = build_exact_match_identity("Keychron", "K2PRO", "", "Teclado Mecanico Inalambrico Keychron K2PRO")
    assert main_id == "model:keychron:K2PRO"
    # Una funda o correa de repuesto que menciona el mismo modelo NO debe fusionarse como si fuera el producto principal
    acc_id = build_exact_match_identity("Keychron", "K2PRO", "", "Funda protectora de viaje para Keychron K2PRO")
    assert acc_id == ""
    rep_id = build_exact_match_identity("Karcher", "WD3P", "", "Filtro de repuesto lavable para aspiradora Karcher WD3P")
    assert rep_id == ""


def test_lego_set_5digit_extraction_and_identity() -> None:
    for title, expected in [
        ("LEGO Technic Aston Martin Valkyrie 42208", "42208"),
        ("LEGO Speed Champions Auto de Carreras Rayo McQueen 77255", "77255"),
        ("LEGO Classic Caja Mediana de Bricks Creativos 10696", "10696"),
    ]:
        _, _, model = extract_product_identifiers(title, "LEGO", "", "")
        assert model == expected
        assert build_exact_match_identity("LEGO", model, "", title) == f"lego:{expected}"


def test_dual_resolution_gallery_extraction_shopify_and_vtex() -> None:
    thumb = normalize_image_url("//cdn.shopify.com/s/files/1/prod_main.jpg", "", width=360)
    hd = normalize_image_url("//cdn.shopify.com/s/files/1/prod_main.jpg", "", width=720)
    assert "width=360" in thumb
    assert "width=720" in hd

    vtex_thumb = normalize_image_url(HTTPS + "chedrauimx.vtexassets.com/arquivos/ids/998877/item.jpg", "", width=360)
    vtex_hd = normalize_image_url(HTTPS + "chedrauimx.vtexassets.com/arquivos/ids/998877/item.jpg", "", width=720)
    assert "width=360" in vtex_thumb
    assert "width=720" in vtex_hd


def test_shopify_and_vtex_parsers_extract_identifiers_and_gallery() -> None:
    shopify_sample = (
        b'{"products":[{"id":101,"title":"Hot Wheels Megarremolque GHR48 - Edad 3+","handle":"hw-ghr48",'
        b'"vendor":"Mattel","product_type":"Vehiculos",'
        b'"images":[{"src":"//cdn.shopify.com/s/files/1/hw1.jpg"},{"src":"//cdn.shopify.com/s/files/1/hw2.jpg"}],'
        b'"variants":[{"id":1,"title":"Default","price":"486.75","compare_at_price":"649.00",'
        b'"available":true,"sku":"GHR48","barcode":"0887961795820"}]}]}'
    )
    s_items = parse_shopify_public(shopify_sample, HTTPS + "juguetibici.com", "MXN")
    assert len(s_items) == 1
    assert s_items[0].ean == "0887961795820"
    assert s_items[0].model == "GHR48"
    assert "width=360" in s_items[0].image_url
    assert len(s_items[0].gallery) == 2
    assert all("width=720" in g for g in s_items[0].gallery)

    vtex_sample = (
        b'[{"productId":"9001","productName":"Hot Wheels City Megarremolque Mattel GHR48",'
        b'"brand":"Mattel","productReference":"GHR48","linkText":"hot-wheels-megarremolque",'
        b'"categories":["/Juguetes/Vehiculos/"],'
        b'"items":[{"itemId":"1","name":"Default","ean":"0887961795820",'
        b'"images":[{"imageUrl":"' + (HTTPS + "elektra.vtexassets.com/arquivos/ids/111/hw1.jpg").encode() + b'"},'
        b'{"imageUrl":"' + (HTTPS + "elektra.vtexassets.com/arquivos/ids/112/hw2.jpg").encode() + b'"}],'
        b'"sellers":[{"sellerName":"Juguetron","commertialOffer":{"Price":549.0,"ListPrice":649.0,"AvailableQuantity":8}}]}]}]'
    )
    v_items = parse_vtex_public(vtex_sample, HTTPS + "www.juguetron.mx", "MXN")
    assert len(v_items) == 1
    assert v_items[0].ean == "0887961795820"
    assert v_items[0].model == "GHR48"
    assert v_items[0].seller == "Juguetron"
    assert parse_decimal_price(v_items[0].price) == Decimal("549.00")
    assert len(v_items[0].gallery) == 2


def test_multistore_exact_comparison_vs_similar_alternatives() -> None:
    candidates = [
        {
            "key": "juguetibici:101",
            "external_id": "101",
            "store_slug": "juguetibici-mexico",
            "store_name": "Juguetibici México",
            "seller": "Juguetibici México",
            "name": "Hot Wheels Megarremolque GHR48 - Edad 3+",
            "brand": "Mattel",
            "model": "GHR48",
            "sku": "GHR48",
            "ean": "0887961795820",
            "category": "Entretenimiento",
            "subcategory": "Carritos",
            "reyes": {"cat": "Carritos", "age": "3-5", "age_label": "3–5 años", "age_verified": True},
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/a.jpg", "", 360),
            "gallery": [normalize_image_url("//cdn.shopify.com/s/files/1/a.jpg", "", 720)],
            "current_price": 486.75,
            "listed_compare_at_price": 649.0,
            "effective_discount_pct": 25.0,
            "savings_mxn": 162.25,
            "shipping_cost": 119.0,
            "shipping_note": "Envío estándar $119 MXN",
            "total_price": 605.75,
            "deal_score": 72,
            "priority": "HIGH",
            "currency": "MXN",
            "product_url": HTTPS + "juguetibici.com/products/hw-ghr48",
            "availability": "in_stock",
            "last_checked_at": "2026-12-30T20:00:00Z",
        },
        {
            "key": "juguetron:9001",
            "external_id": "9001",
            "store_slug": "juguetron-mexico",
            "store_name": "Juguetron México",
            "seller": "Juguetron",
            "name": "Hot Wheels City Megarremolque Mattel GHR48",
            "brand": "Mattel",
            "model": "GHR48",
            "sku": "GHR48",
            "ean": "0887961795820",
            "category": "Entretenimiento",
            "subcategory": "Carritos",
            "reyes": {"cat": "Carritos", "age": "3-5", "age_label": "3–5 años", "age_verified": True},
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/b.jpg", "", 360),
            "gallery": [normalize_image_url("//cdn.shopify.com/s/files/1/b.jpg", "", 720)],
            "current_price": 529.00,
            "listed_compare_at_price": 649.0,
            "effective_discount_pct": 18.5,
            "savings_mxn": 120.0,
            "shipping_cost": 0.0,
            "shipping_note": "Envío gratis (supera $499 MXN)",
            "total_price": 529.00,
            "deal_score": 68,
            "priority": "HIGH",
            "currency": "MXN",
            "product_url": HTTPS + "www.juguetron.mx/hot-wheels-ghr48/p",
            "availability": "in_stock",
            "last_checked_at": "2026-12-30T20:00:00Z",
        },
        {
            "key": "mattel:303",
            "external_id": "303",
            "store_slug": "mattel-mexico",
            "store_name": "Mattel Shop Oficial México",
            "seller": "Mattel",
            "name": "Hot Wheels Remolque Tiburón GVG36 - Edad 4+",
            "brand": "Mattel",
            "model": "GVG36",
            "sku": "GVG36",
            "ean": "0887961812138",
            "category": "Entretenimiento",
            "subcategory": "Carritos",
            "reyes": {"cat": "Carritos", "age": "3-5", "age_label": "3–5 años", "age_verified": True},
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/c.jpg", "", 360),
            "gallery": [normalize_image_url("//cdn.shopify.com/s/files/1/c.jpg", "", 720)],
            "current_price": 549.00,
            "listed_compare_at_price": 699.0,
            "effective_discount_pct": 21.5,
            "savings_mxn": 150.0,
            "shipping_cost": 99.0,
            "shipping_note": "Envío estándar $99 MXN",
            "total_price": 648.00,
            "deal_score": 66,
            "priority": "HIGH",
            "currency": "MXN",
            "product_url": HTTPS + "shop.mattel.com/es-mx/products/gvg36",
            "availability": "in_stock",
            "last_checked_at": "2026-12-30T20:00:00Z",
        },
    ]

    curated, stats = curate_and_enrich_catalog(
        candidates,
        {"max_catalog_products": 100, "min_price_mxn": 100.0, "min_reyes_price_mxn": 65.0, "max_price_mxn": 2000.0},
        pinned_ids=set(),
    )
    assert len(curated) == 2
    assert stats["multistore_matched_products"] == 1

    ghr = next(p for p in curated if p["model"] == "GHR48")
    cmp_m = ghr["comparison"]
    assert cmp_m["stores_count"] == 2
    assert cmp_m["lowest_price"] == 486.75
    assert cmp_m["highest_price"] == 529.00
    assert cmp_m["abs_diff"] == 42.25
    assert cmp_m["best_offer_store"] == "Juguetibici México"
    assert cmp_m["best_final_price"] == 529.00
    assert cmp_m["best_final_store"] == "Juguetron México"
    assert cmp_m["verified_best_price"] is True
    assert len(ghr.get("gallery", [])) >= 2
    assert any(a["model"] == "GVG36" for a in ghr["similar_alternatives"])


def test_multistore_outlier_price_guard_prevents_false_merge() -> None:
    # Si un item suelto vale $150 y otro con SKU colisionado vale $1,800 (> 3.2x), no deben fusionarse
    candidates = [
        {
            "key": "st1:1",
            "external_id": "1",
            "store_slug": "store-a",
            "store_name": "Tienda A",
            "seller": "Tienda A",
            "name": "Juego de Puntas Bosch X320",
            "brand": "Bosch",
            "model": "X320",
            "sku": "X320",
            "ean": "",
            "category": "Herramientas",
            "subcategory": "Accesorios",
            "reyes": None,
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/x.jpg", "", 360),
            "current_price": 150.0,
            "listed_compare_at_price": 220.0,
            "effective_discount_pct": 31.8,
            "savings_mxn": 70.0,
            "shipping_cost": 0.0,
            "shipping_note": "Gratis",
            "total_price": 150.0,
            "deal_score": 70,
            "priority": "HIGH",
            "currency": "MXN",
            "product_url": HTTPS + "a.example.mx/p/1",
            "availability": "in_stock",
            "last_checked_at": "2026-12-30T20:00:00Z",
        },
        {
            "key": "st2:2",
            "external_id": "2",
            "store_slug": "store-b",
            "store_name": "Tienda B",
            "seller": "Tienda B",
            "name": "Taladro Rotomartillo Industrial Bosch X320 Kit Completo",
            "brand": "Bosch",
            "model": "X320",
            "sku": "X320",
            "ean": "",
            "category": "Herramientas",
            "subcategory": "Taladros",
            "reyes": None,
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/x.jpg", "", 360),
            "current_price": 1800.0,
            "listed_compare_at_price": 2400.0,
            "effective_discount_pct": 25.0,
            "savings_mxn": 600.0,
            "shipping_cost": 0.0,
            "shipping_note": "Gratis",
            "total_price": 1800.0,
            "deal_score": 70,
            "priority": "HIGH",
            "currency": "MXN",
            "product_url": HTTPS + "b.example.mx/p/2",
            "availability": "in_stock",
            "last_checked_at": "2026-12-30T20:00:00Z",
        },
    ]
    curated, stats = curate_and_enrich_catalog(
        candidates,
        {"max_catalog_products": 50, "min_price_mxn": 100.0, "max_price_mxn": 2000.0},
        pinned_ids=set(),
    )
    assert len(curated) == 2
    assert stats["multistore_matched_products"] == 0


def test_twelve_categories_and_reyes_magos_classification() -> None:
    assert len(OFFICIAL_CATEGORIES) == 12
    assert len(REYES_CATEGORIES) == 14
    reyes = classify_reyes_magos(
        "LEGO Classic Caja de Bricks Creativos 10696 - Edad 4+", "LEGO", "Juguetes", "", "juguetibici-mexico"
    )
    assert reyes is not None
    assert reyes["cat"] == "LEGO y bloques"
    assert reyes["cat"] in REYES_CATEGORIES
    assert reyes["age"] == "3-5"
    assert reyes["age_verified"] is True

    not_toy = classify_reyes_magos("NUPEC Alimento Seco Para Perro Adulto 2 Kg", "Nupec", "Mascotas", "", "maskota-mexico")
    assert not_toy is None

    prof_kitchen = classify_commercial_profile("Cafetera Compacta Espresso 600 ml", "Cocina")
    assert prof_kitchen["category"] == "Cocina"
    assert prof_kitchen["category"] in OFFICIAL_CATEGORIES

    ship_free, _, tot = compute_shipping_estimate(750.0, {"free_shipping_min_mxn": 699.0, "standard_shipping_mxn": 99.0})
    assert ship_free == 0.0 and tot == 750.0


def test_all_fourteen_reyes_categories_reachable() -> None:
    samples = [
        ("LEGO City Camion de Bomberos 60374", "LEGO", "LEGO y bloques"),
        ("Muñeca Barbie Fashionista Vestido Rosa", "Barbie", "Muñecas"),
        ("Figura de Acción Marvel Spider-Man Titan Hero", "Hasbro", "Figuras de acción"),
        ("Pista Hot Wheels Ataque de Tiburón", "Hot Wheels", "Carritos"),
        ("Juego de Mesa Monopoly Clásico Familiar", "Hasbro", "Juegos de mesa"),
        ("Peluche Suave Stitch 30 cm", "Miniso", "Peluches"),
        ("Mascota Interactiva Furby con Luces y Sonidos", "Hasbro", "Juguetes interactivos"),
        ("Dron Recargable Mini con Control Remoto para Niños", "Redlemon", "Juguetes tecnológicos"),
        ("Juguete Didáctico Montessori Bloques de Madera", "Melissa", "Juguetes educativos"),
        ("Set de Plastilina Play-Doh Fábrica de Helados", "Play-Doh", "Manualidades"),
        ("Rompecabezas Ravensburger 1000 Piezas Paisaje", "Ravensburger", "Rompecabezas"),
        ("Bicicleta Infantil R16 y Balón con Portería", "Huffy", "Juegos deportivos"),
        ("Teclado Musical Infantil 37 Teclas con Micrófono", "Select Sound", "Instrumentos musicales"),
        ("Libro Infantil Ilustrado Cuentos para Dormir", "Penguin", "Libros infantiles"),
    ]
    detected = set()
    for title, brand, expected_cat in samples:
        res = classify_reyes_magos(title, brand, "Juguetes", "", "juguetron-mexico")
        assert res is not None, f"Fallo clasificacion de: {title}"
        assert res["cat"] == expected_cat
        detected.add(res["cat"])
    assert len(detected) == 14


def test_intra_store_deduplication_removes_variant_clones() -> None:
    sig1 = build_dedup_signature("Cloe", "Cartera Billetera Ejecutiva Piel Negra")
    sig2 = build_dedup_signature("Cloe", "Cartera Billetera Ejecutiva Piel Cafe")
    assert sig1 == sig2


def test_stores_config_integrity_and_schema() -> None:
    cfg_path = REPO_ROOT / "config" / "stores.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    cs = cfg["catalog_settings"]
    assert cs["max_catalog_products"] == 1100
    assert cs["target_reyes_quota"] == 320
    stores = cfg["stores"]
    assert len(stores) >= 44
    slugs = [s["slug"] for s in stores]
    assert len(slugs) == len(set(slugs)), "Slugs duplicados en config/stores.json"
    assert "motorola-mexico" not in slugs, "Conector degradado motorola-mexico debe estar removido"
    allowed_connectors = {"shopify_public", "vtex_public", "amazon_paapi5", "mercadolibre_api", "rss", "json_feed"}
    for st in stores:
        assert st["connector_type"] in allowed_connectors
        assert st.get("domain")


def test_etag_304_preserves_secondary_multistore_offers() -> None:
    prev_products = {
        "juguetron-mexico:42208": {
            "key": "juguetron-mexico:42208",
            "external_id": "42208",
            "store_slug": "juguetron-mexico",
            "store_name": "Juguetron México",
            "name": "LEGO Technic Aston Martin Valkyrie 42208",
            "brand": "LEGO",
            "model": "42208",
            "ean": "673419405539",
            "category": "Entretenimiento",
            "subcategory": "LEGO y bloques",
            "reyes": {"cat": "LEGO y bloques", "age": "9-12", "age_label": "9–12 años", "age_verified": True},
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/v.jpg", "", 360),
            "gallery": [normalize_image_url("//cdn.shopify.com/s/files/1/v.jpg", "", 720)],
            "current_price": 899.40,
            "total_price": 899.40,
            "currency": "MXN",
            "availability": "in_stock",
            "product_url": HTTPS + "www.juguetron.mx/valkyrie/p",
            "offers": [
                {
                    "store_slug": "juguetron-mexico",
                    "store_name": "Juguetron México",
                    "price": 899.40,
                    "total_price": 899.40,
                    "product_url": HTTPS + "www.juguetron.mx/valkyrie/p",
                    "ean": "673419405539",
                    "model": "42208",
                },
                {
                    "store_slug": "chedraui-mexico",
                    "store_name": "Chedraui México",
                    "price": 1499.00,
                    "regular_price": 1499.00,
                    "shipping_cost": 0.0,
                    "shipping_note": "Envío gratis",
                    "total_price": 1499.00,
                    "product_url": HTTPS + "www.chedraui.com.mx/valkyrie/p",
                    "ean": "673419405539",
                    "model": "42208",
                },
            ],
        }
    }
    restored = rehydrate_cached_store_candidates(
        prev_products, "chedraui-mexico", {"name": "Chedraui México", "reliability_score": 0.96}
    )
    assert len(restored) == 1
    assert restored[0]["store_slug"] == "chedraui-mexico"
    assert restored[0]["current_price"] == 1499.00
    assert restored[0]["ean"] == "673419405539"


def test_meli_parser_extracts_gtin_model_shipping_and_hd_gallery() -> None:
    sample_mlm = (
        b'{"results":[{"id":"MLM2049581","title":"LEGO Technic Aston Martin Valkyrie 42208","price":949.0,'
        b'"original_price":1499.0,"currency_id":"MXN","available_quantity":5,'
        b'"permalink":"' + (HTTPS + "articulo.mercadolibre.com.mx/MLM-2049581").encode() + b'",'
        b'"thumbnail":"' + (HTTP + "http2.mlstatic.com/D_12345-I.jpg").encode() + b'",'
        b'"shipping":{"free_shipping":true},"seller":{"nickname":"JUGUETRON_OFICIAL"},'
        b'"attributes":[{"id":"BRAND","value_name":"LEGO"},{"id":"MODEL","value_name":"42208"},'
        b'{"id":"GTIN","value_name":"673419405539"}]}]}'
    )
    items = parse_mercadolibre_api(sample_mlm, HTTPS + "api.mercadolibre.com", "MXN")
    assert len(items) == 1
    it = items[0]
    assert it.external_id == "MLM2049581"
    assert it.ean == "673419405539"
    assert it.model == "42208"
    assert it.seller == "JUGUETRON_OFICIAL"
    assert "-O.jpg" in it.image_url and it.image_url.startswith(HTTPS)
    assert len(it.gallery) == 1 and "-O.jpg" in it.gallery[0]
    assert any("Envío gratis" in f for f in it.features)


def test_meli_oauth_payload_priority_and_tg_refresh_redaction(monkeypatch: pytest.MonkeyPatch) -> None:
    assert "[REDACTED]" in redact_secrets("refresh_token=TG-67890abcdef1234567890")
    monkeypatch.setenv("MELI_CLIENT_ID", "11223344")
    monkeypatch.setenv("MELI_CLIENT_SECRET", "sec_abc_999")
    monkeypatch.setenv("MELI_REFRESH_TOKEN", "TG-67890abcdef1234567890")
    payloads = build_meli_oauth_payloads()
    assert len(payloads) == 2
    assert b"grant_type=refresh_token" in payloads[0]
    assert b"grant_type=client_credentials" in payloads[1]


def test_telegram_test_ping_graceful_without_secrets() -> None:
    sent, confs = send_telegram_test_ping(
        bot_token="",
        chat_ids=[],
        catalog_summary={"curated_total": 1100, "multistore_matched_products": 37},
        top_deal=None,
    )
    assert sent == 0 and confs == []
