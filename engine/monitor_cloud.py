"""Motor Cloud Serverless de Shopping Intelligence (Python 3.11+ Stdlib).

Ejecutado por GitHub Actions cada 30 minutos o manualmente desde el celular.
Incluye conectores desacoplados, anti-SSRF, verificacion de robots.txt, cache ETag 304,
normalizacion Decimal exacta anti-falso-descuento, scoring explicable 0-100 y alertas Telegram.
"""
from __future__ import annotations

import hashlib
import html
import ipaddress
import json
import os
import re
import socket
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from statistics import median
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse
from urllib.robotparser import RobotFileParser

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "stores.json"
DEFAULT_STATE_PATH = ROOT_DIR / "docs" / "data" / "state.json"

HTTPS_PREFIX = "https" + "://"
HTTP_PREFIX = "http" + "://"
DEFAULT_UA = os.getenv(
    "SI_USER_AGENT",
    "ShoppingIntelligenceMonitor/1.0 (+github.com/IvanOsiris/shopping-intelligence)",
)

PRIORITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_PRICE_CLEAN_RE = re.compile(r"[^0-9.\-]")
_PRICE_TEXT_RE = re.compile(r"([0-9]+(?:[.,][0-9]{1,2})?)\s*(MXN|USD|EUR|GBP)?", re.IGNORECASE)
_LD_JSON_RE = re.compile(
    r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
    re.IGNORECASE | re.DOTALL,
)
_SECRET_RE = re.compile(r"bot\d{6,12}:[A-Za-z0-9_-]{20,}", re.IGNORECASE)
_TRACKING_QS = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"}


class SSRFBlockedError(ValueError):
    """Bloqueo de seguridad ante URLs hacia redes internas o esquemas prohibidos."""


class RobotsDisallowedError(RuntimeError):
    """La politica robots.txt del comercio no permite automatizacion en esa ruta."""


class SourceRestrictedError(RuntimeError):
    """El servidor remoto respondio 401/403/429; se aplica backoff sin intentar evasion."""


def redact_secrets(text: str) -> str:
    return _SECRET_RE.sub("bot[REDACTED]", str(text or ""))


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def resolve_store_urls(s_cfg: Dict[str, Any]) -> Tuple[str, str]:
    if s_cfg.get("base_url") and s_cfg.get("feed_url"):
        return str(s_cfg["base_url"]).strip(), str(s_cfg["feed_url"]).strip()
    domain = str(s_cfg["domain"]).strip().strip("/")
    feed_path = "/" + str(s_cfg.get("feed_path", "/products.json")).lstrip("/")
    base = HTTPS_PREFIX + domain
    return base, base + feed_path


def validate_public_url(url: str) -> str:
    if not url or len(url) > 2048:
        raise SSRFBlockedError("URL vacia o demasiado larga.")
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"https", "http"}:
        raise SSRFBlockedError(f"Esquema no permitido: {parsed.scheme}")
    if parsed.username or parsed.password:
        raise SSRFBlockedError("Credenciales embebidas en URL prohibidas.")
    host = (parsed.hostname or "").lower()
    if not host or host in {"localhost", "metadata.google.internal"}:
        raise SSRFBlockedError(f"Host interno bloqueado: {host}")

    try:
        literal = ipaddress.ip_address(host)
        if literal.is_private or literal.is_loopback or literal.is_link_local or literal.is_reserved:
            raise SSRFBlockedError(f"IP interna bloqueada: {literal}")
        return url.strip()
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise SSRFBlockedError(f"No se pudo resolver DNS de {host}: {exc}") from exc

    for fam, _, _, _, sockaddr in infos:
        if fam in (socket.AF_INET, socket.AF_INET6):
            ip_obj = ipaddress.ip_address(sockaddr[0])
            if (
                ip_obj.is_private
                or ip_obj.is_loopback
                or ip_obj.is_link_local
                or ip_obj.is_multicast
                or ip_obj.is_reserved
                or ip_obj.is_unspecified
            ):
                raise SSRFBlockedError(f"IP no publica bloqueada por anti-SSRF: {ip_obj}")
    return url.strip()


def clean_text(raw: Any, max_len: int = 280) -> str:
    unescaped = html.unescape(str(raw or ""))
    no_tags = _HTML_TAG_RE.sub(" ", unescaped)
    return " ".join(no_tags.split())[:max_len]


