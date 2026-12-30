(function () {
  "use strict";

  const REPO_BASE = "https" + "://github.com/IvanOsiris/shopping-intelligence";
  const CARDS_PAGE_SIZE = 24;
  const TABLE_PAGE_SIZE = 40;
  const MAX_COMPARE = 3;

  const FALLBACK_SVG =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240">' +
        '<rect width="320" height="240" fill="#f1f5f9"/>' +
        '<rect x="95" y="60" width="130" height="96" rx="12" fill="#cbd5e1"/>' +
        '<text x="160" y="192" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#475569">Imagen en tienda oficial</text>' +
      "</svg>"
    );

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
    return s.startsWith("https://") || s.startsWith("http://") ? esc(s) : "#";
  }

  function safeImg(u) {
    const s = String(u || "").trim();
    return s.startsWith("https://") || s.startsWith("http://") ? esc(s) : FALLBACK_SVG;
  }

  function normText(val) {
    return String(val == null ? "" : val)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  function fmtMoney(num, currency) {
    const n = Number(num || 0);
    const cur = currency || "MXN";
    return "$" + n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " " + cur;
  }

  let APP_STATE = null;
  let INDEXED_PRODUCTS = [];
  let FILTERED_CARDS = [];
  let FILTERED_TABLE = [];
  let cardsShownCount = CARDS_PAGE_SIZE;
  let tableShownCount = TABLE_PAGE_SIZE;
  let activeNeed = "";
  let compareKeys = [];
  let searchDebounceTimer = null;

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

    document.getElementById("themeBtn").addEventListener("click", function () {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const nxt = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nxt);
      try {
        localStorage.setItem("si_cloud_theme", nxt);
      } catch (_e) {}
    });
  }

  function switchTab(targetId) {
    const tabs = document.querySelectorAll(".tab");
    const panels = document.querySelectorAll(".view-panel");
    tabs.forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-target") === targetId);
    });
    panels.forEach(function (p) {
      p.hidden = p.id !== targetId;
    });
  }

  function initTabs() {
    document.querySelectorAll(".tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-target"));
      });
    });
  }

  function prepareProductIndex(rawProductsMap, dealsList) {
    const dealByKey = {};
    (dealsList || []).forEach(function (d) {
      if (d && d.product_key && !dealByKey[d.product_key]) {
        dealByKey[d.product_key] = d;
      }
    });

    const list = Object.values(rawProductsMap || {}).map(function (p) {
      const effDisc = Math.max(
        Number(p.effective_discount_pct || 0),
        Number(p.verified_discount_pct || 0),
        Number(p.vendor_claimed_discount_pct || 0)
      );
      const refPrice = p.previous_verified_price && Number(p.previous_verified_price) > Number(p.current_price)
        ? Number(p.previous_verified_price)
        : (p.listed_compare_at_price ? Number(p.listed_compare_at_price) : 0);
      const savings = p.savings_mxn != null
        ? Number(p.savings_mxn)
        : (refPrice > Number(p.current_price) ? refPrice - Number(p.current_price) : 0);
      const linkedDeal = dealByKey[p.key];
      const score = Number(p.deal_score != null ? p.deal_score : (linkedDeal ? linkedDeal.score : 50));
      const priority = p.priority || (linkedDeal ? linkedDeal.priority : (score >= 85 ? "CRITICAL" : score >= 65 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW"));
      let cat = p.category || "Hogar y comodidad";
      let subcat = p.subcategory || "";
      const lowName = normText(p.name || "");
      if (/\b(sneakers|tenis|calzado|zapatilla|mocasin|bota|botin|gorra|cinturon)\b/.test(lowName)) {
        cat = "Moda y accesorios";
        if (!subcat || subcat === "Artículos prácticos cotidianos") subcat = "Accesorios prácticos diarios";
      } else if (/\b(buro|mesa de noche|comoda|recamara|cabecera)\b/.test(lowName)) {
        cat = "Hogar y comodidad";
        if (!subcat || subcat === "Artículos prácticos cotidianos") subcat = "Organizadores de hogar y cocina";
      }
      const brand = p.brand || p.store_name || "";
      const desc = p.description || "";
      const features = Array.isArray(p.features) ? p.features : [];
      const badges = Array.isArray(p.badges) ? p.badges : [];
      const needs = Array.isArray(p.needs) ? p.needs : [];
      const audience = p.audience || "Uso práctico cotidiano para hogar, oficina y familia.";

      const searchBlob = normText(
        [
          p.name,
          brand,
          cat,
          subcat,
          p.store_name,
          desc,
          audience,
          features.join(" "),
          needs.join(" "),
          badges.join(" ")
        ].join(" ")
      );

      return Object.assign({}, p, {
        _effDisc: effDisc,
        _refPrice: refPrice,
        _savings: savings,
        _score: score,
        _priority: priority,
        _cat: cat,
        _subcat: subcat,
        _brand: brand,
        _desc: desc,
        _features: features,
        _badges: badges,
        _needs: needs,
        _audience: audience,
        _deal: linkedDeal || null,
        _searchBlob: searchBlob
      });
    });

    list.sort(function (a, b) {
      if (b._effDisc !== a._effDisc) return b._effDisc - a._effDisc;
      if (b._score !== a._score) return b._score - a._score;
      return Number(a.current_price) - Number(b.current_price);
    });
    return list;
  }

  function populateDynamicSelects(products, stores) {
    const catCounts = {};
    const storeCounts = {};
    products.forEach(function (p) {
      catCounts[p._cat] = (catCounts[p._cat] || 0) + 1;
      storeCounts[p.store_slug] = (storeCounts[p.store_slug] || 0) + 1;
    });

    const sortedCats = Object.keys(catCounts).sort(function (a, b) {
      return catCounts[b] - catCounts[a];
    });

    ["categoryFilter", "tableCategoryFilter"].forEach(function (selId) {
      const sel = document.getElementById(selId);
      const firstLabel = selId === "categoryFilter"
        ? "Todas las categorías (" + sortedCats.length + ")"
        : "Todas las categorías";
      sel.innerHTML = '<option value="">' + esc(firstLabel) + "</option>";
      sortedCats.forEach(function (c) {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c + " (" + catCounts[c] + ")";
        sel.appendChild(opt);
      });
    });

    const storeSel = document.getElementById("storeFilter");
    const activeStores = stores
      .filter(function (s) {
        return storeCounts[s.slug] > 0;
      })
      .sort(function (a, b) {
        return (storeCounts[b.slug] || 0) - (storeCounts[a.slug] || 0);
      });

    storeSel.innerHTML = '<option value="">Todas las tiendas (' + activeStores.length + ")</option>";
    activeStores.forEach(function (s) {
      const opt = document.createElement("option");
      opt.value = s.slug;
      opt.textContent = s.name + " (" + (storeCounts[s.slug] || 0) + ")";
      storeSel.appendChild(opt);
    });
  }

  function matchesBudget(price, budgetVal) {
    if (!budgetVal) return true;
    const p = Number(price || 0);
    if (budgetVal === "100-399") return p >= 100 && p <= 399.99;
    if (budgetVal === "400-799") return p >= 400 && p <= 799.99;
    if (budgetVal === "800-1500") return p >= 800 && p <= 1500.99;
    if (budgetVal === "1501-2000") return p > 1500.99 && p <= 2000.99;
    return true;
  }

  function matchesNeedChip(p, need) {
    if (!need) return true;
    if (need === "super-oferta") return p._effDisc >= 35;
    if (need === "menos-400") return Number(p.current_price) <= 400;
    if (need === "orden-hogar") return p._cat === "Hogar y comodidad" || p._needs.indexOf("orden-hogar") !== -1;
    if (need === "descanso-bienestar") return p._cat === "Bienestar y cuidado personal" || p._needs.indexOf("descanso-bienestar") !== -1;
    if (need === "audio-gadgets") return p._cat === "Tecnología accesible" || p._needs.indexOf("audio-gadgets") !== -1;
    if (need === "auto-seguridad") return p._cat === "Automóvil" || p._needs.indexOf("auto-seguridad") !== -1;
    if (need === "oficina-ergonomia") return p._cat === "Oficina y productividad" || p._needs.indexOf("oficina-ergonomia") !== -1;
    if (need === "mascotas-hobbies") return p._cat === "Entretenimiento y hobbies" || p._needs.indexOf("mascotas-hobbies") !== -1;
    if (need === "moda-uso-diario") return p._cat === "Moda y accesorios" || p._needs.indexOf("moda-uso-diario") !== -1;
    return p._searchBlob.indexOf(normText(need)) !== -1;
  }

  function applyFiltersAndSort(resetPage) {
    if (resetPage) {
      cardsShownCount = CARDS_PAGE_SIZE;
    }
    const qRaw = document.getElementById("searchDeals").value.trim();
    const qTokens = normText(qRaw).split(/\s+/).filter(Boolean);
    const cat = document.getElementById("categoryFilter").value;
    const budget = document.getElementById("budgetFilter").value;
    const badge = document.getElementById("badgeFilter").value;
    const st = document.getElementById("storeFilter").value;
    const prio = document.getElementById("prioFilter").value;
    const sortBy = document.getElementById("sortDeals").value;

    const hasActiveFilter = Boolean(qRaw || cat || budget || badge || st || prio || activeNeed);
    document.getElementById("resetFiltersBtn").hidden = !hasActiveFilter;

    const matched = INDEXED_PRODUCTS.filter(function (p) {
      if (!matchesNeedChip(p, activeNeed)) return false;
      if (cat && p._cat !== cat) return false;
      if (!matchesBudget(p.current_price, budget)) return false;
      if (st && p.store_slug !== st) return false;
      if (prio && p._priority !== prio) return false;
      if (badge) {
        if (badge === "HAS_ALT") {
          if (!p.cheaper_alternative) return false;
        } else if (badge === "PRIO_HIGH") {
          if (p._priority !== "HIGH" && p._priority !== "CRITICAL") return false;
        } else if (p._badges.indexOf(badge) === -1) {
          return false;
        }
      }
      if (qTokens.length) {
        for (let i = 0; i < qTokens.length; i++) {
          if (p._searchBlob.indexOf(qTokens[i]) === -1) return false;
        }
      }
      return true;
    });

    matched.sort(function (a, b) {
      if (sortBy === "price_asc") return Number(a.current_price) - Number(b.current_price);
      if (sortBy === "price_desc") return Number(b.current_price) - Number(a.current_price);
      if (sortBy === "savings_desc") return b._savings - a._savings;
      if (sortBy === "score_desc") return b._score - a._score || b._effDisc - a._effDisc;
      return b._effDisc - a._effDisc || b._score - a._score;
    });

    FILTERED_CARDS = matched;
    renderCardSlice();
  }

  function buildCardHtml(p) {
    const isCompared = compareKeys.indexOf(p.key) !== -1;
    const discRounded = p._effDisc > 0 ? "-" + p._effDisc.toFixed(0) + "% OFF" : "En radar";
    const refHtml = p._refPrice > Number(p.current_price)
      ? '<span class="price-old">Antes ' + fmtMoney(p._refPrice, p.currency) + "</span>"
      : "";
    const discOrigin = p.discount_source === "verified_history"
      ? "baja histórica verificada"
      : "oferta publicada en tienda";
    const savingsHtml = p._savings > 0
      ? '<span class="savings-line">Ahorras ' + fmtMoney(p._savings, p.currency) + " (" + esc(discOrigin) + ")</span>"
      : '<span class="muted">Precio monitoreado en ' + esc(p.store_name) + "</span>";

    const badgesHtml = p._badges.map(function (b) {
      const cls = b === "Mejor relación calidad-precio" ? "rec-badge rec-badge-value" : "rec-badge";
      return '<span class="' + cls + '">' + esc(b) + "</span>";
    }).join("");

    const featsHtml = p._features.slice(0, 3).map(function (f) {
      return "<li>" + esc(f) + "</li>";
    }).join("");

    let altHtml = "";
    if (p.cheaper_alternative && p.cheaper_alternative.key) {
      const alt = p.cheaper_alternative;
      altHtml =
        '<button type="button" class="alt-banner js-jump-alt" data-cur="' + esc(p.key) + '" data-alt="' + esc(alt.key) + '">' +
          "<strong>Alternativa económica:</strong> " + esc(alt.name) +
          " por <strong>" + fmtMoney(alt.price, p.currency) + "</strong> en " + esc(alt.store_name) +
          " (ahorras " + fmtMoney(alt.savings_vs_current, p.currency) + " adicionales · Comparar)" +
        "</button>";
    }

    const exps = (p._deal && p._deal.score_breakdown && p._deal.score_breakdown.explanations)
      ? p._deal.score_breakdown.explanations
      : [
          "Descuento efectivo: -" + p._effDisc.toFixed(1) + "% (" + discOrigin + ")",
          "Disponibilidad verificada: " + p.availability,
          "Tienda oficial monitoreada: " + p.store_name
        ];
    const expsHtml = exps.map(function (e) {
      return "<li>" + esc(e) + "</li>";
    }).join("");

    return (
      '<article class="deal-card" data-pkey="' + esc(p.key) + '">' +
        '<div class="deal-media">' +
          '<img class="deal-img" src="' + safeImg(p.image_url) + '" alt="' + esc(p.name) + '" width="320" height="240" loading="lazy" decoding="async">' +
          '<span class="discount-ribbon">' + esc(discRounded) + "</span>" +
          '<span class="badge badge-' + esc(p._priority) + ' score-pill">Score ' + p._score + "/100</span>" +
        "</div>" +
        '<div class="deal-body">' +
          '<div class="deal-meta-top">' +
            '<span class="cat-tag">' + esc(p._cat) + (p._subcat ? " · " + esc(p._subcat) : "") + "</span>" +
            "<span>" + esc(p._brand) + " · <strong>" + esc(p.store_name) + "</strong></span>" +
          "</div>" +
          '<h3 class="deal-title"><a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.name) + "</a></h3>" +
          (badgesHtml ? '<div class="badges-row">' + badgesHtml + "</div>" : "") +
          '<div class="price-box">' +
            '<div class="price-line">' +
              '<span class="price-cur">' + fmtMoney(p.current_price, p.currency) + "</span>" +
              refHtml +
            "</div>" +
            savingsHtml +
          "</div>" +
          '<p class="deal-desc">' + esc(p._desc) + "</p>" +
          (featsHtml ? '<ul class="feat-list">' + featsHtml + "</ul>" : "") +
          '<p class="audience-note">' + esc(p._audience) + "</p>" +
          altHtml +
          '<details class="breakdown">' +
            "<summary>Verificación comercial (ID: " + esc(p.external_id) + ")</summary>" +
            "<ul>" + expsHtml + "</ul>" +
          "</details>" +
          '<div class="card-actions">' +
            '<a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Ver oferta en tienda</a>' +
            '<div class="card-actions-sub">' +
              '<button type="button" class="btn btn-secondary btn-sm js-toggle-compare' + (isCompared ? " is-selected" : "") + '" data-key="' + esc(p.key) + '">' +
                (isCompared ? "En comparador" : "Comparar") +
              "</button>" +
              '<button type="button" class="btn btn-secondary btn-sm js-open-chart" data-key="' + esc(p.key) + '">Gráfica / Score</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function renderCardSlice() {
    const box = document.getElementById("dealsGrid");
    const summary = document.getElementById("resultsSummary");
    const moreWrap = document.getElementById("loadMoreWrap");
    const moreBtn = document.getElementById("loadMoreDealsBtn");
    const moreHint = document.getElementById("loadMoreHint");

    const total = FILTERED_CARDS.length;
    if (!total) {
      summary.textContent = "0 productos encontrados con esos filtros.";
      box.innerHTML =
        '<div class="card"><p class="muted">No encontramos ofertas que coincidan exactamente con esa combinación. Prueba limpiar algún filtro o usar otra palabra clave.</p></div>';
      moreWrap.hidden = true;
      return;
    }

    const visible = FILTERED_CARDS.slice(0, cardsShownCount);
    summary.textContent =
      "Mostrando " + visible.length + " de " + total.toLocaleString("es-MX") +
      " productos verificados con descuento";

    box.innerHTML = visible.map(buildCardHtml).join("");

    // Fallback limpio de imagen sin atributos onerror inline
    box.querySelectorAll("img.deal-img").forEach(function (imgEl) {
      imgEl.addEventListener("error", function () {
        if (imgEl.src !== FALLBACK_SVG) {
          imgEl.src = FALLBACK_SVG;
        }
      }, { once: true });
    });

    const remaining = total - visible.length;
    if (remaining > 0) {
      moreWrap.hidden = false;
      const nextStep = Math.min(CARDS_PAGE_SIZE, remaining);
      moreBtn.textContent = "Mostrar " + nextStep + " ofertas más";
      moreHint.textContent = "Quedan " + remaining.toLocaleString("es-MX") + " productos disponibles (carga progresiva ligera para móvil)";
    } else {
      moreWrap.hidden = true;
    }
  }

  function applyTableFilter(resetRows) {
    if (resetRows) {
      tableShownCount = TABLE_PAGE_SIZE;
    }
    const q = normText(document.getElementById("searchCatalog").value.trim());
    const cat = document.getElementById("tableCategoryFilter").value;

    FILTERED_TABLE = INDEXED_PRODUCTS.filter(function (p) {
      if (cat && p._cat !== cat) return false;
      if (q && p._searchBlob.indexOf(q) === -1) return false;
      return true;
    });

    renderTableSlice();
  }

  function renderTableSlice() {
    const tbody = document.getElementById("catalogBody");
    const sumEl = document.getElementById("tableSummary");
    const moreWrap = document.getElementById("loadMoreTableWrap");

    if (!FILTERED_TABLE.length) {
      sumEl.textContent = "0 filas coincidentes.";
      tbody.innerHTML = '<tr><td colspan="5" class="muted">Sin productos coincidentes.</td></tr>';
      moreWrap.hidden = true;
      return;
    }

    const slice = FILTERED_TABLE.slice(0, tableShownCount);
    sumEl.textContent =
      "Mostrando " + slice.length + " de " + FILTERED_TABLE.length.toLocaleString("es-MX") + " productos normalizados.";

    tbody.innerHTML = slice.map(function (p) {
      const pill = p.availability === "out_of_stock" ? "pill-err" : "pill-ok";
      const varTxt = p.variants_total > 1 ? " (" + p.variants_available + "/" + p.variants_total + " var)" : "";
      const refTxt = p._refPrice > Number(p.current_price)
        ? '<br><span class="price-old">' + fmtMoney(p._refPrice, p.currency) + "</span>"
        : "";
      return (
        "<tr>" +
          "<td>" +
            '<a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(p.name) + "</strong></a><br>" +
            '<span class="muted">' + esc(p._cat) + " · " + esc(p._brand) + " · " + esc(p.store_name) + " (ID: " + esc(p.external_id) + ")</span>" +
          "</td>" +
          '<td class="num"><strong>' + fmtMoney(p.current_price, p.currency) + "</strong>" + refTxt + "</td>" +
          '<td class="num"><strong class="savings-line">-' + p._effDisc.toFixed(1) + "%</strong></td>" +
          '<td><span class="pill ' + pill + '">' + esc(p.availability) + esc(varTxt) + "</span></td>" +
          '<td><button type="button" class="btn btn-secondary btn-sm js-row-chart" data-key="' + esc(p.key) + '">Ver gráfica</button></td>' +
        "</tr>"
      );
    }).join("");

    moreWrap.hidden = FILTERED_TABLE.length <= slice.length;
  }

  function drawProductChart(pkey) {
    const prod = INDEXED_PRODUCTS.find(function (x) {
      return x.key === pkey;
    }) || (APP_STATE && APP_STATE.products && APP_STATE.products[pkey]);
    if (!prod) return;

    document.getElementById("chartHeading").textContent = prod.name;
    const hist = prod.history || [];
    document.getElementById("chartMeta").textContent =
      prod.store_name + " · Marca: " + (prod.brand || "-") + " · " + hist.length + " lectura(s) registradas en " + prod.currency;

    const vals = hist.map(function (h) {
      return Number(h.price);
    });
    if (prod.listed_compare_at_price) vals.push(Number(prod.listed_compare_at_price));
    if (prod.target_price) vals.push(Number(prod.target_price));
    if (!vals.length) vals.push(Number(prod.current_price || 100));

    const minV = Math.min.apply(null, vals) * 0.92;
    const maxV = Math.max.apply(null, vals) * 1.06 || 100;
    const W = 440;
    const H = 205;
    const px = 54;
    const py = 24;

    const getX = function (i) {
      return hist.length <= 1 ? W / 2 : px + (i / (hist.length - 1)) * (W - px * 2);
    };
    const getY = function (v) {
      return maxV === minV ? H / 2 : H - py - ((v - minV) / (maxV - minV)) * (H - py * 2);
    };

    const pts = hist.map(function (h, i) {
      return getX(i).toFixed(1) + "," + getY(h.price).toFixed(1);
    }).join(" ");
    const dots = hist.map(function (h, i) {
      return (
        '<circle cx="' + getX(i).toFixed(1) + '" cy="' + getY(h.price).toFixed(1) + '" r="5" fill="#3b82f6">' +
          "<title>" + fmtMoney(h.price, prod.currency) + " (" + esc(h.recorded_at) + ")</title>" +
        "</circle>"
      );
    }).join("");

    let extras = "";
    if (prod.target_price) {
      const yT = getY(prod.target_price).toFixed(1);
      extras +=
        '<line x1="' + px + '" y1="' + yT + '" x2="' + (W - px) + '" y2="' + yT + '" stroke="#10b981" stroke-dasharray="5,4" stroke-width="1.5"/>' +
        '<text x="' + (px + 4) + '" y="' + (Number(yT) - 5) + '" fill="#10b981" font-size="10">Objetivo: ' + fmtMoney(prod.target_price, prod.currency) + "</text>";
    }
    if (prod.listed_compare_at_price) {
      const yC = getY(prod.listed_compare_at_price).toFixed(1);
      extras +=
        '<line x1="' + px + '" y1="' + yC + '" x2="' + (W - px) + '" y2="' + yC + '" stroke="#94a3b8" stroke-dasharray="3,3" stroke-width="1.3"/>' +
        '<text x="' + (px + 4) + '" y="' + (Number(yC) + 12) + '" fill="#94a3b8" font-size="10">Regular tienda: ' + fmtMoney(prod.listed_compare_at_price, prod.currency) + "</text>";
    }

    document.getElementById("svgChartBox").innerHTML =
      '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" height="205" role="img" aria-label="Evolución de precio">' +
        '<line x1="' + px + '" y1="' + (H - py) + '" x2="' + (W - px) + '" y2="' + (H - py) + '" stroke="#475569"/>' +
        '<text x="4" y="' + (py + 4) + '" fill="#94a3b8" font-size="10">$' + maxV.toFixed(0) + "</text>" +
        '<text x="4" y="' + (H - py) + '" fill="#94a3b8" font-size="10">$' + minV.toFixed(0) + "</text>" +
        extras +
        '<polyline fill="none" stroke="#3b82f6" stroke-width="2.5" points="' + pts + '"/>' +
        dots +
      "</svg>";

    const detailBox = document.getElementById("chartProductDetail");
    const effD = prod._effDisc != null ? prod._effDisc : Number(prod.effective_discount_pct || 0);
    detailBox.innerHTML =
      "<p><strong>Precio actual:</strong> " + fmtMoney(prod.current_price, prod.currency) +
      (effD > 0 ? " (<strong>-" + effD.toFixed(1) + "%</strong>)" : "") + "</p>" +
      "<p class=\"muted\">" + esc(prod.description || "") + "</p>" +
      '<a href="' + safeUrl(prod.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Ir al producto en ' + esc(prod.store_name) + "</a>";
  }

  function toggleCompareKey(pkey) {
    const idx = compareKeys.indexOf(pkey);
    if (idx !== -1) {
      compareKeys.splice(idx, 1);
    } else {
      if (compareKeys.length >= MAX_COMPARE) {
        compareKeys.shift();
      }
      compareKeys.push(pkey);
    }
    updateCompareDock();
    renderCardSlice();
  }

  function updateCompareDock() {
    const wrap = document.getElementById("compareDockWrap");
    const txt = document.getElementById("compareCountText");
    if (!compareKeys.length) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    txt.textContent = compareKeys.length + " de " + MAX_COMPARE + " productos listos para comparar";
  }

  function openCompareModal() {
    const items = compareKeys
      .map(function (k) {
        return INDEXED_PRODUCTS.find(function (p) {
          return p.key === k;
        });
      })
      .filter(Boolean);

    if (!items.length) return;

    const cheapest = items.slice().sort(function (a, b) {
      return Number(a.current_price) - Number(b.current_price);
    })[0];
    const biggestDisc = items.slice().sort(function (a, b) {
      return b._effDisc - a._effDisc;
    })[0];

    document.getElementById("compareVerdict").textContent =
      "Opción más económica: " + cheapest.name + " (" + fmtMoney(cheapest.current_price, cheapest.currency) + ")" +
      " · Mayor descuento porcentual: " + biggestDisc.name + " (-" + biggestDisc._effDisc.toFixed(1) + "%).";

    const headers = items.map(function (it) {
      return (
        "<th>" +
          '<img class="cmp-thumb" src="' + safeImg(it.image_url) + '" alt="' + esc(it.name) + '" width="84" height="84"><br>' +
          "<strong>" + esc(it.name) + "</strong>" +
        "</th>"
      );
    }).join("");

    function row(label, fn) {
      return "<tr><th>" + esc(label) + "</th>" + items.map(function (it) {
        return "<td>" + fn(it) + "</td>";
      }).join("") + "</tr>";
    }

    const tableHtml =
      '<table class="tbl">' +
        "<thead><tr><th>Criterio</th>" + headers + "</tr></thead>" +
        "<tbody>" +
          row("Precio de oferta", function (it) {
            return "<strong>" + fmtMoney(it.current_price, it.currency) + "</strong>" +
              (it.key === cheapest.key ? ' <span class="pill pill-ok">Más económico</span>' : "");
          }) +
          row("Precio regular", function (it) {
            return it._refPrice > Number(it.current_price) ? fmtMoney(it._refPrice, it.currency) : "No declarado";
          }) +
          row("Descuento y ahorro", function (it) {
            return '<strong class="savings-line">-' + it._effDisc.toFixed(1) + "%</strong>" +
              (it._savings > 0 ? " (Ahorras " + fmtMoney(it._savings, it.currency) + ")" : "");
          }) +
          row("Marca / Tienda", function (it) {
            return esc(it._brand) + " · <strong>" + esc(it.store_name) + "</strong>";
          }) +
          row("Categoría", function (it) {
            return esc(it._cat) + (it._subcat ? " (" + esc(it._subcat) + ")" : "");
          }) +
          row("Recomendación", function (it) {
            return it._badges.length ? esc(it._badges.join(" · ")) : "Oferta verificada";
          }) +
          row("Características", function (it) {
            return it._features.length ? esc(it._features.join("; ")) : esc(it._desc);
          }) +
          row("Público útil", function (it) {
            return esc(it._audience);
          }) +
          row("Enlace directo", function (it) {
            return '<a href="' + safeUrl(it.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Comprar en tienda</a>';
          }) +
        "</tbody>" +
      "</table>";

    const box = document.getElementById("compareTableBox");
    box.innerHTML = tableHtml;
    box.querySelectorAll("img.cmp-thumb").forEach(function (imgEl) {
      imgEl.addEventListener("error", function () {
        if (imgEl.src !== FALLBACK_SVG) imgEl.src = FALLBACK_SVG;
      }, { once: true });
    });
    document.getElementById("compareModalBackdrop").hidden = false;
  }

  function renderStoresAndRuns(stores, runs) {
    const sortedStores = stores.slice().sort(function (a, b) {
      if (a.health_status === "HEALTHY" && b.health_status !== "HEALTHY") return -1;
      if (a.health_status !== "HEALTHY" && b.health_status === "HEALTHY") return 1;
      return String(a.name).localeCompare(String(b.name));
    });

    document.getElementById("storesBody").innerHTML = sortedStores.map(function (s) {
      const cls = s.health_status === "HEALTHY" ? "pill-ok" : "pill-err";
      const lat = s.last_latency_ms != null ? s.last_latency_ms + " ms" : "-";
      const chk = s.last_success_at ? new Date(s.last_success_at).toLocaleString("es-MX") : (s.last_error || "Pendiente");
      return (
        "<tr>" +
          "<td><strong>" + esc(s.name) + '</strong><br><span class="muted">' + esc(s.slug) + "</span></td>" +
          "<td><code>" + esc(s.connector_type) + "</code></td>" +
          '<td><span class="pill ' + cls + '">' + esc(s.health_status) + "</span></td>" +
          '<td class="num">' + esc(lat) + "</td>" +
          '<td class="muted">' + esc(chk) + "</td>" +
        "</tr>"
      );
    }).join("");

    document.getElementById("runsBody").innerHTML = runs.map(function (r) {
      const cls = r.status.indexOf("SUCCESS") === 0 || r.status.indexOf("NOT_MODIFIED") === 0 ? "pill-ok" : "pill-err";
      return (
        "<tr>" +
          "<td>" + esc(new Date(r.started_at).toLocaleTimeString("es-MX")) + "</td>" +
          "<td>" + esc(r.store_name) + "</td>" +
          '<td><span class="pill ' + cls + '">' + esc(r.status) + "</span></td>" +
          '<td class="num">' + esc(r.http_status || "-") + " / " + r.duration_ms + "ms</td>" +
          '<td class="num">' + r.products_checked + " / " + r.deals_detected + "</td>" +
        "</tr>"
      );
    }).join("");
  }

  function renderAll() {
    if (!APP_STATE) return;
    const stores = Object.values(APP_STATE.stores || {});
    const runs = APP_STATE.runs || [];
    const summary = APP_STATE.catalog_summary || {};

    INDEXED_PRODUCTS = prepareProductIndex(APP_STATE.products || {}, APP_STATE.deals || []);

    document.getElementById("lastSyncText").textContent = APP_STATE.generated_at
      ? "Última actualización verificada: " + new Date(APP_STATE.generated_at).toLocaleString("es-MX")
      : "Pendiente de primer ciclo";

    const inStock = INDEXED_PRODUCTS.filter(function (p) {
      return p.availability !== "out_of_stock";
    }).length;
    const healthy = stores.filter(function (s) {
      return s.health_status === "HEALTHY";
    }).length;

    const avgDisc = summary.avg_discount_pct != null
      ? Number(summary.avg_discount_pct)
      : (INDEXED_PRODUCTS.length
          ? INDEXED_PRODUCTS.reduce(function (acc, p) { return acc + p._effDisc; }, 0) / INDEXED_PRODUCTS.length
          : 0);
    const maxDisc = summary.max_discount_pct != null
      ? Number(summary.max_discount_pct)
      : (INDEXED_PRODUCTS.length ? INDEXED_PRODUCTS[0]._effDisc : 0);
    const activeCats = summary.categories_active || 7;

    document.getElementById("kpiProducts").textContent = INDEXED_PRODUCTS.length.toLocaleString("es-MX");
    document.getElementById("kpiInStock").textContent = inStock.toLocaleString("es-MX") + " con stock activo en MXN";
    document.getElementById("kpiDeals").textContent = "-" + avgDisc.toFixed(1) + "%";
    document.getElementById("kpiHighCrit").textContent = "Hasta -" + maxDisc.toFixed(0) + "% OFF verificado";
    document.getElementById("kpiHealthy").textContent = healthy + "/" + stores.length;
    document.getElementById("kpiStoresMeta").textContent = "tiendas verificadas HTTP 200";
    document.getElementById("kpiTelegram").textContent = APP_STATE.telegram_configured ? "Activo" : "Listo p/ conectar";
    document.getElementById("kpiAlertsCount").textContent = activeCats + " categorías comerciales activas";

    populateDynamicSelects(INDEXED_PRODUCTS, stores);
    applyFiltersAndSort(true);
    applyTableFilter(true);
    renderStoresAndRuns(stores, runs);

    if (INDEXED_PRODUCTS.length) {
      drawProductChart(INDEXED_PRODUCTS[0].key);
    }
  }

  function resetAllFilters() {
    activeNeed = "";
    document.querySelectorAll(".need-chip").forEach(function (c) {
      c.classList.toggle("active", c.getAttribute("data-need") === "");
    });
    document.getElementById("searchDeals").value = "";
    document.getElementById("categoryFilter").value = "";
    document.getElementById("budgetFilter").value = "";
    document.getElementById("badgeFilter").value = "";
    document.getElementById("storeFilter").value = "";
    document.getElementById("prioFilter").value = "";
    document.getElementById("sortDeals").value = "discount_desc";
    applyFiltersAndSort(true);
  }

  function bindEvents() {
    // Chips de necesidad cotidiana
    document.getElementById("needsBar").addEventListener("click", function (ev) {
      const chip = ev.target.closest(".need-chip");
      if (!chip) return;
      activeNeed = chip.getAttribute("data-need") || "";
      document.querySelectorAll(".need-chip").forEach(function (c) {
        c.classList.toggle("active", c === chip);
      });
      applyFiltersAndSort(true);
    });

    // Filtros simultáneos y ordenamiento
    ["categoryFilter", "budgetFilter", "badgeFilter", "storeFilter", "prioFilter", "sortDeals"].forEach(function (id) {
      document.getElementById(id).addEventListener("change", function () {
        applyFiltersAndSort(true);
      });
    });

    document.getElementById("searchDeals").addEventListener("input", function () {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(function () {
        applyFiltersAndSort(true);
      }, 120);
    });

    document.getElementById("resetFiltersBtn").addEventListener("click", resetAllFilters);

    document.getElementById("loadMoreDealsBtn").addEventListener("click", function () {
      cardsShownCount += CARDS_PAGE_SIZE;
      renderCardSlice();
    });

    // Delegación única de eventos en la cuadrícula de tarjetas (0 fugas de listeners)
    document.getElementById("dealsGrid").addEventListener("click", function (ev) {
      const chartBtn = ev.target.closest(".js-open-chart");
      if (chartBtn) {
        const key = chartBtn.getAttribute("data-key");
        switchTab("viewCatalog");
        drawProductChart(key);
        return;
      }
      const cmpBtn = ev.target.closest(".js-toggle-compare");
      if (cmpBtn) {
        toggleCompareKey(cmpBtn.getAttribute("data-key"));
        return;
      }
      const altBtn = ev.target.closest(".js-jump-alt");
      if (altBtn) {
        const curK = altBtn.getAttribute("data-cur");
        const altK = altBtn.getAttribute("data-alt");
        compareKeys = [curK, altK];
        updateCompareDock();
        renderCardSlice();
        openCompareModal();
      }
    });

    // Filtros y eventos de la tabla normalizada
    document.getElementById("searchCatalog").addEventListener("input", function () {
      applyTableFilter(true);
    });
    document.getElementById("tableCategoryFilter").addEventListener("change", function () {
      applyTableFilter(true);
    });
    document.getElementById("loadMoreTableBtn").addEventListener("click", function () {
      tableShownCount += TABLE_PAGE_SIZE;
      renderTableSlice();
    });
    document.getElementById("catalogBody").addEventListener("click", function (ev) {
      const btn = ev.target.closest(".js-row-chart");
      if (btn) {
        drawProductChart(btn.getAttribute("data-key"));
      }
    });

    // Comparador flotante y modal
    document.getElementById("openCompareBtn").addEventListener("click", openCompareModal);
    document.getElementById("clearCompareBtn").addEventListener("click", function () {
      compareKeys = [];
      updateCompareDock();
      renderCardSlice();
    });
    document.getElementById("closeCompareBtn").addEventListener("click", function () {
      document.getElementById("compareModalBackdrop").hidden = true;
    });
    document.getElementById("compareModalBackdrop").addEventListener("click", function (ev) {
      if (ev.target.id === "compareModalBackdrop") {
        document.getElementById("compareModalBackdrop").hidden = true;
      }
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        document.getElementById("compareModalBackdrop").hidden = true;
      }
    });
  }

  // Función pública de autodiagnóstico para QA en DevTools
  window.SI_DIAGNOSE = function () {
    return {
      loaded: Boolean(APP_STATE),
      engineVersion: APP_STATE ? APP_STATE.engine_version : null,
      totalCatalogProducts: INDEXED_PRODUCTS.length,
      filteredCardsCount: FILTERED_CARDS.length,
      domRenderedCards: document.querySelectorAll("#dealsGrid .deal-card").length,
      domRenderedTableRows: document.querySelectorAll("#catalogBody tr").length,
      compareQueue: compareKeys.slice(),
      catalogSummary: APP_STATE ? APP_STATE.catalog_summary : null
    };
  };

  async function boot() {
    wireGitHubLinks();
    initTheme();
    initTabs();
    bindEvents();

    try {
      const resp = await fetch("./data/state.json?t=" + Date.now());
      APP_STATE = await resp.json();
      renderAll();
    } catch (err) {
      document.getElementById("lastSyncText").textContent = "Esperando sincronización (" + err.message + ")";
    }
  }

  boot();
})();
