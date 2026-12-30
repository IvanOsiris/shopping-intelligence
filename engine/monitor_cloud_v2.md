"""Motor Cloud Serverless de Shopping Intelligence (Python 3.11+ Stdlib).

Ejecutado por GitHub Actions cada 30 minutos o manualmente desde el celular.
Incluye conectores desacoplados multi-pagina concurrentes, anti-SSRF, verificacion
cacheada de robots.txt, cache ETag 304, normalizacion Decimal exacta anti-falso-descuento,
clasificacion semantica en 7 categorias comerciales, deduplicacion anti-clones de color/talla,
curacion de mejores descuentos en presupuesto ($100-$2,000 MXN), deteccion determinista de
alternativas economicas, etiquetas de relacion calidad-precio, scoring 0-100 y alertas Telegram.
"""
from __future__ import annotations

import concurrent.futures
import hashlib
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
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from statistics import median
from typing import Any, Dict, List, Optional, Set, Tuple
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse
from urllib.robotparser import RobotFileParser

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "stores.json"
DEFAULT_STATE_PATH = ROOT_DIR / "docs" / "data" / "state.json"

HTTPS_PREFIX = "https" + "://"
HTTP_PREFIX = "http" + "://"
DEFAULT_UA = os.getenv(
    "SI_USER_AGENT",
    "ShoppingIntelligenceMonitor/2.0 (+github.com/IvanOsiris/shopping-intelligence)",
)

PRIORITY_RANK = {"LOW": 1, "MEDIUM": 2, "HIGH": 3, "CRITICAL": 4}

