"""Pruebas unitarias y de seguridad ejecutadas automaticamente en cada ciclo de GitHub Actions."""
from decimal import Decimal
import pytest

from engine.monitor_cloud import (
    SSRFBlockedError,
    compute_verified_and_vendor_discounts,
    parse_decimal_price,
    parse_rss_feed,
    parse_shopify_public,
    redact_secrets,
    score_deal,
    validate_public_url,
)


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
        current_price=Decimal("1800.00"),
        hist_median=Decimal("3200.00"),
        verified_disc=Decimal("43.75"),
        vendor_disc=Decimal("43.75"),
        verified_history=[Decimal("3200.00"), Decimal("3100.00")],
        availability="in_stock",
        reliability=0.96,
        events=["DEEP_DISCOUNT", "TARGET_RULE_HIT"],
        target_price=Decimal("2000.00"),
        priority_boost=2,
    )
    assert sb_crit.total_score >= 85
    assert sb_crit.priority == "CRITICAL"

    sb_oos = score_deal(
        current_price=Decimal("1800.00"),
        hist_median=Decimal("3200.00"),
        verified_disc=Decimal("43.75"),
        vendor_disc=Decimal("43.75"),
        verified_history=[Decimal("3200.00")],
        availability="out_of_stock",
        reliability=0.96,
        events=["DEEP_DISCOUNT"],
        target_price=Decimal("2000.00"),
        priority_boost=2,
    )
    assert sb_oos.total_score <= 35
    assert sb_oos.priority == "LOW"


def test_ssrf_and_xxe_and_secret_redaction() -> None:
    for bad in ["http" + "://127.0.0.1/x", "http" + "://169.254.169.254/meta", "file:///etc/passwd"]:
        with pytest.raises(SSRFBlockedError):
            validate_public_url(bad)

    assert "[REDACTED]" in redact_secrets("bot1234567:ABCDEF_secret_token_987654321")

    bad_xml = b'<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss/>'
    with pytest.raises(ValueError):
        parse_rss_feed(bad_xml, "https" + "://keychron.mx", "MXN")


def test_shopify_variant_parser() -> None:
    sample = b'{"products":[{"id":101,"title":"Keychron K2","handle":"k2","vendor":"Keychron","product_type":"Keyboards","variants":[{"id":1,"title":"Red","price":"2199.00","compare_at_price":"2599.00","available":false},{"id":2,"title":"Brown","price":"2099.00","compare_at_price":"2599.00","available":true}]}]}'
    items = parse_shopify_public(sample, "https" + "://keychron.mx", "MXN")
    assert len(items) == 1
    assert parse_decimal_price(items[0].price) == Decimal("2099.00")
    assert items[0].availability == "in_stock"