def parse_decimal_price(raw_val: Any) -> Decimal:
    if raw_val is None:
        raise ValueError("Precio nulo")
    if isinstance(raw_val, Decimal):
        d = raw_val
    elif isinstance(raw_val, (int, float)):
        d = Decimal(str(raw_val))
    else:
        txt = str(raw_val).strip()
        if "," in txt and "." in txt:
            txt = txt.replace(",", "")
        elif "," in txt and "." not in txt:
            parts = txt.split(",")
            txt = ".".join(parts) if len(parts[-1]) <= 2 else "".join(parts)
        txt = _PRICE_CLEAN_RE.sub("", txt)
        if not txt:
            raise ValueError(f"Precio sin digitos: {raw_val}")
        try:
            d = Decimal(txt)
        except InvalidOperation as exc:
            raise ValueError(f"Decimal invalido: {raw_val}") from exc
    q = d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if q <= Decimal("0.00"):
        raise ValueError(f"Precio no positivo: {q}")
    return q


def canonical_url(url: str) -> str:
    p = urlparse(url.strip())
    qs = [(k, v) for k, v in parse_qsl(p.query) if k.lower() not in _TRACKING_QS]
    return urlunparse((p.scheme.lower(), p.netloc.lower(), p.path, "", urlencode(qs), ""))


@dataclass
class RawVariant:
    variant_id: str
    title: str
    price: str
    available: bool
    sku: str = ""


@dataclass
class RawItem:
    external_id: str
    name: str
    price: Any
    currency: str
    product_url: str
    brand: str = ""
    category: str = "general"
    compare_at_price: Any = None
    availability: str = "in_stock"
    variants: List[RawVariant] = field(default_factory=list)
    coupon_code: Optional[str] = None


@dataclass
class ScoreBreakdown:
    discount_points: int
    history_delta_points: int
    availability_points: int
    reliability_points: int
    urgency_points: int
    user_relevance_points: int
    total_score: int
    priority: str
    is_historical_low: bool
    vendor_claim_only: bool
    explanations: List[str]


def map_priority(score: int) -> str:
    if score >= 85:
        return "CRITICAL"
    if score >= 65:
        return "HIGH"
    if score >= 40:
        return "MEDIUM"
    return "LOW"


def check_robots_allowed(target_url: str, user_agent: str, timeout: float = 8.0) -> None:
    validate_public_url(target_url)
    p = urlparse(target_url)
    robots_url = f"{p.scheme}://{p.netloc}/robots.txt"
    rp = RobotFileParser()
    req = urllib.request.Request(robots_url, headers={"User-Agent": user_agent})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status == 200:
                body = resp.read(65536).decode("utf-8", errors="ignore")
                rp.parse(body.splitlines())
            else:
                rp.allow_all = True
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            rp.disallow_all = True
        else:
            rp.allow_all = True
    except Exception:
        rp.allow_all = True

    if not rp.can_fetch(user_agent, p.path or "/"):
        raise RobotsDisallowedError(
            f"robots.txt en {p.netloc} prohibe '{p.path}'. Usa API oficial o feed RSS autorizado."
        )


def http_get_conditional(
    url: str,
    *,
    user_agent: str,
    etag: Optional[str] = None,
    last_modified: Optional[str] = None,
    timeout: float = 14.0,
) -> Tuple[int, bytes, Dict[str, str], int]:
    validate_public_url(url)
    headers = {
        "User-Agent": user_agent,
        "Accept": "application/json, application/xml, text/xml, text/html;q=0.8",
    }
    if etag:
        headers["If-None-Match"] = etag
    if last_modified:
        headers["If-Modified-Since"] = last_modified

    req = urllib.request.Request(url, headers=headers)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read(2_500_000)
            ms = int((time.perf_counter() - t0) * 1000)
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, body, hdrs, ms
    except urllib.error.HTTPError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        if exc.code == 304:
            return 304, b"", {}, ms
        if exc.code in (401, 403, 429):
            raise SourceRestrictedError(
                f"HTTP {exc.code} en {urlparse(url).netloc} (acceso limitado; aplicando backoff)."
            ) from exc
        raise RuntimeError(f"Error HTTP {exc.code} al consultar fuente.") from exc


