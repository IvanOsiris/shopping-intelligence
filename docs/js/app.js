(function () {
  "use strict";

  const REPO_BASE = "https" + "://github.com/IvanOsiris/shopping-intelligence";

  function esc(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(u) {
    const s = String(u || "").trim();
    return (s.startsWith("https://") || s.startsWith("http://")) ? esc(s) : "#";
  }

  let APP_STATE = null;

  function wireGitHubLinks() {
    document.getElementById("runWorkflowLink").href = REPO_BASE + "/actions/workflows/monitor.yml";
    document.getElementById("editStoresLink1").href = REPO_BASE + "/edit/main/config/stores.json";
    document.getElementById("editStoresLink2").href = REPO_BASE + "/edit/main/config/stores.json";
    document.getElementById("secretsSetupLink").href = REPO_BASE + "/settings/secrets/actions";
  }

  function initTheme() {
    try {
      const t = localStorage.getItem("si_cloud_theme");
      if (t === "light" || t === "dark") {
        document.documentElement.setAttribute("data-theme", t);
      }
    } catch (_e) {}

    document.getElementById("themeBtn").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const nxt = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nxt);
      try {
        localStorage.setItem("si_cloud_theme", nxt);
      } catch (_e) {}
    });
  }

  function initTabs() {
    const tabs = document.querySelectorAll(".tab");
    const panels = document.querySelectorAll(".view-panel");
    tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-target");
        tabs.forEach((b) => b.classList.toggle("active", b === btn));
        panels.forEach((p) => {
          p.hidden = p.id !== id;
        });
      });
    });
  }

  function renderAll() {
    if (!APP_STATE) return;
    const stores = Object.values(APP_STATE.stores || {});
    const products = Object.values(APP_STATE.products || {});
    const deals = APP_STATE.deals || [];
    const runs = APP_STATE.runs || [];

    document.getElementById("lastSyncText").textContent = APP_STATE.generated_at
      ? `Ultima revision automatica: ${new Date(APP_STATE.generated_at).toLocaleString()}`
      : "Pendiente de primer ciclo";

    const highCrit = deals.filter((d) => d.priority === "CRITICAL" || d.priority === "HIGH").length;
    const inStock = products.filter((p) => p.availability !== "out_of_stock").length;
    const healthy = stores.filter((s) => s.health_status === "HEALTHY").length;

    document.getElementById("kpiDeals").textContent = String(deals.length);
    document.getElementById("kpiHighCrit").textContent = `${highCrit} Alta / Critica`;
    document.getElementById("kpiProducts").textContent = String(products.length);
    document.getElementById("kpiInStock").textContent = `${inStock} con stock activo`;
    document.getElementById("kpiHealthy").textContent = `${healthy}/${stores.length}`;
    document.getElementById("kpiTelegram").textContent = APP_STATE.telegram_configured ? "Activo" : "Listo p/ conectar";
    document.getElementById("kpiAlertsCount").textContent = `${(APP_STATE.alerts || []).length} alertas enviadas`;

    const storeSel = document.getElementById("storeFilter");
    if (storeSel.options.length <= 1) {
      stores.forEach((s) => {
        const opt = document.createElement("option");
        opt.value = s.slug;
        opt.textContent = s.name;
        storeSel.appendChild(opt);
      });
    }

    renderDeals(deals);
    renderCatalog(products);
    renderStoresAndRuns(stores, runs);
  }

  function renderDeals(allDeals) {
    const prio = document.getElementById("prioFilter").value;
    const st = document.getElementById("storeFilter").value;
    const q = document.getElementById("searchDeals").value.trim().toLowerCase();

    const filtered = allDeals.filter((d) => {
      if (prio && d.priority !== prio) return false;
      if (st && d.store_slug !== st) return false;
      if (q && !String(d.product_name).toLowerCase().includes(q)) return false;
      return true;
    });

    const box = document.getElementById("dealsGrid");
    if (!filtered.length) {
      box.innerHTML = '<p class="muted">No hay oportunidades para el filtro seleccionado.</p>';
      return;
    }

    box.innerHTML = filtered.map((d) => {
      const refPrice = d.verified_previous_price || d.listed_compare_at_price;
      const refHtml = refPrice
        ? `<span class="price-old">${Number(refPrice).toFixed(2)} ${esc(d.currency)}</span>`
        : "";
      const discText = d.discount_percentage > 0
        ? `<span class="tag-disc">-${Number(d.discount_percentage).toFixed(1)}% verificado</span>`
        : (d.vendor_claimed_discount_pct > 0
            ? `<span class="muted">(-${Number(d.vendor_claimed_discount_pct).toFixed(0)}% tachado tienda)</span>`
            : "");
      const exps = (d.score_breakdown && d.score_breakdown.explanations || [])
        .map((e) => `<li>${esc(e)}</li>`).join("");

      return `<article class="deal-card">
        <div class="deal-head">
          <span class="badge badge-${esc(d.priority)}">${esc(d.priority)} · ${d.score}/100</span>
          <span class="muted">${esc(d.store_name)}</span>
        </div>
        <strong>${esc(d.product_name)}</strong>
        <div class="price-line">
          <span class="price-cur">${Number(d.current_price).toFixed(2)} ${esc(d.currency)}</span>
          ${refHtml}
          ${discText}
        </div>
        <p class="muted">${esc(d.reason_summary)}</p>
        <details class="breakdown">
          <summary>Desglose transparente (${esc(d.event_type)})</summary>
          <ul>${exps}</ul>
        </details>
        <div class="action-row">
          <a href="${safeUrl(d.product_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Ir a tienda</a>
          <button type="button" class="btn btn-secondary btn-sm js-open-chart" data-key="${esc(d.product_key)}">Ver grafica</button>
        </div>
      </article>`;
    }).join("");

    box.querySelectorAll(".js-open-chart").forEach((b) => {
      b.addEventListener("click", () => {
        const key = b.getAttribute("data-key");
        document.querySelector('[data-target="viewCatalog"]').click();
        drawProductChart(key);
      });
    });
  }

  function renderCatalog(allProducts) {
    const q = document.getElementById("searchCatalog").value.trim().toLowerCase();
    const list = allProducts.filter((p) => !q || p.name.toLowerCase().includes(q) || p.store_name.toLowerCase().includes(q));
    const tbody = document.getElementById("catalogBody");

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="muted">Sin productos coincidentes.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((p) => {
      const pill = p.availability === "out_of_stock" ? "pill-err" : "pill-ok";
      const varTxt = p.variants_total > 1 ? ` (${p.variants_available}/${p.variants_total} var)` : "";
      return `<tr>
        <td>
          <a href="${safeUrl(p.product_url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(p.name)}</strong></a><br>
          <span class="muted">${esc(p.store_name)} · ID: ${esc(p.external_id)}</span>
        </td>
        <td class="num">${Number(p.current_price).toFixed(2)} ${esc(p.currency)}</td>
        <td class="num">${Number(p.verified_discount_pct).toFixed(1)}%</td>
        <td><span class="pill ${pill}">${esc(p.availability)}${esc(varTxt)}</span></td>
        <td><button type="button" class="btn btn-secondary btn-sm js-row-chart" data-key="${esc(p.key)}">Ver grafica</button></td>
      </tr>`;
    }).join("");

    tbody.querySelectorAll(".js-row-chart").forEach((btn) => {
      btn.addEventListener("click", () => drawProductChart(btn.getAttribute("data-key")));
    });
  }

  function drawProductChart(pkey) {
    const prod = APP_STATE && APP_STATE.products && APP_STATE.products[pkey];
    if (!prod) return;
    document.getElementById("chartHeading").textContent = prod.name;
    const hist = prod.history || [];
    document.getElementById("chartMeta").textContent =
      `${prod.store_name} · ${hist.length} lectura(s) verificadas en ${prod.currency}`;

    const vals = hist.map((h) => Number(h.price));
    if (prod.listed_compare_at_price) vals.push(Number(prod.listed_compare_at_price));
    if (prod.target_price) vals.push(Number(prod.target_price));

    const minV = Math.min.apply(null, vals) * 0.94;
    const maxV = Math.max.apply(null, vals) * 1.06 || 100;
    const W = 440;
    const H = 205;
    const px = 50;
    const py = 22;

    const getX = (i) => (hist.length <= 1 ? W / 2 : px + (i / (hist.length - 1)) * (W - px * 2));
    const getY = (v) => (maxV === minV ? H / 2 : H - py - ((v - minV) / (maxV - minV)) * (H - py * 2));

    const pts = hist.map((h, i) => `${getX(i).toFixed(1)},${getY(h.price).toFixed(1)}`).join(" ");
    const dots = hist.map((h, i) =>
      `<circle cx="${getX(i).toFixed(1)}" cy="${getY(h.price).toFixed(1)}" r="4.5" fill="#3b82f6">
         <title>${Number(h.price).toFixed(2)} ${esc(prod.currency)} (${esc(h.recorded_at)})</title>
       </circle>`
    ).join("");

    let extras = "";
    if (prod.target_price) {
      const yT = getY(prod.target_price).toFixed(1);
      extras += `<line x1="${px}" y1="${yT}" x2="${W - px}" y2="${yT}" stroke="#10b981" stroke-dasharray="5,4" stroke-width="1.5"/>
                 <text x="${px + 4}" y="${yT - 5}" fill="#10b981" font-size="10">Objetivo: ${Number(prod.target_price).toFixed(2)}</text>`;
    }
    if (prod.listed_compare_at_price) {
      const yC = getY(prod.listed_compare_at_price).toFixed(1);
      extras += `<line x1="${px}" y1="${yC}" x2="${W - px}" y2="${yC}" stroke="#94a3b8" stroke-dasharray="3,3" stroke-width="1.2"/>
                 <text x="${px + 4}" y="${yC + 11}" fill="#94a3b8" font-size="10">Tachado tienda: ${Number(prod.listed_compare_at_price).toFixed(2)}</text>`;
    }

    document.getElementById("svgChartBox").innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="200" role="img" aria-label="Evolucion de precio">
        <line x1="${px}" y1="${H - py}" x2="${W - px}" y2="${H - py}" stroke="#475569"/>
        <text x="4" y="${py + 4}" fill="#94a3b8" font-size="10">${maxV.toFixed(0)}</text>
        <text x="4" y="${H - py}" fill="#94a3b8" font-size="10">${minV.toFixed(0)}</text>
        ${extras}
        <polyline fill="none" stroke="#3b82f6" stroke-width="2.5" points="${pts}"/>
        ${dots}
      </svg>`;
  }

  function renderStoresAndRuns(stores, runs) {
    document.getElementById("storesBody").innerHTML = stores.map((s) => {
      const cls = s.health_status === "HEALTHY" ? "pill-ok" : "pill-err";
      const lat = s.last_latency_ms != null ? `${s.last_latency_ms} ms` : "-";
      const chk = s.last_success_at ? new Date(s.last_success_at).toLocaleString() : (s.last_error || "Pendiente");
      return `<tr>
        <td><strong>${esc(s.name)}</strong><br><span class="muted">${esc(s.slug)}</span></td>
        <td><code>${esc(s.connector_type)}</code></td>
        <td><span class="pill ${cls}">${esc(s.health_status)}</span></td>
        <td class="num">${esc(lat)}</td>
        <td class="muted">${esc(chk)}</td>
      </tr>`;
    }).join("");

    document.getElementById("runsBody").innerHTML = runs.map((r) => {
      const cls = r.status.startsWith("SUCCESS") || r.status.startsWith("NOT_MODIFIED") ? "pill-ok" : "pill-err";
      return `<tr>
        <td>${esc(new Date(r.started_at).toLocaleTimeString())}</td>
        <td>${esc(r.store_name)}</td>
        <td><span class="pill ${cls}">${esc(r.status)}</span></td>
        <td class="num">${esc(r.http_status || "-")} / ${r.duration_ms}ms</td>
        <td class="num">${r.products_checked} / ${r.deals_detected}</td>
      </tr>`;
    }).join("");
  }

  async function boot() {
    wireGitHubLinks();
    initTheme();
    initTabs();
    ["prioFilter", "storeFilter"].forEach((id) => {
      document.getElementById(id).addEventListener("change", () => renderDeals(APP_STATE.deals || []));
    });
    document.getElementById("searchDeals").addEventListener("input", () => renderDeals(APP_STATE.deals || []));
    document.getElementById("searchCatalog").addEventListener("input", () => renderCatalog(Object.values(APP_STATE.products || {})));

    try {
      const resp = await fetch(`./data/state.json?t=${Date.now()}`);
      APP_STATE = await resp.json();
      renderAll();
      const firstKey = Object.keys(APP_STATE.products || {})[0];
      if (firstKey) drawProductChart(firstKey);
    } catch (err) {
      document.getElementById("lastSyncText").textContent = `Esperando primer snapshot (${err.message})`;
    }
  }

  boot();
})();