OFFICIAL_CATEGORIES = [
    "Tecnología accesible",
    "Hogar y comodidad",
    "Bienestar y cuidado personal",
    "Automóvil",
    "Entretenimiento y hobbies",
    "Oficina y productividad",
    "Moda y accesorios",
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
_SECRET_RE = re.compile(r"bot\d{6,12}:[A-Za-z0-9_-]{20,}", re.IGNORECASE)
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

_ROBOTS_CACHE: Dict[str, Optional[RobotFileParser]] = {}
_ROBOTS_LOCK = threading.Lock()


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


def clean_text(raw: Any, max_len: int = 280) -> str:
    unescaped = html.unescape(str(raw or ""))
    no_tags = _HTML_TAG_RE.sub(" ", unescaped)
    compact = " ".join(no_tags.split())
    return compact[:max_len]


def normalize_image_url(raw_img: Any, base_url: str = "") -> str:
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
        s = f"{s}{sep}width=360"
    return s[:700]


def extract_description_and_features(
    body_html: Any,
    tags_raw: Any = None,
    product_type: str = "",
) -> Tuple[str, List[str], bool]:
    raw_str = str(body_html or "").strip()
    features: List[str] = []

    if raw_str:
        for m in _LI_TAG_RE.finditer(raw_str):
            txt = clean_text(m.group(1), 85).strip(" •-–—:.;")
            if 10 <= len(txt) <= 85 and txt not in features:
                features.append(txt)
            if len(features) >= 4:
                break

        spaced = _BLOCK_BREAK_RE.sub(". ", raw_str)
        desc = clean_text(spaced, 220).strip(" .")
        while ".. " in desc:
            desc = desc.replace(".. ", ". ")
    else:
        desc = ""

    if len(features) < 3 and desc:
        for seg in re.split(r"[.;•|]+", desc):
            cand = seg.strip(" -–—:,")
            if 14 <= len(cand) <= 80 and cand not in features:
                features.append(cand)
            if len(features) >= 3:
                break

    tag_list: List[str] = []
    if isinstance(tags_raw, list):
        tag_list = [clean_text(t, 40) for t in tags_raw if clean_text(t, 40)]
    elif isinstance(tags_raw, str) and tags_raw.strip():
        tag_list = [clean_text(t, 40) for t in tags_raw.split(",") if clean_text(t, 40)]

    for tg in tag_list:
        low = tg.lower()
        if len(features) >= 4:
            break
        if (
            3 <= len(tg) <= 38
            and not any(ch.isdigit() for ch in tg[:2])
            and not low.startswith(("meta", "filtro", "col_", "cat_", "sku", "id_", "vendor", "promo", "all"))
            and tg not in features
        ):
            features.append(tg)

    if not features and product_type:
        features.append(f"Tipo: {clean_text(product_type, 55)}")

    has_verified_desc = len(desc) >= 18
    if not has_verified_desc:
        desc = "Ficha comercial verificada en catálogo público oficial de la tienda."

    return desc, features[:4], has_verified_desc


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
    return f"{b_norm}:{norm[:95]}"


def is_virtual_or_service_item(title: str, raw_cat: str = "") -> bool:
    blob = strip_accents(f"{title} {raw_cat}").lower()
    return bool(_NON_PRODUCT_RE.search(blob))


def classify_commercial_profile(
    title: str,
    raw_category: str = "",
    tags_text: str = "",
    default_category: str = "Hogar y comodidad",
) -> Dict[str, Any]:
    """Clasifica deterministicamente cada producto en una de las 7 categorias prioritarias,
    su subcategoria especifica, el publico objetivo util y etiquetas de necesidad cotidiana.
    """
    blob = strip_accents(f"{title} {raw_category} {tags_text}").lower()

    def has_any(*words: str) -> bool:
        return any(w in blob for w in words)

    # 4. Automovil (evaluar primero términos automotrices específicos)
    if has_any(
        "automovil", "automotriz", "cajuela", "parabrisas", "salpicadero",
        "dash cam", "dashcam", "retrovisor", "llanta", "neumatico", "inflador",
        "arrancador", "car audio", "autoestereo", "para auto", "para coche", "para carro",
        "hidrolavadora", "compresor",
    ):
        if has_any("compresor", "inflador", "arrancador"):
            sub = "Compresores y emergencia auto"
        elif has_any("aspiradora", "hidrolavadora", "limpiador", "microfibra", "cera"):
            sub = "Limpieza automotriz"
        elif has_any("soporte", "cargador auto", "transmisor"):
            sub = "Soportes y carga para auto"
        elif has_any("organizador", "cajuela", "asiento"):
            sub = "Organizadores para auto"
        else:
            sub = "Seguridad y comodidad automotriz"
        return {
            "category": "Automóvil",
            "subcategory": sub,
            "audience": "Conductores de 40-50 años y familias: traslados cómodos, orden en cajuela y prevención en ruta.",
            "needs": ["auto-seguridad", "equipar auto y emergencias", "limpieza practica"],
        }

    # 5. Entretenimiento y hobbies (mascotas, juegos de mesa, libros, jardin, manualidades, TV)
    if has_any(
        "perro", "perros", "gato", "gatos", "mascota", "mascotas", "rascador", "arenero",
        "croqueta", "correa para", "collar antipulgas", "fancy pets", "nupec",
    ):
        return {
            "category": "Entretenimiento y hobbies",
            "subcategory": "Productos para mascotas",
            "audience": "Hogares con mascotas: cuidado práctico, higiene y entretenimiento en casa.",
            "needs": ["mascotas-hobbies", "cuidar mascota en casa"],
        }

    if has_any("juego de mesa", "juegos de mesa", "expansion de juego", "tablero", "cartas", "ajedrez", "domino", "rompecabezas"):
        return {
            "category": "Entretenimiento y hobbies",
            "subcategory": "Juegos de mesa",
            "audience": "Reuniones familiares y adultos 40-50 años: convivencia y agilidad mental sin pantallas.",
            "needs": ["mascotas-hobbies", "convivir en familia y tiempo libre", "regalo practico"],
        }

    if has_any("libro ", "libros", "diccionario", "sopa de letras", "lectura", "lectoescritura", "enciclopedi", "cuaderno de dibujo", "acuarela", "manualidad", "canson", "fabriano"):
        sub = "Herramientas para manualidades" if has_any("acuarela", "dibujo", "manualidad", "pintura", "pincel", "canson", "fabriano") else "Libros y lectura"
        return {
            "category": "Entretenimiento y hobbies",
            "subcategory": sub,
            "audience": "Lectores, aprendizaje continuo y pasatiempos creativos relajantes en casa.",
            "needs": ["mascotas-hobbies", "lectura y pasatiempos", "regalo practico"],
        }

    if has_any("jardin", "jardineria", "maceta", "manguera", "poda", "invernadero", "carpa plegable", "camping", "campismo", "alberca", "asador", "parrilla carbon"):
        return {
            "category": "Entretenimiento y hobbies",
            "subcategory": "Jardinería y exterior",
            "audience": "Personas de 40-50 años que disfrutan cuidar jardín, terraza y reuniones de fin de semana.",
            "needs": ["mascotas-hobbies", "jardin y terraza", "orden-hogar"],
        }

    if has_any("soporte tv", "soporte para pantalla", "antena tv", "control remoto", "streaming", "hdmi", "barra de sonido", "proyector"):
        return {
            "category": "Entretenimiento y hobbies",
            "subcategory": "Accesorios para televisión",
            "audience": "Entretenimiento en sala y recámara: mejor imagen, sonido y montaje seguro de TV.",
            "needs": ["mascotas-hobbies", "audio-gadgets", "mejorar sala y tv"],
        }

    # 3. Bienestar y cuidado personal
    if has_any(
        "masajeador", "masaje", "almohada", "cervical", "ortopedic", "antifaz", "descanso",
        "sabanas", "bamboo", "colcha", "edredon", "difusor", "aromaterapia", "relajacion",
        "rasuradora", "recortadora", "secadora de cabello", "alaciadora", "cepillo facial",
        "cuidado personal", "liga de resistencia", "mancuerna", "tapete yoga", "ejercicio",
        "banco para ejercicio", "rodillo", "estirador", "compresion",
    ):
        if has_any("masajeador", "masaje", "relajacion", "estirador"):
            sub = "Masajeadores y relajación"
        elif has_any("almohada", "cervical", "antifaz", "sabanas", "colcha", "edredon", "descanso"):
            sub = "Almohadas y descanso"
        elif has_any("ejercicio", "yoga", "mancuerna", "liga", "entrenamiento"):
            sub = "Ejercicio ligero en casa"
        else:
            sub = "Cuidado personal"
        return {
            "category": "Bienestar y cuidado personal",
            "subcategory": sub,
            "audience": "Adultos de 40-50 años: descanso reparador, alivio de tensión muscular y bienestar diario.",
            "needs": ["descanso-bienestar", "aliviar tension y descansar mejor", "ejercicio ligero"],
        }

    # 7. Moda y accesorios
    if has_any(
        "cartera", "tarjetero", "billetera", "monedero", "bolsa ", "bolso", "crossbody",
        "tote bag", "shoulder bag", "clutch", "hobo", "satchel", "lentes", "gafas",
        "reloj analogo", "reloj cuarzo", "reloj casual", "reloj para dama", "reloj para caballero",
        "alhajero", "neceser", "paraguas", "llavero", "porta pasaporte", "cinturon",
    ) and not has_any("smartwatch", "reloj inteligente", "smartband"):
        if has_any("cartera", "tarjetero", "billetera", "monedero"):
            sub = "Carteras y tarjeteros"
        elif has_any("lentes", "gafas"):
            sub = "Lentes y protección solar/azul"
        elif has_any("reloj"):
            sub = "Relojes económicos"
        elif has_any("bolsa", "bolso", "crossbody", "tote", "shoulder", "clutch", "hobo", "satchel"):
            sub = "Bolsas prácticas"
        else:
            sub = "Accesorios prácticos diarios"
        return {
            "category": "Moda y accesorios",
            "subcategory": sub,
            "audience": "Uso cotidiano ejecutivo y casual (40-50 años): accesorios durables, sobrios y funcionales.",
            "needs": ["moda-uso-diario", "regalo practico", "uso diario y viajes"],
        }

    # 6. Oficina y productividad
    if has_any(
        "escritorio", "silla de oficina", "silla ergonomica", "librero", "soporte laptop",
        "base para laptop", "reposapies", "cojin lumbar", "lampara de escritorio",
        "organizador de escritorio", "mochila", "backpack", "back pack", "portafolio",
        "archivero", "papeleria", "calculadora", "pizarron", "agenda", "libreta",
    ):
        if has_any("mochila", "backpack", "back pack", "portafolio"):
            sub = "Mochilas y portafolios"
        elif has_any("lampara de escritorio", "lampara lectura"):
            sub = "Lámparas de escritorio"
        elif has_any("silla", "ergonomic", "lumbar", "soporte laptop", "base para laptop", "escritorio"):
            sub = "Ergonomía y mobiliario oficina"
        else:
            sub = "Organizadores y accesorios de escritorio"
        return {
            "category": "Oficina y productividad",
            "subcategory": sub,
            "audience": "Profesionales y trabajo en casa (40-50 años): postura cómoda, iluminación de lectura y orden.",
            "needs": ["oficina-ergonomia", "trabajar comodo en oficina", "orden-hogar"],
        }

    # 1. Tecnologia accesible
    if has_any(
        "audifono", "earbuds", "tws", "headset", "diadema bluetooth", "bocina", "speaker",
        "bafle", "smartwatch", "reloj inteligente", "smartband", "banda inteligente",
        "cargador", "power bank", "bateria portatil", "cable usb", "tipo c", "usb-c",
        "magsafe", "soporte celular", "funda", "teclado", "keychron", "mouse", "raton",
        "foco inteligente", "lampara inteligente", "wifi", "bluetooth", "microfono", "webcam",
        "raspberry", "pico", "sensor",
    ):
        if has_any("audifono", "earbuds", "tws", "headset", "diadema"):
            sub = "Audífonos Bluetooth"
        elif has_any("bocina", "speaker", "bafle"):
            sub = "Bocinas portátiles"
        elif has_any("smartwatch", "reloj inteligente", "smartband", "banda inteligente"):
            sub = "Smartwatches y smartbands"
        elif has_any("teclado", "keychron", "mouse", "raton"):
            sub = "Teclados y ratones"
        elif has_any("cargador", "power bank", "bateria portatil", "cable"):
            sub = "Cargadores y energía"
        elif has_any("foco inteligente", "lampara inteligente"):
            sub = "Iluminación inteligente"
        else:
            sub = "Accesorios para celular y dispositivos"
        return {
            "category": "Tecnología accesible",
            "subcategory": sub,
            "audience": "Usuarios prácticos de 40-50 años: conectividad sencilla, batería durable y llamadas claras.",
            "needs": ["audio-gadgets", "escuchar musica y llamadas claras", "bateria y carga rapida"],
        }

    # 2. Hogar y comodidad (y fallback guiado por tienda)
    if has_any("cafetera", "molino de cafe", "espumador", "hervidor", "tetera"):
        sub = "Cafeteras y café en casa"
    elif has_any("bascula", "gramera"):
        sub = "Básculas digitales y de cocina"
    elif has_any("ventilador", "purificador", "calefactor", "deshumidificador"):
        sub = "Ventiladores y confort climático"
    elif has_any("trapeador", "mop", "aspiradora", "limpieza", "cepillo limpiador"):
        sub = "Limpieza práctica del hogar"
    elif has_any("lampara", "reflector", "linterna", "tira led", "luz led", "iluminacion"):
        sub = "Iluminación LED"
    elif has_any("herramienta", "desarmador", "taladro", "llave", "multimetro", "escalera"):
        sub = "Herramientas domésticas"
    elif has_any("organizador", "hermetico", "contenedor", "alacena", "estante", "especiero", "cerealero"):
        sub = "Organizadores de hogar y cocina"
    elif has_any("sarten", "olla", "cocina", "termo", "licuadora", "freidora", "utensilio", "jarra"):
        sub = "Accesorios prácticos de cocina"
    else:
        cat_out = default_category if default_category in OFFICIAL_CATEGORIES else "Hogar y comodidad"
        return {
            "category": cat_out,
            "subcategory": "Artículos prácticos cotidianos",
            "audience": "Hogar y vida diaria (40-50 años): soluciones funcionales con buena relación calidad-precio.",
            "needs": ["orden-hogar", "ahorrar tiempo en casa", "uso diario"],
        }

    return {
        "category": "Hogar y comodidad",
        "subcategory": sub,
        "audience": "Adultos de 40-50 años y hogar: orden práctico, ahorro de tiempo en cocina y comodidad diaria.",
        "needs": ["orden-hogar", "ordenar casa y cocina", "comodidad en casa"],
    }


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
    image_url: str = ""
    description: str = ""
    features: List[str] = field(default_factory=list)
    tags_text: str = ""
    description_verified: bool = False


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
            f"robots.txt en {p.netloc} prohibe '{p.path}'. Usa API oficial o feed RSS autorizado."
        )


