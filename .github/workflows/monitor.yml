name: Shopping Intelligence Cloud Monitor

on:
  schedule:
    - cron: '*/30 * * * *'
  workflow_dispatch:
    inputs:
      force_refresh:
        description: 'Ignorar cache ETag y forzar barrido completo'
        required: false
        default: 'false'
        type: choice
        options:
          - 'false'
          - 'true'
      send_test_telegram:
        description: 'Enviar mensaje inmediato de prueba a Telegram para verificar secretos'
        required: false
        default: 'false'
        type: choice
        options:
          - 'false'
          - 'true'
  push:
    branches:
      - main
    paths:
      - 'config/stores.json'
      - 'engine/**'
      - 'tests/**'
      - 'docs/index.html'
      - 'docs/manifest.webmanifest'
      - 'docs/sw.js'
      - 'docs/css/**'
      - 'docs/js/**'
      - '.github/workflows/monitor.yml'

permissions:
  contents: write
  pages: write
  id-token: write

concurrency:
  group: shopping-intelligence-monitor
  cancel-in-progress: false

jobs:
  monitor-and-publish:
    if: github.actor != 'github-actions[bot]'
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'

      - name: Run automated QA suite (18 unit & security tests)
        run: |
          pip install --quiet pytest
          PYTHONPATH=. pytest -v

      - name: Run OSIRIS Shopping Intelligence Engine v3.1
        env:
          TELEGRAM_BOT_TOKEN: ${{ secrets.TELEGRAM_BOT_TOKEN }}
          TELEGRAM_ALLOWED_CHAT_IDS: ${{ secrets.TELEGRAM_ALLOWED_CHAT_IDS }}
          AMAZON_PAAPI_ACCESS_KEY: ${{ secrets.AMAZON_PAAPI_ACCESS_KEY }}
          AMAZON_PAAPI_SECRET_KEY: ${{ secrets.AMAZON_PAAPI_SECRET_KEY }}
          AMAZON_PAAPI_PARTNER_TAG: ${{ secrets.AMAZON_PAAPI_PARTNER_TAG }}
          MELI_ACCESS_TOKEN: ${{ secrets.MELI_ACCESS_TOKEN }}
          MELI_CLIENT_ID: ${{ secrets.MELI_CLIENT_ID }}
          MELI_CLIENT_SECRET: ${{ secrets.MELI_CLIENT_SECRET }}
          MELI_REFRESH_TOKEN: ${{ secrets.MELI_REFRESH_TOKEN }}
          SI_FORCE_REFRESH: ${{ inputs.force_refresh || 'false' }}
          SI_SEND_TEST_TELEGRAM: ${{ inputs.send_test_telegram || 'false' }}
        run: |
          python3 -m engine.monitor_cloud

      - name: Generate Operational Telemetry & Secrets Audit Summary
        run: |
          python3 - << 'PYEOF' >> "$GITHUB_STEP_SUMMARY"
          import gzip, json
          from pathlib import Path
          p = Path("docs/data/state.json")
          raw = p.read_bytes()
          gz = gzip.compress(raw)
          st = json.loads(raw.decode("utf-8"))
          cs = st.get("catalog_summary", {})
          stores_map = st.get("stores") or {}
          stores = list(stores_map.values())
          healthy = sum(1 for s in stores if s.get("health_status") == "HEALTHY")
          auth_req = sum(1 for s in stores if s.get("health_status") == "AUTH_REQUIRED")
          degraded = sum(1 for s in stores if s.get("health_status") not in ("HEALTHY", "AUTH_REQUIRED", "DISABLED"))
          meli_st = (stores_map.get("mercadolibre-mexico") or {}).get("health_status", "UNVERIFIED")
          amz_st = (stores_map.get("amazon-mexico") or {}).get("health_status", "UNVERIFIED")
          tg_ok = bool(st.get("telegram_configured"))
          tg_ping = int(st.get("telegram_test_sent") or 0)
          print("## OSIRIS Shopping Intelligence v3.1 — Telemetría de Ejecución")
          print("")
          print("| Indicador Operativo | Valor Verificado |")
          print("| :--- | :---: |")
          print(f"| **Versión del motor** | `{st.get('engine_version')}` |")
          print(f"| **Corte UTC** | `{st.get('generated_at')}` |")
          print(f"| **Conectores HEALTHY / AUTH_REQUIRED / Otros** | `{healthy}` / `{auth_req}` / `{degraded}` (Total: `{len(stores)}`) |")
          print(f"| **Candidatos escaneados** | `{cs.get('raw_scanned', 0):,}` |")
          print(f"| **Catálogo único curado (MXN)** | `{len(st.get('products', {})):,}` |")
          print(f"| **Modelos comparados en 2+ tiendas** | `{cs.get('multistore_matched_products', 0)}` |")
          print(f"| **Regalos Reyes Magos (14 categorías)** | `{cs.get('reyes_magos_total', 0)}` (`{cs.get('reyes_categories_active', 0)}/14` activas) |")
          print(f"| **Descuento promedio / máximo** | `-{cs.get('avg_discount_pct', 0)}%` / `-{cs.get('max_discount_pct', 0)}%` |")
          print(f"| **Peso payload JSON (Raw / Gzip)** | `{len(raw)/1024:.1f} KB` / `{len(gz)/1024:.1f} KB` |")
          print("")
          print("### Estado de Integraciones con Credenciales Cifradas (GitHub Secrets)")
          print("")
          print("| Integración | Estado Actual | Secretos Requeridos en GitHub |")
          print("| :--- | :---: | :--- |")
          tg_lbl = f"ACTIVO (Ping prueba: {tg_ping} enviado)" if (tg_ok and tg_ping) else ("ACTIVO" if tg_ok else "PENDIENTE DE SECRETOS")
          print(f"| **Alertas Push Telegram** | `{tg_lbl}` | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_CHAT_IDS` |")
          print(f"| **Mercado Libre México OAuth 2.0** | `{meli_st}` | `MELI_CLIENT_ID`, `MELI_CLIENT_SECRET` (+ `MELI_REFRESH_TOKEN` recomendado) |")
          print(f"| **Amazon México PA-API 5.0** | `{amz_st}` | `AMAZON_PAAPI_ACCESS_KEY`, `AMAZON_PAAPI_SECRET_KEY`, `AMAZON_PAAPI_PARTNER_TAG` |")
          PYEOF

      - name: Commit updated price history snapshot
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add docs/data/state.json
          if ! git diff --cached --quiet; then
            git commit -m "chore(data): update commercial intelligence v3.1 snapshot [skip ci]"
            git pull --rebase origin main || true
            git push origin main
          fi
