"""Motor Cloud Serverless de Shopping Intelligence v2.2 (Python 3.11+ Stdlib).

Operacion Shopping Intelligence 2.0:
- Conectores reales desacoplados: Shopify Storefront JSON, VTEX Catalog API (HTTP 200/206),
  Mercado Libre REST API (OAuth 2.0) y Amazon PA-API 5.0 (AWS SigV4) sin simulaciones.
- Extraccion de identificadores comerciales reales (SKU, Modelo, EAN/UPC, Set LEGO, Vendedor).
- Agrupacion multitienda exacta (offers[]) separada estrictamente de alternativas similares.
- Calculo de precio mas bajo, mas alto, diferencia absoluta/porcentual, ahorro y envio.
- 12 categorias generales (40-50 anos) + seccion integrada REYES MAGOS (14 categorias, 5 edades).
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import hmac
import html
import ipaddress
import json
import os
import re
import socket
import threading
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from statistics import median
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import parse_qsl, quote, urlencode, urljoin, urlparse, urlunparse
from urllib.robotparser import RobotFileParser

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "stores.json"
DEFAULT_STATE_PATH = ROOT_DIR / "docs" / "data" / "state.json"

HTTPS_PREFIX = "https" + "://"
HTTP_PREFIX = "http" + "://"
DEFAULT_UA = os.getenv(
    "SI_USER_AGENT",
    "ShoppingIntelligenceMonitor/3.0 (+github.com/IvanOsiris/shopping-intelligence)",
)

PRIORITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}

OFFICIAL_CATEGORIES = [
    "Tecnología accesible",
    "Hogar",
    "Cocina",
    "Automóvil",
    "Cuidado personal",
    "Bienestar y comodidad",
    "Jardinería",
    "Herramientas",
    "Oficina",
    "Entretenimiento",
    "Mascotas",
    "Accesorios personales",
]

REYES_CATEGORIES = [
    "Juguetes educativos",
    "LEGO y bloques",
    "Figuras de acción",
    "Carritos",
    "Muñecas",
    "Peluches",
    "Juegos de mesa",
    "Rompecabezas",
    "Libros infantiles",
    "Juguetes interactivos",
    "Manualidades",
    "Instrumentos musicales",
    "Juegos deportivos",
    "Juguetes tecnológicos",
]

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_LI_TAG_RE = re.compile(r"<li[^>]*>(.*?)</li>", re.IGNORECASE | re.DOTALL)
_BLOCK_BREAK_RE = re.compile(r"</?(?:p|div|br|li|ul|ol|h[1-6]|tr)[^>]*>", re.IGNORECASE)
_PRICE_CLEAN_RE = re.compile(r"[^0-9.\-]")
_PRICE_TEXT_RE = re.compile(r"([0-9]+(?:[.,][0-9]{1,2})?)\s*(MXN|USD|EUR|GBP)?", re.IGNORECASE)
_LD_JSON_RE = re.compile(
    r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
    re.IGNORECASE | re.DOTALL,
)
_SECRET_RE = re.compile(r"(?:bot\d{6,12}:[A-Za-z0-9_-]{20,}|APP_USR-[A-Za-z0-9_-]{12,}|TG-[A-Za-z0-9_-]{12,})", re.IGNORECASE)
_TRACKING_QS = {"utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"}

_NON_PRODUCT_RE = re.compile(
    r"\b(?:garantia extendida|instalacion calentador|servicio de mantenimiento|"
    r"tarjeta de regalo|gift\s*card|proteccion de envio|seguro de envio)\b",
    re.IGNORECASE,
)

_COLOR_SIZE_TAIL_RE = re.compile(
    r"(?:\s*[-/|–—]\s*|\s+)(?:color\s+)?"
    r"(?:negro|negra|blanco|blanca|azul(?:\s+marino)?|rojo|roja|verde(?:\s+olivo|\s+oscuro)?|"
    r"gris|rosa|morado|lila|amarillo|beige|cafe|plata|plateado|dorado|oro\s+rosa|naranja|"
    r"vino|tinto|camel|tan|hueso|multicolor|jaspeado|chocolate|copper|gun\s+metal|brushed\s+nickel|"
    r"black|white|blue|red|green|pink|grey|gray|silver|gold|purple|brown|"
    r"chico|chica|mediano|mediana|grande|small|medium|large|xl|xxl)\s*$",
    re.IGNORECASE,
)

_EAN_RE = re.compile(r"^(\d{8}|\d{12,14})$")
_LEGO_SET_RE = re.compile(r"\b([1-7]\d{4})\b")
_MODEL_TOKEN_RE = re.compile(r"\b([A-Z]{2,5}-?\d{2,5}[A-Z0-9]{0,3}|[A-Z]\d{2,4}[A-Z]{1,3})\b")
_GENERIC_SPEC_TOKENS = {
    "1080P", "720P", "2024", "2025", "2026", "2027", "IPX4", "IPX5", "IPX7", "IPX8",
    "IP65", "IP66", "IP67", "IP68", "USBC", "TYPEC", "BT50", "BT53", "BT54", "WIFI",
    "HDMI", "RGB1", "LED1", "120V", "127V", "220V", "100W", "200W", "500W", "1500W",
    "1600W", "2000W", "32GB", "64GB", "128GB", "256GB", "500ML", "100CM", "UV400",
}

_AGE_EXPLICIT_RE = re.compile(
    r"(?:edad(?:\s+recomendada)?[:\s]*|\+|para\s+ni[nñ]os\s+de\s+)(\d{1,2})\s*(?:\+|a\s*\d{1,2}\s*a[nñ]os|a[nñ]os|\s*m(?:eses)?)",
    re.IGNORECASE,
)
_AGE_PLUS_RE = re.compile(r"\b(\d{1,2})\+\s*(?:a[nñ]os)?\b", re.IGNORECASE)

_ROBOTS_CACHE: Dict[str, Optional[RobotFileParser]] = {}
_ROBOTS_LOCK = threading.Lock()


class SSRFBlockedError(ValueError):
    """Bloqueo de seguridad ante URLs hacia redes internas o esquemas prohibidos."""


class RobotsDisallowedError(RuntimeError):
    """La politica robots.txt del comercio no permite automatizacion en esa ruta."""


class SourceRestrictedError(RuntimeError):
    """El servidor remoto respondio 401/403/429; se aplica backoff sin intentar evasion."""


class CredentialsRequiredError(RuntimeError):
    """El conector oficial requiere credenciales configuradas en GitHub Secrets."""


def redact_secrets(text: str) -> str:
    return _SECRET_RE.sub("[REDACTED]", str(text or ""))


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def strip_accents(val: str) -> str:
    nfd = unicodedata.normalize("NFD", str(val or ""))
    return "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")


def resolve_store_urls(s_cfg: Dict[str, Any]) -> Tuple[str, str]:
    if s_cfg.get("base_url") and s_cfg.get("feed_url"):
        return str(s_cfg["base_url"]).strip(), str(s_cfg["feed_url"]).strip()
    domain = str(s_cfg["domain"]).strip().strip("/")
    feed_path = "/" + str(s_cfg.get("feed_path", "/products.json")).lstrip("/")
    base = HTTPS_PREFIX + domain
    return base, base + feed_path


def build_paginated_feed_url(feed_url: str, page: int) -> str:
    if page <= 1:
        return feed_url
    p = urlparse(feed_url)
    qs = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if k.lower() != "page"]
    qs.append(("page", str(page)))
    return urlunparse((p.scheme, p.netloc, p.path, p.params, urlencode(qs), p.fragment))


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


def clean_text(raw: Any, max_len: int = 260) -> str:
    unescaped = html.unescape(str(raw or ""))
    no_tags = _HTML_TAG_RE.sub(" ", unescaped)
    return " ".join(no_tags.split())[:max_len]


def normalize_image_url(raw_img: Any, base_url: str = "", width: int = 360) -> str:
    s = str(raw_img or "").strip()
    if not s:
        return ""
    if s.startswith("//"):
        s = "https:" + s
    elif s.startswith("/") and base_url:
        s = urljoin(base_url.rstrip("/") + "/", s.lstrip("/"))
    if not (s.startswith(HTTPS_PREFIX) or s.startswith(HTTP_PREFIX)):
        return ""
    if ("cdn.shopify.com" in s or "/cdn/shop/" in s) and "width=" not in s:
        sep = "&" if "?" in s else "?"
        s = f"{s}{sep}width={width}"
    elif "vtexassets.com/arquivos/ids/" in s and "width=" not in s:
        sep = "&" if "?" in s else "?"
        s = f"{s}{sep}width={width}&aspect=true"
    return s[:650]


def validate_gs1_gtin(digits: str) -> bool:
    """Valida el digito verificador estandar GS1 Modulo-10 para GTIN-8/12/13/14."""
    if not _EAN_RE.match(digits) or len(set(digits)) <= 2 or digits.startswith("000000"):
        return False
    body, check = digits[:-1], int(digits[-1])
    total = 0
    for idx, ch in enumerate(reversed(body)):
        weight = 3 if idx % 2 == 0 else 1
        total += int(ch) * weight
    calc = (10 - (total % 10)) % 10
    return calc == check


def normalize_ean(raw_barcode: Any) -> str:
    digits = re.sub(r"\D+", "", str(raw_barcode or "").strip())
    if not validate_gs1_gtin(digits):
        return ""
    return digits


def extract_product_identifiers(
    title: str,
    brand: str = "",
    sku: str = "",
    barcode: str = "",
) -> Tuple[str, str, str]:
    """Devuelve (ean_clean, sku_clean, model_code) verificados sin inventar datos."""
    ean_clean = normalize_ean(barcode)
    sku_clean = clean_text(sku, 48).strip()
    brand_low = strip_accents(brand).lower()
    title_up = strip_accents(title).upper()

    # 1. LEGO set ID oficial de 5 digitos
    if "lego" in brand_low or "LEGO" in title_up:
        m_lego = _LEGO_SET_RE.search(title_up) or _LEGO_SET_RE.search(sku_clean.upper())
        if m_lego:
            return ean_clean, sku_clean, m_lego.group(1)

    # 2. SKU limpio como modelo si es codigo alfanumerico real de fabricante
    if sku_clean:
        sku_token = re.sub(r"[^A-Z0-9\-]", "", sku_clean.upper())
        if (
            4 <= len(sku_token) <= 18
            and any(c.isalpha() for c in sku_token)
            and any(c.isdigit() for c in sku_token)
            and sku_token.replace("-", "") not in _GENERIC_SPEC_TOKENS
        ):
            return ean_clean, sku_clean, sku_token

    # 3. Codigo de modelo en el titulo comercial (ej. GHR48, HYM25, HV-12KG4, BTH024, F3968)
    for m in _MODEL_TOKEN_RE.finditer(title_up):
        tok = m.group(1).strip("-")
        compact = tok.replace("-", "")
        if compact in _GENERIC_SPEC_TOKENS:
            continue
        if re.match(r"^\d+(?:ML|CM|MM|KG|GR|GB|TB|MB|MAH|PSI|HP|LTS?)$", compact):
            continue
        return ean_clean, sku_clean, tok

    return ean_clean, sku_clean, ""


def build_exact_match_identity(brand: str, model: str, ean: str, title: str) -> str:
    """Construye llave de identidad estricta para agrupar ofertas del MISMO producto entre tiendas.
    Solo agrupa si coincide EAN/UPC verificado, set LEGO exacto, o Marca + Modelo alfanumerico.
    """
    if ean and len(ean) >= 12:
        return f"ean:{ean}"
    b_clean = re.sub(r"[^a-z0-9]+", "", strip_accents(brand).lower())
    t_low = strip_accents(title).lower()
    if not b_clean or b_clean in {"generico", "generic", "sinmarca", "varios"}:
        for known in (
            "lego", "mattel", "hot wheels", "barbie", "fisher price", "hasbro", "nerf",
            "playmobil", "bandai", "funko", "ravensburger", "spin master", "koblenz",
            "karcher", "daewoo", "taurus", "keychron", "select sound", "redlemon",
            "binden", "stf", "motorola", "logitech", "xiaomi", "samsung", "jbl", "skullcandy",
        ):
            if known in t_low:
                b_clean = known.replace(" ", "")
                break
    if "hotwheels" in b_clean or "barbie" in b_clean or "fisherprice" in b_clean:
        b_canon = "mattel"
    else:
        b_canon = b_clean

    m_clean = re.sub(r"[^A-Z0-9]", "", str(model or "").upper())
    if b_canon == "lego" and re.match(r"^\d{5}$", m_clean):
        return f"lego:{m_clean}"
    is_acc = any(w in t_low for w in ("funda ", "case ", "mica ", "correa de repuesto", "cable de repuesto", "filtro de repuesto"))
    if not is_acc and b_canon and len(m_clean) >= 4 and any(c.isalpha() for c in m_clean) and any(c.isdigit() for c in m_clean):
        return f"model:{b_canon}:{m_clean}"
    return ""


def compute_shipping_estimate(price: float, store_cfg: Dict[str, Any]) -> Tuple[Optional[float], str, float]:
    """Calcula envio estimado cuando la politica de la tienda esta verificada."""
    free_min = store_cfg.get("free_shipping_min_mxn")
    std_ship = store_cfg.get("standard_shipping_mxn")
    if free_min is not None:
        if price >= float(free_min):
            return 0.0, f"Envío gratis (supera ${int(free_min)} MXN)", round(price, 2)
        if std_ship is not None:
            sc = float(std_ship)
            return sc, f"Envío estándar ${int(sc)} MXN (gratis desde ${int(free_min)})", round(price + sc, 2)
    return None, "Envío calculado según CP en tienda", round(price, 2)


def extract_description_and_features(
    body_html: Any,
    tags_raw: Any = None,
    product_type: str = "",
) -> Tuple[str, List[str], bool]:
    raw_str = str(body_html or "").strip()
    features: List[str] = []

    if raw_str:
        for m in _LI_TAG_RE.finditer(raw_str):
            txt = clean_text(m.group(1), 75).strip(" •-–—:.;")
            if 10 <= len(txt) <= 75 and txt not in features:
                features.append(txt)
            if len(features) >= 3:
                break

        spaced = _BLOCK_BREAK_RE.sub(". ", raw_str)
        desc = clean_text(spaced, 175).strip(" .")
        while ".. " in desc:
            desc = desc.replace(".. ", ". ")
    else:
        desc = ""

    if len(features) < 3 and desc:
        for seg in re.split(r"[.;•|]+", desc):
            cand = seg.strip(" -–—:,")
            if 14 <= len(cand) <= 72 and cand not in features:
                features.append(cand)
            if len(features) >= 3:
                break

    tag_list: List[str] = []
    if isinstance(tags_raw, list):
        tag_list = [clean_text(t, 36) for t in tags_raw if clean_text(t, 36)]
    elif isinstance(tags_raw, str) and tags_raw.strip():
        tag_list = [clean_text(t, 36) for t in tags_raw.split(",") if clean_text(t, 36)]

    for tg in tag_list:
        low = tg.lower()
        if len(features) >= 3:
            break
        if (
            3 <= len(tg) <= 34
            and not any(ch.isdigit() for ch in tg[:2])
            and not low.startswith(("meta", "filtro", "col_", "cat_", "sku", "id_", "vendor", "promo", "all"))
            and tg not in features
        ):
            features.append(tg)

    if not features and product_type:
        features.append(f"Tipo: {clean_text(product_type, 50)}")

    has_verified_desc = len(desc) >= 18
    if not has_verified_desc:
        desc = "Ficha comercial verificada en catálogo público oficial del comercio."

    return desc, features[:3], has_verified_desc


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


def build_dedup_signature(brand: str, title: str) -> str:
    norm = strip_accents(title).lower()
    norm = re.sub(r"\([^)]*\)", " ", norm)
    for _ in range(2):
        norm = _COLOR_SIZE_TAIL_RE.sub("", norm).strip()
    norm = re.sub(r"\b[a-z]{1,4}-?\d{2,5}[a-z]{1,3}\b", lambda m: m.group(0)[:-1], norm)
    norm = re.sub(r"[^a-z0-9]+", " ", norm).strip()
    b_norm = re.sub(r"[^a-z0-9]+", "", strip_accents(brand).lower())
    return f"{b_norm}:{norm[:90]}"


def is_virtual_or_service_item(title: str, raw_cat: str = "") -> bool:
    blob = strip_accents(f"{title} {raw_cat}").lower()
    return bool(_NON_PRODUCT_RE.search(blob))


def extract_age_profile(text_blob: str, default_age: str = "6-8") -> Tuple[str, str, bool]:
    """Extrae el rango de edad recomendado (0-2, 3-5, 6-8, 9-12, 13+) verificando texto real."""
    low = strip_accents(text_blob).lower()
    if any(w in low for w in ("bebe", "bebes", "maternal", "mordedera", "sonaja", "0-2", "6 meses", "12 meses", "18 meses", "24 meses", "preescolar 1")):
        return "0-2", "0–2 años", True

    m = _AGE_EXPLICIT_RE.search(low) or _AGE_PLUS_RE.search(low)
    if m:
        yr = int(m.group(1))
        if yr <= 2:
            return "0-2", f"0–2 años (Edad {yr}+)", True
        if yr <= 5:
            return "3-5", f"3–5 años (Edad {yr}+)", True
        if yr <= 8:
            return "6-8", f"6–8 años (Edad {yr}+)", True
        if yr <= 12:
            return "9-12", f"9–12 años (Edad {yr}+)", True
        return "13+", f"13+ años (Edad {yr}+)", True

    if any(w in low for w in ("fisher-price", "fisher price", "preescolar", "little people", "play-doh", "play doh")):
        return "3-5", "3–5 años (orientativo)", False
    if any(w in low for w in ("collectors", "coleccionista", "adultos", "estrategia avanzada")):
        return "13+", "13+ años (orientativo)", False

    labels = {
        "0-2": "0–2 años (orientativo)",
        "3-5": "3–5 años (orientativo)",
        "6-8": "6–8 años (orientativo)",
        "9-12": "9–12 años (orientativo)",
        "13+": "13+ años (orientativo)",
    }
    return default_age, labels.get(default_age, "6–8 años (orientativo)"), False


def classify_reyes_magos(
    title: str,
    brand: str,
    raw_category: str,
    tags_text: str,
    store_slug: str,
) -> Optional[Dict[str, Any]]:
    """Clasifica juguetes y regalos infantiles/familiares en las 14 categorias de Reyes Magos
    sin duplicar el catalogo y excluyendo articulos estrictamente domesticos/adultos.
    """
    blob = strip_accents(f"{title} {brand} {raw_category} {tags_text}").lower()
    is_toy_store = store_slug in {
        "juguetron-mexico", "lego-juguetron-mexico", "juguetibici-mexico",
        "mattel-mexico", "logon-mexico", "jassan-juguetes-mexico",
        "gubetes-juguetes-mexico", "yellow-rabbit-mexico",
        "taidongo-juguetes-mexico", "toyrush-mexico", "toctoctoys-mexico",
    }

    # Excluir articulos claramente no-regalo infantil/juguete
    if any(
        bad in blob
        for bad in (
            "alimento seco", "croqueta", "antipulgas", "shampoo para perro", "arenero",
            "sarten", "cafetera", "colchon", "escritorio", "silla de oficina",
            "aspiradora", "compresor", "hidrolavadora", "calentador", "parrilla de gas",
            "cartera", "tarjetero", "zapatilla", "mocasin", "bota alta",
        )
    ):
        return None

    toy_cat: Optional[str] = None
    def_age = "6-8"

    if any(w in blob for w in ("lego", "mega bloks", "mattel brick", "bloques de construccion", "bloques para armar", "set de construccion", "playmobil", "picasso tiles")):
        toy_cat, def_age = "LEGO y bloques", "6-8"
    elif any(w in blob for w in ("hot wheels", "matchbox", "carrito", "autopista", "pista de carreras", "monster trucks", "mario kart", "vehiculo de juguete", "vehiculos y pistas", "radiocontrol", "auto a escala", "bburago")):
        toy_cat, def_age = "Carritos", "3-5"
    elif any(w in blob for w in ("barbie", "muneca", "munecas", "polly pocket", "monster high", "disney princesa", "casa de munecas", "famosa", "nancy", "baby alive")):
        toy_cat, def_age = "Muñecas", "3-5"
    elif any(w in blob for w in ("peluche", "peluches", "squishmallow", "oso de peluche", "felpa")):
        toy_cat, def_age = "Peluches", "3-5"
    elif any(w in blob for w in ("figura de accion", "figuras de accion", "marvel", "avengers", "spiderman", "spider-man", "batman", "star wars", "jurassic world", "transformers", "bandai", "funko", "masters of the universe", "wwe", "pokemon figura")):
        toy_cat, def_age = "Figuras de acción", "6-8"
    elif any(w in blob for w in ("rompecabezas", "puzzle", "ravensburger")):
        toy_cat, def_age = "Rompecabezas", "9-12"
    elif any(w in blob for w in ("juego de mesa", "juegos de mesa", "monopoly", "uno juego", "pictionary", "dobble", "catan", "carcassonne", "dixit", "ajedrez", "jenga", "turista", "tablero")):
        toy_cat, def_age = "Juegos de mesa", "9-12"
    elif any(w in blob for w in ("libro infantil", "mini libros", "cuento", "cuentos para ninos", "lectoescritura", "mi primera biblioteca", "mi libro magico", "fabulas")):
        toy_cat, def_age = "Libros infantiles", "3-5"
    elif any(w in blob for w in ("bateria musical", "guitarra", "ukelele", "teclado musical", "xilofono", "instrumento musical", "guitalia", "karaoke infantil")):
        toy_cat, def_age = "Instrumentos musicales", "6-8"
    elif any(w in blob for w in ("play-doh", "plastilina", "acuarela", "kit de arte", "manualidades", "colorear", "mi alegria", "fabrica de", "pintura para ninos", "prismacolor")):
        toy_cat, def_age = "Manualidades", "6-8"
    elif any(w in blob for w in ("dron ", "consola portatil", "consola retro", "audifonos para ninos", "camara infantil", "robot programable", "juguete electronico", "tableta de dibujo")):
        toy_cat, def_age = "Juguetes tecnológicos", "9-12"
    elif any(w in blob for w in ("interactivo", "con luces y sonidos", "rie y aprende", "linkimals", "mascota interactiva", "furby", "tamagotchi")):
        toy_cat, def_age = "Juguetes interactivos", "3-5"
    elif any(w in blob for w in ("bicicleta", "scooter", "patin del diablo", "triciclo", "balon ", "porteria", "lanzador", "nerf", "canasta", "dardos", "juego deportivo", "patines")):
        toy_cat, def_age = "Juegos deportivos", "6-8"
    elif any(w in blob for w in ("didactico", "educativo", "montessori", "psicomotricidad", "apilable", "sonaja", "fisher-price", "fisher price", "preescolar")):
        toy_cat, def_age = "Juguetes educativos", "0-2"
    elif is_toy_store and any(w in blob for w in ("juguete", "juego", "coleccion", "set ", "infantil", "ninos")):
        toy_cat, def_age = "Juguetes educativos", "6-8"

    if not toy_cat:
        return None

    age_code, age_lbl, age_ver = extract_age_profile(f"{title} {tags_text} {raw_category}", def_age)
    return {
        "cat": toy_cat,
        "age": age_code,
        "age_label": age_lbl,
        "age_verified": age_ver,
    }


def classify_commercial_profile(
    title: str,
    raw_category: str = "",
    tags_text: str = "",
    default_category: str = "Hogar",
    reyes_info: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Clasifica cada articulo en una de las 12 categorias generales solicitadas."""
    blob = strip_accents(f"{title} {raw_category} {tags_text}").lower()

    def has_any(*words: str) -> bool:
        return any(w in blob for w in words)

    if reyes_info:
        rc = reyes_info["cat"]
        if rc == "Juguetes tecnológicos":
            return {
                "category": "Tecnología accesible",
                "subcategory": rc,
                "audience": f"Regalo Reyes Magos ({reyes_info['age_label']}) y entretenimiento tecnológico familiar.",
                "needs": ["reyes-magos", "audio-gadgets", "regalo"],
            }
        return {
            "category": "Entretenimiento",
            "subcategory": rc,
            "audience": f"Especial Reyes Magos ({reyes_info['age_label']}): convivencia, juego y creatividad.",
            "needs": ["reyes-magos", "familia-hobbies", "regalo"],
        }

    # 4. Automovil
    if has_any(
        "automovil", "automotriz", "cajuela", "parabrisas", "dash cam", "dashcam",
        "retrovisor", "llanta", "neumatico", "inflador", "arrancador", "car audio",
        "autoestereo", "para auto", "para coche", "para carro", "hidrolavadora",
    ):
        sub = "Compresores y emergencia" if has_any("compresor", "inflador", "arrancador") else "Accesorios y limpieza auto"
        return {
            "category": "Automóvil",
            "subcategory": sub,
            "audience": "Conductores de 40-50 años: seguridad en carretera, limpieza y orden en cajuela.",
            "needs": ["auto-seguridad", "emergencia-auto"],
        }

    # 11. Mascotas
    if has_any("perro", "perros", "gato", "gatos", "mascota", "mascotas", "rascador", "arenero", "croqueta", "fancy pets", "nupec", "collar antipulgas"):
        return {
            "category": "Mascotas",
            "subcategory": "Accesorios y cuidado de mascotas",
            "audience": "Hogares con perros o gatos: descanso, paseo e higiene práctica.",
            "needs": ["mascotas", "hogar-practico"],
        }

    # 7. Jardineria
    if has_any("jardin", "jardineria", "maceta", "manguera", "poda", "invernadero", "carpa plegable", "alberca", "asador", "terraza", "exterior", "rompeviento", "camastro"):
        return {
            "category": "Jardinería",
            "subcategory": "Jardín, terraza y exteriores",
            "audience": "Personas de 40-50 años: mantenimiento de jardín, patio y reuniones familiares.",
            "needs": ["jardin-exterior", "orden-hogar"],
        }

    # 8. Herramientas
    if has_any("herramienta", "desarmador", "taladro", "llave de impacto", "multimetro", "escalera", "compresor", "linterna", "reflector", "soldador", "flexometro", "amarre", "trinquete"):
        return {
            "category": "Herramientas",
            "subcategory": "Herramientas domésticas y taller",
            "audience": "Mantenimiento práctico en casa y reparaciones cotidianas (40-50 años).",
            "needs": ["herramientas", "reparacion-casa"],
        }

    # 3. Cocina
    if has_any("cafetera", "molino de cafe", "espumador", "hervidor", "sarten", "olla", "cocina", "alacena", "especiero", "cerealero", "hermetico", "refrigerador", "licuadora", "freidora", "bascula gramera", "bascula de cocina", "jarra filtradora", "termo", "utensilio"):
        return {
            "category": "Cocina",
            "subcategory": "Electrodomésticos y organización de cocina",
            "audience": "Cocina práctica y saludable en casa (40-50 años): orden en alacena y preparación rápida.",
            "needs": ["orden-hogar", "cocina-practica"],
        }

    # 5. Cuidado personal
    if has_any("rasuradora", "recortadora", "secadora de cabello", "alaciadora", "cepillo facial", "cuidado personal", "cuidado de la piel", "maquillaje", "cosmetiquera", "higiene", "bascula corporal", "bascula digital bano"):
        return {
            "category": "Cuidado personal",
            "subcategory": "Higiene y cuidado diario",
            "audience": "Rutina diaria práctica y presentación personal para adultos de 40-50 años.",
            "needs": ["descanso-bienestar", "cuidado-personal"],
        }

    # 6. Bienestar y comodidad
    if has_any("masajeador", "masaje", "almohada", "cervical", "ortopedic", "antifaz", "descanso", "sabanas", "bamboo", "colcha", "edredon", "difusor", "aromaterapia", "relajacion", "estirador", "compresion", "ejercicio", "yoga", "mancuerna", "liga"):
        return {
            "category": "Bienestar y comodidad",
            "subcategory": "Descanso ergonómico y relajación",
            "audience": "Adultos de 40-50 años: descanso cervical, alivio de tensión y ejercicio ligero en casa.",
            "needs": ["descanso-bienestar", "alivio-tension"],
        }

    # 12. Accesorios personales
    if has_any("cartera", "tarjetero", "billetera", "monedero", "bolsa", "bolso", "crossbody", "tote", "shoulder", "clutch", "hobo", "satchel", "lentes", "gafas", "reloj analogo", "reloj para", "alhajero", "neceser", "paraguas", "llavero", "porta pasaporte", "cinturon", "sneakers", "tenis", "calzado", "mochila casual") and not has_any("smartwatch", "reloj inteligente", "smartband"):
        return {
            "category": "Accesorios personales",
            "subcategory": "Carteras, bolsas, lentes y relojes",
            "audience": "Estilo funcional y durable para uso diario, oficina y viajes (40-50 años).",
            "needs": ["moda-uso-diario", "regalo"],
        }

    # 9. Oficina
    if has_any("escritorio", "silla de oficina", "silla ergonomica", "librero", "soporte laptop", "base para laptop", "lampara de escritorio", "organizador de escritorio", "mochila", "backpack", "portafolio", "papeleria", "calculadora", "agenda", "libreta", "diccionario"):
        return {
            "category": "Oficina",
            "subcategory": "Ergonomía, mochilas y escritorio",
            "audience": "Trabajo cómodo y lectura en casa u oficina (40-50 años).",
            "needs": ["oficina-ergonomia", "trabajo-casa"],
        }

    # 10. Entretenimiento
    if has_any("barra de sonido", "soporte tv", "proyector", "streaming", "libro", "lectura", "sopa de letras", "camping", "campismo", "bicicleta", "padel"):
        return {
            "category": "Entretenimiento",
            "subcategory": "TV, lectura y tiempo libre",
            "audience": "Disfrute en sala, lectura y actividades recreativas de fin de semana.",
            "needs": ["familia-hobbies", "entretenimiento-casa"],
        }

    # 1. Tecnologia accesible
    if has_any("audifono", "earbuds", "tws", "headset", "diadema", "bocina", "speaker", "bafle", "smartwatch", "reloj inteligente", "smartband", "cargador", "power bank", "bateria portatil", "cable usb", "tipo c", "usb-c", "magsafe", "soporte celular", "teclado", "keychron", "mouse", "raton", "foco inteligente", "cerradura", "wifi", "bluetooth", "microfono", "webcam"):
        return {
            "category": "Tecnología accesible",
            "subcategory": "Audio, wearables, carga y periféricos",
            "audience": "Tecnología útil y fácil de usar para llamadas, música y hogar conectado (40-50 años).",
            "needs": ["audio-gadgets", "conectividad-diaria"],
        }

    # 2. Hogar
    cat_out = default_category if default_category in OFFICIAL_CATEGORIES else "Hogar"
    return {
        "category": cat_out,
        "subcategory": "Organización, iluminación y limpieza del hogar",
        "audience": "Comodidad doméstica, iluminación eficiente y orden práctico en casa (40-50 años).",
        "needs": ["orden-hogar", "hogar-practico"],
    }


