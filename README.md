# Shopping Intelligence 2.0 — Plataforma de Inteligencia Comercial y Comparación Multitienda en México

Plataforma estática serverless de vigilancia comercial periódica, comparación multitienda de precios (con cálculo de envío y verificación por `EAN/UPC`, `Modelo` y `Set LEGO`) y apartado especial **`REYES MAGOS 👑 | Encuentra el regalo perfecto`**, publicada en `https://ivanosiris.github.io/shopping-intelligence/`.

## Arquitectura y Módulos

- **`config/stores.json`**: Configuración de parámetros de presupuesto (`$100` a `$2,000 MXN` preferente), matriz de investigación comercial (Niveles 1, 2 y 3) y conectores activos (`vtex_public`, `shopify_public`, `mercadolibre_api`, `amazon_paapi5`, `json_feed`, `rss_feed`).
- **`engine/monitor_cloud.py`**: Motor Python 3.11+ (stdlib pura, 0 dependencias externas) ejecutado cada 30 minutos por GitHub Actions con validación `robots.txt`, protección anti-SSRF/XXE, extracción de `EAN/SKU/Modelo/Vendedor`, agrupación multitienda exacta vs. alternativas similares y curación de hasta 1,000 productos reales.
- **`docs/`**: Aplicación web Mobile-First (`index.html`, `css/dashboard-v2.css`, `js/app-v2.js`, `data/state.json`, `robots.txt`, `sitemap.xml`) con renderizado progresivo de 24 tarjetas en el DOM, lazy loading de imágenes optimizadas y SEO técnico (`Schema.org` JSON-LD).
- **`tests/test_cloud_engine.py`**: Suite automatizada `pytest` ejecutada antes de cada actualización de datos en CI/CD.

## Cómo mantener y ampliar el catálogo

1. **Agregar un comercio público Shopify o VTEX:** Edita `config/stores.json` añadiendo un objeto en `"stores"` con `"connector_type": "shopify_public"` o `"vtex_public"`, su `"domain"`, `"tier"` y opcionalmente `"free_shipping_min_mxn"` / `"standard_shipping_mxn"` cuando la tarifa de envío sea pública y verificable.
2. **Activar conectores oficiales Nivel 1 con credenciales (sin exponer llaves en código):**
   - **Amazon México (PA-API 5.0):** En *Settings -> Secrets and variables -> Actions*, registra `AMAZON_PAAPI_ACCESS_KEY`, `AMAZON_PAAPI_SECRET_KEY` y `AMAZON_PAAPI_PARTNER_TAG` (y pásalos como variables `env:` en `.github/workflows/monitor.yml`).
   - **Mercado Libre México (OAuth 2.0):** Registra `MELI_ACCESS_TOKEN` o `MELI_CLIENT_ID` y `MELI_CLIENT_SECRET`.
3. **Activar alertas Telegram:** Registra `TELEGRAM_BOT_TOKEN` y `TELEGRAM_ALLOWED_CHAT_IDS` en *Repository Secrets*.
4. **Ejecutar pruebas locales:** `PYTHONPATH=. pytest -v` y `node --check docs/js/app-v2.js`.
