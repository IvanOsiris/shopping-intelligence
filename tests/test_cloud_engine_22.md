"""Suite QA automatizada para Operacion Shopping Intelligence 2.0 (ejecutada en GitHub Actions)."""
from decimal import Decimal
import pytest

from engine.monitor_cloud import (
    OFFICIAL_CATEGORIES,
    REYES_CATEGORIES,
    SSRFBlockedError,
    build_dedup_signature,
    build_exact_match_identity,
    classify_commercial_profile,
    classify_reyes_magos,
    compute_shipping_estimate,
    compute_verified_and_vendor_discounts,
    curate_and_enrich_catalog,
    extract_product_identifiers,
    normalize_image_url,
    parse_decimal_price,
    parse_rss_feed,
    parse_shopify_public,
    parse_vtex_public,
    redact_secrets,
    score_deal,
    validate_public_url,
)

HTTPS = "https" + "://"
HTTP = "http" + "://"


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


def test_shopify_and_vtex_parsers_extract_identifiers() -> None:
    shopify_sample = (
        b'{"products":[{"id":101,"title":"Hot Wheels Megarremolque GHR48 - Edad 3+","handle":"hw-ghr48",'
        b'"vendor":"Mattel","product_type":"Vehiculos","images":[{"src":"//cdn.shopify.com/s/files/1/hw.jpg"}],'
        b'"variants":[{"id":1,"title":"Default","price":"486.75","compare_at_price":"649.00",'
        b'"available":true,"sku":"GHR48","barcode":"0887961795820"}]}]}'
    )
    s_items = parse_shopify_public(shopify_sample, HTTPS + "juguetibici.com", "MXN")
    assert len(s_items) == 1
    assert s_items[0].ean == "0887961795820"
    assert s_items[0].model == "GHR48"

    vtex_sample = (
        b'[{"productId":"9001","productName":"Hot Wheels City Megarremolque Mattel GHR48",'
        b'"brand":"Mattel","productReference":"GHR48","linkText":"hot-wheels-megarremolque",'
        b'"categories":["/Juguetes/Vehiculos/"],'
        b'"items":[{"itemId":"1","name":"Default","ean":"0887961795820",'
        b'"images":[{"imageUrl":"' + (HTTPS + "elektra.vtexassets.com/arquivos/ids/111/hw.jpg").encode() + b'"}],'
        b'"sellers":[{"sellerName":"Juguetron","commertialOffer":{"Price":549.0,"ListPrice":649.0,"AvailableQuantity":8}}]}]}]'
    )
    v_items = parse_vtex_public(vtex_sample, HTTPS + "www.juguetron.mx", "MXN")
    assert len(v_items) == 1
    assert v_items[0].ean == "0887961795820"
    assert v_items[0].model == "GHR48"
    assert v_items[0].seller == "Juguetron"
    assert parse_decimal_price(v_items[0].price) == Decimal("549.00")


def test_multistore_exact_comparison_vs_similar_alternatives() -> None:
    # Dos comercios con el mismo producto exacto (mismo EAN/Modelo GHR48) + un tercer producto similar pero distinto modelo (GVG37)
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
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/a.jpg"),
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
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/b.jpg"),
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
            "ean": "0887961999990",
            "category": "Entretenimiento",
            "subcategory": "Carritos",
            "reyes": {"cat": "Carritos", "age": "3-5", "age_label": "3–5 años", "age_verified": True},
            "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/c.jpg"),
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
    # GHR48 se fusiona en 1 registro con 2 ofertas; GVG36 queda separado como alternativa similar
    assert len(curated) == 2
    assert stats["multistore_matched_products"] == 1

    ghr = next(p for p in curated if p["model"] == "GHR48")
    cmp_m = ghr["comparison"]
    assert cmp_m["stores_count"] == 2
    assert cmp_m["lowest_price"] == 486.75
    assert cmp_m["highest_price"] == 529.00
    assert cmp_m["abs_diff"] == 42.25
    assert cmp_m["best_offer_store"] == "Juguetibici México"
    # Considerando envío ($486.75+$119=$605.75 vs $529+$0=$529), Juguetron gana en precio final!
    assert cmp_m["best_final_price"] == 529.00
    assert cmp_m["best_final_store"] == "Juguetron México"
    assert cmp_m["verified_best_price"] is True
    # GVG36 aparece como alternativa similar, nunca mezclado en offers[]
    assert any(a["model"] == "GVG36" for a in ghr["similar_alternatives"])


def test_twelve_categories_and_reyes_magos_classification() -> None:
    reyes = classify_reyes_magos(
        "LEGO Classic Caja de Bricks Creativos 10696 - Edad 4+", "LEGO", "Juguetes", "", "juguetibici-mexico"
    )
    assert reyes is not None
    assert reyes["cat"] == "LEGO y bloques"
    assert reyes["cat"] in REYES_CATEGORIES
    assert reyes["age"] == "3-5"
    assert reyes["age_verified"] is True

    # Un alimento para perro jamas debe clasificarse en Reyes Magos
    not_toy = classify_reyes_magos("NUPEC Alimento Seco Para Perro Adulto 2 Kg", "Nupec", "Mascotas", "", "maskota-mexico")
    assert not_toy is None

    prof_kitchen = classify_commercial_profile("Cafetera Compacta Espresso 600 ml", "Cocina")
    assert prof_kitchen["category"] == "Cocina"
    assert prof_kitchen["category"] in OFFICIAL_CATEGORIES

    ship_free, _, tot = compute_shipping_estimate(750.0, {"free_shipping_min_mxn": 699.0, "standard_shipping_mxn": 99.0})
    assert ship_free == 0.0 and tot == 750.0