@dataclass
class RawVariant:
    variant_id: str
    title: str
    price: str
    available: bool
    sku: str = ""
    barcode: str = ""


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
    image_url: str = ""
    description: str = ""
    features: List[str] = field(default_factory=list)
    tags_text: str = ""
    description_verified: bool = False
    sku: str = ""
    ean: str = ""
    model: str = ""
    seller: str = ""
    gallery: List[str] = field(default_factory=list)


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
    host_key = f"{p.scheme}://{p.netloc}"

    with _ROBOTS_LOCK:
        cached_rp = _ROBOTS_CACHE.get(host_key)

    if cached_rp is None:
        robots_url = f"{host_key}/robots.txt"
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

        with _ROBOTS_LOCK:
            _ROBOTS_CACHE[host_key] = rp
        cached_rp = rp

    if not cached_rp.can_fetch(user_agent, p.path or "/"):
        raise RobotsDisallowedError(
            f"robots.txt en {p.netloc} prohibe '{p.path}'. Usa API oficial o feed autorizado."
        )


def http_get_conditional(
    url: str,
    *,
    user_agent: str,
    etag: Optional[str] = None,
    last_modified: Optional[str] = None,
    extra_headers: Optional[Dict[str, str]] = None,
    timeout: float = 16.0,
    max_bytes: int = 30_000_000,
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
    if extra_headers:
        headers.update(extra_headers)

    req = urllib.request.Request(url, headers=headers)
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read(max_bytes)
            ms = int((time.perf_counter() - t0) * 1000)
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            return resp.status, body, hdrs, ms
    except urllib.error.HTTPError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        if exc.code == 304:
            return 304, b"", {}, ms
        if exc.code in (401, 403, 429):
            raise SourceRestrictedError(
                f"HTTP {exc.code} en {urlparse(url).netloc} (acceso restringido; aplicando backoff)."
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

        raw_ptype = clean_text(p.get("product_type") or "", 90)
        if is_virtual_or_service_item(title, raw_ptype):
            continue

        variants: List[RawVariant] = []
        all_prices: List[Decimal] = []
        avail_tuples: List[Tuple[Decimal, Optional[Decimal], str, str]] = []
        all_cmp_prices: List[Decimal] = []
        first_sku = ""
        first_barcode = ""

        for v in p.get("variants", []) or []:
            if not isinstance(v, dict):
                continue
            try:
                vp = parse_decimal_price(v.get("price"))
            except ValueError:
                continue
            v_avail = bool(v.get("available", False))
            v_sku = clean_text(v.get("sku") or "", 60)
            v_bar = clean_text(v.get("barcode") or "", 32)
            if v_sku and not first_sku:
                first_sku = v_sku
            if v_bar and not first_barcode:
                first_barcode = v_bar
            all_prices.append(vp)
            v_cmp: Optional[Decimal] = None
            if v.get("compare_at_price"):
                try:
                    cp = parse_decimal_price(v["compare_at_price"])
                    if cp > vp:
                        v_cmp = cp
                        all_cmp_prices.append(cp)
                except ValueError:
                    pass
            if v_avail:
                avail_tuples.append((vp, v_cmp, v_sku, v_bar))
            variants.append(
                RawVariant(
                    variant_id=str(v.get("id") or ""),
                    title=clean_text(v.get("title") or "Default", 80),
                    price=str(vp),
                    available=v_avail,
                    sku=v_sku,
                    barcode=v_bar,
                )
            )

        if not all_prices:
            continue

        if avail_tuples:
            avail_tuples.sort(key=lambda t: (t[0], -(t[1] or Decimal("0"))))
            best_price, paired_cmp, best_sku, best_bar = avail_tuples[0]
            best_cmp = paired_cmp
            if best_cmp is None:
                valid_cmps = [t[1] for t in avail_tuples if t[1] and t[1] > best_price]
                best_cmp = max(valid_cmps) if valid_cmps else None
            chosen_sku = best_sku or first_sku
            chosen_bar = best_bar or first_barcode
        else:
            best_price = min(all_prices)
            valid_cmps = [cp for cp in all_cmp_prices if cp > best_price]
            best_cmp = max(valid_cmps) if valid_cmps else None
            chosen_sku = first_sku
            chosen_bar = first_barcode

        is_avail = any(v.available for v in variants)
        avail_count = sum(1 for v in variants if v.available)
        avail_str = (
            "out_of_stock"
            if not is_avail
            else ("limited" if len(variants) > 2 and avail_count == 1 else "in_stock")
        )
        prod_url = urljoin(base_url.rstrip("/") + "/", f"products/{handle}") if handle else base_url

        img_src = ""
        gallery_hd: List[str] = []
        imgs = p.get("images")
        if isinstance(imgs, list) and imgs:
            for im_obj in imgs[:3]:
                if isinstance(im_obj, dict) and im_obj.get("src"):
                    if not img_src:
                        img_src = normalize_image_url(im_obj.get("src"), base_url, 360)
                    hd_u = normalize_image_url(im_obj.get("src"), base_url, 720)
                    if hd_u and hd_u not in gallery_hd:
                        gallery_hd.append(hd_u)
        elif isinstance(p.get("image"), dict):
            img_src = normalize_image_url(p["image"].get("src"), base_url, 360)
            hd_u = normalize_image_url(p["image"].get("src"), base_url, 720)
            if hd_u:
                gallery_hd.append(hd_u)

        tags_raw = p.get("tags")
        tags_txt = " ".join(str(t) for t in tags_raw) if isinstance(tags_raw, list) else str(tags_raw or "")
        desc, feats, desc_ok = extract_description_and_features(p.get("body_html"), tags_raw, raw_ptype)
        vendor_clean = clean_text(p.get("vendor") or "", 90)
        ean_c, sku_c, model_c = extract_product_identifiers(title, vendor_clean, chosen_sku, chosen_bar)

        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=best_price,
                currency=str(p.get("currency") or currency_fallback).upper(),
                product_url=prod_url,
                brand=vendor_clean,
                category=raw_ptype.lower() or "general",
                compare_at_price=best_cmp,
                availability=avail_str,
                variants=variants,
                image_url=img_src,
                description=desc,
                features=feats,
                tags_text=clean_text(tags_txt, 220),
                description_verified=desc_ok,
                sku=sku_c,
                ean=ean_c,
                model=model_c,
                seller=vendor_clean,
                gallery=gallery_hd[:2],
            )
        )
    return items


