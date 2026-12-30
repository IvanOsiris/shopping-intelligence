"""Pruebas unitarias, de rendimiento, curacion comercial y seguridad ejecutadas en GitHub Actions."""
import time
from decimal import Decimal
import pytest

from engine.monitor_cloud import (
    OFFICIAL_CATEGORIES,
    SSRFBlockedError,
    build_dedup_signature,
    build_paginated_feed_url,
    classify_commercial_profile,
    compute_verified_and_vendor_discounts,
    curate_and_enrich_catalog,
    extract_description_and_features,
    normalize_image_url,
    parse_decimal_price,
    parse_rss_feed,
    parse_shopify_public,
    redact_secrets,
    score_deal,
    validate_public_url,
)

HTTPS = "https" + "://"
HTTP = "http" + "://"


def test_anti_fake_strikethrough_and_verified_median() -> None:
    med, ver_d, ven_d = compute_verified_and_vendor_discounts(
        Decimal("2500.00"), Decimal("5000.00"), []
    )
    assert med is None
    assert ver_d == Decimal("0.00")
    assert ven_d == Decimal("50.00")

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


def test_ssrf_and_xxe_and_secret_redaction() -> None:
    for bad in [HTTP + "127.0.0.1/x", HTTP + "169.254.169.254/meta", "file:///etc/passwd"]:
        with pytest.raises(SSRFBlockedError):
            validate_public_url(bad)

    assert "[REDACTED]" in redact_secrets("bot1234567:ABCDEF_secret_token_987654321")

    bad_xml = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss/>'
    with pytest.raises(ValueError):
        parse_rss_feed(bad_xml, HTTPS + "keychron.mx", "MXN")


def test_shopify_variant_media_and_service_filter() -> None:
    sample = (
        b'{"products":['
        b'{"id":101,"title":"Keychron K2","handle":"k2","vendor":"Keychron","product_type":"Keyboards",'
        b'"body_html":"<ul><li>Conexion Bluetooth 5.1</li><li>Bateria de larga duracion</li></ul>",'
        b'"images":[{"src":"//cdn.shopify.com/s/files/1/k2.jpg"}],'
        b'"variants":[{"id":1,"title":"Red","price":"1199.00","compare_at_price":"1599.00","available":false},'
        b'{"id":2,"title":"Brown","price":"1099.00","compare_at_price":"1599.00","available":true}]},'
        b'{"id":102,"title":"Garantia extendida 2 anos","handle":"garantia","variants":[{"id":3,"price":"99.00","available":true}]}'
        b']}'
    )
    items = parse_shopify_public(sample, HTTPS + "keychron.mx", "MXN")
    assert len(items) == 1
    assert parse_decimal_price(items[0].price) == Decimal("1099.00")
    assert items[0].availability == "in_stock"
    assert "width=360" in items[0].image_url
    assert items[0].description_verified is True
    assert len(items[0].features) >= 2


def test_seven_categories_classification() -> None:
    cases = [
        ("Audífonos Bluetooth 5.3 Cancelación de Ruido", "Tecnología accesible"),
        ("Organizador de Alacena y Cocina Hermético 6 Piezas", "Hogar y comodidad"),
        ("Almohada Cervical Ortopédica de Descanso", "Bienestar y cuidado personal"),
        ("Compresor Inflador Portátil para Auto y Llantas", "Automóvil"),
        ("Carcassonne Juego de Mesa Familiar en Español", "Entretenimiento y hobbies"),
        ("Silla de Oficina Ergonómica con Soporte Lumbar", "Oficina y productividad"),
        ("Cartera de Piel con Tarjetero y Cierre", "Moda y accesorios"),
    ]
    for title, expected_cat in cases:
        prof = classify_commercial_profile(title)
        assert prof["category"] == expected_cat
        assert prof["category"] in OFFICIAL_CATEGORIES
        assert prof["audience"]
        assert len(prof["needs"]) >= 1