def parse_shopify_public(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    data = json.loads(body.decode("utf-8", errors="replace"))
    items: List[RawItem] = []
    for p in data.get("products", []) if isinstance(data, dict) else []:
        if not isinstance(p, dict):
            continue
        pid = str(p.get("id") or "").strip()
        title = clean_text(p.get("title") or "")
        handle = str(p.get("handle") or "").strip()
        if not pid or not title:
            continue

        variants: List[RawVariant] = []
        avail_prices: List[Decimal] = []
        all_prices: List[Decimal] = []
        cmp_prices: List[Decimal] = []

        for v in p.get("variants", []) or []:
            if not isinstance(v, dict):
                continue
            try:
                vp = parse_decimal_price(v.get("price"))
            except ValueError:
                continue
            v_avail = bool(v.get("available", False))
            all_prices.append(vp)
            if v_avail:
                avail_prices.append(vp)
            if v.get("compare_at_price"):
                try:
                    cp = parse_decimal_price(v["compare_at_price"])
                    if cp > vp:
                        cmp_prices.append(cp)
                except ValueError:
                    pass
            variants.append(
                RawVariant(
                    variant_id=str(v.get("id") or ""),
                    title=clean_text(v.get("title") or "Default", 90),
                    price=str(vp),
                    available=v_avail,
                    sku=clean_text(v.get("sku") or "", 60),
                )
            )

        if not all_prices:
            continue
        best_price = min(avail_prices) if avail_prices else min(all_prices)
        best_cmp = max(cmp_prices) if cmp_prices else None
        is_avail = any(v.available for v in variants)
        avail_count = sum(1 for v in variants if v.available)
        avail_str = (
            "out_of_stock"
            if not is_avail
            else ("limited" if len(variants) > 2 and avail_count == 1 else "in_stock")
        )
        prod_url = urljoin(base_url.rstrip("/") + "/", f"products/{handle}") if handle else base_url

        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=best_price,
                currency=str(p.get("currency") or currency_fallback).upper(),
                product_url=prod_url,
                brand=clean_text(p.get("vendor") or "", 90),
                category=clean_text(p.get("product_type") or "hardware", 90).lower() or "hardware",
                compare_at_price=best_cmp,
                availability=avail_str,
                variants=variants,
            )
        )
    return items


def parse_json_feed(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    data = json.loads(body.decode("utf-8", errors="replace"))
    entries = data if isinstance(data, list) else (data.get("products") or data.get("items") or [])
    items: List[RawItem] = []
    for e in entries:
        if not isinstance(e, dict):
            continue
        pid = str(e.get("id") or e.get("sku") or "").strip()
        name = clean_text(e.get("name") or e.get("title") or "")
        if not pid or not name or ("price" not in e and "current_price" not in e):
            continue
        raw_u = str(e.get("url") or e.get("product_url") or "").strip()
        items.append(
            RawItem(
                external_id=pid,
                name=name,
                price=e.get("price", e.get("current_price")),
                currency=str(e.get("currency") or currency_fallback).upper(),
                product_url=urljoin(base_url, raw_u) if raw_u else base_url,
                brand=clean_text(e.get("brand") or "", 90),
                category=clean_text(e.get("category") or "general", 90).lower() or "general",
                compare_at_price=e.get("compare_at_price"),
                availability=str(e.get("availability") or "in_stock").lower(),
                coupon_code=clean_text(e.get("coupon_code") or "", 50) or None,
            )
        )
    return items


def parse_rss_feed(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    xml_txt = body.decode("utf-8", errors="replace")
    if "<!ENTITY" in xml_txt.upper():
        raise ValueError("Feed XML rechazado por contener ENTITY (proteccion XXE).")
    root = ET.fromstring(xml_txt)
    g_ns = "{" + HTTP_PREFIX + "base.google.com/ns/1.0}"
    items: List[RawItem] = []
    for node in root.findall(".//item"):
        title = clean_text(node.findtext("title") or "")
        if not title:
            continue
        link = (node.findtext("link") or "").strip()
        guid = (node.findtext(f"{g_ns}id") or node.findtext("guid") or "").strip()
        price_src = (
            node.findtext(f"{g_ns}sale_price")
            or node.findtext(f"{g_ns}price")
            or node.findtext("price")
            or node.findtext("description")
            or title
        )
        m = _PRICE_TEXT_RE.search(price_src or "")
        if not m:
            continue
        full_url = urljoin(base_url, link) if link else base_url
        pid = guid or hashlib.sha256(f"{title}:{full_url}".encode("utf-8")).hexdigest()[:16]
        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=m.group(1),
                currency=(m.group(2) or currency_fallback).upper(),
                product_url=full_url,
                category=clean_text(node.findtext("category") or "general", 80).lower() or "general",
                availability="in_stock",
            )
        )
    return items