def parse_vtex_public(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    """Parser nativo para VTEX Storefront Catalog API (/api/catalog_system/pub/products/search)."""
    data = json.loads(body.decode("utf-8", errors="replace"))
    if not isinstance(data, list):
        raise ValueError("Respuesta VTEX no es una lista JSON de productos.")
    items: List[RawItem] = []

    for p in data:
        if not isinstance(p, dict):
            continue
        pid = str(p.get("productId") or "").strip()
        title = clean_text(p.get("productName") or p.get("productTitle") or "")
        if not pid or not title:
            continue

        cats = p.get("categories") or []
        raw_cat = clean_text(" ".join(str(c) for c in cats[:2]), 110)
        if is_virtual_or_service_item(title, raw_cat):
            continue

        brand = clean_text(p.get("brand") or "", 90)
        prod_ref = clean_text(p.get("productReference") or p.get("productReferenceCode") or "", 60)
        link_text = str(p.get("linkText") or "").strip()
        raw_link = str(p.get("link") or "").strip()
        if link_text:
            prod_url = urljoin(base_url.rstrip("/") + "/", f"{link_text}/p")
        elif raw_link.startswith(HTTPS_PREFIX) or raw_link.startswith(HTTP_PREFIX):
            prod_url = raw_link
        else:
            prod_url = base_url

        variants: List[RawVariant] = []
        avail_offers: List[Tuple[Decimal, Optional[Decimal], str, str, str, str]] = []
        all_prices: List[Decimal] = []
        first_img = ""
        vtex_gallery: List[str] = []

        for sku_item in p.get("items") or []:
            if not isinstance(sku_item, dict):
                continue
            item_id = str(sku_item.get("itemId") or "")
            v_title = clean_text(sku_item.get("nameComplete") or sku_item.get("name") or title, 80)
            v_ean = clean_text(sku_item.get("ean") or "", 32)
            v_ref = prod_ref
            for ref_obj in sku_item.get("referenceId") or []:
                if isinstance(ref_obj, dict) and ref_obj.get("Value"):
                    v_ref = clean_text(ref_obj["Value"], 60)
                    break

            imgs = sku_item.get("images") or []
            if isinstance(imgs, list) and imgs:
                if not first_img and isinstance(imgs[0], dict):
                    first_img = normalize_image_url(imgs[0].get("imageUrl"), base_url, 360)
                for im_v in imgs[:2]:
                    if isinstance(im_v, dict) and im_v.get("imageUrl"):
                        hd_v = normalize_image_url(im_v.get("imageUrl"), base_url, 720)
                        if hd_v and hd_v not in vtex_gallery:
                            vtex_gallery.append(hd_v)

            for s_obj in sku_item.get("sellers") or []:
                if not isinstance(s_obj, dict):
                    continue
                offer = s_obj.get("commertialOffer") or {}
                if not isinstance(offer, dict):
                    continue
                try:
                    vp = parse_decimal_price(offer.get("Price"))
                except ValueError:
                    continue
                qty = int(offer.get("AvailableQuantity") or 0)
                is_av = bool(offer.get("IsAvailable", qty > 0)) and qty > 0
                v_cmp: Optional[Decimal] = None
                if offer.get("ListPrice"):
                    try:
                        lp = parse_decimal_price(offer["ListPrice"])
                        if lp > vp:
                            v_cmp = lp
                    except ValueError:
                        pass
                seller_name = clean_text(s_obj.get("sellerName") or brand, 70)
                all_prices.append(vp)
                variants.append(
                    RawVariant(
                        variant_id=item_id,
                        title=v_title,
                        price=str(vp),
                        available=is_av,
                        sku=v_ref,
                        barcode=v_ean,
                    )
                )
                if is_av:
                    avail_offers.append((vp, v_cmp, v_ref, v_ean, seller_name, first_img))

        if not all_prices:
            continue

        if avail_offers:
            avail_offers.sort(key=lambda t: (t[0], -(t[1] or Decimal("0"))))
            best_p, best_c, chosen_sku, chosen_ean, chosen_seller, chosen_img = avail_offers[0]
            avail_str = "in_stock"
            if chosen_img:
                first_img = chosen_img
        else:
            best_p = min(all_prices)
            best_c = None
            chosen_sku = prod_ref
            chosen_ean = ""
            chosen_seller = brand
            avail_str = "out_of_stock"

        desc, feats, desc_ok = extract_description_and_features(p.get("description") or "", cats, raw_cat)
        ean_c, sku_c, model_c = extract_product_identifiers(title, brand, chosen_sku, chosen_ean)

        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=best_p,
                currency=currency_fallback.upper(),
                product_url=prod_url,
                brand=brand,
                category=raw_cat.lower() or "general",
                compare_at_price=best_c,
                availability=avail_str,
                variants=variants[:6],
                image_url=first_img,
                description=desc,
                features=feats,
                tags_text=raw_cat,
                description_verified=desc_ok,
                sku=sku_c,
                ean=ean_c,
                model=model_c,
                seller=chosen_seller,
                gallery=vtex_gallery[:2],
            )
        )
    return items


