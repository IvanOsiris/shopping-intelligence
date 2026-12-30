# Shopping Intelligence v2.0 — Expansión Comercial en México

Plataforma autónoma de inteligencia comercial y vigilancia de descuentos reales 24/7 operando en la nube con **GitHub Actions**, **GitHub Pages** y **Telegram Bot**, optimizada para dispositivos móviles y escritorio sin servidores ni bases de datos pesadas.

## Capacidades principales (v2.0)

- **Catálogo curado de hasta 1,000 productos reales con descuento activo en México** (`$100` a `$2,000 MXN`, priorizando `$100` a `$1,500 MXN`).
- **7 categorías comerciales prioritarias:** Tecnología accesible, Hogar y comodidad, Bienestar y cuidado personal, Automóvil, Entretenimiento y hobbies, Oficina y productividad, y Moda y accesorios.
- **Inteligencia comercial determinista (sin simular IA inexistente):**
  - Deduplicación automática de URLs y variantes clonadas por color o talla.
  - Diferenciación transparente entre baja histórica verificada y precio tachado publicado por tienda.
  - Etiquetas de recomendación (*Mejor relación calidad-precio*, *Mejor opción económica*, *Mejor opción para el hogar*, *Mejor accesorio tecnológico*, *Mejor compra práctica*).
  - Detección automática de **alternativas económicas** dentro de la misma subcategoría y **comparador lado a lado** de hasta 3 productos.
- **Alto rendimiento móvil:** Renderizado progresivo en lotes de 24 tarjetas en el DOM, imágenes CDN redimensionadas con `loading="lazy"` y búsqueda pre-indexada insensible a acentos (`< 5 ms`).

## Estructura del repositorio

- `config/stores.json`: Parámetros de presupuesto, descuentos mínimos y conectores de tiendas oficiales en México.
- `engine/monitor_cloud.py`: Motor serverless Python 3.11+ (stdlib pura) con consultas concurrentes, verificación `robots.txt`, protección anti-SSRF/XXE, curación y scoring `0-100`.
- `docs/`: Interfaz web estática Mobile-First (`index.html`, `css/dashboard.css`, `js/app.js`, `data/state.json`).
- `tests/test_cloud_engine.py`: Suite automatizada de pruebas unitarias, de curación y de seguridad ejecutada en cada ciclo CI/CD.
- `.github/workflows/monitor.yml`: Pipeline autónomo cada 30 minutos + disparo manual desde el celular.