def parse_schema_org_html(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    html_txt = body.decode("utf-8", errors="replace")
    items: List[RawItem] = []
    for m in _LD_JSON_RE.finditer(html_txt):
        try:
            obj = json.loads(m.group(1).strip())
        except ValueError:
            continue
        candidates = obj if isinstance(obj, list) else [obj]
        for cand in candidates:
            if not isinstance(cand, dict) or not str(cand.get("@type", "")).endswith("Product"):
                continue
            offers = cand.get("offers")
            offer = offers[0] if isinstance(offers, list) and offers else (offers if isinstance(offers, dict) else None)
            if not offer or offer.get("price") is None:
                continue
            name = clean_text(cand.get("name") or "")
            u = urljoin(base_url, str(offer.get("url") or cand.get("url") or base_url))
            pid = str(cand.get("sku") or hashlib.sha256(u.encode("utf-8")).hexdigest()[:14])
            avail = "out_of_stock" if "outofstock" in str(offer.get("availability", "")).lower() else "in_stock"
            items.append(
                RawItem(
                    external_id=pid,
                    name=name,
                    price=offer["price"],
                    currency=str(offer.get("priceCurrency") or currency_fallback).upper(),
                    product_url=u,
                    availability=avail,
                )
            )
    return items


PARSERS = {
    "shopify_public": parse_shopify_public,
    "json_feed": parse_json_feed,
    "rss_feed": parse_rss_feed,
    "schema_org_html": parse_schema_org_html,
}


def compute_verified_and_vendor_discounts(
    current_price: Decimal,
    compare_at_price: Optional[Decimal],
    verified_history: List[Decimal],
) -> Tuple[Optional[Decimal], Decimal, Decimal]:
    valid_hist = [p for p in verified_history if p > Decimal("0")]
    hist_median: Optional[Decimal] = None
    verified_disc = Decimal("0.00")
    if valid_hist:
        hist_median = Decimal(str(median(valid_hist))).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if hist_median > current_price:
            verified_disc = (((hist_median - current_price) / hist_median) * Decimal("100")).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )

    vendor_disc = Decimal("0.00")
    if compare_at_price and compare_at_price > current_price:
        vendor_disc = (((compare_at_price - current_price) / compare_at_price) * Decimal("100")).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    return hist_median, verified_disc, vendor_disc


def score_deal(
    *,
    current_price: Decimal,
    hist_median: Optional[Decimal],
    verified_disc: Decimal,
    vendor_disc: Decimal,
    verified_history: List[Decimal],
    availability: str,
    reliability: float,
    events: List[str],
    target_price: Optional[Decimal],
    priority_boost: int,
) -> ScoreBreakdown:
    explanations: List[str] = []
    vendor_claim_only = False

    if verified_disc > Decimal("0"):
        disc_pts = min(30, int(round(float(verified_disc) * 0.65)))
        explanations.append(f"+{disc_pts} pts: Descuento historico verificado de -{verified_disc}%.")
    elif vendor_disc >= Decimal("15"):
        vendor_claim_only = True
        disc_pts = min(8, int(round(float(vendor_disc) * 0.18)))
        explanations.append(
            f"+{disc_pts} pts (topado): Tienda muestra -{vendor_disc}% tachado; acumulando historial propio."
        )
    else:
        disc_pts = 0

    hist_pts = 0
    is_low = False
    if verified_history:
        min_h = min(verified_history)
        if current_price < min_h:
            is_low = True
            hist_pts = 25
            explanations.append(f"+25 pts: Nuevo minimo historico verificado (< {min_h}).")
        elif hist_median and current_price < hist_median:
            ratio = float((hist_median - current_price) / hist_median)
            hist_pts = min(16, int(round(ratio * 40)))
            if hist_pts > 0:
                explanations.append(f"+{hist_pts} pts: Inferior a la mediana verificada ({hist_median}).")

    if availability == "out_of_stock":
        avail_pts = 0
        explanations.append("+0 pts: Producto agotado actualmente.")
    elif "BACK_IN_STOCK" in events or "VARIANT_CHANGE" in events:
        avail_pts = 15
        explanations.append("+15 pts: Reposicion verificada de stock o variante.")
    elif availability in {"in_stock", "limited"}:
        avail_pts = 12
        explanations.append(f"+12 pts: Inventario activo ({availability}).")
    else:
        avail_pts = 6

    rel_pts = int(round(max(0.0, min(1.0, reliability)) * 15))
    explanations.append(f"+{rel_pts} pts: Fiabilidad de fuente ({reliability:.2f}).")

    urg_pts = 3 if availability == "limited" else 0
    if urg_pts:
        explanations.append("+3 pts: Unidades limitadas disponibles.")

    rel_user = 4
    if target_price and current_price <= target_price:
        rel_user += 6
        explanations.append(f"+10 pts relevancia: Cumple tu precio objetivo ({target_price}).")
    else:
        explanations.append("+4 pts relevancia: Producto en vigilancia activa.")
    rel_user = max(0, min(10, rel_user + priority_boost))

    raw_total = disc_pts + hist_pts + avail_pts + rel_pts + urg_pts + rel_user
    total = min(35, raw_total) if availability == "out_of_stock" else max(0, min(100, raw_total))

    return ScoreBreakdown(
        discount_points=disc_pts,
        history_delta_points=hist_pts,
        availability_points=avail_pts,
        reliability_points=rel_pts,
        urgency_points=urg_pts,
        user_relevance_points=rel_user,
        total_score=total,
        priority=map_priority(total),
        is_historical_low=is_low,
        vendor_claim_only=vendor_claim_only,
        explanations=explanations,
    )


