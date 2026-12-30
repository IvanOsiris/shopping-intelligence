# Shopping Intelligence — Cloud Mobile Edition

Plataforma autónoma de vigilancia comercial 24/7 diseñada para operar gratis en la nube mediante GitHub Actions, GitHub Pages y Telegram Bot, administrable desde el celular sin necesidad de PC ni servidor propio.

## Cómo usarla desde tu celular

1. **Abrir el Dashboard Móvil:** Visita la página publicada en GitHub Pages (`ivanosiris.github.io/shopping-intelligence/`).
2. **Lanzar un escaneo inmediato:** Entra a la pestaña **Actions** -> **Shopping Intelligence Cloud Monitor** -> **Run workflow**.
3. **Editar tiendas o precios objetivo:** Abre y edita `config/stores.json` desde GitHub en tu navegador móvil.
4. **Activar alertas en Telegram:** En **Settings -> Secrets and variables -> Actions**, agrega `TELEGRAM_BOT_TOKEN` y `TELEGRAM_ALLOWED_CHAT_IDS`.
