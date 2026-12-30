<!DOCTYPE html>
<html lang="es" data-theme="dark">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Shopping Intelligence — Catálogo de Mejores Descuentos en México</title>
  <meta name="description" content="Motor de inteligencia comercial con catálogo verificado de ofertas reales en México ($100 a $2,000 MXN), filtros por necesidad, comparador y vigilancia automática.">
  <meta name="theme-color" content="#0a0e17">
  <link rel="stylesheet" href="./css/dashboard-v2.css">
</head>
<body>
  <header class="topbar">
    <div class="brand-row">
      <span class="pulse-dot" aria-hidden="true"></span>
      <div>
        <h1 class="brand-title">SHOPPING INTELLIGENCE</h1>
        <p id="lastSyncText" class="brand-sub">Sincronizando catálogo verificado en la nube...</p>
      </div>
    </div>
    <div class="action-row">
      <button type="button" id="themeBtn" class="btn btn-ghost" aria-label="Cambiar tema claro u oscuro">Modo Claro / Oscuro</button>
      <a id="runWorkflowLink" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
        Escanear Ahora
      </a>
    </div>
  </header>

  <main class="shell">
    <section class="kpi-grid" aria-label="Resumen comercial en tiempo real">
      <article class="card kpi">
        <span class="kpi-label">Productos con Descuento</span>
        <strong id="kpiProducts" class="kpi-val">0</strong>
        <span id="kpiInStock" class="kpi-note">0 disponibles en MXN</span>
      </article>
      <article class="card kpi">
        <span class="kpi-label">Descuento Promedio</span>
        <strong id="kpiDeals" class="kpi-val">0%</strong>
        <span id="kpiHighCrit" class="kpi-note">Hasta 0% OFF verificado</span>
      </article>
      <article class="card kpi">
        <span class="kpi-label">Tiendas Conectadas</span>
        <strong id="kpiHealthy" class="kpi-val">0</strong>
        <span id="kpiStoresMeta" class="kpi-note">conectores HTTP 200</span>
      </article>
      <article class="card kpi">
        <span class="kpi-label">Alertas Telegram</span>
        <strong id="kpiTelegram" class="kpi-val">Listo</strong>
        <span id="kpiAlertsCount" class="kpi-note">7 categorías activas</span>
      </article>
    </section>

    <nav class="tabs" aria-label="Secciones de Shopping Intelligence">
      <button type="button" class="tab active" data-target="viewDeals">Mejores Descuentos</button>
      <button type="button" class="tab" data-target="viewCatalog">Tabla &amp; Gráficas</button>
      <button type="button" class="tab" data-target="viewConnectors">Tiendas &amp; Motor</button>
      <button type="button" class="tab" data-target="viewMobileSetup">Control desde Celular</button>
    </nav>

    <section id="viewDeals" class="view-panel">
      <div class="card">
        <div class="section-intro">
          <div>
            <h2>Explorador Inteligente de Ofertas en México</h2>
            <p class="muted">Selección depurada de productos reales con descuento activo ($100 a $2,000 MXN), pensados para la comodidad diaria, el hogar, el trabajo y el tiempo libre.</p>
          </div>
          <button type="button" id="resetFiltersBtn" class="btn btn-ghost btn-sm" hidden>Limpiar filtros</button>
        </div>

        <div class="needs-bar" id="needsBar" role="group" aria-label="Búsqueda rápida por necesidad cotidiana">
          <button type="button" class="need-chip active" data-need="">Todos los descuentos</button>
          <button type="button" class="need-chip" data-need="super-oferta">Descuentos +35%</button>
          <button type="button" class="need-chip" data-need="menos-400">Menos de $400 MXN</button>
          <button type="button" class="need-chip" data-need="orden-hogar">Hogar y cocina</button>
          <button type="button" class="need-chip" data-need="descanso-bienestar">Descanso y bienestar</button>
          <button type="button" class="need-chip" data-need="audio-gadgets">Tecnología útil</button>
          <button type="button" class="need-chip" data-need="auto-seguridad">Automóvil</button>
          <button type="button" class="need-chip" data-need="oficina-ergonomia">Oficina y lectura</button>
          <button type="button" class="need-chip" data-need="mascotas-hobbies">Mascotas y hobbies</button>
          <button type="button" class="need-chip" data-need="moda-uso-diario">Carteras, bolsas y uso diario</button>
        </div>

        <div class="filters-grid">
          <div class="filter-field filter-search">
            <label for="searchDeals" class="field-label">Buscar por producto, marca o necesidad</label>
            <input type="search" id="searchDeals" class="input" placeholder="Ej. almohada, cafetera, audífonos, auto, cartera, mascota...">
          </div>

          <div class="filter-field">
            <label for="categoryFilter" class="field-label">Categoría</label>
            <select id="categoryFilter" class="input">
              <option value="">Todas las categorías (7)</option>
            </select>
          </div>

          <div class="filter-field">
            <label for="budgetFilter" class="field-label">Presupuesto (MXN)</label>
            <select id="budgetFilter" class="input">
              <option value="">Todo presupuesto ($100 – $2,000)</option>
              <option value="100-399">Económico ($100 – $399 MXN)</option>
              <option value="400-799">Accesible ($400 – $799 MXN)</option>
              <option value="800-1500">Rango ideal ($800 – $1,500 MXN)</option>
              <option value="1501-2000">Tope excepcional ($1,501 – $2,000 MXN)</option>
            </select>
          </div>

          <div class="filter-field">
            <label for="badgeFilter" class="field-label">Recomendación comercial</label>
            <select id="badgeFilter" class="input">
              <option value="">Todas las recomendaciones</option>
              <option value="Mejor relación calidad-precio">Mejor relación calidad-precio</option>
              <option value="Mejor opción económica">Mejor opción económica</option>
              <option value="Mejor opción para el hogar">Mejor opción para el hogar</option>
              <option value="Mejor accesorio tecnológico">Mejor accesorio tecnológico</option>
              <option value="Mejor compra práctica">Mejor compra práctica</option>
              <option value="HAS_ALT">Con alternativa más económica</option>
              <option value="PRIO_HIGH">Prioridad Alta / Crítica (Score 65+)</option>
            </select>
          </div>

          <div class="filter-field">
            <label for="storeFilter" class="field-label">Tienda en México</label>
            <select id="storeFilter" class="input">
              <option value="">Todas las tiendas</option>
            </select>
          </div>

          <div class="filter-field">
            <label for="sortDeals" class="field-label">Ordenar por</label>
            <select id="sortDeals" class="input">
              <option value="discount_desc">Mayor descuento (%)</option>
              <option value="score_desc">Mejor evaluación comercial</option>
              <option value="price_asc">Precio: menor a mayor</option>
              <option value="price_desc">Precio: mayor a menor</option>
              <option value="savings_desc">Mayor ahorro en pesos ($)</option>
            </select>
          </div>
        </div>

        <div class="results-bar">
          <p id="resultsSummary" class="results-count" aria-live="polite">Cargando productos...</p>
          <select id="prioFilter" class="input input-compact" aria-label="Filtrar por nivel de prioridad">
            <option value="">Todas las prioridades</option>
            <option value="CRITICAL">CRITICAL (85-100)</option>
            <option value="HIGH">HIGH (65-84)</option>
            <option value="MEDIUM">MEDIUM (40-64)</option>
            <option value="LOW">LOW (0-39)</option>
          </select>
        </div>

        <div id="dealsGrid" class="deals-grid"></div>

        <div id="loadMoreWrap" class="load-more-wrap" hidden>
          <button type="button" id="loadMoreDealsBtn" class="btn btn-secondary btn-lg">
            Mostrar más productos con descuento
          </button>
          <span id="loadMoreHint" class="muted"></span>
        </div>
      </div>
    </section>

    <section id="viewCatalog" class="view-panel" hidden>
      <div class="split">
        <aside class="card chart-panel">
          <h3 id="chartHeading">Evolución Verificada de Precio</h3>
          <p id="chartMeta" class="muted">Selecciona "Gráfica / Score" en cualquier producto para inspeccionar su historial real frente al precio regular de tienda y su desglose de puntos.</p>
          <div id="svgChartBox" class="chart-box"></div>
          <div id="chartProductDetail" class="chart-detail"></div>
        </aside>

        <div class="card">
          <div class="toolbar">
            <h2>Catálogo Tabular Normalizado</h2>
            <div class="table-filters">
              <select id="tableCategoryFilter" class="input" aria-label="Filtrar tabla por categoría">
                <option value="">Todas las categorías</option>
              </select>
              <input type="search" id="searchCatalog" class="input" placeholder="Filtrar tabla por nombre, marca o tienda...">
            </div>
          </div>
          <p id="tableSummary" class="muted">Mostrando catálogo normalizado.</p>
          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Producto / Categoría</th>
                  <th class="num">Precio MXN</th>
                  <th class="num">Descuento</th>
                  <th>Disponibilidad</th>
                  <th>Análisis</th>
                </tr>
              </thead>
              <tbody id="catalogBody"></tbody>
            </table>
          </div>
          <div id="loadMoreTableWrap" class="load-more-wrap" hidden>
            <button type="button" id="loadMoreTableBtn" class="btn btn-secondary">
              Cargar 40 filas más
            </button>
          </div>
        </div>
      </div>
    </section>

    <section id="viewConnectors" class="view-panel" hidden>
      <div class="card">
        <div class="toolbar">
          <h2>Salud Verificada de Conectores Comerciales</h2>
          <a id="editStoresLink1" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
            Editar Tiendas en GitHub
          </a>
        </div>
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Tienda / Comercio</th>
                <th>Adaptador</th>
                <th>Estado</th>
                <th class="num">Latencia</th>
                <th>Última Comprobación</th>
              </tr>
            </thead>
            <tbody id="storesBody"></tbody>
          </table>
        </div>

        <h3 class="mt">Registro de Ejecuciones Automáticas (GitHub Actions)</h3>
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Hora</th>
                <th>Tienda</th>
                <th>Resultado</th>
                <th class="num">HTTP / ms</th>
                <th class="num">Revisados / Ofertas</th>
              </tr>
            </thead>
            <tbody id="runsBody"></tbody>
          </table>
        </div>
      </div>
    </section>

    <section id="viewMobileSetup" class="view-panel" hidden>
      <div class="card guide-card">
        <h2>Cómo Operar Shopping Intelligence desde tu Celular</h2>
        <ol class="steps-list">
          <li>
            <strong>Explorar y comparar sin saturar tu teléfono:</strong>
            El catálogo carga fotografías optimizadas y lotes progresivos de 24 productos para mantener fluidez inmediata en Android e iPhone. Usa las píldoras superiores para filtrar por necesidad cotidiana o toca <em>"Comparar"</em> en hasta 3 artículos.
          </li>
          <li>
            <strong>Recibir alertas automáticas en Telegram:</strong>
            Abre Telegram, busca <code>@BotFather</code>, envía <code>/newbot</code> y copia el token. Después abre <code>@userinfobot</code> para obtener tu ID numérico. Guárdalos en el botón 1 como <code>TELEGRAM_BOT_TOKEN</code> y <code>TELEGRAM_ALLOWED_CHAT_IDS</code>.
          </li>
          <li>
            <strong>Ajustar presupuesto, tiendas o reglas objetivo:</strong>
            Toca el botón 2 para editar <code>config/stores.json</code> desde GitHub móvil; al guardar, el motor actualizará el catálogo automáticamente.
          </li>
        </ol>
        <div class="action-row mt">
          <a id="secretsSetupLink" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
            1. Configurar Secretos Telegram
          </a>
          <a id="editStoresLink2" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
            2. Editar stores.json desde el celular
          </a>
        </div>
      </div>
    </section>
  </main>

  <div id="compareDockWrap" class="compare-dock-wrap" hidden>
    <div class="compare-dock" role="region" aria-label="Comparador de productos">
      <div class="compare-dock-info">
        <strong id="compareCountText">0 productos para comparar</strong>
        <span class="muted">Selecciona hasta 3 opciones para ver diferencias de precio y ahorro</span>
      </div>
      <div class="action-row">
        <button type="button" id="openCompareBtn" class="btn btn-primary btn-sm">Comparar ahora</button>
        <button type="button" id="clearCompareBtn" class="btn btn-ghost btn-sm">Vaciar</button>
      </div>
    </div>
  </div>

  <div id="compareModalBackdrop" class="modal-backdrop" hidden>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="compareModalTitle">
      <div class="modal-head">
        <div>
          <h2 id="compareModalTitle">Comparación Comercial Lado a Lado</h2>
          <p id="compareVerdict" class="muted">Evaluación directa de precio, descuento real y utilidad.</p>
        </div>
        <button type="button" id="closeCompareBtn" class="btn btn-secondary btn-sm">Cerrar</button>
      </div>
      <div id="compareTableBox" class="table-wrap"></div>
    </div>
  </div>

  <script src="./js/app-v2.js" defer></script>
</body>
</html>