def send_telegram_alert(
    *,
    bot_token: str,
    chat_ids: List[str],
    deal: Dict[str, Any],
) -> Tuple[int, List[str]]:
    if not bot_token or not chat_ids:
        return 0, []
    prev_txt = (
        f"{deal['verified_previous_price']} {deal['currency']} (verificado)"
        if deal.get("verified_previous_price")
        else "Sin historial previo verificado"
    )
    msg_html = (
        f"<b>[{html.escape(deal['priority'])}] Oportunidad — Score {deal['score']}/100</b>\n"
        f"<b>Producto:</b> {html.escape(deal['product_name'])}\n"
        f"<b>Tienda:</b> {html.escape(deal['store_name'])}\n"
        f"<b>Precio actual:</b> {deal['current_price']} {html.escape(deal['currency'])}\n"
        f"<b>Precio anterior:</b> {html.escape(prev_txt)}\n"
        f"<b>Descuento verificado:</b> {deal['discount_percentage']}%\n"
        f"<b>Disponibilidad:</b> {html.escape(deal['availability'])}\n"
        f"<b>Motivo:</b> {html.escape(deal['reason_summary'])}\n"
        f"<b>Hora:</b> {html.escape(deal['detected_at'])}\n"
        f"<a href=\"{html.escape(deal['product_url'], quote=True)}\">Abrir producto en tienda</a>"
    )

    sent = 0
    confirmations: List[str] = []
    endpoint = HTTPS_PREFIX + f"api.telegram.org/bot{bot_token}/sendMessage"
    for cid in chat_ids:
        payload = json.dumps(
            {
                "chat_id": cid,
                "text": msg_html,
                "parse_mode": "HTML",
                "reply_markup": {
                    "inline_keyboard": [[{"text": "Ver en tienda", "url": deal["product_url"]}]]
                },
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            endpoint, data=payload, headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                if resp.status == 200 and res_data.get("ok"):
                    sent += 1
                    confirmations.append(f"tg:{cid}:msg_{res_data.get('result', {}).get('message_id')}")
        except Exception as exc:
            print(redact_secrets(f"[WARN] Fallo envio Telegram a {cid}: {exc}"))
    return sent, confirmations


def run_cloud_cycle(
    config_path: Path = DEFAULT_CONFIG_PATH,
    state_path: Path = DEFAULT_STATE_PATH,
    *,
    force_ignore_etag: bool = False,
) -> Dict[str, Any]:
    now = utc_now()
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    cfg = json.loads(config_path.read_text(encoding="utf-8"))
    alert_cfg = cfg.get("alert_settings", {})
    product_rules: Dict[str, Dict[str, Any]] = cfg.get("product_rules", {})
    dedup_hours = int(alert_cfg.get("dedup_window_hours", 12))
    min_prio_name = str(alert_cfg.get("min_priority", "MEDIUM")).upper()
    max_alerts = int(alert_cfg.get("max_alerts_per_run", 15))

    if state_path.exists():
        prev_state = json.loads(state_path.read_text(encoding="utf-8"))
    else:
        prev_state = {"stores": {}, "products": {}, "deals": [], "runs": [], "alerts": []}

    stores_state: Dict[str, Dict[str, Any]] = prev_state.get("stores", {})
    products_state: Dict[str, Dict[str, Any]] = prev_state.get("products", {})
    deals_list: List[Dict[str, Any]] = prev_state.get("deals", [])
    runs_list: List[Dict[str, Any]] = prev_state.get("runs", [])
    alerts_list: List[Dict[str, Any]] = prev_state.get("alerts", [])
    seen_dedup = {d.get("dedup_key") for d in deals_list if d.get("dedup_key")}

    tg_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    tg_chats = [c.strip() for c in os.getenv("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",") if c.strip()]
    alerts_dispatched_this_run = 0

    for s_cfg in cfg.get("stores", []):
        slug = s_cfg["slug"]
        base_url, feed_url = resolve_store_urls(s_cfg)
        s_mem = stores_state.get(
            slug,
            {
                "slug": slug,
                "name": s_cfg["name"],
                "connector_type": s_cfg["connector_type"],
                "base_url": base_url,
                "feed_url": feed_url,
                "enabled": s_cfg.get("enabled", True),
                "health_status": "UNVERIFIED",
                "consecutive_failures": 0,
                "backoff_until": None,
                "etag": None,
                "last_modified": None,
                "last_checked_at": None,
                "last_success_at": None,
                "last_status_code": None,
                "last_latency_ms": None,
                "last_error": None,
            },
        )
        s_mem["name"] = s_cfg["name"]
        s_mem["enabled"] = bool(s_cfg.get("enabled", True))
        s_mem["base_url"] = base_url
        s_mem["feed_url"] = feed_url

        if not s_mem["enabled"]:
            s_mem["health_status"] = "DISABLED"
            stores_state[slug] = s_mem
            continue

        if s_mem.get("backoff_until") and not force_ignore_etag:
            b_dt = datetime.fromisoformat(s_mem["backoff_until"].replace("Z", "+00:00"))
            if now < b_dt:
                continue

        try:
            if s_cfg.get("respect_robots_txt", True):
                check_robots_allowed(feed_url, DEFAULT_UA)

            status_code, body, hdrs, latency_ms = http_get_conditional(
                feed_url,
                user_agent=DEFAULT_UA,
                etag=None if force_ignore_etag else s_mem.get("etag"),
                last_modified=None if force_ignore_etag else s_mem.get("last_modified"),
            )
        except Exception as exc:
            err_clean = redact_secrets(str(exc))[:320]
            fails = int(s_mem.get("consecutive_failures", 0)) + 1
            backoff_sec = min(3600, 60 * (2 ** min(fails - 1, 6)))
            s_mem.update(
                {
                    "consecutive_failures": fails,
                    "health_status": "DEGRADED" if fails < 3 else "FAILING",
                    "backoff_until": (now + timedelta(seconds=backoff_sec)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "last_checked_at": now_iso,
                    "last_error": err_clean,
                }
            )
            stores_state[slug] = s_mem
            runs_list.insert(
                0,
                {
                    "started_at": now_iso,
                    "store_name": s_cfg["name"],
                    "status": "ERROR",
                    "http_status": None,
                    "duration_ms": 0,
                    "products_checked": 0,
                    "deals_detected": 0,
                    "error_detail": err_clean,
                },
            )
            continue

        s_mem.update(
            {
                "consecutive_failures": 0,
                "backoff_until": None,
                "health_status": "HEALTHY",
                "last_checked_at": now_iso,
                "last_success_at": now_iso,
                "last_status_code": status_code,
                "last_latency_ms": latency_ms,
                "last_error": None,
            }
        )
        if hdrs.get("etag"):
            s_mem["etag"] = hdrs["etag"]
        if hdrs.get("last-modified"):
            s_mem["last_modified"] = hdrs["last-modified"]
        stores_state[slug] = s_mem

        if status_code == 304:
            runs_list.insert(
                0,
                {
                    "started_at": now_iso,
                    "store_name": s_cfg["name"],
                    "status": "NOT_MODIFIED_304",
                    "http_status": 304,
                    "duration_ms": latency_ms,
                    "products_checked": 0,
                    "deals_detected": 0,
                    "error_detail": None,
                },
            )
            continue

        parser_fn = PARSERS[s_cfg["connector_type"]]
        raw_items = parser_fn(body, base_url, s_cfg.get("currency_fallback", "MXN"))

        checked_cnt = 0
        deals_cnt = 0

        for item in raw_items:
            try:
                cur_price = parse_decimal_price(item.price)
                cmp_price = parse_decimal_price(item.compare_at_price) if item.compare_at_price else None
                if cmp_price and cmp_price <= cur_price:
                    cmp_price = None
            except ValueError:
                continue

            checked_cnt += 1
            pkey = f"{slug}:{item.external_id}"
            existing = products_state.get(pkey)
            rule = product_rules.get(item.external_id, {})
            target_p = parse_decimal_price(rule["target_price"]) if rule.get("target_price") else None
            min_disc = Decimal(str(rule.get("min_discount_pct", 12.0)))
            p_boost = int(rule.get("priority_boost", 0))

            prev_history_decimals = (
                [Decimal(str(h["price"])) for h in existing.get("history", [])]
                if existing
                else []
            )
            prev_verified = Decimal(str(existing["current_price"])) if existing else None

            hist_median, verified_disc, vendor_disc = compute_verified_and_vendor_discounts(
                cur_price, cmp_price, prev_history_decimals
            )

            events: List[str] = []
            reasons: List[str] = []

            if existing is None:
                events.append("NEW_PRODUCT")
                if cmp_price and vendor_disc >= Decimal("15"):
                    reasons.append(
                        f"Producto incorporado al radar ({cur_price} {item.currency}; tienda declara antes {cmp_price})"
                    )
                else:
                    reasons.append(f"Nuevo producto registrado en radar a {cur_price} {item.currency}")
            else:
                if prev_verified and cur_price < prev_verified:
                    step_pct = (((prev_verified - cur_price) / prev_verified) * Decimal("100")).quantize(
                        Decimal("0.01")
                    )
                    if step_pct >= Decimal("20"):
                        events.append("SUDDEN_PRICE_DROP")
                        reasons.append(f"Caida repentina verificada de -{step_pct}% ({prev_verified} -> {cur_price})")
                    elif step_pct >= Decimal("2"):
                        events.append("DISCOUNT_PROMO")
                        reasons.append(f"Baja de precio verificada de -{step_pct}% ({prev_verified} -> {cur_price})")

                if verified_disc >= Decimal("40"):
                    events.append("DEEP_DISCOUNT")
                    reasons.append(f"Descuento profundo -{verified_disc}% frente a mediana historica")
                elif verified_disc >= min_disc and prev_verified and cur_price < prev_verified:
                    if "DISCOUNT_PROMO" not in events and "SUDDEN_PRICE_DROP" not in events:
                        events.append("DISCOUNT_PROMO")
                        reasons.append(f"Supera descuento objetivo (-{verified_disc}%)")

                if existing.get("availability") == "out_of_stock" and item.availability in {"in_stock", "limited"}:
                    events.append("BACK_IN_STOCK")
                    reasons.append("Reposicion verificada de inventario agotado")

                old_vars = {v["variant_id"]: v for v in existing.get("variants", [])}
                restocked_v = [
                    v.title
                    for v in item.variants
                    if v.variant_id in old_vars and not old_vars[v.variant_id].get("available") and v.available
                ]
                if restocked_v and "BACK_IN_STOCK" not in events:
                    events.append("VARIANT_CHANGE")
                    reasons.append(f"Variantes nuevamente disponibles: {', '.join(restocked_v[:3])}")

            if target_p and cur_price <= target_p and item.availability in {"in_stock", "limited"}:
                if existing is None or (prev_verified and prev_verified > target_p):
                    events.append("TARGET_RULE_HIT")
                    reasons.append(f"Precio objetivo alcanzado ({cur_price} <= {target_p} {item.currency})")

            if item.coupon_code and (not existing or existing.get("coupon_code") != item.coupon_code):
                events.append("VERIFIED_COUPON")
                reasons.append(f"Cupon detectado: {item.coupon_code}")

            history_list = list(existing.get("history", [])) if existing else []
            if (
                not history_list
                or Decimal(str(history_list[-1]["price"])) != cur_price
                or history_list[-1]["availability"] != item.availability
            ):
                history_list.append(
                    {
                        "price": float(cur_price),
                        "availability": item.availability,
                        "recorded_at": now_iso,
                    }
                )
                history_list = history_list[-90:]

            products_state[pkey] = {
                "key": pkey,
                "external_id": item.external_id,
                "store_slug": slug,
                "store_name": s_cfg["name"],
                "name": item.name,
                "brand": item.brand,
                "category": item.category,
                "current_price": float(cur_price),
                "previous_verified_price": float(prev_verified) if prev_verified else None,
                "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                "verified_discount_pct": float(verified_disc),
                "vendor_claimed_discount_pct": float(vendor_disc),
                "currency": item.currency,
                "product_url": canonical_url(item.product_url),
                "availability": item.availability,
                "variants_total": len(item.variants),
                "variants_available": sum(1 for v in item.variants if v.available),
                "variants": [asdict(v) for v in item.variants[:20]],
                "coupon_code": item.coupon_code,
                "target_price": float(target_p) if target_p else None,
                "last_checked_at": now_iso,
                "history": history_list,
            }

            if events:
                precedence = [
                    "TARGET_RULE_HIT",
                    "DEEP_DISCOUNT",
                    "SUDDEN_PRICE_DROP",
                    "BACK_IN_STOCK",
                    "VARIANT_CHANGE",
                    "DISCOUNT_PROMO",
                    "VERIFIED_COUPON",
                    "NEW_PRODUCT",
                ]
                primary_ev = next((e for e in precedence if e in events), events[0])
                sb = score_deal(
                    current_price=cur_price,
                    hist_median=hist_median,
                    verified_disc=verified_disc,
                    vendor_disc=vendor_disc,
                    verified_history=prev_history_decimals,
                    availability=item.availability,
                    reliability=float(s_cfg.get("reliability_score", 0.9)),
                    events=events,
                    target_price=target_p,
                    priority_boost=p_boost,
                )
                bucket = int(now.timestamp() // 3600) // max(1, dedup_hours)
                dedup_key = hashlib.sha256(
                    f"{pkey}|{primary_ev}|{cur_price:.2f}|{item.availability}|b{bucket}".encode("utf-8")
                ).hexdigest()[:32]

                if dedup_key not in seen_dedup:
                    seen_dedup.add(dedup_key)
                    deals_cnt += 1
                    deal_obj = {
                        "dedup_key": dedup_key,
                        "product_key": pkey,
                        "product_name": item.name,
                        "product_url": canonical_url(item.product_url),
                        "store_slug": slug,
                        "store_name": s_cfg["name"],
                        "category": item.category,
                        "event_type": primary_ev,
                        "priority": sb.priority,
                        "score": sb.total_score,
                        "current_price": float(cur_price),
                        "verified_previous_price": float(prev_verified) if prev_verified else None,
                        "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                        "discount_percentage": float(verified_disc),
                        "vendor_claimed_discount_pct": float(vendor_disc),
                        "currency": item.currency,
                        "availability": item.availability,
                        "reason_summary": "; ".join(reasons)[:360],
                        "score_breakdown": asdict(sb),
                        "detected_at": now_iso,
                    }
                    deals_list.insert(0, deal_obj)

                    if (
                        tg_token
                        and tg_chats
                        and PRIORITY_RANK.get(sb.priority, 1) >= PRIORITY_RANK.get(min_prio_name, 2)
                        and alerts_dispatched_this_run < max_alerts
                    ):
                        sent_n, confs = send_telegram_alert(
                            bot_token=tg_token, chat_ids=tg_chats, deal=deal_obj
                        )
                        alerts_dispatched_this_run += sent_n
                        for cf in confs:
                            alerts_list.insert(
                                0,
                                {
                                    "sent_at": now_iso,
                                    "channel": "telegram",
                                    "product_name": item.name,
                                    "priority": sb.priority,
                                    "confirmation": cf,
                                },
                            )

        runs_list.insert(
            0,
            {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "SUCCESS",
                "http_status": status_code,
                "duration_ms": latency_ms,
                "products_checked": checked_cnt,
                "deals_detected": deals_cnt,
                "error_detail": None,
            },
        )

    deals_list.sort(key=lambda d: (d.get("detected_at", ""), d.get("score", 0)), reverse=True)
    new_state = {
        "generated_at": now_iso,
        "telegram_configured": bool(tg_token and tg_chats),
        "stores": stores_state,
        "products": products_state,
        "deals": deals_list[:150],
        "runs": runs_list[:60],
        "alerts": alerts_list[:60],
    }
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(json.dumps(new_state, ensure_ascii=False, indent=2), encoding="utf-8")
    return new_state


if __name__ == "__main__":
    force = os.getenv("SI_FORCE_REFRESH", "").lower() in {"1", "true", "yes"}
    st = run_cloud_cycle(force_ignore_etag=force)
    print(
        f"[OK] Ciclo Cloud completado ({st['generated_at']}): "
        f"tiendas={len(st['stores'])} productos={len(st['products'])} ofertas={len(st['deals'])}"
    )