def parse_mercadolibre_api(body: bytes, base_url: str, currency_fallback: str) -> List[RawItem]:
    """Parser oficial de Mercado Libre REST API (/sites/MLM/search)."""
    data = json.loads(body.decode("utf-8", errors="replace"))
    results = data.get("results", []) if isinstance(data, dict) else []
    items: List[RawItem] = []
    for r in results:
        if not isinstance(r, dict):
            continue
        pid = str(r.get("id") or "").strip()
        title = clean_text(r.get("title") or "")
        if not pid or not title or r.get("price") is None:
            continue
        brand = ""
        model = ""
        ean = ""
        for attr in r.get("attributes") or []:
            if not isinstance(attr, dict):
                continue
            aid = str(attr.get("id") or "").upper()
            aval = clean_text(attr.get("value_name") or "", 60)
            if aid == "BRAND" and aval:
                brand = aval
            elif aid in {"MODEL", "ALPHANUMERIC_MODEL"} and aval:
                model = aval
            elif aid in {"GTIN", "EAN", "UPC"} and aval:
                ean = normalize_ean(aval)

        thumb = str(r.get("thumbnail") or "").replace("http://", "https://").replace("-I.jpg", "-O.jpg")
        orig_p = r.get("original_price")
        shipping = r.get("shipping") or {}
        free_ship = bool(shipping.get("free_shipping"))
        feats = ["Envío gratis Mercado Libre"] if free_ship else []
        seller_nick = clean_text((r.get("seller") or {}).get("nickname") or "Mercado Libre", 60)
        ean_c, sku_c, model_c = extract_product_identifiers(title, brand, model, ean)

        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=r["price"],
                currency=str(r.get("currency_id") or currency_fallback).upper(),
                product_url=str(r.get("permalink") or base_url),
                brand=brand or "Mercado Libre",
                category=str(r.get("category_id") or "general").lower(),
                compare_at_price=orig_p,
                availability="in_stock" if int(r.get("available_quantity") or 1) > 0 else "out_of_stock",
                image_url=normalize_image_url(thumb, base_url, width=360),
                description=f"Publicación verificada en Mercado Libre México ({pid}).",
                features=feats,
                description_verified=True,
                sku=sku_c,
                ean=ean_c,
                model=model_c,
                seller=seller_nick,
                gallery=[normalize_image_url(thumb, base_url, width=720)] if thumb else [],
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
        img_u = normalize_image_url(e.get("image") or e.get("image_url") or "", base_url)
        desc, feats, desc_ok = extract_description_and_features(
            e.get("description") or "", e.get("tags"), str(e.get("category") or "")
        )
        brand = clean_text(e.get("brand") or "", 90)
        ean_c, sku_c, model_c = extract_product_identifiers(
            name, brand, str(e.get("sku") or e.get("model") or ""), str(e.get("ean") or e.get("upc") or "")
        )
        items.append(
            RawItem(
                external_id=pid,
                name=name,
                price=e.get("price", e.get("current_price")),
                currency=str(e.get("currency") or currency_fallback).upper(),
                product_url=urljoin(base_url, raw_u) if raw_u else base_url,
                brand=brand,
                category=clean_text(e.get("category") or "general", 90).lower() or "general",
                compare_at_price=e.get("compare_at_price"),
                availability=str(e.get("availability") or "in_stock").lower(),
                coupon_code=clean_text(e.get("coupon_code") or "", 50) or None,
                image_url=img_u,
                description=desc,
                features=feats,
                description_verified=desc_ok,
                sku=sku_c,
                ean=ean_c,
                model=model_c,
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
        img_u = normalize_image_url(node.findtext(f"{g_ns}image_link") or "", base_url)
        gtin = normalize_ean(node.findtext(f"{g_ns}gtin") or "")
        mpn = clean_text(node.findtext(f"{g_ns}mpn") or "", 48)
        brand = clean_text(node.findtext(f"{g_ns}brand") or "", 80)
        ean_c, sku_c, model_c = extract_product_identifiers(title, brand, mpn, gtin)
        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=m.group(1),
                currency=(m.group(2) or currency_fallback).upper(),
                product_url=full_url,
                brand=brand,
                category=clean_text(node.findtext("category") or "general", 80).lower() or "general",
                availability="in_stock",
                image_url=img_u,
                sku=sku_c,
                ean=ean_c,
                model=model_c,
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
            raw_img = cand.get("image")
            img_val = raw_img[0] if isinstance(raw_img, list) and raw_img else raw_img
            items.append(
                RawItem(
                    external_id=pid,
                    name=name,
                    price=offer["price"],
                    currency=str(offer.get("priceCurrency") or currency_fallback).upper(),
                    product_url=u,
                    availability=avail,
                    image_url=normalize_image_url(img_val, base_url),
                    sku=clean_text(cand.get("sku") or "", 48),
                    ean=normalize_ean(cand.get("gtin13") or cand.get("gtin") or ""),
                    model=clean_text(cand.get("mpn") or "", 48),
                )
            )
    return items


PARSERS = {
    "shopify_public": parse_shopify_public,
    "vtex_public": parse_vtex_public,
    "mercadolibre_api": parse_mercadolibre_api,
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
    elif vendor_disc >= Decimal("10"):
        vendor_claim_only = True
        disc_pts = min(24, int(round(float(vendor_disc) * 0.45)))
        explanations.append(f"+{disc_pts} pts: Oferta activa en tienda oficial (-{vendor_disc}% vs precio regular).")
    elif vendor_disc > Decimal("0"):
        vendor_claim_only = True
        disc_pts = max(2, int(round(float(vendor_disc) * 0.4)))
        explanations.append(f"+{disc_pts} pts: Descuento comercial publicado de -{vendor_disc}%.")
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
    elif Decimal("100") <= current_price <= Decimal("1500"):
        rel_user += 4
        explanations.append("+8 pts relevancia: Dentro del presupuesto preferente ($100-$1,500 MXN).")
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


def build_offer_entry(prod: Dict[str, Any], match_type: str = "PRIMARY") -> Dict[str, Any]:
    return {
        "store_slug": prod["store_slug"],
        "store_name": prod["store_name"],
        "seller": prod.get("seller") or prod["store_name"],
        "price": round(float(prod["current_price"]), 2),
        "regular_price": prod.get("listed_compare_at_price"),
        "shipping_cost": prod.get("shipping_cost"),
        "shipping_note": prod.get("shipping_note", "Envío según CP en tienda"),
        "total_price": round(float(prod.get("total_price", prod["current_price"])), 2),
        "availability": prod.get("availability", "in_stock"),
        "checked_at": prod.get("last_checked_at"),
        "product_url": prod.get("product_url"),
        "sku": prod.get("sku") or "",
        "ean": prod.get("ean") or "",
        "model": prod.get("model") or "",
        "match_type": match_type,
    }


def compute_multistore_metrics(offers: List[Dict[str, Any]]) -> Dict[str, Any]:
    sorted_by_price = sorted(offers, key=lambda o: (float(o["price"]), float(o["total_price"])))
    sorted_by_total = sorted(offers, key=lambda o: (float(o["total_price"]), float(o["price"])))
    low_o = sorted_by_price[0]
    high_o = sorted_by_price[-1]
    best_final_o = sorted_by_total[0]

    low_p = float(low_o["price"])
    high_p = float(high_o["price"])
    abs_diff = round(max(0.0, high_p - low_p), 2)
    pct_diff = round(((high_p - low_p) / high_p) * 100.0, 1) if high_p > low_p and high_p > 0 else 0.0

    return {
        "stores_count": len(offers),
        "lowest_price": round(low_p, 2),
        "highest_price": round(high_p, 2),
        "abs_diff": abs_diff,
        "pct_diff": pct_diff,
        "potential_savings": abs_diff,
        "best_offer_store": low_o["store_name"],
        "best_offer_url": low_o["product_url"],
        "best_final_price": round(float(best_final_o["total_price"]), 2),
        "best_final_store": best_final_o["store_name"],
        "verified_best_price": bool(len(offers) >= 2 and abs_diff > 0),
    }


def curate_and_enrich_catalog(
    candidates: List[Dict[str, Any]],
    catalog_cfg: Dict[str, Any],
    pinned_ids: Set[str],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """1) Deduplica clones de color/talla dentro de cada tienda.
    2) Agrupa ofertas equivalentes verificadas entre DISTINTAS tiendas (por EAN, Set LEGO o Marca+Modelo).
    3) Selecciona hasta 1,000 productos reales cubriendo las 12 categorias generales + 14 de Reyes Magos.
    4) Calcula alternativas similares (distinto modelo/comercio) sin confundirlas con productos identicos.
    """
    max_products = int(catalog_cfg.get("max_catalog_products", 1000))
    max_per_store = int(catalog_cfg.get("max_products_per_store", 160))
    min_price = float(catalog_cfg.get("min_price_mxn", 100.0))
    min_reyes_price = float(catalog_cfg.get("min_reyes_price_mxn", 65.0))
    ideal_max = float(catalog_cfg.get("ideal_max_price_mxn", 1500.0))
    max_price = float(catalog_cfg.get("max_price_mxn", 2000.0))
    exc_max = float(catalog_cfg.get("exceptional_opportunity_max_mxn", 2600.0))
    exc_disc = float(catalog_cfg.get("exceptional_min_discount_pct", 35.0))
    min_disc = float(catalog_cfg.get("min_discount_pct", 5.0))
    target_reyes = int(catalog_cfg.get("target_reyes_quota", 260))
    req_stock = bool(catalog_cfg.get("require_in_stock", True))
    req_img = bool(catalog_cfg.get("require_image", True))

    stats = {
        "raw_scanned": len(candidates),
        "filtered_out_of_stock": 0,
        "filtered_out_of_budget": 0,
        "filtered_no_discount": 0,
        "filtered_missing_media": 0,
        "duplicates_removed": 0,
        "multistore_matched_products": 0,
    }

    # Paso 1: Filtrado basico de disponibilidad, moneda, presupuesto y medios validos
    valid_pool: List[Dict[str, Any]] = []
    for prod in candidates:
        is_pinned = str(prod.get("external_id")) in pinned_ids
        if not is_pinned:
            if prod.get("currency") != "MXN" and not prod.get("include_non_mxn", False):
                stats["filtered_out_of_budget"] += 1
                continue
            if req_stock and prod.get("availability") == "out_of_stock":
                stats["filtered_out_of_stock"] += 1
                continue
            if req_img and not prod.get("image_url"):
                stats["filtered_missing_media"] += 1
                continue
            price_f = float(prod.get("current_price") or 0)
            eff_d = float(prod.get("effective_discount_pct") or 0)
            floor_p = min_reyes_price if prod.get("reyes") else min_price
            ceil_p = exc_max if (eff_d >= exc_disc or prod.get("reyes")) else max_price
            if price_f < floor_p or price_f > ceil_p:
                stats["filtered_out_of_budget"] += 1
                continue
        valid_pool.append(prod)

    # Ordenar de mejor precio/descuento a menor para deduplicacion intra-tienda
    valid_pool.sort(
        key=lambda p: (
            str(p.get("external_id")) in pinned_ids,
            -float(p.get("current_price") or 0),
        )
    )
    valid_pool.sort(
        key=lambda p: (
            str(p.get("external_id")) in pinned_ids,
            float(p.get("effective_discount_pct") or 0),
            -float(p.get("current_price") or 0),
        ),
        reverse=True,
    )

    # Paso 2: Deduplicacion intra-tienda (elimina clones de color/talla dentro del mismo comercio)
    seen_store_urls: Set[str] = set()
    seen_store_sigs: Set[str] = set()
    intra_clean: List[Dict[str, Any]] = []
    for p in valid_pool:
        u_key = canonical_url(p.get("product_url", ""))
        intra_sig = f"{p['store_slug']}|{build_dedup_signature(p.get('brand', ''), p.get('name', ''))}"
        if (u_key and u_key in seen_store_urls) or intra_sig in seen_store_sigs:
            stats["duplicates_removed"] += 1
            continue
        if u_key:
            seen_store_urls.add(u_key)
        seen_store_sigs.add(intra_sig)
        intra_clean.append(p)

    # Paso 3: Agrupacion multitienda exacta (EAN / LEGO Set / Marca+Modelo) entre distintos comercios
    exact_clusters: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    unclustered: List[Dict[str, Any]] = []

    for p in intra_clean:
        id_key = build_exact_match_identity(
            p.get("brand", ""), p.get("model", ""), p.get("ean", ""), p.get("name", "")
        )
        if id_key:
            p["_exact_id_key"] = id_key
            exact_clusters[id_key].append(p)
        else:
            unclustered.append(p)

    merged_candidates: List[Dict[str, Any]] = []
    for id_key, group in exact_clusters.items():
        # Conservar maximo 1 oferta por tienda (la mas barata de cada comercio)
        by_store: Dict[str, Dict[str, Any]] = {}
        for item in sorted(group, key=lambda x: float(x["current_price"])):
            st_slug = item["store_slug"]
            if st_slug not in by_store:
                by_store[st_slug] = item
            else:
                stats["duplicates_removed"] += 1

        distinct_offers = list(by_store.values())
        distinct_offers.sort(key=lambda x: (float(x["current_price"]), float(x.get("total_price", x["current_price"]))))
        min_p = float(distinct_offers[0]["current_price"])

        # Guardia anti-falso-positivo: descartar accesorios cuyo precio difiera > 3.2x del producto base
        coherent_offers = [o for o in distinct_offers if float(o["current_price"]) <= min_p * 3.2]
        outlier_offers = [o for o in distinct_offers if float(o["current_price"]) > min_p * 3.2]
        for out_o in outlier_offers:
            unclustered.append(out_o)

        primary = dict(coherent_offers[0])
        m_kind = "EAN_EXACT" if id_key.startswith("ean:") else ("LEGO_SET_EXACT" if id_key.startswith("lego:") else "BRAND_MODEL_EXACT")
        offer_rows = [build_offer_entry(o, m_kind) for o in coherent_offers]
        cmp_metrics = compute_multistore_metrics(offer_rows)
        primary["offers"] = offer_rows
        primary["comparison"] = cmp_metrics
        merged_gal = []
        for co in coherent_offers:
            for g_url in (co.get("gallery") or []):
                if g_url and g_url not in merged_gal:
                    merged_gal.append(g_url)
            if not primary.get("image_url") and co.get("image_url"):
                primary["image_url"] = co["image_url"]
        if merged_gal:
            primary["gallery"] = merged_gal[:3]

        # Si entre tiendas hay ahorro real aunque la tienda mas barata no declare precio tachado, registrar ahorro real
        if len(offer_rows) >= 2 and cmp_metrics["pct_diff"] > float(primary.get("effective_discount_pct") or 0):
            primary["effective_discount_pct"] = cmp_metrics["pct_diff"]
            primary["savings_mxn"] = cmp_metrics["potential_savings"]
            primary["discount_source"] = "multistore_verified"

        merged_candidates.append(primary)

    for p in unclustered:
        p_copy = dict(p)
        offer_rows = [build_offer_entry(p_copy, "SINGLE_STORE")]
        p_copy["offers"] = offer_rows
        p_copy["comparison"] = compute_multistore_metrics(offer_rows)
        merged_candidates.append(p_copy)

    # Deduplicar titulos identicos sin codigo de modelo que aun repitan exactamente marca+nombre
    seen_global_sigs: Set[str] = set()
    eligible: List[Dict[str, Any]] = []
    for p in merged_candidates:
        is_pinned = str(p.get("external_id")) in pinned_ids
        is_multi = len(p.get("offers", [])) >= 2
        is_reyes = p.get("reyes") is not None
        eff_disc = float(p.get("effective_discount_pct") or 0)

        # Exigir oportunidad real: o es multitienda, o tiene descuento >= min_disc, o es juguete Reyes Magos verificado
        if not is_pinned and not is_multi and eff_disc < min_disc and not is_reyes:
            stats["filtered_no_discount"] += 1
            continue

        if not is_multi:
            gsig = build_dedup_signature(p.get("brand", ""), p.get("name", ""))
            if gsig in seen_global_sigs:
                stats["duplicates_removed"] += 1
                continue
            seen_global_sigs.add(gsig)

        price_f = float(p.get("current_price") or 0)
        savings = float(p.get("savings_mxn") or 0)
        rel = float(p.get("reliability_score") or 0.94)
        multi_bonus = 45.0 * (len(p.get("offers", [])) - 1)
        ideal_bonus = 10.0 if (min_price <= price_f <= ideal_max) else 3.0
        id_bonus = 5.0 if (p.get("model") or p.get("ean")) else 0.0
        p["_value_rank"] = round(
            multi_bonus + eff_disc * 1.35 + min(18.0, savings / 35.0) + rel * 10.0 + ideal_bonus + id_bonus,
            3,
        )
        eligible.append(p)

    eligible.sort(
        key=lambda p: (
            str(p.get("external_id")) in pinned_ids,
            len(p.get("offers", [])) >= 2,
            p.get("_value_rank", 0.0),
        ),
        reverse=True,
    )

    # Paso 4: Seleccion estratificada hasta max_products (1,000)
    selected: List[Dict[str, Any]] = []
    selected_keys: Set[str] = set()
    store_counts: Dict[str, int] = defaultdict(int)

    def try_add(item: Dict[str, Any], enforce_store_cap: bool = True) -> bool:
        if len(selected) >= max_products or item["key"] in selected_keys:
            return False
        if enforce_store_cap and store_counts[item["store_slug"]] >= max_per_store:
            return False
        selected.append(item)
        selected_keys.add(item["key"])
        store_counts[item["store_slug"]] += 1
        return True

    # 4a. Pinned + Todos los productos con comparacion multitienda exacta verificada (2+ tiendas)
    for p in eligible:
        if str(p.get("external_id")) in pinned_ids or len(p.get("offers", [])) >= 2:
            try_add(p, enforce_store_cap=False)

    # 4b. Cuota equilibrada para Reyes Magos (14 categorias infantiles y todos los presupuestos < $200 a $2,000)
    reyes_pool = [p for p in eligible if p.get("reyes") and p["key"] not in selected_keys]
    by_reyes_cat: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for rp in reyes_pool:
        by_reyes_cat[rp["reyes"]["cat"]].append(rp)

    reyes_added = sum(1 for s in selected if s.get("reyes"))
    per_rcat = max(12, target_reyes // len(REYES_CATEGORIES))
    for rcat in REYES_CATEGORIES:
        bucket = by_reyes_cat.get(rcat, [])
        cnt_rc = 0
        for cand in bucket:
            if reyes_added >= target_reyes or cnt_rc >= per_rcat:
                break
            if try_add(cand):
                reyes_added += 1
                cnt_rc += 1

    # Garantizar presencia en el escalon "Menos de $200" de Reyes Magos
    for cand in reyes_pool:
        if reyes_added >= target_reyes:
            break
        if float(cand["current_price"]) < 200.0 and try_add(cand):
            reyes_added += 1

    # 4c. Cuota equilibrada round-robin entre las 12 categorias generales y tiendas
    by_cat_store: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for p in eligible:
        if p["key"] not in selected_keys:
            by_cat_store[p["category"]][p["store_slug"]].append(p)

    per_cat_floor = max(45, (max_products - len(selected)) // len(OFFICIAL_CATEGORIES))
    for cat in OFFICIAL_CATEGORIES:
        store_buckets = by_cat_store.get(cat, {})
        if not store_buckets:
            continue
        added_c = 0
        idx_map = {st: 0 for st in store_buckets}
        active_st = sorted(store_buckets.keys())
        while active_st and added_c < per_cat_floor and len(selected) < max_products:
            nxt_st: List[str] = []
            for st in active_st:
                if len(selected) >= max_products or added_c >= per_cat_floor:
                    break
                if store_counts[st] >= max_per_store:
                    continue
                pos = idx_map[st]
                bkt = store_buckets[st]
                if pos < len(bkt):
                    cand = bkt[pos]
                    idx_map[st] = pos + 1
                    if try_add(cand):
                        added_c += 1
                    if idx_map[st] < len(bkt):
                        nxt_st.append(st)
            active_st = nxt_st

    # 4d. Rellenar hasta max_products con las mejores oportunidades restantes
    for p in eligible:
        if len(selected) >= max_products:
            break
        try_add(p, enforce_store_cap=True)

    if len(selected) < max_products:
        for p in eligible:
            if len(selected) >= max_products:
                break
            try_add(p, enforce_store_cap=False)

    # Paso 5: Alternativas similares en otros comercios + insignias verificadas
    by_group: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for p in selected:
        g_key = f"reyes:{p['reyes']['cat']}" if p.get("reyes") else f"cat:{p['category']}:{p.get('subcategory', '')}"
        by_group[g_key].append(p)

    group_medians: Dict[str, float] = {}
    group_sorted_price: Dict[str, List[Dict[str, Any]]] = {}
    for gk, glist in by_group.items():
        prices = [float(x["current_price"]) for x in glist]
        group_medians[gk] = float(median(prices)) if prices else 0.0
        group_sorted_price[gk] = sorted(glist, key=lambda x: float(x.get("total_price", x["current_price"])))

    multistore_cnt = 0
    for p in selected:
        gk = f"reyes:{p['reyes']['cat']}" if p.get("reyes") else f"cat:{p['category']}:{p.get('subcategory', '')}"
        cur_p = float(p["current_price"])
        eff_d = float(p.get("effective_discount_pct") or 0)
        med_p = group_medians.get(gk, cur_p)
        offers_len = len(p.get("offers", []))
        if offers_len >= 2:
            multistore_cnt += 1

        badges: List[str] = []
        if p["comparison"].get("verified_best_price"):
            badges.append("Mejor precio multitienda verificado")
        if eff_d >= 25.0 and cur_p <= max(med_p * 1.05, 599.0):
            badges.append("Mejor relación calidad-precio")
        if 65.0 <= cur_p <= 399.0 and eff_d >= 18.0:
            badges.append("Mejor opción económica")
        if p["category"] in {"Hogar", "Cocina"} and eff_d >= 22.0 and cur_p <= ideal_max:
            badges.append("Mejor opción para el hogar")
        if p["category"] == "Tecnología accesible" and eff_d >= 22.0 and cur_p <= ideal_max:
            badges.append("Mejor accesorio tecnológico")
        if not badges and eff_d >= 12.0:
            badges.append("Oferta verificada")

        # Buscar hasta 3 alternativas similares en DISTINTOS comercios (sin afirmar que son identicos)
        own_stores = {o["store_slug"] for o in p.get("offers", [])}
        sim_alts: List[Dict[str, Any]] = []
        cheaper_alt = None

        for cand_alt in group_sorted_price.get(gk, []):
            if cand_alt["key"] == p["key"] or cand_alt["store_slug"] in own_stores:
                continue
            alt_p = float(cand_alt["current_price"])
            if cheaper_alt is None and alt_p <= cur_p * 0.78 and (cur_p - alt_p) >= 60.0:
                cheaper_alt = {
                    "key": cand_alt["key"],
                    "name": cand_alt["name"],
                    "price": round(alt_p, 2),
                    "store_name": cand_alt["store_name"],
                    "discount_pct": round(float(cand_alt.get("effective_discount_pct") or 0), 1),
                    "savings_vs_current": round(cur_p - alt_p, 2),
                }
            if len(sim_alts) < 3 and (0.35 * cur_p <= alt_p <= 1.65 * cur_p):
                sim_alts.append(
                    {
                        "key": cand_alt["key"],
                        "name": cand_alt["name"],
                        "brand": cand_alt.get("brand", ""),
                        "model": cand_alt.get("model", ""),
                        "store_name": cand_alt["store_name"],
                        "price": round(alt_p, 2),
                        "total_price": round(float(cand_alt.get("total_price", alt_p)), 2),
                        "shipping_note": cand_alt.get("shipping_note", ""),
                        "product_url": cand_alt["product_url"],
                        "relation": "similar_alternative",
                    }
                )

        p["cheaper_alternative"] = cheaper_alt
        p["similar_alternatives"] = sim_alts
        p["badges"] = badges[:3]
        for tmp_k in ("_value_rank", "_exact_id_key", "reliability_score", "include_non_mxn", "raw_category"):
            p.pop(tmp_k, None)

    selected.sort(
        key=lambda x: (
            len(x.get("offers", [])) >= 2,
            float(x.get("effective_discount_pct") or 0),
            int(x.get("deal_score") or 0),
            -float(x.get("current_price") or 0),
        ),
        reverse=True,
    )

    cat_dist: Dict[str, int] = {c: 0 for c in OFFICIAL_CATEGORIES}
    reyes_dist: Dict[str, int] = {rc: 0 for rc in REYES_CATEGORIES}
    price_buckets = {"lt_200": 0, "200_499": 0, "500_999": 0, "1000_1500": 0, "1501_2000": 0, "gt_2000": 0}
    store_dist: Dict[str, int] = defaultdict(int)
    disc_values: List[float] = []

    for p in selected:
        cat_dist[p["category"]] = cat_dist.get(p["category"], 0) + 1
        if p.get("reyes"):
            rc = p["reyes"]["cat"]
            reyes_dist[rc] = reyes_dist.get(rc, 0) + 1
        for o in p.get("offers", []):
            store_dist[o["store_name"]] += 1
        cp = float(p["current_price"])
        if cp < 200:
            price_buckets["lt_200"] += 1
        elif cp < 500:
            price_buckets["200_499"] += 1
        elif cp < 1000:
            price_buckets["500_999"] += 1
        elif cp <= 1500:
            price_buckets["1000_1500"] += 1
        elif cp <= 2000:
            price_buckets["1501_2000"] += 1
        else:
            price_buckets["gt_2000"] += 1
        if float(p.get("effective_discount_pct") or 0) > 0:
            disc_values.append(float(p["effective_discount_pct"]))

    stats.update(
        {
            "curated_total": len(selected),
            "multistore_matched_products": multistore_cnt,
            "reyes_magos_total": sum(reyes_dist.values()),
            "categories_active": sum(1 for v in cat_dist.values() if v > 0),
            "reyes_categories_active": sum(1 for v in reyes_dist.values() if v > 0),
            "category_distribution": cat_dist,
            "reyes_distribution": reyes_dist,
            "price_distribution": price_buckets,
            "store_distribution": dict(sorted(store_dist.items(), key=lambda kv: kv[1], reverse=True)),
            "avg_discount_pct": round(sum(disc_values) / len(disc_values), 1) if disc_values else 0.0,
            "max_discount_pct": round(max(disc_values), 1) if disc_values else 0.0,
        }
    )
    return selected, stats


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
        else (
            f"{deal['listed_compare_at_price']} {deal['currency']} (precio regular tienda)"
            if deal.get("listed_compare_at_price")
            else "Comparación multitienda"
        )
    )
    eff_d = max(
        float(deal.get("effective_discount_pct") or 0),
        float(deal.get("discount_percentage") or 0),
        float(deal.get("vendor_claimed_discount_pct") or 0),
    )
    msg_html = (
        f"<b>[{html.escape(deal['priority'])}] Oportunidad — Score {deal['score']}/100</b>\n"
        f"<b>Producto:</b> {html.escape(deal['product_name'])}\n"
        f"<b>Tienda:</b> {html.escape(deal['store_name'])}\n"
        f"<b>Precio actual:</b> ${deal['current_price']} {html.escape(deal['currency'])}\n"
        f"<b>Referencia:</b> {html.escape(prev_txt)}\n"
        f"<b>Ahorro / Desc.:</b> -{eff_d:.1f}%\n"
        f"<b>Disponibilidad:</b> {html.escape(deal['availability'])}\n"
        f"<b>Motivo:</b> {html.escape(deal['reason_summary'])}\n"
        f"<b>Hora:</b> {html.escape(deal['detected_at'])}\n"
        f"<a href=\"{html.escape(deal['product_url'], quote=True)}\">Abrir oferta en tienda</a>"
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
                    "inline_keyboard": [[{"text": "Ver oferta en tienda", "url": deal["product_url"]}]]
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


def send_telegram_test_ping(
    *,
    bot_token: str,
    chat_ids: List[str],
    catalog_summary: Dict[str, Any],
    top_deal: Optional[Dict[str, Any]] = None,
    portal_url: str = "",
) -> Tuple[int, List[str]]:
    """Envia un mensaje ejecutivo de verificacion inmediata a Telegram cuando se activa send_test_telegram."""
    if not bot_token or not chat_ids:
        return 0, []
    top_line = ""
    btn_url = portal_url or (HTTPS_PREFIX + "ivanosiris.github.io/shopping-intelligence/")
    if top_deal:
        top_line = (
            f"\n<b>Oferta #1 actual:</b> {html.escape(str(top_deal.get('product_name', '')))}\n"
            f"<b>Precio:</b> ${top_deal.get('current_price')} MXN (-{float(top_deal.get('effective_discount_pct') or 0):.0f}%) en {html.escape(str(top_deal.get('store_name', '')))}"
        )
    msg_html = (
        "<b>[OSIRIS SHOPPING INTELLIGENCE 3.1] Bot Conectado</b>\n"
        f"<b>Catálogo activo:</b> {catalog_summary.get('curated_total', 0)} productos reales en MXN\n"
        f"<b>Modelos multitienda GS1:</b> {catalog_summary.get('multistore_matched_products', 0)} comparados\n"
        f"<b>Especial Reyes Magos:</b> {catalog_summary.get('reyes_magos_total', 0)} regalos (14 categorías)\n"
        f"<b>Descuento promedio:</b> -{catalog_summary.get('avg_discount_pct', 0)}%"
        f"{top_line}"
    )
    sent = 0
    confirmations: List[str] = []
    endpoint = HTTPS_PREFIX + f"api.telegram.org/bot{bot_token}/sendMessage"
    for cid in chat_ids:
        buttons = [[{"text": "Abrir Shopping Intelligence", "url": btn_url}]]
        if top_deal and top_deal.get("product_url"):
            buttons.append([{"text": "Ver Oferta #1 en tienda", "url": str(top_deal["product_url"])}])
        payload = json.dumps(
            {
                "chat_id": cid,
                "text": msg_html,
                "parse_mode": "HTML",
                "reply_markup": {"inline_keyboard": buttons},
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
                    confirmations.append(f"tg_test:{cid}:msg_{res_data.get('result', {}).get('message_id')}")
        except Exception as exc:
            print(redact_secrets(f"[WARN] Fallo ping de prueba Telegram a {cid}: {exc}"))
    return sent, confirmations


def build_meli_oauth_payloads() -> List[bytes]:
    """Construye payloads OAuth 2.0 en orden de prioridad: refresh_token -> client_credentials."""
    cid = os.getenv("MELI_CLIENT_ID", "").strip()
    csec = os.getenv("MELI_CLIENT_SECRET", "").strip()
    rtok = os.getenv("MELI_REFRESH_TOKEN", "").strip()
    payloads: List[bytes] = []
    if cid and csec and rtok:
        payloads.append(
            urlencode(
                {
                    "grant_type": "refresh_token",
                    "client_id": cid,
                    "client_secret": csec,
                    "refresh_token": rtok,
                }
            ).encode("utf-8")
        )
    if cid and csec:
        payloads.append(
            urlencode(
                {
                    "grant_type": "client_credentials",
                    "client_id": cid,
                    "client_secret": csec,
                }
            ).encode("utf-8")
        )
    return payloads


def _resolve_meli_token() -> str:
    for payload in build_meli_oauth_payloads():
        req = urllib.request.Request(
            HTTPS_PREFIX + "api.mercadolibre.com/oauth/token",
            data=payload,
            headers={"Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10.0) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                tok = str(data.get("access_token") or "").strip()
                if tok:
                    return tok
        except Exception as exc:
            print(redact_secrets(f"[WARN] Intento OAuth Mercado Libre no otorgo token: {exc}"))
    return os.getenv("MELI_ACCESS_TOKEN", "").strip()


def _fetch_amazon_paapi5(s_cfg: Dict[str, Any]) -> Tuple[int, List[RawItem], int]:
    ak = os.getenv("AMAZON_PAAPI_ACCESS_KEY", "").strip()
    sk = os.getenv("AMAZON_PAAPI_SECRET_KEY", "").strip()
    ptag = os.getenv("AMAZON_PAAPI_PARTNER_TAG", "").strip()
    if not (ak and sk and ptag):
        raise CredentialsRequiredError(
            "Requiere secretos oficiales Amazon PA-API 5.0: AMAZON_PAAPI_ACCESS_KEY, AMAZON_PAAPI_SECRET_KEY y AMAZON_PAAPI_PARTNER_TAG."
        )

    host = "webservices.amazon.com.mx"
    region = "us-east-1"
    service = "ProductAdvertisingAPI"
    amz_target = "com.amazon.paapi5.v1.ProductAdvertisingAPIv1.SearchItems"
    endpoint = HTTPS_PREFIX + host + "/paapi5/searchitems"

    body_bytes = json.dumps(
        {
            "Keywords": "ofertas hogar tecnologia juguetes",
            "PartnerTag": ptag,
            "PartnerType": "Associates",
            "Marketplace": "www.amazon.com.mx",
            "ItemCount": 10,
            "Resources": [
                "Images.Primary.Medium",
                "ItemInfo.Title",
                "ItemInfo.ByLineInfo",
                "ItemInfo.ExternalIds",
                "ItemInfo.Features",
                "Offers.Listings.Price",
                "Offers.Listings.SavingBasis",
            ],
        }
    ).encode("utf-8")

    now_utc = utc_now()
    amz_date = now_utc.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now_utc.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(body_bytes).hexdigest()

    canonical_headers = (
        f"content-encoding:amz-1.0\n"
        f"content-type:application/json; charset=utf-8\n"
        f"host:{host}\n"
        f"x-amz-date:{amz_date}\n"
        f"x-amz-target:{amz_target}\n"
    )
    signed_headers = "content-encoding;content-type;host;x-amz-date;x-amz-target"
    canonical_request = f"POST\n/paapi5/searchitems\n\n{canonical_headers}\n{signed_headers}\n{payload_hash}"
    credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode('utf-8')).hexdigest()}"
    )

    def _sign(key: bytes, msg: str) -> bytes:
        return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

    k_date = _sign(("AWS4" + sk).encode("utf-8"), date_stamp)
    k_region = _sign(k_date, region)
    k_service = _sign(k_region, service)
    k_signing = _sign(k_service, "aws4_request")
    signature = hmac.new(k_signing, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()

    auth_hdr = (
        f"AWS4-HMAC-SHA256 Credential={ak}/{credential_scope}, "
        f"SignedHeaders={signed_headers}, Signature={signature}"
    )
    req = urllib.request.Request(
        endpoint,
        data=body_bytes,
        headers={
            "Content-Encoding": "amz-1.0",
            "Content-Type": "application/json; charset=utf-8",
            "Host": host,
            "X-Amz-Date": amz_date,
            "X-Amz-Target": amz_target,
            "Authorization": auth_hdr,
            "User-Agent": DEFAULT_UA,
        },
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=14.0) as resp:
        raw_resp = resp.read(10_000_000)
        ms = int((time.perf_counter() - t0) * 1000)
        parsed = json.loads(raw_resp.decode("utf-8", errors="replace"))
        out: List[RawItem] = []
        for it in (parsed.get("SearchResult") or {}).get("Items") or []:
            asin = str(it.get("ASIN") or "").strip()
            info = it.get("ItemInfo") or {}
            title = clean_text(((info.get("Title") or {}).get("DisplayValue")) or "")
            listings = ((it.get("Offers") or {}).get("Listings")) or []
            if not asin or not title or not listings:
                continue
            p_obj = (listings[0].get("Price") or {}).get("Amount")
            if p_obj is None:
                continue
            cmp_obj = (listings[0].get("SavingBasis") or {}).get("Amount")
            brand = clean_text((((info.get("ByLineInfo") or {}).get("Brand") or {}).get("DisplayValue")) or "Amazon", 80)
            eans = (((info.get("ExternalIds") or {}).get("EANs") or {}).get("DisplayValues")) or []
            ean_v = normalize_ean(eans[0]) if eans else ""
            img_u = (((it.get("Images") or {}).get("Primary") or {}).get("Medium") or {}).get("URL") or ""
            feats = [clean_text(f, 70) for f in (((info.get("Features") or {}).get("DisplayValues")) or [])[:3]]
            ean_c, sku_c, model_c = extract_product_identifiers(title, brand, asin, ean_v)
            out.append(
                RawItem(
                    external_id=asin,
                    name=title,
                    price=p_obj,
                    currency="MXN",
                    product_url=str(it.get("DetailPageURL") or ""),
                    brand=brand,
                    compare_at_price=cmp_obj,
                    availability="in_stock",
                    image_url=img_u,
                    description="Producto verificado vía Amazon México PA-API 5.0.",
                    features=feats,
                    description_verified=True,
                    sku=sku_c,
                    ean=ean_c,
                    model=model_c,
                    seller="Amazon México",
                )
            )
        return resp.status, out, ms


def _fetch_single_store(
    s_cfg: Dict[str, Any],
    s_mem: Dict[str, Any],
    now: datetime,
    now_iso: str,
    force_ignore_etag: bool,
) -> Dict[str, Any]:
    slug = s_cfg["slug"]
    base_url, feed_url = resolve_store_urls(s_cfg)
    max_pages = max(1, int(s_cfg.get("max_pages", 1)))
    connector_type = s_cfg["connector_type"]
    currency_fb = s_cfg.get("currency_fallback", "MXN")

    if not s_mem["enabled"]:
        s_mem["health_status"] = "DISABLED"
        return {"slug": slug, "s_mem": s_mem, "status": "DISABLED", "items": [], "run": None}

    # Conector oficial Amazon PA-API 5.0 (requiere secretos AWS SigV4)
    if connector_type == "amazon_paapi5":
        try:
            st_code, amz_items, amz_ms = _fetch_amazon_paapi5(s_cfg)
            s_mem.update(
                {
                    "consecutive_failures": 0,
                    "backoff_until": None,
                    "health_status": "HEALTHY",
                    "last_checked_at": now_iso,
                    "last_success_at": now_iso,
                    "last_status_code": st_code,
                    "last_latency_ms": amz_ms,
                    "last_error": None,
                }
            )
            return {
                "slug": slug,
                "s_mem": s_mem,
                "status": "SUCCESS",
                "http_status": st_code,
                "duration_ms": amz_ms,
                "items": amz_items,
                "run": None,
            }
        except CredentialsRequiredError as exc:
            msg = str(exc)
            s_mem.update(
                {
                    "health_status": "AUTH_REQUIRED",
                    "last_checked_at": now_iso,
                    "last_status_code": None,
                    "last_error": msg,
                }
            )
            return {
                "slug": slug,
                "s_mem": s_mem,
                "status": "AUTH_REQUIRED",
                "items": [],
                "run": {
                    "started_at": now_iso,
                    "store_name": s_cfg["name"],
                    "status": "AUTH_REQUIRED",
                    "http_status": None,
                    "duration_ms": 0,
                    "products_checked": 0,
                    "deals_detected": 0,
                    "error_detail": msg,
                },
            }
        except Exception as exc:
            err_clean = redact_secrets(str(exc))[:260]
            s_mem.update({"health_status": "DEGRADED", "last_checked_at": now_iso, "last_error": err_clean})
            return {"slug": slug, "s_mem": s_mem, "status": "ERROR", "items": [], "run": None}

    # Conector oficial Mercado Libre REST API
    extra_hdrs: Dict[str, str] = {}
    if connector_type == "mercadolibre_api":
        meli_tok = _resolve_meli_token()
        if meli_tok:
            extra_hdrs["Authorization"] = f"Bearer {meli_tok}"

    if s_mem.get("backoff_until") and not force_ignore_etag and connector_type != "mercadolibre_api":
        b_dt = datetime.fromisoformat(s_mem["backoff_until"].replace("Z", "+00:00"))
        if now < b_dt:
            return {"slug": slug, "s_mem": s_mem, "status": "BACKOFF", "items": [], "run": None}

    try:
        if s_cfg.get("respect_robots_txt", True):
            check_robots_allowed(feed_url, DEFAULT_UA)

        status_code, body, hdrs, latency_ms = http_get_conditional(
            feed_url,
            user_agent=DEFAULT_UA,
            etag=None if force_ignore_etag else s_mem.get("etag"),
            last_modified=None if force_ignore_etag else s_mem.get("last_modified"),
            extra_headers=extra_hdrs or None,
        )
    except SourceRestrictedError as exc:
        if connector_type == "mercadolibre_api" and not extra_hdrs:
            msg = "API oficial requiere OAuth Bearer token: configura MELI_ACCESS_TOKEN o MELI_CLIENT_ID + MELI_CLIENT_SECRET en GitHub Secrets."
            s_mem.update(
                {
                    "health_status": "AUTH_REQUIRED",
                    "last_checked_at": now_iso,
                    "last_status_code": 403,
                    "last_error": msg,
                }
            )
            return {
                "slug": slug,
                "s_mem": s_mem,
                "status": "AUTH_REQUIRED",
                "items": [],
                "run": {
                    "started_at": now_iso,
                    "store_name": s_cfg["name"],
                    "status": "AUTH_REQUIRED",
                    "http_status": 403,
                    "duration_ms": 0,
                    "products_checked": 0,
                    "deals_detected": 0,
                    "error_detail": msg,
                },
            }
        err_clean = redact_secrets(str(exc))[:280]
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
        return {
            "slug": slug,
            "s_mem": s_mem,
            "status": "ERROR",
            "items": [],
            "run": {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "ERROR",
                "http_status": None,
                "duration_ms": 0,
                "products_checked": 0,
                "deals_detected": 0,
                "error_detail": err_clean,
            },
        }
    except Exception as exc:
        err_clean = redact_secrets(str(exc))[:280]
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
        return {
            "slug": slug,
            "s_mem": s_mem,
            "status": "ERROR",
            "items": [],
            "run": {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "ERROR",
                "http_status": None,
                "duration_ms": 0,
                "products_checked": 0,
                "deals_detected": 0,
                "error_detail": err_clean,
            },
        }

    if status_code == 304:
        s_mem.update(
            {
                "consecutive_failures": 0,
                "backoff_until": None,
                "health_status": "HEALTHY",
                "last_checked_at": now_iso,
                "last_success_at": now_iso,
                "last_status_code": 304,
                "last_latency_ms": latency_ms,
                "last_error": None,
            }
        )
        return {
            "slug": slug,
            "s_mem": s_mem,
            "status": "NOT_MODIFIED_304",
            "items": [],
            "run": {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "NOT_MODIFIED_304",
                "http_status": 304,
                "duration_ms": latency_ms,
                "products_checked": 0,
                "deals_detected": 0,
                "error_detail": None,
            },
        }

    parser_fn = PARSERS[connector_type]
    try:
        all_items = parser_fn(body, base_url, currency_fb)
    except Exception as exc:
        err_clean = f"Respuesta no parseable ({redact_secrets(str(exc))[:160]})"
        fails = int(s_mem.get("consecutive_failures", 0)) + 1
        s_mem.update({"consecutive_failures": fails, "health_status": "DEGRADED", "last_checked_at": now_iso, "last_error": err_clean})
        return {
            "slug": slug,
            "s_mem": s_mem,
            "status": "ERROR",
            "items": [],
            "run": {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "ERROR",
                "http_status": status_code,
                "duration_ms": latency_ms,
                "products_checked": 0,
                "deals_detected": 0,
                "error_detail": err_clean,
            },
        }

    total_latency = latency_ms
    seen_ext = {it.external_id for it in all_items}

    # Paginacion adicional para Shopify
    if connector_type == "shopify_public" and max_pages > 1 and len(all_items) >= 180:
        for page_num in range(2, max_pages + 1):
            time.sleep(0.12)
            page_url = build_paginated_feed_url(feed_url, page_num)
            try:
                p_status, p_body, _, p_ms = http_get_conditional(page_url, user_agent=DEFAULT_UA)
                total_latency += p_ms
                if p_status != 200:
                    break
                p_items = parser_fn(p_body, base_url, currency_fb)
                if not p_items:
                    break
                new_cnt = 0
                for pit in p_items:
                    if pit.external_id not in seen_ext:
                        seen_ext.add(pit.external_id)
                        all_items.append(pit)
                        new_cnt += 1
                if len(p_items) < 180 or new_cnt == 0:
                    break
            except Exception:
                break

    # Consultas tematicas adicionales para Mercado Libre México cuando OAuth esta activo
    if connector_type == "mercadolibre_api" and extra_hdrs:
        for mq in (s_cfg.get("meli_queries") or [])[:6]:
            time.sleep(0.12)
            mq_enc = quote(str(mq).strip())
            mq_url = f"{base_url.rstrip('/')}/sites/MLM/search?q={mq_enc}&limit=50"
            try:
                m_status, m_body, _, m_ms = http_get_conditional(
                    mq_url, user_agent=DEFAULT_UA, extra_headers=extra_hdrs
                )
                total_latency += m_ms
                if m_status != 200:
                    continue
                m_items = parser_fn(m_body, base_url, currency_fb)
                for mit in m_items:
                    if mit.external_id not in seen_ext:
                        seen_ext.add(mit.external_id)
                        all_items.append(mit)
            except Exception:
                continue

    # Consultas tematicas adicionales para VTEX (HTTP 200 o HTTP 206 Partial Content)
    if connector_type == "vtex_public":
        for vq in (s_cfg.get("vtex_queries") or [])[:6]:
            time.sleep(0.12)
            q_enc = quote(str(vq).strip())
            vq_url = f"{base_url.rstrip('/')}/api/catalog_system/pub/products/search?ft={q_enc}&_from=0&_to=49"
            try:
                v_status, v_body, _, v_ms = http_get_conditional(vq_url, user_agent=DEFAULT_UA)
                total_latency += v_ms
                if v_status not in (200, 206):
                    continue
                v_items = parser_fn(v_body, base_url, currency_fb)
                for vit in v_items:
                    if vit.external_id not in seen_ext:
                        seen_ext.add(vit.external_id)
                        all_items.append(vit)
            except Exception:
                continue

    s_mem.update(
        {
            "consecutive_failures": 0,
            "backoff_until": None,
            "health_status": "HEALTHY",
            "last_checked_at": now_iso,
            "last_success_at": now_iso,
            "last_status_code": status_code,
            "last_latency_ms": total_latency,
            "last_error": None,
        }
    )
    if hdrs.get("etag"):
        s_mem["etag"] = hdrs["etag"]
    if hdrs.get("last-modified"):
        s_mem["last_modified"] = hdrs["last-modified"]

    return {
        "slug": slug,
        "s_mem": s_mem,
        "status": "SUCCESS",
        "http_status": status_code,
        "duration_ms": total_latency,
        "items": all_items,
        "run": None,
    }


def rehydrate_cached_store_candidates(
    prev_products: Dict[str, Dict[str, Any]],
    slug: str,
    s_cfg: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Restaura tanto productos ganadores como ofertas secundarias multitienda cuando un comercio responde HTTP 304."""
    out: List[Dict[str, Any]] = []
    rel = float(s_cfg.get("reliability_score", 0.92))
    inc_non_mxn = bool(s_cfg.get("include_non_mxn", False))
    for pkey, old_p in prev_products.items():
        if old_p.get("store_slug") == slug:
            cp_copy = dict(old_p)
            cp_copy["reliability_score"] = rel
            cp_copy["include_non_mxn"] = inc_non_mxn
            out.append(cp_copy)
            continue
        for off in (old_p.get("offers") or []):
            if off.get("store_slug") == slug:
                url_str = str(off.get("product_url") or "")
                ext_id = hashlib.sha256(f"{slug}:{url_str}:{off.get('sku', '')}".encode("utf-8")).hexdigest()[:14]
                price_f = float(off.get("price") or old_p.get("current_price") or 0)
                reg_p = off.get("regular_price")
                eff_d = round(((float(reg_p) - price_f) / float(reg_p)) * 100.0, 2) if (reg_p and float(reg_p) > price_f) else 0.0
                sav = round(float(reg_p) - price_f, 2) if (reg_p and float(reg_p) > price_f) else 0.0
                out.append({
                    "key": f"{slug}:{ext_id}",
                    "external_id": ext_id,
                    "store_slug": slug,
                    "store_name": s_cfg.get("name", off.get("store_name", slug)),
                    "seller": off.get("seller") or s_cfg.get("name", slug),
                    "name": old_p.get("name", ""),
                    "brand": old_p.get("brand", ""),
                    "model": off.get("model") or old_p.get("model", ""),
                    "sku": off.get("sku") or "",
                    "ean": off.get("ean") or old_p.get("ean", ""),
                    "category": old_p.get("category", "Hogar"),
                    "subcategory": old_p.get("subcategory", ""),
                    "description": old_p.get("description", ""),
                    "description_verified": bool(old_p.get("description_verified", False)),
                    "features": list(old_p.get("features") or []),
                    "audience": old_p.get("audience", ""),
                    "needs": list(old_p.get("needs") or []),
                    "reyes": old_p.get("reyes"),
                    "image_url": old_p.get("image_url", ""),
                    "gallery": list(old_p.get("gallery") or []),
                    "current_price": price_f,
                    "previous_verified_price": price_f,
                    "listed_compare_at_price": float(reg_p) if reg_p else None,
                    "verified_discount_pct": 0.0,
                    "vendor_claimed_discount_pct": eff_d,
                    "effective_discount_pct": eff_d,
                    "savings_mxn": sav,
                    "discount_source": "store_compare_at" if eff_d > 0 else "none",
                    "shipping_cost": off.get("shipping_cost"),
                    "shipping_note": off.get("shipping_note", "Envío según CP en tienda"),
                    "total_price": float(off.get("total_price") or price_f),
                    "deal_score": int(old_p.get("deal_score") or 60),
                    "priority": old_p.get("priority", "MEDIUM"),
                    "currency": old_p.get("currency", "MXN"),
                    "product_url": url_str,
                    "availability": off.get("availability", "in_stock"),
                    "variants_total": 1,
                    "variants_available": 1,
                    "coupon_code": None,
                    "target_price": None,
                    "budget_note": None,
                    "last_checked_at": off.get("checked_at") or old_p.get("last_checked_at"),
                    "history": [{"price": price_f, "availability": "in_stock", "recorded_at": off.get("checked_at") or ""}],
                    "reliability_score": rel,
                    "include_non_mxn": inc_non_mxn,
                })
                break
    return out


def run_cloud_cycle(
    config_path: Path = DEFAULT_CONFIG_PATH,
    state_path: Path = DEFAULT_STATE_PATH,
    *,
    force_ignore_etag: bool = False,
) -> Dict[str, Any]:
    now = utc_now()
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")

    cfg = json.loads(config_path.read_text(encoding="utf-8"))
    catalog_cfg = cfg.get("catalog_settings", {})
    alert_cfg = cfg.get("alert_settings", {})
    research_matrix = cfg.get("commercial_research_matrix", [])
    product_rules: Dict[str, Dict[str, Any]] = cfg.get("product_rules", {})
    pinned_ids = {
        str(pid) for pid, r in product_rules.items() if isinstance(r, dict) and r.get("allow_out_of_budget", True)
    }
    dedup_hours = int(alert_cfg.get("dedup_window_hours", 12))
    min_prio_name = str(alert_cfg.get("min_priority", "MEDIUM")).upper()
    max_alerts = int(alert_cfg.get("max_alerts_per_run", 15))

    if state_path.exists():
        prev_state = json.loads(state_path.read_text(encoding="utf-8"))
    else:
        prev_state = {"stores": {}, "products": {}, "deals": [], "runs": [], "alerts": []}

    stores_state: Dict[str, Dict[str, Any]] = prev_state.get("stores", {})
    prev_products: Dict[str, Dict[str, Any]] = prev_state.get("products", {})
    prev_deals: List[Dict[str, Any]] = prev_state.get("deals", [])
    runs_list: List[Dict[str, Any]] = prev_state.get("runs", [])
    alerts_list: List[Dict[str, Any]] = prev_state.get("alerts", [])
    seen_dedup = {d.get("dedup_key") for d in prev_deals if d.get("dedup_key")}

    if prev_state.get("engine_version") not in {"3.0.0", "3.1.0"} or len(prev_products) < 500:
        force_ignore_etag = True

    tg_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    tg_chats = [c.strip() for c in os.getenv("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",") if c.strip()]
    alerts_dispatched_this_run = 0

    stores_cfg_list = cfg.get("stores", [])
    prepared_tasks: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
    active_slugs = set()

    for s_cfg in stores_cfg_list:
        slug = s_cfg["slug"]
        active_slugs.add(slug)
        base_url, feed_url = resolve_store_urls(s_cfg)
        s_mem = dict(
            stores_state.get(
                slug,
                {
                    "slug": slug,
                    "name": s_cfg["name"],
                    "tier": s_cfg.get("tier", "Nivel 3"),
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
        )
        s_mem["name"] = s_cfg["name"]
        s_mem["tier"] = s_cfg.get("tier", "Nivel 3")
        s_mem["connector_type"] = s_cfg["connector_type"]
        s_mem["enabled"] = bool(s_cfg.get("enabled", True))
        s_mem["base_url"] = base_url
        s_mem["feed_url"] = feed_url
        s_mem["required_env"] = s_cfg.get("required_env", [])
        prepared_tasks.append((s_cfg, s_mem))

    # Limpiar conectores obsoletos eliminados de config/stores.json
    stores_state = {k: v for k, v in stores_state.items() if k in active_slugs}

    fetch_results_by_slug: Dict[str, Dict[str, Any]] = {}
    max_workers = min(10, max(1, len(prepared_tasks)))
    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
        fut_map = {
            pool.submit(_fetch_single_store, s_cfg, s_mem, now, now_iso, force_ignore_etag): s_cfg["slug"]
            for s_cfg, s_mem in prepared_tasks
        }
        for fut in concurrent.futures.as_completed(fut_map):
            res = fut.result()
            fetch_results_by_slug[res["slug"]] = res

    all_candidates: List[Dict[str, Any]] = []
    pending_deals_by_key: Dict[str, Dict[str, Any]] = {}

    for s_cfg, _ in prepared_tasks:
        slug = s_cfg["slug"]
        res = fetch_results_by_slug[slug]
        stores_state[slug] = res["s_mem"]

        if res["status"] in {"DISABLED", "BACKOFF", "ERROR", "NOT_MODIFIED_304", "AUTH_REQUIRED"}:
            if res.get("run"):
                runs_list.insert(0, res["run"])
            all_candidates.extend(rehydrate_cached_store_candidates(prev_products, slug, s_cfg))
            continue

        raw_items: List[RawItem] = res["items"]
        checked_cnt = 0
        deals_cnt = 0
        default_cat = s_cfg.get("default_category", "Hogar")
        rel_score = float(s_cfg.get("reliability_score", 0.94))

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
            existing = prev_products.get(pkey)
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
            eff_disc = max(verified_disc, vendor_disc)
            ref_price = (
                hist_median
                if (verified_disc >= vendor_disc and hist_median and hist_median > cur_price)
                else cmp_price
            )
            savings_dec = (ref_price - cur_price) if (ref_price and ref_price > cur_price) else Decimal("0.00")
            disc_source = (
                "verified_history"
                if verified_disc > Decimal("0")
                else ("store_compare_at" if vendor_disc > Decimal("0") else "none")
            )

            events: List[str] = []
            reasons: List[str] = []

            if existing is None:
                if eff_disc >= Decimal("25"):
                    events.append("DEEP_DISCOUNT")
                    reasons.append(f"Oferta -{eff_disc}% (${cur_price} {item.currency} vs ${ref_price})")
                elif eff_disc >= Decimal("5"):
                    events.append("DISCOUNT_PROMO")
                    reasons.append(f"Descuento -{eff_disc}% (${cur_price} {item.currency} vs ${ref_price})")
                else:
                    events.append("NEW_PRODUCT")
                    reasons.append(f"Producto monitoreado a ${cur_price} {item.currency}")
            else:
                if prev_verified and cur_price < prev_verified:
                    step_pct = (((prev_verified - cur_price) / prev_verified) * Decimal("100")).quantize(Decimal("0.01"))
                    if step_pct >= Decimal("20"):
                        events.append("SUDDEN_PRICE_DROP")
                        reasons.append(f"Caida verificada -{step_pct}% ({prev_verified} -> {cur_price})")
                    elif step_pct >= Decimal("2"):
                        events.append("DISCOUNT_PROMO")
                        reasons.append(f"Baja verificada -{step_pct}% ({prev_verified} -> {cur_price})")

                if verified_disc >= Decimal("40"):
                    events.append("DEEP_DISCOUNT")
                    reasons.append(f"Descuento profundo -{verified_disc}% vs mediana historica")
                elif verified_disc >= min_disc and prev_verified and cur_price < prev_verified:
                    if "DISCOUNT_PROMO" not in events and "SUDDEN_PRICE_DROP" not in events:
                        events.append("DISCOUNT_PROMO")
                        reasons.append(f"Supera descuento objetivo (-{verified_disc}%)")

                if existing.get("availability") == "out_of_stock" and item.availability in {"in_stock", "limited"}:
                    events.append("BACK_IN_STOCK")
                    reasons.append("Reposicion verificada de stock")

            if target_p and cur_price <= target_p and item.availability in {"in_stock", "limited"}:
                if existing is None or (prev_verified and prev_verified > target_p):
                    events.append("TARGET_RULE_HIT")
                    reasons.append(f"Precio objetivo alcanzado (${cur_price} <= ${target_p})")

            history_list = list(existing.get("history", [])) if existing else []
            if (
                not history_list
                or Decimal(str(history_list[-1]["price"])) != cur_price
                or history_list[-1]["availability"] != item.availability
            ):
                history_list.append(
                    {"price": float(cur_price), "availability": item.availability, "recorded_at": now_iso}
                )
                history_list = history_list[-15:]

            brand_clean = item.brand or s_cfg["name"].replace(" México", "").replace(" Oficial", "")
            reyes_meta = classify_reyes_magos(item.name, brand_clean, item.category, item.tags_text, slug)
            profile = classify_commercial_profile(
                item.name, item.category, item.tags_text, default_cat, reyes_meta
            )
            ship_cost, ship_note, total_with_ship = compute_shipping_estimate(float(cur_price), s_cfg)

            sb = score_deal(
                current_price=cur_price,
                hist_median=hist_median,
                verified_disc=verified_disc,
                vendor_disc=vendor_disc,
                verified_history=prev_history_decimals,
                availability=item.availability,
                reliability=rel_score,
                events=events or ["DISCOUNT_PROMO"],
                target_price=target_p,
                priority_boost=p_boost,
            )

            prod_obj: Dict[str, Any] = {
                "key": pkey,
                "external_id": item.external_id,
                "store_slug": slug,
                "store_name": s_cfg["name"],
                "seller": item.seller or s_cfg["name"],
                "name": item.name,
                "brand": brand_clean,
                "model": item.model,
                "sku": item.sku,
                "ean": item.ean,
                "category": profile["category"],
                "subcategory": profile["subcategory"],
                "description": item.description,
                "description_verified": item.description_verified,
                "features": item.features,
                "audience": profile["audience"],
                "needs": profile["needs"],
                "reyes": reyes_meta,
                "image_url": item.image_url,
                "gallery": item.gallery[:2] if item.gallery else ([normalize_image_url(item.image_url, "", 720)] if item.image_url else []),
                "current_price": float(cur_price),
                "previous_verified_price": float(prev_verified) if prev_verified else None,
                "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                "verified_discount_pct": float(verified_disc),
                "vendor_claimed_discount_pct": float(vendor_disc),
                "effective_discount_pct": float(eff_disc),
                "savings_mxn": float(savings_dec),
                "discount_source": disc_source,
                "shipping_cost": ship_cost,
                "shipping_note": ship_note,
                "total_price": total_with_ship,
                "deal_score": sb.total_score,
                "priority": sb.priority,
                "currency": item.currency,
                "product_url": canonical_url(item.product_url),
                "availability": item.availability,
                "variants_total": len(item.variants),
                "variants_available": sum(1 for v in item.variants if v.available),
                "coupon_code": item.coupon_code,
                "target_price": float(target_p) if target_p else None,
                "budget_note": rule.get("note") if rule.get("allow_out_of_budget") else None,
                "last_checked_at": now_iso,
                "history": history_list,
                "reliability_score": rel_score,
                "include_non_mxn": bool(s_cfg.get("include_non_mxn", False)),
            }
            all_candidates.append(prod_obj)

            if events and eff_disc >= Decimal("5"):
                precedence = [
                    "TARGET_RULE_HIT",
                    "DEEP_DISCOUNT",
                    "SUDDEN_PRICE_DROP",
                    "BACK_IN_STOCK",
                    "DISCOUNT_PROMO",
                    "NEW_PRODUCT",
                ]
                primary_ev = next((e for e in precedence if e in events), events[0])
                bucket = int(now.timestamp() // 3600) // max(1, dedup_hours)
                dedup_key = hashlib.sha256(
                    f"{pkey}|{primary_ev}|{cur_price:.2f}|{item.availability}|b{bucket}".encode("utf-8")
                ).hexdigest()[:28]

                if dedup_key not in seen_dedup:
                    deals_cnt += 1
                    pending_deals_by_key[pkey] = {
                        "dedup_key": dedup_key,
                        "product_key": pkey,
                        "product_name": item.name,
                        "brand": brand_clean,
                        "product_url": canonical_url(item.product_url),
                        "store_slug": slug,
                        "store_name": s_cfg["name"],
                        "category": profile["category"],
                        "event_type": primary_ev,
                        "priority": sb.priority,
                        "score": sb.total_score,
                        "current_price": float(cur_price),
                        "verified_previous_price": float(prev_verified) if prev_verified else None,
                        "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                        "discount_percentage": float(verified_disc),
                        "vendor_claimed_discount_pct": float(vendor_disc),
                        "effective_discount_pct": float(eff_disc),
                        "currency": item.currency,
                        "availability": item.availability,
                        "reason_summary": "; ".join(reasons)[:240],
                        "detected_at": now_iso,
                    }

        runs_list.insert(
            0,
            {
                "started_at": now_iso,
                "store_name": s_cfg["name"],
                "status": "SUCCESS",
                "http_status": res["http_status"],
                "duration_ms": res["duration_ms"],
                "products_checked": checked_cnt,
                "deals_detected": deals_cnt,
                "error_detail": None,
            },
        )

    curated_list, catalog_stats = curate_and_enrich_catalog(all_candidates, catalog_cfg, pinned_ids)
    curated_products: Dict[str, Dict[str, Any]] = {p["key"]: p for p in curated_list}

    deals_list: List[Dict[str, Any]] = [d for d in prev_deals if d.get("product_key") in curated_products]
    for p in curated_list:
        pkey = p["key"]
        if pkey in pending_deals_by_key:
            deal_obj = pending_deals_by_key[pkey]
            if deal_obj["dedup_key"] not in seen_dedup:
                seen_dedup.add(deal_obj["dedup_key"])
                deals_list.append(deal_obj)

    deals_list.sort(
        key=lambda d: (
            int(d.get("score", 0)),
            float(d.get("effective_discount_pct", 0)),
            d.get("detected_at", ""),
        ),
        reverse=True,
    )

    want_tg_test = os.getenv("SI_SEND_TEST_TELEGRAM", "").lower() in {"1", "true", "yes"}
    tg_test_sent = 0
    if want_tg_test:
        if tg_token and tg_chats:
            top_d = deals_list[0] if deals_list else None
            tg_test_sent, test_confs = send_telegram_test_ping(
                bot_token=tg_token,
                chat_ids=tg_chats,
                catalog_summary=catalog_stats,
                top_deal=top_d,
            )
            alerts_dispatched_this_run += tg_test_sent
            for cf in test_confs:
                alerts_list.insert(
                    0,
                    {
                        "sent_at": now_iso,
                        "channel": "telegram_test",
                        "product_name": "Ping de verificación OSIRIS Shopping Intelligence",
                        "priority": "HIGH",
                        "confirmation": cf,
                    },
                )
        else:
            print("::warning::SI_SEND_TEST_TELEGRAM=true solicitado, pero faltan TELEGRAM_BOT_TOKEN o TELEGRAM_ALLOWED_CHAT_IDS en GitHub Secrets.")

    if tg_token and tg_chats:
        for deal_obj in deals_list[:max_alerts]:
            if (
                deal_obj.get("detected_at") == now_iso
                and PRIORITY_RANK.get(deal_obj["priority"], 1) >= PRIORITY_RANK.get(min_prio_name, 2)
                and alerts_dispatched_this_run < max_alerts
            ):
                sent_n, confs = send_telegram_alert(bot_token=tg_token, chat_ids=tg_chats, deal=deal_obj)
                alerts_dispatched_this_run += sent_n
                for cf in confs:
                    alerts_list.insert(
                        0,
                        {
                            "sent_at": now_iso,
                            "channel": "telegram",
                            "product_name": deal_obj["product_name"],
                            "priority": deal_obj["priority"],
                            "confirmation": cf,
                        },
                    )

    new_state = {
        "generated_at": now_iso,
        "engine_version": "3.1.0",
        "telegram_configured": bool(tg_token and tg_chats),
        "telegram_test_sent": tg_test_sent,
        "catalog_summary": catalog_stats,
        "commercial_research_matrix": research_matrix,
        "stores": stores_state,
        "products": curated_products,
        "deals": deals_list[:120],
        "runs": runs_list[:80],
        "alerts": alerts_list[:50],
    }
    state_path.parent.mkdir(parents=True, exist_ok=True)
    state_path.write_text(
        json.dumps(new_state, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return new_state


if __name__ == "__main__":
    force = os.getenv("SI_FORCE_REFRESH", "").lower() in {"1", "true", "yes"}
    st = run_cloud_cycle(force_ignore_etag=force)
    cs = st.get("catalog_summary", {})
    print(
        f"[OK] Shopping Intelligence v3.0 ({st['generated_at']}): "
        f"tiendas={len(st['stores'])} escaneados={cs.get('raw_scanned', 0)} "
        f"catalogo={len(st['products'])} multitienda={cs.get('multistore_matched_products', 0)} "
        f"reyes_magos={cs.get('reyes_magos_total', 0)} desc_prom={cs.get('avg_discount_pct', 0)}%"
    )