def http_get_conditional(
    url: str,
    *,
    user_agent: str,
    etag: Optional[str] = None,
    last_modified: Optional[str] = None,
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

        raw_ptype = clean_text(p.get("product_type") or "", 90)
        if is_virtual_or_service_item(title, raw_ptype):
            continue

        variants: List[RawVariant] = []
        avail_prices: List[Decimal] = []
        all_prices: List[Decimal] = []
        avail_Pairs: List[Tuple[Decimal, Optional[Decimal]]] = []
        all_cmp_prices: List[Decimal] = []

        for v in p.get("variants", []) or []:
            if not isinstance(v, dict):
                continue
            try:
                vp = parse_decimal_price(v.get("price"))
            except ValueError:
                continue
            v_avail = bool(v.get("available", False))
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
                avail_prices.append(vp)
                avail_Pairs.append((vp, v_cmp))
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

        if avail_Pairs:
            # Elegir la variante disponible de menor precio y su compare_at asociado real
            avail_Pairs.sort(key=lambda pair: (pair[0], -(pair[1] or Decimal("0"))))
            best_price, paired_cmp = avail_Pairs[0]
            best_cmp = paired_cmp
            if best_cmp is None:
                valid_cmps = [cp for vp2, cp in avail_Pairs if cp and cp > best_price]
                best_cmp = max(valid_cmps) if valid_cmps else None
        else:
            best_price = min(all_prices)
            valid_cmps = [cp for cp in all_cmp_prices if cp > best_price]
            best_cmp = max(valid_cmps) if valid_cmps else None

        is_avail = any(v.available for v in variants)
        avail_count = sum(1 for v in variants if v.available)
        avail_str = (
            "out_of_stock"
            if not is_avail
            else ("limited" if len(variants) > 2 and avail_count == 1 else "in_stock")
        )
        prod_url = urljoin(base_url.rstrip("/") + "/", f"products/{handle}") if handle else base_url

        img_src = ""
        imgs = p.get("images")
        if isinstance(imgs, list) and imgs and isinstance(imgs[0], dict):
            img_src = normalize_image_url(imgs[0].get("src"), base_url)
        elif isinstance(p.get("image"), dict):
            img_src = normalize_image_url(p["image"].get("src"), base_url)

        tags_raw = p.get("tags")
        tags_txt = (
            " ".join(str(t) for t in tags_raw)
            if isinstance(tags_raw, list)
            else str(tags_raw or "")
        )
        desc, feats, desc_ok = extract_description_and_features(
            p.get("body_html"), tags_raw, raw_ptype
        )

        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=best_price,
                currency=str(p.get("currency") or currency_fallback).upper(),
                product_url=prod_url,
                brand=clean_text(p.get("vendor") or "", 90),
                category=raw_ptype.lower() or "general",
                compare_at_price=best_cmp,
                availability=avail_str,
                variants=variants,
                image_url=img_src,
                description=desc,
                features=feats,
                tags_text=clean_text(tags_txt, 240),
                description_verified=desc_ok,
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
                image_url=img_u,
                description=desc,
                features=feats,
                description_verified=desc_ok,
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
        items.append(
            RawItem(
                external_id=pid,
                name=title,
                price=m.group(1),
                currency=(m.group(2) or currency_fallback).upper(),
                product_url=full_url,
                category=clean_text(node.findtext("category") or "general", 80).lower() or "general",
                availability="in_stock",
                image_url=img_u,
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
    elif vendor_disc >= Decimal("10"):
        vendor_claim_only = True
        disc_pts = min(24, int(round(float(vendor_disc) * 0.45)))
        explanations.append(
            f"+{disc_pts} pts: Oferta activa en tienda oficial (-{vendor_disc}% vs precio regular)."
        )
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
        explanations.append("+8 pts relevancia: Dentro del rango de presupuesto ideal ($100-$1,500 MXN).")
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


def curate_and_enrich_catalog(
    candidates: List[Dict[str, Any]],
    catalog_cfg: Dict[str, Any],
    pinned_ids: Set[str],
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Filtra por presupuesto ($100-$2,000 MXN), exige descuento real activo, deduplica
    URLs y clones de color/talla, equilibra las 7 categorias hasta la capacidad objetivo
    y calcula insignias comerciales + alternativas economicas verificadas.
    """
    max_products = int(catalog_cfg.get("max_catalog_products", 1000))
    max_per_store = int(catalog_cfg.get("max_products_per_store", 220))
    min_price = float(catalog_cfg.get("min_price_mxn", 100.0))
    ideal_max = float(catalog_cfg.get("ideal_max_price_mxn", 1500.0))
    max_price = float(catalog_cfg.get("max_price_mxn", 2000.0))
    min_disc = float(catalog_cfg.get("min_discount_pct", 5.0))
    req_disc = bool(catalog_cfg.get("require_discount", True))
    req_stock = bool(catalog_cfg.get("require_in_stock", True))
    req_img = bool(catalog_cfg.get("require_image", True))

    stats = {
        "raw_scanned": len(candidates),
        "filtered_out_of_stock": 0,
        "filtered_out_of_budget": 0,
        "filtered_no_discount": 0,
        "filtered_missing_media": 0,
        "duplicates_removed": 0,
    }

    eligible: List[Dict[str, Any]] = []
    for prod in candidates:
        is_pinned = str(prod.get("external_id")) in pinned_ids
        if not is_pinned:
            if prod.get("currency") != "MXN" and not prod.get("include_non_mxn", False):
                stats["filtered_out_of_budget"] += 1
                continue
            if req_stock and prod.get("availability") == "out_of_stock":
                stats["filtered_out_of_stock"] += 1
                continue
            price_f = float(prod.get("current_price") or 0)
            if price_f < min_price or price_f > max_price:
                stats["filtered_out_of_budget"] += 1
                continue
            eff_disc = float(prod.get("effective_discount_pct") or 0)
            if req_disc and eff_disc < min_disc:
                stats["filtered_no_discount"] += 1
                continue
            if req_img and not prod.get("image_url"):
                stats["filtered_missing_media"] += 1
                continue

        price_f = float(prod.get("current_price") or 0)
        eff_disc = float(prod.get("effective_discount_pct") or 0)
        savings = float(prod.get("savings_mxn") or 0)
        rel = float(prod.get("reliability_score") or 0.92)
        ideal_bonus = 10.0 if (min_price <= price_f <= ideal_max) else 2.0
        desc_bonus = 3.0 if prod.get("description_verified") else 0.0
        prod["_value_rank"] = round(
            eff_disc * 1.4 + min(18.0, savings / 35.0) + rel * 12.0 + ideal_bonus + desc_bonus,
            3,
        )
        eligible.append(prod)

    # Ordenar candidatos de mayor valor comercial / descuento a menor antes de deduplicar
    eligible.sort(
        key=lambda p: (
            str(p.get("external_id")) in pinned_ids,
            p.get("_value_rank", 0.0),
            p.get("effective_discount_pct", 0.0),
            -float(p.get("current_price", 0.0)),
        ),
        reverse=True,
    )

    seen_urls: Set[str] = set()
    seen_sigs: Set[str] = set()
    deduped: List[Dict[str, Any]] = []
    for p in eligible:
        u_key = canonical_url(p.get("product_url", ""))
        sig_key = build_dedup_signature(p.get("brand", ""), p.get("name", ""))
        if (u_key and u_key in seen_urls) or sig_key in seen_sigs:
            stats["duplicates_removed"] += 1
            continue
        if u_key:
            seen_urls.add(u_key)
        seen_sigs.add(sig_key)
        deduped.append(p)

    # Seleccion estratificada: Fase 1 garantiza diversidad en las 7 categorias y tiendas
    selected: List[Dict[str, Any]] = []
    selected_keys: Set[str] = set()
    store_counts: Dict[str, int] = defaultdict(int)

    # 1a. Pinned items siempre adentro
    for p in deduped:
        if str(p.get("external_id")) in pinned_ids:
            selected.append(p)
            selected_keys.add(p["key"])
            store_counts[p["store_slug"]] += 1

    # 1b. Cuota equilibrada por categoria con intercalado round-robin entre tiendas
    by_cat_store: Dict[str, Dict[str, List[Dict[str, Any]]]] = defaultdict(lambda: defaultdict(list))
    for p in deduped:
        if p["key"] not in selected_keys:
            by_cat_store[p["category"]][p["store_slug"]].append(p)

    per_cat_floor = max(40, max_products // (len(OFFICIAL_CATEGORIES) + 2))
    for cat in OFFICIAL_CATEGORIES:
        store_buckets = by_cat_store.get(cat, {})
        if not store_buckets:
            continue
        added_in_cat = 0
        idx_map = {st: 0 for st in store_buckets}
        active_stores = sorted(store_buckets.keys())
        while active_stores and added_in_cat < per_cat_floor and len(selected) < max_products:
            next_active: List[str] = []
            for st in active_stores:
                if len(selected) >= max_products or added_in_cat >= per_cat_floor:
                    break
                if store_counts[st] >= max_per_store:
                    continue
                pos = idx_map[st]
                bucket = store_buckets[st]
                if pos < len(bucket):
                    cand = bucket[pos]
                    idx_map[st] = pos + 1
                    if cand["key"] not in selected_keys:
                        selected.append(cand)
                        selected_keys.add(cand["key"])
                        store_counts[st] += 1
                        added_in_cat += 1
                    if idx_map[st] < len(bucket):
                        next_active.append(st)
            active_stores = next_active

    # Fase 2: Rellenar hasta max_products con los mejores descuentos globales respetando max_per_store
    for p in deduped:
        if len(selected) >= max_products:
            break
        if p["key"] in selected_keys:
            continue
        st = p["store_slug"]
        if store_counts[st] >= max_per_store:
            continue
        selected.append(p)
        selected_keys.add(p["key"])
        store_counts[st] += 1

    # Fase 2b: Si aun hay capacidad (< max_products) y sobran descuentos unicos reales, relajar tope por tienda
    if len(selected) < max_products:
        for p in deduped:
            if len(selected) >= max_products:
                break
            if p["key"] in selected_keys:
                continue
            selected.append(p)
            selected_keys.add(p["key"])
            store_counts[p["store_slug"]] += 1

    # Fase 3: Enriquecimiento de Inteligencia Comercial (insignias y alternativas economicas)
    by_subcat: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for p in selected:
        by_subcat[p.get("subcategory") or p["category"]].append(p)

    subcat_medians: Dict[str, float] = {}
    subcat_cheapest: Dict[str, List[Dict[str, Any]]] = {}
    for sub, plist in by_subcat.items():
        prices = sorted(float(x["current_price"]) for x in plist)
        subcat_medians[sub] = float(median(prices)) if prices else 0.0
        subcat_cheapest[sub] = sorted(
            plist,
            key=lambda x: (float(x["current_price"]), -float(x.get("effective_discount_pct", 0))),
        )

    for p in selected:
        sub = p.get("subcategory") or p["category"]
        cur_p = float(p["current_price"])
        eff_d = float(p.get("effective_discount_pct") or 0)
        med_p = subcat_medians.get(sub, cur_p)
        badges: List[str] = []

        if eff_d >= 25.0 and cur_p <= max(med_p * 1.05, 599.0):
            badges.append("Mejor relación calidad-precio")
        if 100.0 <= cur_p <= 399.0 and eff_d >= 18.0:
            badges.append("Mejor opción económica")
        if p["category"] == "Hogar y comodidad" and eff_d >= 22.0 and cur_p <= ideal_max:
            badges.append("Mejor opción para el hogar")
        if p["category"] == "Tecnología accesible" and eff_d >= 22.0 and cur_p <= ideal_max:
            badges.append("Mejor accesorio tecnológico")
        if (
            p["category"] in {
                "Bienestar y cuidado personal",
                "Automóvil",
                "Oficina y productividad",
                "Moda y accesorios",
                "Entretenimiento y hobbies",
            }
            and eff_d >= 22.0
            and cur_p <= 1200.0
        ):
            badges.append("Mejor compra práctica")

        # Buscar alternativa mas economica real dentro de la misma subcategoria
        cheaper_alt = None
        for cand_alt in subcat_cheapest.get(sub, []):
            if cand_alt["key"] == p["key"]:
                continue
            alt_p = float(cand_alt["current_price"])
            if alt_p <= cur_p * 0.75 and (cur_p - alt_p) >= 70.0:
                cheaper_alt = {
                    "key": cand_alt["key"],
                    "name": cand_alt["name"],
                    "price": round(alt_p, 2),
                    "store_name": cand_alt["store_name"],
                    "discount_pct": round(float(cand_alt.get("effective_discount_pct") or 0), 1),
                    "savings_vs_current": round(cur_p - alt_p, 2),
                }
                break

        p["cheaper_alternative"] = cheaper_alt
        if not badges and eff_d >= 15.0:
            badges.append("Descuento verificado en tienda")
        p["badges"] = badges[:3]
        p.pop("_value_rank", None)
        p.pop("reliability_score", None)
        p.pop("include_non_mxn", None)

    # Orden final predeterminado: mejores descuentos y mayor score
    selected.sort(
        key=lambda x: (
            float(x.get("effective_discount_pct") or 0),
            int(x.get("deal_score") or 0),
            -float(x.get("current_price") or 0),
        ),
        reverse=True,
    )

    cat_dist: Dict[str, int] = {c: 0 for c in OFFICIAL_CATEGORIES}
    price_buckets = {
        "100_399": 0,
        "400_799": 0,
        "800_1500": 0,
        "1501_2000": 0,
        "gt_2000_pinned": 0,
    }
    store_dist: Dict[str, int] = defaultdict(int)
    disc_values: List[float] = []

    for p in selected:
        cat_dist[p["category"]] = cat_dist.get(p["category"], 0) + 1
        store_dist[p["store_name"]] += 1
        cp = float(p["current_price"])
        if cp < 400:
            price_buckets["100_399"] += 1
        elif cp < 800:
            price_buckets["400_799"] += 1
        elif cp <= 1500:
            price_buckets["800_1500"] += 1
        elif cp <= 2000:
            price_buckets["1501_2000"] += 1
        else:
            price_buckets["gt_2000_pinned"] += 1
        if float(p.get("effective_discount_pct") or 0) > 0:
            disc_values.append(float(p["effective_discount_pct"]))

    stats.update(
        {
            "curated_total": len(selected),
            "categories_active": sum(1 for v in cat_dist.values() if v > 0),
            "category_distribution": cat_dist,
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
            else "Sin historial previo verificado"
        )
    )
    eff_d = max(float(deal.get("discount_percentage") or 0), float(deal.get("vendor_claimed_discount_pct") or 0))
    msg_html = (
        f"<b>[{html.escape(deal['priority'])}] Oportunidad — Score {deal['score']}/100</b>\n"
        f"<b>Producto:</b> {html.escape(deal['product_name'])}\n"
        f"<b>Tienda:</b> {html.escape(deal['store_name'])}\n"
        f"<b>Precio actual:</b> ${deal['current_price']} {html.escape(deal['currency'])}\n"
        f"<b>Referencia:</b> {html.escape(prev_txt)}\n"
        f"<b>Descuento:</b> -{eff_d:.1f}%\n"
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
    parser_fn = PARSERS[connector_type]
    currency_fb = s_cfg.get("currency_fallback", "MXN")

    if not s_mem["enabled"]:
        s_mem["health_status"] = "DISABLED"
        return {"slug": slug, "s_mem": s_mem, "status": "DISABLED", "items": [], "run": None}

    if s_mem.get("backoff_until") and not force_ignore_etag:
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

    try:
        all_items = parser_fn(body, base_url, currency_fb)
    except Exception as exc:
        err_clean = f"Respuesta no parseable como catalogo ({redact_secrets(str(exc))[:180]})"
        fails = int(s_mem.get("consecutive_failures", 0)) + 1
        s_mem.update(
            {
                "consecutive_failures": fails,
                "health_status": "DEGRADED",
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
                "http_status": status_code,
                "duration_ms": latency_ms,
                "products_checked": 0,
                "deals_detected": 0,
                "error_detail": err_clean,
            },
        }

    total_latency = latency_ms
    if connector_type == "shopify_public" and max_pages > 1 and len(all_items) >= 200:
        seen_ext = {it.external_id for it in all_items}
        for page_num in range(2, max_pages + 1):
            time.sleep(0.15)
            page_url = build_paginated_feed_url(feed_url, page_num)
            try:
                p_status, p_body, _, p_ms = http_get_conditional(
                    page_url, user_agent=DEFAULT_UA
                )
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
                if len(p_items) < 200 or new_cnt == 0:
                    break
            except Exception:
                break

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

    # Si el catalogo previo tiene menos del 50% de la capacidad configurada, forzar lectura completa
    target_cap = int(catalog_cfg.get("max_catalog_products", 1000))
    if len(prev_products) < max(50, target_cap // 2):
        force_ignore_etag = True

    tg_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    tg_chats = [c.strip() for c in os.getenv("TELEGRAM_ALLOWED_CHAT_IDS", "").split(",") if c.strip()]
    alerts_dispatched_this_run = 0

    stores_cfg_list = cfg.get("stores", [])
    prepared_tasks: List[Tuple[Dict[str, Any], Dict[str, Any]]] = []
    for s_cfg in stores_cfg_list:
        slug = s_cfg["slug"]
        base_url, feed_url = resolve_store_urls(s_cfg)
        s_mem = dict(
            stores_state.get(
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
        )
        s_mem["name"] = s_cfg["name"]
        s_mem["enabled"] = bool(s_cfg.get("enabled", True))
        s_mem["base_url"] = base_url
        s_mem["feed_url"] = feed_url
        prepared_tasks.append((s_cfg, s_mem))

    fetch_results_by_slug: Dict[str, Dict[str, Any]] = {}
    max_workers = min(8, max(1, len(prepared_tasks)))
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

        if res["status"] in {"DISABLED", "BACKOFF"}:
            # Preservar productos previos de tiendas en backoff
            for pkey, old_p in prev_products.items():
                if old_p.get("store_slug") == slug:
                    cp_copy = dict(old_p)
                    cp_copy["reliability_score"] = float(s_cfg.get("reliability_score", 0.9))
                    cp_copy["include_non_mxn"] = bool(s_cfg.get("include_non_mxn", False))
                    all_candidates.append(cp_copy)
            continue

        if res["status"] in {"ERROR", "NOT_MODIFIED_304"}:
            if res["run"]:
                runs_list.insert(0, res["run"])
            for pkey, old_p in prev_products.items():
                if old_p.get("store_slug") == slug:
                    cp_copy = dict(old_p)
                    cp_copy["reliability_score"] = float(s_cfg.get("reliability_score", 0.9))
                    cp_copy["include_non_mxn"] = bool(s_cfg.get("include_non_mxn", False))
                    all_candidates.append(cp_copy)
            continue

        raw_items: List[RawItem] = res["items"]
        checked_cnt = 0
        deals_cnt = 0
        default_cat = s_cfg.get("default_category", "Hogar y comodidad")
        rel_score = float(s_cfg.get("reliability_score", 0.92))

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
                    reasons.append(
                        f"Oferta destacada -{eff_disc}% (${cur_price} {item.currency} vs ${ref_price} regular)"
                    )
                elif eff_disc >= Decimal("5"):
                    events.append("DISCOUNT_PROMO")
                    reasons.append(
                        f"Descuento activo -{eff_disc}% (${cur_price} {item.currency} vs ${ref_price} regular)"
                    )
                else:
                    events.append("NEW_PRODUCT")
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

                old_vars = {v["variant_id"]: v for v in existing.get("variants", []) if "variant_id" in v}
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
                history_list = history_list[-30:]

            profile = classify_commercial_profile(
                item.name, item.category, item.tags_text, default_cat
            )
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

            brand_clean = item.brand or s_cfg["name"].replace(" México", "").replace(" Oficial", "")
            prod_obj: Dict[str, Any] = {
                "key": pkey,
                "external_id": item.external_id,
                "store_slug": slug,
                "store_name": s_cfg["name"],
                "name": item.name,
                "brand": brand_clean,
                "category": profile["category"],
                "subcategory": profile["subcategory"],
                "raw_category": item.category,
                "description": item.description,
                "description_verified": item.description_verified,
                "features": item.features,
                "audience": profile["audience"],
                "needs": profile["needs"],
                "image_url": item.image_url,
                "current_price": float(cur_price),
                "previous_verified_price": float(prev_verified) if prev_verified else None,
                "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                "verified_discount_pct": float(verified_disc),
                "vendor_claimed_discount_pct": float(vendor_disc),
                "effective_discount_pct": float(eff_disc),
                "savings_mxn": float(savings_dec),
                "discount_source": disc_source,
                "deal_score": sb.total_score,
                "priority": sb.priority,
                "currency": item.currency,
                "product_url": canonical_url(item.product_url),
                "availability": item.availability,
                "variants_total": len(item.variants),
                "variants_available": sum(1 for v in item.variants if v.available),
                "variants": [asdict(v) for v in item.variants[:3]],
                "coupon_code": item.coupon_code,
                "target_price": float(target_p) if target_p else None,
                "budget_note": rule.get("note") if rule.get("allow_out_of_budget") else None,
                "last_checked_at": now_iso,
                "history": history_list,
                "reliability_score": rel_score,
                "include_non_mxn": bool(s_cfg.get("include_non_mxn", False)),
            }
            all_candidates.append(prod_obj)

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
                bucket = int(now.timestamp() // 3600) // max(1, dedup_hours)
                dedup_key = hashlib.sha256(
                    f"{pkey}|{primary_ev}|{cur_price:.2f}|{item.availability}|b{bucket}".encode("utf-8")
                ).hexdigest()[:32]

                if dedup_key not in seen_dedup:
                    deals_cnt += 1
                    pending_deals_by_key[pkey] = {
                        "dedup_key": dedup_key,
                        "product_key": pkey,
                        "product_name": item.name,
                        "brand": brand_clean,
                        "image_url": item.image_url,
                        "product_url": canonical_url(item.product_url),
                        "store_slug": slug,
                        "store_name": s_cfg["name"],
                        "category": profile["category"],
                        "subcategory": profile["subcategory"],
                        "event_type": primary_ev,
                        "priority": sb.priority,
                        "score": sb.total_score,
                        "current_price": float(cur_price),
                        "verified_previous_price": float(prev_verified) if prev_verified else None,
                        "listed_compare_at_price": float(cmp_price) if cmp_price else None,
                        "discount_percentage": float(verified_disc),
                        "vendor_claimed_discount_pct": float(vendor_disc),
                        "effective_discount_pct": float(eff_disc),
                        "savings_mxn": float(savings_dec),
                        "currency": item.currency,
                        "availability": item.availability,
                        "reason_summary": "; ".join(reasons)[:320],
                        "score_breakdown": asdict(sb),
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

    # Conservar y actualizar solo deals pertenecientes a productos validos del catalogo curado
    deals_list: List[Dict[str, Any]] = [
        d for d in prev_deals if d.get("product_key") in curated_products
    ]
    for p in curated_list:
        pkey = p["key"]
        if pkey in pending_deals_by_key:
            deal_obj = pending_deals_by_key[pkey]
            deal_obj["badges"] = p.get("badges", [])
            if deal_obj["dedup_key"] not in seen_dedup:
                seen_dedup.add(deal_obj["dedup_key"])
                deals_list.append(deal_obj)

    # Ordenar oportunidades por mejor descuento efectivo y score comercial
    deals_list.sort(
        key=lambda d: (
            int(d.get("score", 0)),
            float(d.get("effective_discount_pct", d.get("vendor_claimed_discount_pct", 0))),
            d.get("detected_at", ""),
        ),
        reverse=True,
    )

    if tg_token and tg_chats:
        for deal_obj in deals_list[:max_alerts]:
            if (
                deal_obj.get("detected_at") == now_iso
                and PRIORITY_RANK.get(deal_obj["priority"], 1) >= PRIORITY_RANK.get(min_prio_name, 2)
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
                            "product_name": deal_obj["product_name"],
                            "priority": deal_obj["priority"],
                            "confirmation": cf,
                        },
                    )

    new_state = {
        "generated_at": now_iso,
        "engine_version": "2.0.0",
        "telegram_configured": bool(tg_token and tg_chats),
        "catalog_summary": catalog_stats,
        "stores": stores_state,
        "products": curated_products,
        "deals": deals_list[:250],
        "runs": runs_list[:80],
        "alerts": alerts_list[:60],
    }
    state_path.parent.mkdir(parents=True, exist_ok=True)
    # Serializacion compacta UTF-8 para minimizar peso de descarga en redes moviles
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
        f"[OK] Ciclo Cloud v2 completado ({st['generated_at']}): "
        f"tiendas={len(st['stores'])} escaneados={cs.get('raw_scanned', 0)} "
        f"catalogo_curado={len(st['products'])} desc_promedio={cs.get('avg_discount_pct', 0)}% "
        f"ofertas_top={len(st['deals'])}"
    )