def test_dedup_color_clones_and_pagination_url() -> None:
    s1 = build_dedup_signature("Hogarden", "Carpa Plegable 2x2 M - Negro")
    s2 = build_dedup_signature("Hogarden", "Carpa Plegable 2x2 M - Blanca")
    s3 = build_dedup_signature("Hogarden", "Carpa Plegable 2x2 M Color Azul")
    assert s1 == s2 == s3

    base_feed = HTTPS + "www.redlemon.com.mx/products.json?limit=250"
    assert build_paginated_feed_url(base_feed, 1) == base_feed
    assert "page=2" in build_paginated_feed_url(base_feed, 2)
    assert "limit=250" in build_paginated_feed_url(base_feed, 2)


def test_curation_1000_products_budget_discounts_and_cheaper_alt() -> None:
    raw = []
    # Generar 1,350 candidatos simulados con algunos fuera de presupuesto, sin descuento y duplicados
    for i in range(1350):
        cat = OFFICIAL_CATEGORIES[i % len(OFFICIAL_CATEGORIES)]
        sub = f"Sub-{cat}"
        price = 180.0 + (i % 14) * 95.0  # $180 a $1,415 MXN
        disc = 15.0 + (i % 45)
        if i % 25 == 0:
            price = 3500.0  # Fuera de presupuesto -> debe filtrarse
        if i % 30 == 0:
            disc = 0.0  # Sin descuento -> debe filtrarse
        name = f"Producto Modelo {i // 2} - {'Negro' if i % 2 == 0 else 'Blanco'}" if i < 100 else f"Producto Unico {i}"
        raw.append(
            {
                "key": f"st-{i % 8}:{i}",
                "external_id": str(i),
                "store_slug": f"st-{i % 8}",
                "store_name": f"Tienda MX {i % 8}",
                "name": name,
                "brand": "MarcaMX",
                "category": cat,
                "subcategory": sub,
                "description": "Descripcion comercial verificada de prueba.",
                "description_verified": True,
                "features": ["Garantia en Mexico"],
                "audience": "Adultos 40-50",
                "needs": ["orden-hogar"],
                "image_url": normalize_image_url("//cdn.shopify.com/s/files/1/p.jpg"),
                "current_price": price,
                "listed_compare_at_price": round(price / (1.0 - disc / 100.0), 2) if disc > 0 else None,
                "verified_discount_pct": 0.0,
                "vendor_claimed_discount_pct": disc,
                "effective_discount_pct": disc,
                "savings_mxn": round((price / (1.0 - disc / 100.0)) - price, 2) if disc > 0 else 0.0,
                "discount_source": "store_compare_at" if disc > 0 else "none",
                "deal_score": 68,
                "priority": "HIGH",
                "currency": "MXN",
                "product_url": HTTPS + f"www.redlemon.com.mx/products/item-{i}",
                "availability": "in_stock",
                "reliability_score": 0.95,
            }
        )

    t0 = time.perf_counter()
    curated, stats = curate_and_enrich_catalog(
        raw,
        {
            "max_catalog_products": 1000,
            "max_products_per_store": 200,
            "min_price_mxn": 100.0,
            "ideal_max_price_mxn": 1500.0,
            "max_price_mxn": 2000.0,
            "min_discount_pct": 5.0,
            "require_discount": True,
            "require_in_stock": True,
            "require_image": True,
        },
        pinned_ids=set(),
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    assert elapsed_ms < 500.0
    assert len(curated) == 1000
    assert stats["duplicates_removed"] >= 40
    assert stats["filtered_out_of_budget"] > 0
    assert stats["filtered_no_discount"] > 0
    assert stats["categories_active"] == 7
    assert all(100.0 <= p["current_price"] <= 2000.0 for p in curated)
    assert all(p["effective_discount_pct"] >= 5.0 for p in curated)
    assert any(p.get("cheaper_alternative") is not None for p in curated)
    assert any("Mejor relación calidad-precio" in p.get("badges", []) for p in curated)


def test_clean_html_description_extraction() -> None:
    desc, feats, ok = extract_description_and_features(
        "<p>Ideal para tu cocina diaria.</p><ul><li>Acero inoxidable 304</li><li>Capacidad 1.2 litros</li></ul>",
        ["Termos", "Hogar"],
        "Cocina",
    )
    assert ok is True
    assert "Ideal para tu cocina diaria" in desc
    assert "Acero inoxidable 304" in feats
