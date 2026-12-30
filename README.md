# OSIRIS Shopping Intelligence México 3.0

Plataforma de inteligencia comercial, monitoreo automatizado cada 30 minutos y comparación verificable de precios en pesos mexicanos (`MXN`), desarrollada bajo la arquitectura e identidad visual **OSIRIS v3.0**.

- **Aplicación Web / PWA en Producción:** `https://ivanosiris.github.io/shopping-intelligence/` (soporte nativo para `?hl=es-ES`, `?tab=reyes`, `?tab=comparador`, `?tab=radar`)

## Capacidades Principales (v3.0.0)

1. **Identidad Visual Oficial OSIRIS v3.0 & PWA Instalable:**
   - Logotipo vectorial dinámico OSIRIS v3.0 en cabecera y pie de página con adaptación cromática automática entre modo oscuro (*Acoustic Obsidian* `#0A0B0E` + `#FF5500`) y modo claro (*Paper* `#F5F2EB` + `#DF4600`), cumpliendo contraste WCAG 2.1 AA.
   - Aplicación Web Progresiva (`manifest.webmanifest` + `sw.js`) con política **Network-First** estricta para HTML y `data/state.json` (garantizando precios frescos en línea y respaldo transparente sin conexión).
2. **Motor Multitienda v3.0 (`engine/monitor_cloud.py` + `config/stores.json`):**
   - **45 conectores comerciales auditados** en México (`VTEX`, `Shopify`, `Amazon PA-API 5.0` con firma AWS SigV4 y `Mercado Libre REST API` OAuth 2.0).
   - **Validación GS1 Módulo-10** sobre códigos `GTIN / EAN-13 / UPC-A`, extracción de sets LEGO de 5 dígitos (`10000–79999`), guardia anti-fusión de accesorios/refacciones y techo ampliado a **1,100 productos únicos reales en MXN**.
   - **Pipeline Multimedia Dual (`360px` + `720px`):** Miniaturas ligeras `360px` para carga instantánea en tarjetas móviles y galería de estudio `720px` (`gallery[]`) en el cajón interactivo **Ficha HD**.
3. **Sección Especial Integrada `REYES MAGOS 👑`:**
   - Catálogo unificado con hasta **320 juguetes y regalos reales** clasificados en **14 categorías infantiles**, **5 rangos de edad** y **5 escalones de presupuesto** (desde `< $200 MXN`).
4. **Herramientas Comerciales en Cliente (Zero-Backend):**
   - **Mi Radar Guardado:** Vigilancia local de favoritos con cálculo de presupuesto acumulado, detección automática de caídas de precio respecto al momento de guardado y exportación en 1 toque para WhatsApp / Telegram.
   - **Enlaces Profundos Compartibles:** Sincronización limpia de filtros en URL (`history.replaceState`) preservando `?hl=es-ES`.

## Ejecución Local y Suite QA (14 Pruebas)

```bash
PYTHONPATH=. pytest -v
python3 -m engine.monitor_cloud
```
