(function () {
  "use strict";

  const HTTPS_PROTO = "https" + "://";
  const REPO_BASE = HTTPS_PROTO + "github.com/IvanOsiris/shopping-intelligence";
  const PORTFOLIO_URL = HTTPS_PROTO + "ivanosiris.github.io/MYWEB/";
  const BLOG_URL = HTTPS_PROTO + "ivanosiris.github.io/MYWEB/blog/";
  const CARDS_PAGE_SIZE = 24;
  const TABLE_PAGE_SIZE = 40;
  const MAX_COMPARE = 4;
  const RADAR_STORAGE_KEY = "si_saved_radar_v3";
  const THEME_STORAGE_KEY = "si_cloud_theme";

  const FALLBACK_SVG =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="270" viewBox="0 0 360 270">' +
        '<rect width="360" height="270" fill="#EAE5DA"/>' +
        '<rect x="115" y="68" width="130" height="96" rx="12" fill="#CBD5E1"/>' +
        '<circle cx="180" cy="116" r="22" fill="#DF4600"/>' +
        '<text x="180" y="210" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="bold" fill="#111318">Imagen oficial en comercio</text>' +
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
    return s.indexOf("https://") === 0 || s.indexOf("http://") === 0 ? esc(s) : "#";
  }

  function safeImg(u) {
    const s = String(u || "").trim();
    return s.indexOf("https://") === 0 || s.indexOf("http://") === 0 ? esc(s) : FALLBACK_SVG;
  }

  function upgradeToHdUrl(u) {
    const s = String(u || "").trim();
    if (!s) return "";
    if (s.indexOf("width=360") !== -1) return s.replace("width=360", "width=720");
    return s;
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

  function resolveStateJsonUrl() {
    try {
      const sc = document.querySelector('script[src*="app"]');
      if (sc && sc.src) {
        return new URL("../data/state.json", sc.src).href;
      }
    } catch (_e) {}
    const path = window.location.pathname;
    const dir = path.endsWith("/") ? path : path.replace(/\/index\.html$/i, "") + "/";
    return window.location.origin + dir + "data/state.json";
  }

  let APP_STATE = null;
  let INDEXED_PRODUCTS = [];
  let PRODUCT_BY_KEY = {};
  let FILTERED_CARDS = [];
  let FILTERED_REYES = [];
  let FILTERED_TABLE = [];
  let cardsShownCount = CARDS_PAGE_SIZE;
  let reyesShownCount = CARDS_PAGE_SIZE;
  let tableShownCount = TABLE_PAGE_SIZE;
  let activeTabId = "viewDeals";
  let activeNeed = "";
  let activeReyesAge = "";
  let compareKeys = [];
  let savedRadarMap = {};
  let focusedComparisonKey = "";
  let activeQuickViewKey = "";
  let lastTriggerElement = null;
  let swRegistered = false;
  let toastTimer = null;
  let searchDebounceTimer = null;
  let reyesDebounceTimer = null;

  function showToast(msg) {
    const box = document.getElementById("toastNotice");
    if (!box) return;
    box.textContent = msg;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      box.hidden = true;
    }, 3200);
  }

  function loadSavedRadar() {
    try {
      const raw = localStorage.getItem(RADAR_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          savedRadarMap = parsed;
        }
      }
    } catch (_e) {
      savedRadarMap = {};
    }
  }

  function persistSavedRadar() {
    try {
      localStorage.setItem(RADAR_STORAGE_KEY, JSON.stringify(savedRadarMap));
    } catch (_e) {}
    updateRadarCounters();
  }

  function updateRadarCounters() {
    const count = Object.keys(savedRadarMap).length;
    const badge1 = document.getElementById("radarTabCount");
    const badge2 = document.getElementById("topRadarCount");
    if (badge1) badge1.textContent = String(count);
    if (badge2) badge2.textContent = String(count);
  }

  function toggleSavedRadar(pkey) {
    const prod = PRODUCT_BY_KEY[pkey];
    if (!prod) return;
    if (savedRadarMap[pkey]) {
      delete savedRadarMap[pkey];
      persistSavedRadar();
      showToast("Quitado de Mi Radar.");
    } else {
      savedRadarMap[pkey] = {
        key: pkey,
        savedPrice: Number(prod.current_price),
        savedTotal: Number(prod._totalPrice),
        savedAt: new Date().toISOString(),
        name: prod.name
      };
      persistSavedRadar();
      showToast("Guardado en Mi Radar para vigilar bajas de precio.");
    }
    renderMainCardsSlice();
    if (!document.getElementById("viewReyes").hidden) renderReyesSlice();
    if (!document.getElementById("viewRadar").hidden) renderRadarView();
    if (!document.getElementById("viewComparator").hidden) renderComparatorTabGrid();
    if (activeQuickViewKey === pkey && !document.getElementById("quickViewBackdrop").hidden) {
      openQuickViewModal(pkey, null);
    }
  }

  function syncUrlParams() {
    try {
      const curParams = new URLSearchParams(window.location.search);
      const nextParams = new URLSearchParams();
      const hl = curParams.get("hl");
      if (hl) nextParams.set("hl", hl);

      const tabMap = {
        viewDeals: "",
        viewReyes: "reyes",
        viewComparator: "comparador",
        viewRadar: "radar",
        viewCatalog: "tabla",
        viewConnectors: "conectores"
      };
      const tSlug = tabMap[activeTabId] || "";
      if (tSlug) nextParams.set("tab", tSlug);

      if (activeTabId === "viewDeals") {
        const q = document.getElementById("searchDeals").value.trim();
        const cat = document.getElementById("categoryFilter").value;
        const bud = document.getElementById("budgetFilter").value;
        if (q) nextParams.set("q", q);
        if (cat) nextParams.set("cat", cat);
        if (bud) nextParams.set("budget", bud);
        if (activeNeed) nextParams.set("need", activeNeed);
      } else if (activeTabId === "viewReyes") {
        const rq = document.getElementById("searchReyes").value.trim();
        const rcat = document.getElementById("reyesCatFilter").value;
        const rbud = document.getElementById("reyesBudgetFilter").value;
        if (rq) nextParams.set("rq", rq);
        if (rcat) nextParams.set("rcat", rcat);
        if (rbud) nextParams.set("rbudget", rbud);
        if (activeReyesAge) nextParams.set("age", activeReyesAge);
      }

      const qs = nextParams.toString();
      const newRel = window.location.pathname + (qs ? "?" + qs : "");
      window.history.replaceState(null, "", newRel);
    } catch (_e) {}
  }

  async function shareCurrentView() {
    syncUrlParams();
    const shareUrl = window.location.href;
    const title = "OSIRIS Shopping Intelligence México — Ofertas y Comparador";
    if (navigator.share) {
      try {
        await navigator.share({ title: title, url: shareUrl });
        return;
      } catch (_e) {}
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("Enlace de esta vista copiado al portapapeles.");
    } catch (_e) {
      showToast("Copia la URL desde la barra del navegador.");
    }
  }

  function applyInitialUrlState() {
    try {
      const params = new URLSearchParams(window.location.search);
      const hl = params.get("hl");
      if (hl && /^[a-z]{2}(?:-[A-Z]{2})?$/i.test(hl)) {
        document.documentElement.setAttribute("lang", hl);
      }
      const tabParam = params.get("tab");
      if (tabParam === "reyes" || window.location.hash === "#reyes-magos") switchTab("viewReyes", true);
      else if (tabParam === "comparador") switchTab("viewComparator", true);
      else if (tabParam === "radar") switchTab("viewRadar", true);
      else if (tabParam === "tabla") switchTab("viewCatalog", true);
      else if (tabParam === "conectores") switchTab("viewConnectors", true);

      if (params.get("q")) document.getElementById("searchDeals").value = params.get("q");
      if (params.get("budget")) document.getElementById("budgetFilter").value = params.get("budget");
      if (params.get("need")) {
        activeNeed = params.get("need");
        document.querySelectorAll("#needsBar .need-chip").forEach(function (c) {
          c.classList.toggle("active", c.getAttribute("data-need") === activeNeed);
        });
      }
      if (params.get("rq")) document.getElementById("searchReyes").value = params.get("rq");
      if (params.get("rbudget")) document.getElementById("reyesBudgetFilter").value = params.get("rbudget");
      if (params.get("age")) {
        activeReyesAge = params.get("age");
        document.querySelectorAll("#reyesAgeBar .reyes-chip").forEach(function (c) {
          c.classList.toggle("active", c.getAttribute("data-age") === activeReyesAge);
        });
      }
    } catch (_e) {}
  }

  function applyPostLoadUrlSelects() {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("cat")) document.getElementById("categoryFilter").value = params.get("cat");
      if (params.get("rcat")) document.getElementById("reyesCatFilter").value = params.get("rcat");
      if (params.get("qv") && PRODUCT_BY_KEY[params.get("qv")]) {
        openQuickViewModal(params.get("qv"), null);
      }
    } catch (_e) {}
  }

  function wireExternalBrandAndRepoLinks() {
    document.getElementById("runWorkflowLink").href = REPO_BASE + "/actions/workflows/monitor.yml";
    document.getElementById("editStoresLink1").href = REPO_BASE + "/edit/main/config/stores.json";
    document.getElementById("editStoresLink2").href = REPO_BASE + "/edit/main/config/stores.json";
    document.getElementById("secretsSetupLink").href = REPO_BASE + "/settings/secrets/actions";
    document.getElementById("footerRepoLink").href = REPO_BASE;
    document.getElementById("footerPortfolioLink").href = PORTFOLIO_URL;
    document.getElementById("footerBlogLink").href = BLOG_URL;
    document.getElementById("headerOsirisHome").href = "./";
  }

  function syncThemeMetaColor(themeName) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", themeName === "light" ? "#F5F2EB" : "#0A0B0E");
    }
  }

  function initTheme() {
    let initial = document.documentElement.getAttribute("data-theme") || "dark";
    try {
      const t = localStorage.getItem(THEME_STORAGE_KEY);
      if (t === "light" || t === "dark") {
        initial = t;
        document.documentElement.setAttribute("data-theme", t);
      }
    } catch (_e) {}
    syncThemeMetaColor(initial);

    document.getElementById("themeBtn").addEventListener("click", function () {
      const cur = document.documentElement.getAttribute("data-theme") || "dark";
      const nxt = cur === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nxt);
      syncThemeMetaColor(nxt);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nxt);
      } catch (_e) {}
    });
  }

  function switchTab(targetId, skipUrlSync) {
    activeTabId = targetId;
    document.querySelectorAll(".tab").forEach(function (b) {
      const isAct = b.getAttribute("data-target") === targetId;
      b.classList.toggle("active", isAct);
      b.setAttribute("aria-selected", isAct ? "true" : "false");
    });
    document.querySelectorAll(".view-panel").forEach(function (p) {
      p.hidden = p.id !== targetId;
    });
    if (targetId === "viewRadar") {
      renderRadarView();
    }
    if (!skipUrlSync) {
      syncUrlParams();
    }
  }

  function initTabs() {
    document.querySelectorAll(".tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-target"), false);
      });
    });
    document.getElementById("topRadarBtn").addEventListener("click", function () {
      switchTab("viewRadar", false);
    });
  }

  function inferLegacyReyes(p) {
    if (p.reyes && p.reyes.cat) return p.reyes;
    const blob = normText([p.name, p.brand, p.category, p.subcategory].join(" "));
    if (/(alimento seco|croqueta|antipulgas|sarten|cafetera|aspiradora|compresor|escritorio|cartera)/.test(blob)) {
      return null;
    }
    if (/(lego|mega bloks|playmobil|bloques)/.test(blob)) return { cat: "LEGO y bloques", age: "6-8", age_label: "6–8 años", age_verified: false };
    if (/(hot wheels|carrito|autopista|radiocontrol|mario kart)/.test(blob)) return { cat: "Carritos", age: "3-5", age_label: "3–5 años", age_verified: false };
    if (/(barbie|muneca|polly pocket|monster high)/.test(blob)) return { cat: "Muñecas", age: "3-5", age_label: "3–5 años", age_verified: false };
    if (/(peluche|felpa)/.test(blob)) return { cat: "Peluches", age: "3-5", age_label: "3–5 años", age_verified: false };
    if (/(rompecabezas|puzzle)/.test(blob)) return { cat: "Rompecabezas", age: "9-12", age_label: "9–12 años", age_verified: false };
    if (/(juego de mesa|juegos de mesa|monopoly|catan|carcassonne|dobble|ajedrez)/.test(blob)) return { cat: "Juegos de mesa", age: "9-12", age_label: "9–12 años", age_verified: false };
    if (/(libro infantil|mini libros|cuentos para ninos|mi libro magico)/.test(blob)) return { cat: "Libros infantiles", age: "3-5", age_label: "3–5 años", age_verified: false };
    if (/(bateria musical|guitarra|ukelele|teclado musical|guitalia)/.test(blob)) return { cat: "Instrumentos musicales", age: "6-8", age_label: "6–8 años", age_verified: false };
    if (/(acuarela|play-doh|manualidad|colorear|prismacolor)/.test(blob)) return { cat: "Manualidades", age: "6-8", age_label: "6–8 años", age_verified: false };
    if (/(audifonos para ninos|dron |consola)/.test(blob)) return { cat: "Juguetes tecnológicos", age: "9-12", age_label: "9–12 años", age_verified: false };
    return null;
  }

  function prepareProductIndex(rawProductsMap, dealsList) {
    const dealByKey = {};
    (dealsList || []).forEach(function (d) {
      if (d && d.product_key && !dealByKey[d.product_key]) {
        dealByKey[d.product_key] = d;
      }
    });

    PRODUCT_BY_KEY = {};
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

      const offers = Array.isArray(p.offers) && p.offers.length
        ? p.offers
        : [{
            store_slug: p.store_slug,
            store_name: p.store_name,
            seller: p.seller || p.store_name,
            price: Number(p.current_price),
            regular_price: refPrice || null,
            shipping_cost: p.shipping_cost != null ? p.shipping_cost : null,
            shipping_note: p.shipping_note || "Envío según CP en tienda",
            total_price: Number(p.total_price != null ? p.total_price : p.current_price),
            availability: p.availability || "in_stock",
            checked_at: p.last_checked_at,
            product_url: p.product_url,
            sku: p.sku || "",
            ean: p.ean || "",
            model: p.model || "",
            match_type: "SINGLE_STORE"
          }];

      const cmp = p.comparison || {
        stores_count: offers.length,
        lowest_price: Number(p.current_price),
        highest_price: Number(p.current_price),
        abs_diff: 0,
        pct_diff: 0,
        potential_savings: 0,
        best_offer_store: p.store_name,
        best_offer_url: p.product_url,
        best_final_price: Number(p.total_price != null ? p.total_price : p.current_price),
        best_final_store: p.store_name,
        verified_best_price: false
      };

      const rawGallery = Array.isArray(p.gallery) && p.gallery.length
        ? p.gallery.filter(Boolean)
        : (p.image_url ? [upgradeToHdUrl(p.image_url)] : []);
      const uniqueGallery = [];
      rawGallery.forEach(function (gUrl) {
        const hd = upgradeToHdUrl(gUrl);
        if (hd && uniqueGallery.indexOf(hd) === -1) uniqueGallery.push(hd);
      });

      const linkedDeal = dealByKey[p.key];
      const score = Number(p.deal_score != null ? p.deal_score : (linkedDeal ? linkedDeal.score : 55));
      const priority = p.priority || (score >= 85 ? "CRITICAL" : score >= 65 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW");
      const cat = p.category || "Hogar";
      const subcat = p.subcategory || "";
      const brand = p.brand || p.store_name || "";
      const model = p.model || "";
      const sku = p.sku || "";
      const ean = p.ean || "";
      const reyes = inferLegacyReyes(p);
      const totalP = Number(p.total_price != null ? p.total_price : p.current_price);
      const shipNote = p.shipping_note || "Envío calculado según CP en tienda";
      const simAlts = Array.isArray(p.similar_alternatives) ? p.similar_alternatives : [];
      const badges = Array.isArray(p.badges) ? p.badges : [];
      const needs = Array.isArray(p.needs) ? p.needs : [];
      const features = Array.isArray(p.features) ? p.features : [];

      const offerStoresBlob = offers.map(function (o) { return o.store_name + " " + o.store_slug; }).join(" ");
      const searchBlob = normText(
        [
          p.name, brand, model, sku, ean, cat, subcat, p.store_name, offerStoresBlob,
          p.description || "", features.join(" "), needs.join(" "), badges.join(" "),
          reyes ? reyes.cat + " " + reyes.age_label : ""
        ].join(" ")
      );

      const enriched = Object.assign({}, p, {
        _effDisc: effDisc,
        _refPrice: refPrice,
        _savings: savings,
        _totalPrice: totalP,
        _shipNote: shipNote,
        _offers: offers,
        _cmp: cmp,
        _gallery: uniqueGallery,
        _simAlts: simAlts,
        _reyes: reyes,
        _score: score,
        _priority: priority,
        _cat: cat,
        _subcat: subcat,
        _brand: brand,
        _model: model,
        _sku: sku,
        _ean: ean,
        _badges: badges,
        _needs: needs,
        _features: features,
        _searchBlob: searchBlob
      });
      PRODUCT_BY_KEY[p.key] = enriched;
      return enriched;
    });

    return list;
  }

  function populateSelectOptions(products, stores) {
    const catCounts = {};
    const storeCounts = {};
    const reyesCatCounts = {};
    const reyesStoreCounts = {};

    products.forEach(function (p) {
      catCounts[p._cat] = (catCounts[p._cat] || 0) + 1;
      p._offers.forEach(function (o) {
        storeCounts[o.store_slug] = (storeCounts[o.store_slug] || 0) + 1;
      });
      if (p._reyes) {
        reyesCatCounts[p._reyes.cat] = (reyesCatCounts[p._reyes.cat] || 0) + 1;
        p._offers.forEach(function (o) {
          reyesStoreCounts[o.store_slug] = (reyesStoreCounts[o.store_slug] || 0) + 1;
        });
      }
    });

    const sortedCats = Object.keys(catCounts).sort(function (a, b) { return catCounts[b] - catCounts[a]; });
    ["categoryFilter", "tableCategoryFilter"].forEach(function (id) {
      const sel = document.getElementById(id);
      sel.innerHTML = '<option value="">Todas las categorías (' + sortedCats.length + ")</option>";
      sortedCats.forEach(function (c) {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = c + " (" + catCounts[c] + ")";
        sel.appendChild(opt);
      });
    });

    const storeBySlug = {};
    stores.forEach(function (s) { storeBySlug[s.slug] = s.name; });

    const activeStoreSlugs = Object.keys(storeCounts).sort(function (a, b) { return storeCounts[b] - storeCounts[a]; });
    const storeSel = document.getElementById("storeFilter");
    storeSel.innerHTML = '<option value="">Todos los comercios con stock (' + activeStoreSlugs.length + ")</option>";
    activeStoreSlugs.forEach(function (sl) {
      const opt = document.createElement("option");
      opt.value = sl;
      opt.textContent = (storeBySlug[sl] || sl) + " (" + storeCounts[sl] + ")";
      storeSel.appendChild(opt);
    });

    const rCatSel = document.getElementById("reyesCatFilter");
    const sortedRCats = Object.keys(reyesCatCounts).sort(function (a, b) { return reyesCatCounts[b] - reyesCatCounts[a]; });
    rCatSel.innerHTML = '<option value="">Todas las categorías infantiles (' + sortedRCats.length + ")</option>";
    sortedRCats.forEach(function (rc) {
      const opt = document.createElement("option");
      opt.value = rc;
      opt.textContent = rc + " (" + reyesCatCounts[rc] + ")";
      rCatSel.appendChild(opt);
    });

    const rStoreSel = document.getElementById("reyesStoreFilter");
    const rStoreSlugs = Object.keys(reyesStoreCounts).sort(function (a, b) { return reyesStoreCounts[b] - reyesStoreCounts[a]; });
    rStoreSel.innerHTML = '<option value="">Todas las tiendas con juguetes (' + rStoreSlugs.length + ")</option>";
    rStoreSlugs.forEach(function (sl) {
      const opt = document.createElement("option");
      opt.value = sl;
      opt.textContent = (storeBySlug[sl] || sl) + " (" + reyesStoreCounts[sl] + ")";
      rStoreSel.appendChild(opt);
    });
  }

  function matchesBudgetBracket(price, bVal) {
    if (!bVal) return true;
    const p = Number(price || 0);
    if (bVal === "lt-200") return p < 200;
    if (bVal === "200-500") return p >= 200 && p <= 500;
    if (bVal === "500-1000") return p > 500 && p <= 1000;
    if (bVal === "1000-1500") return p > 1000 && p <= 1500;
    if (bVal === "1500-2000") return p > 1500 && p <= 2000;
    if (bVal === "gt-2000") return p > 2000;
    return true;
  }

  function matchesNeed(p, need) {
    if (!need) return true;
    if (need === "guardados") return Boolean(savedRadarMap[p.key]);
    if (need === "multitienda") return p._offers.length >= 2;
    if (need === "super-oferta") return p._effDisc >= 35;
    if (need === "menos-400") return Number(p.current_price) <= 400;
    if (need === "orden-hogar") return p._cat === "Hogar" || p._cat === "Cocina";
    if (need === "descanso-bienestar") return p._cat === "Bienestar y comodidad" || p._cat === "Cuidado personal";
    if (need === "audio-gadgets") return p._cat === "Tecnología accesible";
    if (need === "auto-seguridad") return p._cat === "Automóvil" || p._cat === "Herramientas";
    if (need === "oficina-ergonomia") return p._cat === "Oficina";
    if (need === "mascotas") return p._cat === "Mascotas" || p._cat === "Jardinería";
    if (need === "moda-uso-diario") return p._cat === "Accesorios personales";
    return p._searchBlob.indexOf(normText(need)) !== -1;
  }

  function sortProductList(arr, sortBy) {
    arr.sort(function (a, b) {
      if (sortBy === "price_asc") return Number(a.current_price) - Number(b.current_price);
      if (sortBy === "total_asc") return a._totalPrice - b._totalPrice;
      if (sortBy === "price_desc") return Number(b.current_price) - Number(a.current_price);
      if (sortBy === "savings_desc") return b._savings - a._savings;
      if (sortBy === "discount_desc") return b._effDisc - a._effDisc || b._score - a._score;
      const aM = a._offers.length >= 2 ? 1 : 0;
      const bM = b._offers.length >= 2 ? 1 : 0;
      if (bM !== aM) return bM - aM;
      return b._effDisc - a._effDisc || b._score - a._score;
    });
  }

  function buildSvgPriceCurveHtml(prod, widthPx, heightPx) {
    const hist = prod.history || [];
    const vals = hist.map(function (h) { return Number(h.price); });
    if (prod.listed_compare_at_price) vals.push(Number(prod.listed_compare_at_price));
    if (prod.target_price) vals.push(Number(prod.target_price));
    if (!vals.length) vals.push(Number(prod.current_price || 100));

    const minV = Math.min.apply(null, vals) * 0.92;
    const maxV = Math.max.apply(null, vals) * 1.06 || 100;
    const W = widthPx || 440;
    const H = heightPx || 190;
    const px = 52;
    const py = 22;

    const getX = function (i) { return hist.length <= 1 ? W / 2 : px + (i / (hist.length - 1)) * (W - px * 2); };
    const getY = function (v) { return maxV === minV ? H / 2 : H - py - ((v - minV) / (maxV - minV)) * (H - py * 2); };

    const pts = hist.map(function (h, i) { return getX(i).toFixed(1) + "," + getY(h.price).toFixed(1); }).join(" ");
    const dots = hist.map(function (h, i) {
      return '<circle cx="' + getX(i).toFixed(1) + '" cy="' + getY(h.price).toFixed(1) + '" r="5" fill="#FF5500">' +
        "<title>" + fmtMoney(h.price, prod.currency) + " (" + esc(h.recorded_at) + ")</title></circle>";
    }).join("");

    let extras = "";
    if (prod.listed_compare_at_price) {
      const yC = getY(prod.listed_compare_at_price).toFixed(1);
      extras += '<line x1="' + px + '" y1="' + yC + '" x2="' + (W - px) + '" y2="' + yC + '" stroke="#94A3B8" stroke-dasharray="3,3" stroke-width="1.3"/>' +
        '<text x="' + (px + 4) + '" y="' + (Number(yC) + 12) + '" fill="#94A3B8" font-size="10">Lista: ' + fmtMoney(prod.listed_compare_at_price, prod.currency) + "</text>";
    }

    return (
      '<svg viewBox="0 0 ' + W + " " + H + '" width="100%" height="' + H + '" role="img" aria-label="Evolución periódica verificada de precio">' +
        '<line x1="' + px + '" y1="' + (H - py) + '" x2="' + (W - px) + '" y2="' + (H - py) + '" stroke="#64748B"/>' +
        '<text x="4" y="' + (py + 4) + '" fill="#94A3B8" font-size="10">$' + maxV.toFixed(0) + "</text>" +
        '<text x="4" y="' + (H - py) + '" fill="#94A3B8" font-size="10">$' + minV.toFixed(0) + "</text>" +
        extras +
        '<polyline fill="none" stroke="#FF5500" stroke-width="2.5" points="' + pts + '"/>' +
        dots +
      "</svg>"
    );
  }

  function buildCardHtml(p, isReyesView) {
    const isCompared = compareKeys.indexOf(p.key) !== -1;
    const savedRec = savedRadarMap[p.key];
    const isSaved = Boolean(savedRec);
    const multiCnt = p._offers.length;
    const discLabel = p._effDisc > 0 ? "-" + p._effDisc.toFixed(0) + "% OFF" : "Precio verificado";
    const refHtml = p._refPrice > Number(p.current_price)
      ? '<span class="price-old">Antes ' + fmtMoney(p._refPrice, p.currency) + "</span>"
      : (multiCnt >= 2 && p._cmp.highest_price > p._cmp.lowest_price
          ? '<span class="price-old">Hasta ' + fmtMoney(p._cmp.highest_price, p.currency) + "</span>"
          : "");

    const idParts = [];
    if (p._model) idParts.push("Mod: " + p._model);
    else if (p._sku) idParts.push("SKU: " + p._sku);
    if (p._ean) idParts.push("EAN: " + p._ean);
    const idLineHtml = idParts.length ? '<div class="id-line">' + esc(idParts.join(" · ")) + "</div>" : "";

    const savingsHtml = multiCnt >= 2 && p._cmp.potential_savings > 0
      ? '<span class="savings-line">Ahorro entre comercios: ' + fmtMoney(p._cmp.potential_savings, p.currency) + " (-" + p._cmp.pct_diff.toFixed(1) + "%)</span>"
      : (p._savings > 0
          ? '<span class="savings-line">Ahorras ' + fmtMoney(p._savings, p.currency) + " vs precio regular</span>"
          : "");

    let dropBadgeHtml = "";
    if (savedRec && Number(p.current_price) < Number(savedRec.savedPrice)) {
      const diffSaved = Number(savedRec.savedPrice) - Number(p.current_price);
      dropBadgeHtml = '<span class="rec-badge rec-badge-drop">Bajó ' + fmtMoney(diffSaved, p.currency) + " en tu Radar</span>";
    }

    const badgesHtml = dropBadgeHtml + p._badges.map(function (b) {
      const cls = (b.indexOf("Mejor precio") === 0 || b.indexOf("Mejor relación") === 0)
        ? "rec-badge rec-badge-value"
        : "rec-badge";
      return '<span class="' + cls + '">' + esc(b) + "</span>";
    }).join("");

    let altBannerHtml = "";
    if (multiCnt >= 2) {
      const storeNames = p._offers.map(function (o) { return o.store_name + " ($" + Number(o.price).toFixed(0) + ")"; }).join(" vs ");
      altBannerHtml =
        '<button type="button" class="alt-banner js-focus-multistore" data-key="' + esc(p.key) + '">' +
          "<strong>Disponible en " + multiCnt + " comercios:</strong> " + esc(storeNames) + " · Ver comparativa" +
        "</button>";
    } else if (p.cheaper_alternative && p.cheaper_alternative.key) {
      const alt = p.cheaper_alternative;
      altBannerHtml =
        '<button type="button" class="alt-banner js-focus-multistore" data-key="' + esc(p.key) + '">' +
          "<strong>Alternativa más económica:</strong> " + esc(alt.name) + " por <strong>" + fmtMoney(alt.price, p.currency) + "</strong> en " + esc(alt.store_name) +
        "</button>";
    }

    const catDisplay = isReyesView && p._reyes
      ? p._reyes.cat
      : (p._cat + (p._subcat ? " · " + p._subcat : ""));

    const ageRibbonHtml = p._reyes
      ? '<span class="age-ribbon">' + esc(p._reyes.age_label) + "</span>"
      : "";

    const multiRibbonHtml = multiCnt >= 2
      ? '<span class="multistore-ribbon">' + multiCnt + " tiendas</span>"
      : "";

    const galleryHintHtml = p._gallery.length >= 2
      ? '<span class="gallery-count-pill">' + p._gallery.length + " fotos HD</span>"
      : "";

    const primaryBtnCls = isReyesView ? "btn btn-reyes btn-sm" : "btn btn-primary btn-sm";

    return (
      '<article class="deal-card' + (isReyesView ? " deal-card-reyes" : "") + '" data-pkey="' + esc(p.key) + '">' +
        '<div class="deal-media">' +
          '<button type="button" class="deal-media-btn js-open-quickview" data-key="' + esc(p.key) + '" aria-label="Abrir galería HD y ficha técnica de ' + esc(p.name) + '">' +
            '<img class="deal-img" src="' + safeImg(p.image_url) + '" alt="' + esc(p.name) + '" width="320" height="240" loading="lazy" decoding="async">' +
          "</button>" +
          '<span class="discount-ribbon">' + esc(discLabel) + "</span>" +
          '<span class="badge-' + esc(p._priority) + ' score-pill">Score ' + p._score + "</span>" +
          multiRibbonHtml +
          ageRibbonHtml +
          galleryHintHtml +
        "</div>" +
        '<div class="deal-body">' +
          '<div class="deal-meta-top">' +
            '<span class="cat-tag">' + esc(catDisplay) + "</span>" +
            "<span>" + esc(p._brand) + " · <strong>" + esc(p.store_name) + "</strong></span>" +
          "</div>" +
          '<h3 class="deal-title"><a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer">' + esc(p.name) + "</a></h3>" +
          idLineHtml +
          (badgesHtml ? '<div class="badges-row">' + badgesHtml + "</div>" : "") +
          '<div class="price-box">' +
            '<div class="price-line">' +
              '<span class="price-cur">' + fmtMoney(p.current_price, p.currency) + "</span>" +
              refHtml +
            "</div>" +
            savingsHtml +
            '<span class="ship-line">' + esc(p._shipNote) + " · Total est.: <strong>" + fmtMoney(p._totalPrice, p.currency) + "</strong></span>" +
          "</div>" +
          '<p class="deal-desc">' + esc(p.description || "") + "</p>" +
          altBannerHtml +
          '<div class="card-actions">' +
            '<a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer" class="' + primaryBtnCls + '">Ir a ' + esc(p.store_name) + "</a>" +
            '<div class="card-actions-sub">' +
              '<button type="button" class="btn btn-secondary btn-sm js-open-quickview" data-key="' + esc(p.key) + '" title="Galería HD y ficha técnica">Ficha HD</button>' +
              '<button type="button" class="btn btn-secondary btn-sm js-toggle-radar' + (isSaved ? " is-saved" : "") + '" data-key="' + esc(p.key) + '" aria-pressed="' + (isSaved ? "true" : "false") + '">' +
                (isSaved ? "Guardado" : "+ Radar") +
              "</button>" +
              '<button type="button" class="btn btn-secondary btn-sm js-toggle-compare' + (isCompared ? " is-selected" : "") + '" data-key="' + esc(p.key) + '" aria-pressed="' + (isCompared ? "true" : "false") + '">' +
                (isCompared ? "En lista" : "Comparar") +
              "</button>" +
            "</div>" +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function wireImageFallbacks(container) {
    container.querySelectorAll("img.deal-img, img.cmp-thumb, img.qv-stage-img, .qv-thumb-btn img").forEach(function (imgEl) {
      imgEl.addEventListener("error", function () {
        if (imgEl.src !== FALLBACK_SVG) {
          imgEl.src = FALLBACK_SVG;
        }
      }, { once: true });
    });
  }

  function openQuickViewModal(pkey, triggerEl) {
    const prod = PRODUCT_BY_KEY[pkey];
    if (!prod) return;
    activeQuickViewKey = pkey;
    if (triggerEl) lastTriggerElement = triggerEl;

    const isSaved = Boolean(savedRadarMap[pkey]);
    const gallery = prod._gallery.length ? prod._gallery : [safeImg(prod.image_url)];
    const firstHd = safeImg(gallery[0]);

    const thumbsHtml = gallery.length > 1
      ? '<div class="qv-thumbs" role="group" aria-label="Ángulos disponibles en alta definición">' +
          gallery.map(function (gUrl, idx) {
            return (
              '<button type="button" class="qv-thumb-btn' + (idx === 0 ? " active" : "") + '" data-hd="' + safeImg(gUrl) + '" aria-label="Ver fotografía ' + (idx + 1) + '">' +
                '<img src="' + safeImg(gUrl) + '" alt="Vista ' + (idx + 1) + '" width="60" height="60">' +
              "</button>"
            );
          }).join("") +
        "</div>"
      : "";

    const offersRows = prod._offers.map(function (o) {
      return (
        "<tr>" +
          "<td><strong>" + esc(o.store_name) + "</strong></td>" +
          '<td class="num"><strong>' + fmtMoney(o.price, prod.currency) + "</strong></td>" +
          "<td>" + esc(o.shipping_note || "Según CP") + "</td>" +
          '<td class="num"><strong>' + fmtMoney(o.total_price, prod.currency) + "</strong></td>" +
          '<td><a href="' + safeUrl(o.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Comprar</a></td>' +
        "</tr>"
      );
    }).join("");

    const featsHtml = prod._features.length
      ? '<ul class="qv-features">' + prod._features.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>"
      : "";

    document.getElementById("quickViewTitle").textContent = prod.name;
    document.getElementById("quickViewSub").textContent =
      prod._cat + (prod._subcat ? " · " + prod._subcat : "") + (prod._reyes ? " · Reyes Magos (" + prod._reyes.age_label + ")" : "");

    const bodyBox = document.getElementById("quickViewBody");
    bodyBox.innerHTML =
      '<div class="qv-layout">' +
        '<div class="qv-gallery-col">' +
          '<div class="qv-stage">' +
            '<img id="qvStageImg" class="qv-stage-img" src="' + firstHd + '" alt="' + esc(prod.name) + '" width="640" height="640">' +
          "</div>" +
          thumbsHtml +
          '<div class="chart-box">' +
            '<span class="field-label">Curva histórica verificada (' + (prod.history ? prod.history.length : 1) + ' lecturas):</span>' +
            buildSvgPriceCurveHtml(prod, 380, 155) +
          "</div>" +
        "</div>" +
        '<div class="qv-info-col">' +
          '<div class="price-box">' +
            '<div class="price-line">' +
              '<span class="price-cur">' + fmtMoney(prod.current_price, prod.currency) + "</span>" +
              (prod._refPrice > Number(prod.current_price) ? '<span class="price-old">Regular ' + fmtMoney(prod._refPrice, prod.currency) + "</span>" : "") +
              '<span class="pill pill-ok">Score ' + prod._score + "/100 (" + esc(prod._priority) + ")</span>" +
            "</div>" +
            (prod._savings > 0 ? '<span class="savings-line">Ahorro detectado: ' + fmtMoney(prod._savings, prod.currency) + " (-" + prod._effDisc.toFixed(1) + "%)</span>" : "") +
            '<span class="ship-line">' + esc(prod._shipNote) + " · Total final estimado: <strong>" + fmtMoney(prod._totalPrice, prod.currency) + "</strong></span>" +
          "</div>" +
          '<div class="qv-specs-grid">' +
            '<div class="qv-spec-item"><span>Marca verificada</span><strong>' + esc(prod._brand || "-") + "</strong></div>" +
            '<div class="qv-spec-item"><span>Modelo / Set</span><strong>' + esc(prod._model || "Estándar") + "</strong></div>" +
            '<div class="qv-spec-item"><span>SKU Comercio</span><strong>' + esc(prod._sku || prod.external_id || "-") + "</strong></div>" +
            '<div class="qv-spec-item"><span>Código GTIN / EAN</span><strong>' + esc(prod._ean || "No declarado") + "</strong></div>" +
          "</div>" +
          '<p class="muted" style="margin:0;">' + esc(prod.description || "") + "</p>" +
          featsHtml +
          '<div class="action-row">' +
            '<a href="' + safeUrl(prod.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Ir a oferta en ' + esc(prod.store_name) + "</a>" +
            '<button type="button" id="qvSaveRadarBtn" class="btn btn-secondary' + (isSaved ? " is-saved" : "") + '" data-key="' + esc(prod.key) + '">' +
              (isSaved ? "Guardado en Mi Radar" : "Guardar en Mi Radar") +
            "</button>" +
            '<button type="button" id="qvShareItemBtn" class="btn btn-ghost btn-sm" data-key="' + esc(prod.key) + '">Copiar ficha WhatsApp</button>' +
          "</div>" +
          '<h3 style="margin:0.4rem 0 0 0;font-size:0.96rem;">Comparativa de Ofertas Verificadas (' + prod._offers.length + ")</h3>" +
          '<div class="table-wrap"><table class="tbl">' +
            "<thead><tr><th>Comercio</th><th class=\"num\">Precio</th><th>Envío</th><th class=\"num\">Total</th><th>Tienda</th></tr></thead>" +
            "<tbody>" + offersRows + "</tbody>" +
          "</table></div>" +
        "</div>" +
      "</div>";

    wireImageFallbacks(bodyBox);

    bodyBox.querySelectorAll(".qv-thumb-btn").forEach(function (tBtn) {
      tBtn.addEventListener("click", function () {
        const hdSrc = tBtn.getAttribute("data-hd");
        const stage = document.getElementById("qvStageImg");
        if (stage && hdSrc) stage.src = hdSrc;
        bodyBox.querySelectorAll(".qv-thumb-btn").forEach(function (b) { b.classList.toggle("active", b === tBtn); });
      });
    });

    const saveBtn = document.getElementById("qvSaveRadarBtn");
    if (saveBtn) {
      saveBtn.addEventListener("click", function () {
        toggleSavedRadar(pkey);
      });
    }

    const shareItemBtn = document.getElementById("qvShareItemBtn");
    if (shareItemBtn) {
      shareItemBtn.addEventListener("click", async function () {
        const txt =
          "*" + prod.name + "*\n" +
          "Precio: " + fmtMoney(prod.current_price, prod.currency) +
          (prod._effDisc > 0 ? " (-" + prod._effDisc.toFixed(0) + "% OFF)" : "") + "\n" +
          "Tienda: " + prod.store_name + " (" + prod._shipNote + ")\n" +
          "Total est.: " + fmtMoney(prod._totalPrice, prod.currency) + "\n" +
          prod.product_url;
        try {
          await navigator.clipboard.writeText(txt);
          showToast("Ficha lista para pegar en WhatsApp o Telegram.");
        } catch (_e) {
          showToast("No se pudo copiar automáticamente.");
        }
      });
    }

    const backdrop = document.getElementById("quickViewBackdrop");
    backdrop.hidden = false;
    document.getElementById("closeQuickViewBtn").focus();
  }

  function closeQuickViewModal() {
    const backdrop = document.getElementById("quickViewBackdrop");
    if (!backdrop.hidden) {
      backdrop.hidden = true;
      activeQuickViewKey = "";
      if (lastTriggerElement && typeof lastTriggerElement.focus === "function") {
        lastTriggerElement.focus();
      }
    }
  }

  function renderRadarView() {
    const grid = document.getElementById("radarGrid");
    const sumBox = document.getElementById("radarBudgetSummary");
    const keys = Object.keys(savedRadarMap);
    const items = keys.map(function (k) { return PRODUCT_BY_KEY[k]; }).filter(Boolean);

    if (!items.length) {
      sumBox.innerHTML =
        '<div class="cmp-stat"><span>Artículos en Radar</span><strong>0 guardados</strong></div>' +
        '<div class="cmp-stat"><span>Subtotal productos</span><strong>$0.00 MXN</strong></div>' +
        '<div class="cmp-stat"><span>Total est. con envío</span><strong>$0.00 MXN</strong></div>' +
        '<div class="cmp-stat"><span>Ahorro acumulado</span><strong>$0.00 MXN</strong></div>';
      grid.innerHTML =
        '<div class="card"><p class="muted">Aún no has guardado productos en <strong>Mi Radar</strong>. Pulsa <strong>"+ Radar"</strong> en cualquier oferta del catálogo o de Reyes Magos para armar tu presupuesto y detectar si bajan de precio en las siguientes corridas de 30 minutos.</p></div>';
      return;
    }

    let sumPrice = 0;
    let sumTotal = 0;
    let sumSavings = 0;
    let dropsDetected = 0;

    items.forEach(function (p) {
      sumPrice += Number(p.current_price);
      sumTotal += Number(p._totalPrice);
      sumSavings += Number(p._savings);
      const rec = savedRadarMap[p.key];
      if (rec && Number(p.current_price) < Number(rec.savedPrice)) {
        dropsDetected += 1;
      }
    });

    sumBox.innerHTML =
      '<div class="cmp-stat"><span>Artículos vigilados</span><strong>' + items.length + (dropsDetected ? " (" + dropsDetected + " bajaron)" : " activos") + "</strong></div>" +
      '<div class="cmp-stat"><span>Subtotal productos</span><strong>' + fmtMoney(sumPrice, "MXN") + "</strong></div>" +
      '<div class="cmp-stat"><span>Total final c/ envío</span><strong>' + fmtMoney(sumTotal, "MXN") + "</strong></div>" +
      '<div class="cmp-stat"><span>Ahorro acumulado</span><strong class="savings-line">' + fmtMoney(sumSavings, "MXN") + "</strong></div>";

    grid.innerHTML = items.map(function (p) { return buildCardHtml(p, Boolean(p._reyes)); }).join("");
    wireImageFallbacks(grid);
  }

  async function exportRadarForWhatsApp() {
    const items = Object.keys(savedRadarMap).map(function (k) { return PRODUCT_BY_KEY[k]; }).filter(Boolean);
    if (!items.length) {
      showToast("Agrega al menos 1 producto a Mi Radar primero.");
      return;
    }
    let totalFinal = 0;
    let totalSavings = 0;
    const lines = ["*OSIRIS Shopping Intelligence México — Mi Lista & Presupuesto*"];
    items.forEach(function (p, i) {
      totalFinal += Number(p._totalPrice);
      totalSavings += Number(p._savings);
      lines.push(
        (i + 1) + ". *" + p.name + "* — " + fmtMoney(p.current_price, p.currency) +
        " en " + p.store_name + " (Total c/ envío: " + fmtMoney(p._totalPrice, p.currency) + ")\n" +
        p.product_url
      );
    });
    lines.push("Total estimado con envío: *" + fmtMoney(totalFinal, "MXN") + "* (Ahorro: " + fmtMoney(totalSavings, "MXN") + ")");
    try {
      await navigator.clipboard.writeText(lines.join("\n\n"));
      showToast("Resumen de presupuesto copiado para WhatsApp / Telegram.");
    } catch (_e) {
      showToast("No se pudo acceder al portapapeles.");
    }
  }

  function applyMainCatalogFilters(resetPage, skipUrlSync) {
    if (resetPage) cardsShownCount = CARDS_PAGE_SIZE;
    const qRaw = document.getElementById("searchDeals").value.trim();
    const qTokens = normText(qRaw).split(/\s+/).filter(Boolean);
    const cat = document.getElementById("categoryFilter").value;
    const budget = document.getElementById("budgetFilter").value;
    const badge = document.getElementById("badgeFilter").value;
    const st = document.getElementById("storeFilter").value;
    const prio = document.getElementById("prioFilter").value;
    const sortBy = document.getElementById("sortDeals").value;

    document.getElementById("resetFiltersBtn").hidden = !Boolean(qRaw || cat || budget || badge || st || prio || activeNeed);

    const matched = INDEXED_PRODUCTS.filter(function (p) {
      if (!matchesNeed(p, activeNeed)) return false;
      if (cat && p._cat !== cat) return false;
      if (!matchesBudgetBracket(p.current_price, budget)) return false;
      if (st && !p._offers.some(function (o) { return o.store_slug === st; })) return false;
      if (prio && p._priority !== prio) return false;
      if (badge) {
        if (badge === "MULTISTORE") {
          if (p._offers.length < 2) return false;
        } else if (badge === "FREE_SHIP") {
          if (p.shipping_cost !== 0) return false;
        } else if (p._badges.indexOf(badge) === -1) {
          return false;
        }
      }
      for (let i = 0; i < qTokens.length; i++) {
        if (p._searchBlob.indexOf(qTokens[i]) === -1) return false;
      }
      return true;
    });

    sortProductList(matched, sortBy);
    FILTERED_CARDS = matched;
    renderMainCardsSlice();
    if (!skipUrlSync && activeTabId === "viewDeals") syncUrlParams();
  }

  function renderMainCardsSlice() {
    const box = document.getElementById("dealsGrid");
    const sumEl = document.getElementById("resultsSummary");
    const moreWrap = document.getElementById("loadMoreWrap");
    const moreBtn = document.getElementById("loadMoreDealsBtn");
    const moreHint = document.getElementById("loadMoreHint");

    if (!FILTERED_CARDS.length) {
      sumEl.textContent = "0 productos coinciden con los filtros actuales.";
      box.innerHTML = '<div class="card"><p class="muted">Prueba ampliar el rango de presupuesto o pulsar "Limpiar filtros".</p></div>';
      moreWrap.hidden = true;
      return;
    }

    const slice = FILTERED_CARDS.slice(0, cardsShownCount);
    sumEl.textContent = "Mostrando " + slice.length + " de " + FILTERED_CARDS.length.toLocaleString("es-MX") + " productos reales verificados";
    box.innerHTML = slice.map(function (p) { return buildCardHtml(p, false); }).join("");
    wireImageFallbacks(box);

    const rem = FILTERED_CARDS.length - slice.length;
    if (rem > 0) {
      moreWrap.hidden = false;
      moreBtn.textContent = "Mostrar " + Math.min(CARDS_PAGE_SIZE, rem) + " productos más";
      moreHint.textContent = "Quedan " + rem.toLocaleString("es-MX") + " artículos (DOM ligero optimizado para móvil)";
    } else {
      moreWrap.hidden = true;
    }
  }

  function applyReyesFilters(resetPage, skipUrlSync) {
    if (resetPage) reyesShownCount = CARDS_PAGE_SIZE;
    const qRaw = document.getElementById("searchReyes").value.trim();
    const qTokens = normText(qRaw).split(/\s+/).filter(Boolean);
    const rCat = document.getElementById("reyesCatFilter").value;
    const rBud = document.getElementById("reyesBudgetFilter").value;
    const rSt = document.getElementById("reyesStoreFilter").value;
    const sortBy = document.getElementById("sortReyes").value;

    document.getElementById("resetReyesBtn").hidden = !Boolean(qRaw || rCat || rBud || rSt || activeReyesAge);

    const matched = INDEXED_PRODUCTS.filter(function (p) {
      if (!p._reyes) return false;
      if (activeReyesAge && p._reyes.age !== activeReyesAge) return false;
      if (rCat && p._reyes.cat !== rCat) return false;
      if (!matchesBudgetBracket(p.current_price, rBud)) return false;
      if (rSt && !p._offers.some(function (o) { return o.store_slug === rSt; })) return false;
      for (let i = 0; i < qTokens.length; i++) {
        if (p._searchBlob.indexOf(qTokens[i]) === -1) return false;
      }
      return true;
    });

    sortProductList(matched, sortBy);
    FILTERED_REYES = matched;
    renderReyesSlice();
    if (!skipUrlSync && activeTabId === "viewReyes") syncUrlParams();
  }

  function renderReyesSlice() {
    const box = document.getElementById("reyesGrid");
    const sumEl = document.getElementById("reyesSummary");
    const moreWrap = document.getElementById("loadMoreReyesWrap");
    const moreBtn = document.getElementById("loadMoreReyesBtn");

    if (!FILTERED_REYES.length) {
      sumEl.textContent = "0 regalos coinciden con esa combinación de edad y presupuesto.";
      box.innerHTML = '<div class="card"><p class="muted">Prueba elegir "Todas las edades" o ampliar el rango de presupuesto.</p></div>';
      moreWrap.hidden = true;
      return;
    }

    const slice = FILTERED_REYES.slice(0, reyesShownCount);
    sumEl.textContent = "Mostrando " + slice.length + " de " + FILTERED_REYES.length.toLocaleString("es-MX") + " regalos y juguetes reales verificados";
    box.innerHTML = slice.map(function (p) { return buildCardHtml(p, true); }).join("");
    wireImageFallbacks(box);

    const rem = FILTERED_REYES.length - slice.length;
    if (rem > 0) {
      moreWrap.hidden = false;
      moreBtn.textContent = "Mostrar " + Math.min(CARDS_PAGE_SIZE, rem) + " regalos más";
    } else {
      moreWrap.hidden = true;
    }
  }

  function buildExternalMarketplaceLinks(p) {
    const queryStr = [p._brand, p._model || "", p.name.split(" ").slice(0, 5).join(" ")].join(" ").trim();
    const enc = encodeURIComponent(queryStr);
    const portals = [
      { name: "Amazon México", url: HTTPS_PROTO + "www.amazon.com.mx/s?k=" + enc },
      { name: "Mercado Libre", url: HTTPS_PROTO + "listado.mercadolibre.com.mx/" + encodeURIComponent(queryStr.replace(/\s+/g, "-")) },
      { name: "Walmart México", url: HTTPS_PROTO + "www.walmart.com.mx/productos?Ntt=" + enc },
      { name: "Coppel", url: HTTPS_PROTO + "www.coppel.com/SearchDisplay?searchTerm=" + enc },
      { name: "Liverpool", url: HTTPS_PROTO + "www.liverpool.com.mx/tienda?s=" + enc }
    ];
    if (p._reyes) {
      portals.push({ name: "Juguetron", url: HTTPS_PROTO + "www.juguetron.mx/" + enc + "?_q=" + enc + "&map=ft" });
      portals.push({ name: "Juguetibici", url: HTTPS_PROTO + "juguetibici.com/search?q=" + enc });
    }
    return portals.map(function (pt) {
      return '<a href="' + safeUrl(pt.url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm">Consultar en ' + esc(pt.name) + "</a>";
    }).join("");
  }

  function renderFocusedMultistoreComparison(pkey) {
    const box = document.getElementById("activeProductComparisonBox");
    const prod = PRODUCT_BY_KEY[pkey]
      || INDEXED_PRODUCTS.find(function (x) { return x._offers.length >= 2; })
      || INDEXED_PRODUCTS[0];

    if (!prod) {
      box.innerHTML = '<p class="muted">No hay producto seleccionado para comparar.</p>';
      return;
    }
    focusedComparisonKey = prod.key;
    const c = prod._cmp;
    const offers = prod._offers;
    const bestBadge = c.verified_best_price
      ? '<span class="rec-badge rec-badge-value">Mejor precio verificado entre ' + offers.length + " comercios</span>"
      : '<span class="pill">1 comercio conectado · Alternativas similares abajo</span>';

    const offersRows = offers.map(function (o) {
      const isLowest = offers.length >= 2 && Number(o.price) === Number(c.lowest_price);
      const isBestTotal = offers.length >= 2 && Number(o.total_price) === Number(c.best_final_price);
      const tag = isBestTotal
        ? ' <span class="pill pill-ok">Mejor total c/ envío</span>'
        : (isLowest ? ' <span class="pill pill-ok">Precio más bajo</span>' : "");
      const chkDate = o.checked_at ? new Date(o.checked_at).toLocaleString("es-MX") : "Reciente";
      return (
        "<tr>" +
          "<td><strong>" + esc(o.store_name) + "</strong>" + tag + "</td>" +
          "<td>" + esc(o.seller || o.store_name) + "</td>" +
          '<td class="num"><strong>' + fmtMoney(o.price, prod.currency) + "</strong></td>" +
          "<td>" + esc(o.shipping_note || "Según CP") + "</td>" +
          '<td class="num"><strong>' + fmtMoney(o.total_price, prod.currency) + "</strong></td>" +
          '<td><span class="pill pill-ok">' + esc(o.availability) + "</span></td>" +
          '<td class="muted">' + esc(chkDate) + "</td>" +
          '<td><a href="' + safeUrl(o.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Ir a oferta</a></td>' +
        "</tr>"
      );
    }).join("");

    let simHtml = "";
    if (prod._simAlts && prod._simAlts.length) {
      const simRows = prod._simAlts.map(function (sa) {
        const diff = Number(sa.price) - Number(prod.current_price);
        const diffTxt = diff < 0
          ? '<span class="savings-line">Ahorras ' + fmtMoney(Math.abs(diff), prod.currency) + "</span>"
          : '<span class="muted">+' + fmtMoney(diff, prod.currency) + "</span>";
        return (
          "<tr>" +
            "<td><strong>" + esc(sa.name) + "</strong><br><span class=\"muted\">Marca: " + esc(sa.brand || "-") + (sa.model ? " · Modelo: " + esc(sa.model) : "") + "</span></td>" +
            "<td>" + esc(sa.store_name) + "</td>" +
            '<td class="num"><strong>' + fmtMoney(sa.price, prod.currency) + "</strong><br>" + diffTxt + "</td>" +
            '<td class="num">' + fmtMoney(sa.total_price, prod.currency) + "</td>" +
            '<td><a href="' + safeUrl(sa.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Ver alternativa</a></td>' +
          "</tr>"
        );
      }).join("");

      simHtml =
        '<h4 class="mt">Alternativas Similares Verificadas en Otros Comercios (Distinto Modelo / Marca)</h4>' +
        '<p class="muted">Clasificadas por separado para no confundir modelos similares con el mismo SKU/EAN exacto:</p>' +
        '<div class="table-wrap"><table class="tbl">' +
          "<thead><tr><th>Producto Alternativo</th><th>Comercio</th><th class=\"num\">Precio</th><th class=\"num\">Total c/ Envío</th><th>Enlace</th></tr></thead>" +
          "<tbody>" + simRows + "</tbody>" +
        "</table></div>";
    }

    const idsMeta = [
      "Marca: " + (prod._brand || "-"),
      prod._model ? "Modelo: " + prod._model : null,
      prod._sku ? "SKU: " + prod._sku : null,
      prod._ean ? "EAN/GTIN: " + prod._ean : null
    ].filter(Boolean).join(" · ");

    box.innerHTML =
      '<div class="brand-row">' +
        '<img class="cmp-thumb" src="' + safeImg(prod.image_url) + '" alt="' + esc(prod.name) + '" width="78" height="78">' +
        "<div>" +
          bestBadge +
          '<h3 style="margin:0.25rem 0;">' + esc(prod.name) + "</h3>" +
          '<p class="muted" style="margin:0;">' + esc(idsMeta) + "</p>" +
        "</div>" +
      "</div>" +
      '<div class="cmp-summary-grid">' +
        '<div class="cmp-stat"><span>Precio más bajo</span><strong>' + fmtMoney(c.lowest_price, prod.currency) + "</strong></div>" +
        '<div class="cmp-stat"><span>Precio más alto</span><strong>' + fmtMoney(c.highest_price, prod.currency) + "</strong></div>" +
        '<div class="cmp-stat"><span>Diferencia absoluta</span><strong>' + fmtMoney(c.abs_diff, prod.currency) + "</strong></div>" +
        '<div class="cmp-stat"><span>Diferencia porcentual</span><strong>' + c.pct_diff.toFixed(1) + "%</strong></div>" +
        '<div class="cmp-stat"><span>Mejor oferta</span><strong>' + esc(c.best_offer_store) + "</strong></div>" +
        '<div class="cmp-stat"><span>Mejor final c/ envío</span><strong>' + fmtMoney(c.best_final_price, prod.currency) + " (" + esc(c.best_final_store) + ")</strong></div>" +
      "</div>" +
      "<h4>Ofertas Verificadas de este Mismo Producto (" + offers.length + ")</h4>" +
      '<div class="table-wrap"><table class="tbl">' +
        "<thead><tr><th>Tienda</th><th>Vendedor</th><th class=\"num\">Precio</th><th>Envío</th><th class=\"num\">Precio Total</th><th>Disponibilidad</th><th>Fecha Consulta</th><th>Enlace</th></tr></thead>" +
        "<tbody>" + offersRows + "</tbody>" +
      "</table></div>" +
      simHtml +
      '<div class="mt">' +
        '<span class="field-label">Consulta directa externa de este modelo en grandes cadenas (sin simular precios no conectados):</span>' +
        '<div class="ext-links-row">' + buildExternalMarketplaceLinks(prod) + "</div>" +
      "</div>";

    wireImageFallbacks(box);
  }

  function renderComparatorTabGrid() {
    const grid = document.getElementById("multistoreQuickGrid");
    const intro = document.getElementById("multistoreListIntro");
    const multiItems = INDEXED_PRODUCTS.filter(function (p) {
      return p._offers.length >= 2 || compareKeys.indexOf(p.key) !== -1;
    }).slice(0, 24);

    if (multiItems.length) {
      intro.textContent = "Productos con comparación multitienda exacta por GTIN/EAN/Modelo o agregados a tu lista (" + multiItems.length + " mostrados):";
      grid.innerHTML = multiItems.map(function (p) { return buildCardHtml(p, false); }).join("");
      wireImageFallbacks(grid);
    } else {
      const topAlts = INDEXED_PRODUCTS.filter(function (p) { return p._simAlts.length > 0; }).slice(0, 12);
      intro.textContent = "Selecciona cualquier producto para comparar sus ofertas y alternativas equivalentes entre comercios:";
      grid.innerHTML = topAlts.map(function (p) { return buildCardHtml(p, false); }).join("");
      wireImageFallbacks(grid);
    }
  }

  function applyTableFilter(resetRows) {
    if (resetRows) tableShownCount = TABLE_PAGE_SIZE;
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
      tbody.innerHTML = '<tr><td colspan="5" class="muted">Sin resultados.</td></tr>';
      moreWrap.hidden = true;
      return;
    }

    const slice = FILTERED_TABLE.slice(0, tableShownCount);
    sumEl.textContent = "Mostrando " + slice.length + " de " + FILTERED_TABLE.length.toLocaleString("es-MX") + " registros normalizados.";

    tbody.innerHTML = slice.map(function (p) {
      const idMeta = [p._brand, p._model ? "Mod: " + p._model : null, p._ean ? "EAN: " + p._ean : null].filter(Boolean).join(" · ");
      return (
        "<tr>" +
          "<td>" +
            '<a href="' + safeUrl(p.product_url) + '" target="_blank" rel="noopener noreferrer"><strong>' + esc(p.name) + "</strong></a><br>" +
            '<span class="muted">' + esc(p._cat) + " · " + esc(idMeta) + "</span>" +
          "</td>" +
          '<td class="num"><strong>' + fmtMoney(p.current_price, p.currency) + '</strong><br><span class="muted">Total: ' + fmtMoney(p._totalPrice, p.currency) + "</span></td>" +
          '<td class="num"><strong class="savings-line">' + (p._effDisc > 0 ? "-" + p._effDisc.toFixed(1) + "%" : "-") + "</strong></td>" +
          "<td><strong>" + esc(p.store_name) + "</strong>" + (p._offers.length >= 2 ? '<br><span class="pill pill-ok">' + p._offers.length + " tiendas</span>" : "") + "</td>" +
          "<td>" +
            '<button type="button" class="btn btn-secondary btn-sm js-row-chart" data-key="' + esc(p.key) + '">Historial</button> ' +
            '<button type="button" class="btn btn-ghost btn-sm js-open-quickview" data-key="' + esc(p.key) + '">Ficha HD</button>' +
          "</td>" +
        "</tr>"
      );
    }).join("");

    moreWrap.hidden = FILTERED_TABLE.length <= slice.length;
  }

  function drawProductChart(pkey) {
    const prod = PRODUCT_BY_KEY[pkey];
    if (!prod) return;

    document.getElementById("chartHeading").textContent = prod.name;
    const hist = prod.history || [];
    document.getElementById("chartMeta").textContent =
      prod.store_name + " · " + hist.length + " lectura(s) periódicas verificadas en " + prod.currency;

    document.getElementById("svgChartBox").innerHTML = buildSvgPriceCurveHtml(prod, 440, 205);

    document.getElementById("chartProductDetail").innerHTML =
      "<p><strong>Precio actual:</strong> " + fmtMoney(prod.current_price, prod.currency) +
      " · <strong>Total c/ envío:</strong> " + fmtMoney(prod._totalPrice, prod.currency) + "</p>" +
      '<p class="muted">' + esc(prod.description || "") + "</p>" +
      '<a href="' + safeUrl(prod.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Abrir en ' + esc(prod.store_name) + "</a>";
  }

  function toggleCompareKey(pkey) {
    const idx = compareKeys.indexOf(pkey);
    if (idx !== -1) {
      compareKeys.splice(idx, 1);
    } else {
      if (compareKeys.length >= MAX_COMPARE) compareKeys.shift();
      compareKeys.push(pkey);
    }
    const wrap = document.getElementById("compareDockWrap");
    wrap.hidden = compareKeys.length === 0;
    document.getElementById("compareCountText").textContent = compareKeys.length + " de " + MAX_COMPARE + " productos en lista de comparación";
    renderMainCardsSlice();
    if (!document.getElementById("viewReyes").hidden) renderReyesSlice();
    if (!document.getElementById("viewRadar").hidden) renderRadarView();
    renderComparatorTabGrid();
  }

  function openSideBySideModal() {
    const items = compareKeys.map(function (k) { return PRODUCT_BY_KEY[k]; }).filter(Boolean);
    if (!items.length) return;

    const bestFinal = items.slice().sort(function (a, b) { return a._totalPrice - b._totalPrice; })[0];
    document.getElementById("compareVerdict").textContent =
      "Mejor precio final estimado (incluyendo envío): " + bestFinal.name + " en " + bestFinal.store_name + " (" + fmtMoney(bestFinal._totalPrice, bestFinal.currency) + ").";

    const headers = items.map(function (it) {
      return "<th><img class=\"cmp-thumb\" src=\"" + safeImg(it.image_url) + "\" alt=\"" + esc(it.name) + "\" width=\"78\" height=\"78\"><br><strong>" + esc(it.name) + "</strong></th>";
    }).join("");

    function row(lbl, fn) {
      return "<tr><th>" + esc(lbl) + "</th>" + items.map(function (it) { return "<td>" + fn(it) + "</td>"; }).join("") + "</tr>";
    }

    const box = document.getElementById("compareTableBox");
    box.innerHTML =
      '<table class="tbl"><thead><tr><th>Atributo</th>' + headers + "</tr></thead><tbody>" +
        row("Precio producto", function (it) { return "<strong>" + fmtMoney(it.current_price, it.currency) + "</strong>"; }) +
        row("Política de envío", function (it) { return esc(it._shipNote); }) +
        row("Precio total final", function (it) {
          return "<strong>" + fmtMoney(it._totalPrice, it.currency) + "</strong>" +
            (it.key === bestFinal.key ? ' <span class="pill pill-ok">Mejor precio final</span>' : "");
        }) +
        row("Ahorro / Descuento", function (it) {
          return it._effDisc > 0 ? '<strong class="savings-line">-' + it._effDisc.toFixed(1) + "% (" + fmtMoney(it._savings, it.currency) + ")</strong>" : "Precio directo";
        }) +
        row("Marca / Modelo / EAN", function (it) {
          return esc([it._brand, it._model || null, it._ean || null].filter(Boolean).join(" · "));
        }) +
        row("Comercio(s)", function (it) {
          return "<strong>" + esc(it.store_name) + "</strong>" + (it._offers.length >= 2 ? " (+" + (it._offers.length - 1) + " tienda)" : "");
        }) +
        row("Disponibilidad", function (it) { return esc(it.availability); }) +
        row("Enlace", function (it) {
          return '<a href="' + safeUrl(it.product_url) + '" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Ir a tienda</a>';
        }) +
      "</tbody></table>";
    wireImageFallbacks(box);
    document.getElementById("compareModalBackdrop").hidden = false;
  }

  function renderConnectorsAndMatrix(stores, runs, matrix) {
    const rankStatus = { HEALTHY: 1, AUTH_REQUIRED: 2, DEGRADED: 3, FAILING: 4, DISABLED: 5 };
    const sorted = stores.slice().sort(function (a, b) {
      const ra = rankStatus[a.health_status] || 9;
      const rb = rankStatus[b.health_status] || 9;
      if (ra !== rb) return ra - rb;
      return String(a.name).localeCompare(String(b.name));
    });

    document.getElementById("storesBody").innerHTML = sorted.map(function (s) {
      const st = s.health_status || "UNVERIFIED";
      const cls = st === "HEALTHY" ? "pill-ok" : (st === "AUTH_REQUIRED" ? "pill-warn" : "pill-err");
      const lat = s.last_latency_ms != null ? s.last_latency_ms + " ms" : "-";
      const detail = st === "HEALTHY" && s.last_success_at
        ? "HTTP " + (s.last_status_code || 200) + " · " + new Date(s.last_success_at).toLocaleString("es-MX")
        : (s.last_error || "Pendiente");
      return (
        "<tr>" +
          "<td><strong>" + esc(s.name) + '</strong><br><span class="muted">' + esc(s.tier || "Comercio") + " · " + esc(s.slug) + "</span></td>" +
          "<td><code>" + esc(s.connector_type) + "</code></td>" +
          '<td><span class="pill ' + cls + '">' + esc(st) + "</span></td>" +
          '<td class="num">' + esc(lat) + "</td>" +
          '<td class="muted">' + esc(detail) + "</td>" +
        "</tr>"
      );
    }).join("");

    const matRows = Array.isArray(matrix) ? matrix : [];
    document.getElementById("researchMatrixBody").innerHTML = matRows.map(function (m) {
      const secs = Array.isArray(m.required_secrets) && m.required_secrets.length
        ? m.required_secrets.map(function (x) { return "<code>" + esc(x) + "</code>"; }).join(" ")
        : '<span class="pill pill-ok">Público / Sin llave privada</span>';
      return (
        "<tr>" +
          "<td><strong>" + esc(m.name) + "</strong></td>" +
          "<td>" + esc(m.tier) + "</td>" +
          "<td>" + esc(m.mechanism) + "</td>" +
          "<td>" + secs + "</td>" +
          '<td class="muted">' + esc(m.notes) + "</td>" +
        "</tr>"
      );
    }).join("");

    document.getElementById("runsBody").innerHTML = (runs || []).slice(0, 50).map(function (r) {
      const st = String(r.status || "");
      const cls = (st.indexOf("SUCCESS") === 0 || st.indexOf("NOT_MODIFIED") === 0)
        ? "pill-ok"
        : (st === "AUTH_REQUIRED" ? "pill-warn" : "pill-err");
      return (
        "<tr>" +
          "<td>" + esc(new Date(r.started_at).toLocaleTimeString("es-MX")) + "</td>" +
          "<td>" + esc(r.store_name) + "</td>" +
          '<td><span class="pill ' + cls + '">' + esc(st) + "</span></td>" +
          '<td class="num">' + esc(r.http_status || "-") + " / " + (r.duration_ms || 0) + "ms</td>" +
          '<td class="num">' + (r.products_checked || 0) + " / " + (r.deals_detected || 0) + "</td>" +
        "</tr>"
      );
    }).join("");
  }

  function renderAll() {
    if (!APP_STATE) return;
    const stores = Object.values(APP_STATE.stores || {});
    const runs = APP_STATE.runs || [];
    const summary = APP_STATE.catalog_summary || {};
    const matrix = APP_STATE.commercial_research_matrix || [];

    INDEXED_PRODUCTS = prepareProductIndex(APP_STATE.products || {}, APP_STATE.deals || []);
    updateRadarCounters();

    const verTxt = APP_STATE.engine_version ? "Motor v" + APP_STATE.engine_version : "Motor v3.0";
    document.getElementById("engineVersionPill").textContent = verTxt;
    document.getElementById("lastSyncText").textContent = APP_STATE.generated_at
      ? "Corte verificado: " + new Date(APP_STATE.generated_at).toLocaleString("es-MX")
      : "Catálogo comercial cargado";

    const inStock = INDEXED_PRODUCTS.filter(function (p) { return p.availability !== "out_of_stock"; }).length;
    const healthyStores = stores.filter(function (s) { return s.health_status === "HEALTHY"; });
    const authPending = stores.filter(function (s) { return s.health_status === "AUTH_REQUIRED"; });
    const multiCount = INDEXED_PRODUCTS.filter(function (p) { return p._offers.length >= 2; }).length;
    const reyesCount = INDEXED_PRODUCTS.filter(function (p) { return Boolean(p._reyes); }).length;

    const avgDisc = summary.avg_discount_pct != null
      ? Number(summary.avg_discount_pct)
      : (INDEXED_PRODUCTS.length
          ? INDEXED_PRODUCTS.reduce(function (a, p) { return a + p._effDisc; }, 0) / INDEXED_PRODUCTS.length
          : 0);

    document.getElementById("kpiProducts").textContent = INDEXED_PRODUCTS.length.toLocaleString("es-MX");
    document.getElementById("kpiInStock").textContent = inStock.toLocaleString("es-MX") + " disponibles en MXN";
    document.getElementById("kpiDeals").textContent = "-" + avgDisc.toFixed(1) + "% prom.";
    document.getElementById("kpiHighCrit").textContent =
      multiCount > 0
        ? multiCount + " modelos comparados en 2+ tiendas"
        : "Hasta -" + Number(summary.max_discount_pct || 75).toFixed(0) + "% OFF verificado";
    document.getElementById("kpiHealthy").textContent = healthyStores.length + " activos";
    document.getElementById("kpiStoresMeta").textContent =
      "HTTP 200/206 OK" + (authPending.length ? " · " + authPending.length + " API p/ llaves" : "");
    document.getElementById("kpiReyesCount").textContent = reyesCount.toLocaleString("es-MX") + " regalos";
    document.getElementById("kpiTelegram").textContent =
      APP_STATE.telegram_configured ? "Telegram activo · 14 categorías" : "14 categorías · PWA + Radar";

    populateSelectOptions(INDEXED_PRODUCTS, stores);
    applyPostLoadUrlSelects();
    applyMainCatalogFilters(true, true);
    applyReyesFilters(true, true);
    applyTableFilter(true);
    renderFocusedMultistoreComparison("");
    renderComparatorTabGrid();
    renderRadarView();
    renderConnectorsAndMatrix(stores, runs, matrix);

    if (INDEXED_PRODUCTS.length) {
      drawProductChart(INDEXED_PRODUCTS[0].key);
    }
  }

  function handleCardDelegatedClick(ev) {
    const qvBtn = ev.target.closest(".js-open-quickview");
    if (qvBtn) {
      openQuickViewModal(qvBtn.getAttribute("data-key"), qvBtn);
      return;
    }
    const radBtn = ev.target.closest(".js-toggle-radar");
    if (radBtn) {
      toggleSavedRadar(radBtn.getAttribute("data-key"));
      return;
    }
    const focusBtn = ev.target.closest(".js-focus-multistore");
    if (focusBtn) {
      const key = focusBtn.getAttribute("data-key");
      renderFocusedMultistoreComparison(key);
      switchTab("viewComparator", false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const cmpBtn = ev.target.closest(".js-toggle-compare");
    if (cmpBtn) {
      toggleCompareKey(cmpBtn.getAttribute("data-key"));
      return;
    }
    const rowChart = ev.target.closest(".js-row-chart");
    if (rowChart) {
      switchTab("viewCatalog", false);
      drawProductChart(rowChart.getAttribute("data-key"));
    }
  }

  function bindEvents() {
    document.getElementById("shareViewBtn").addEventListener("click", shareCurrentView);
    document.getElementById("exportRadarBtn").addEventListener("click", exportRadarForWhatsApp);
    document.getElementById("clearRadarBtn").addEventListener("click", function () {
      savedRadarMap = {};
      persistSavedRadar();
      renderRadarView();
      renderMainCardsSlice();
      renderReyesSlice();
      showToast("Mi Radar vaciado.");
    });

    document.getElementById("needsBar").addEventListener("click", function (ev) {
      const chip = ev.target.closest(".need-chip");
      if (!chip) return;
      activeNeed = chip.getAttribute("data-need") || "";
      document.querySelectorAll("#needsBar .need-chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      applyMainCatalogFilters(true, false);
    });

    ["categoryFilter", "budgetFilter", "badgeFilter", "storeFilter", "prioFilter", "sortDeals"].forEach(function (id) {
      document.getElementById(id).addEventListener("change", function () { applyMainCatalogFilters(true, false); });
    });

    document.getElementById("searchDeals").addEventListener("input", function () {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(function () { applyMainCatalogFilters(true, false); }, 120);
    });

    document.getElementById("resetFiltersBtn").addEventListener("click", function () {
      activeNeed = "";
      document.querySelectorAll("#needsBar .need-chip").forEach(function (c) {
        c.classList.toggle("active", c.getAttribute("data-need") === "");
      });
      ["searchDeals", "categoryFilter", "budgetFilter", "badgeFilter", "storeFilter", "prioFilter"].forEach(function (id) {
        document.getElementById(id).value = "";
      });
      document.getElementById("sortDeals").value = "multistore_first";
      applyMainCatalogFilters(true, false);
    });

    document.getElementById("loadMoreDealsBtn").addEventListener("click", function () {
      cardsShownCount += CARDS_PAGE_SIZE;
      renderMainCardsSlice();
    });

    document.getElementById("reyesAgeBar").addEventListener("click", function (ev) {
      const chip = ev.target.closest(".reyes-chip");
      if (!chip) return;
      activeReyesAge = chip.getAttribute("data-age") || "";
      document.querySelectorAll("#reyesAgeBar .reyes-chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      applyReyesFilters(true, false);
    });

    ["reyesCatFilter", "reyesBudgetFilter", "reyesStoreFilter", "sortReyes"].forEach(function (id) {
      document.getElementById(id).addEventListener("change", function () { applyReyesFilters(true, false); });
    });

    document.getElementById("searchReyes").addEventListener("input", function () {
      clearTimeout(reyesDebounceTimer);
      reyesDebounceTimer = setTimeout(function () { applyReyesFilters(true, false); }, 120);
    });

    document.getElementById("resetReyesBtn").addEventListener("click", function () {
      activeReyesAge = "";
      document.querySelectorAll("#reyesAgeBar .reyes-chip").forEach(function (c) {
        c.classList.toggle("active", c.getAttribute("data-age") === "");
      });
      ["searchReyes", "reyesCatFilter", "reyesBudgetFilter", "reyesStoreFilter"].forEach(function (id) {
        document.getElementById(id).value = "";
      });
      document.getElementById("sortReyes").value = "multistore_first";
      applyReyesFilters(true, false);
    });

    document.getElementById("loadMoreReyesBtn").addEventListener("click", function () {
      reyesShownCount += CARDS_PAGE_SIZE;
      renderReyesSlice();
    });

    ["dealsGrid", "reyesGrid", "multistoreQuickGrid", "radarGrid", "catalogBody"].forEach(function (cid) {
      document.getElementById(cid).addEventListener("click", handleCardDelegatedClick);
    });

    document.getElementById("searchCatalog").addEventListener("input", function () { applyTableFilter(true); });
    document.getElementById("tableCategoryFilter").addEventListener("change", function () { applyTableFilter(true); });
    document.getElementById("loadMoreTableBtn").addEventListener("click", function () {
      tableShownCount += TABLE_PAGE_SIZE;
      renderTableSlice();
    });

    document.getElementById("openCompareBtn").addEventListener("click", openSideBySideModal);
    document.getElementById("clearCompareBtn").addEventListener("click", function () {
      compareKeys = [];
      document.getElementById("compareDockWrap").hidden = true;
      renderMainCardsSlice();
      renderReyesSlice();
      renderRadarView();
      renderComparatorTabGrid();
    });
    document.getElementById("closeCompareBtn").addEventListener("click", function () {
      document.getElementById("compareModalBackdrop").hidden = true;
    });
    document.getElementById("compareModalBackdrop").addEventListener("click", function (ev) {
      if (ev.target.id === "compareModalBackdrop") {
        document.getElementById("compareModalBackdrop").hidden = true;
      }
    });

    document.getElementById("closeQuickViewBtn").addEventListener("click", closeQuickViewModal);
    document.getElementById("quickViewBackdrop").addEventListener("click", function (ev) {
      if (ev.target.id === "quickViewBackdrop") {
        closeQuickViewModal();
      }
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        document.getElementById("compareModalBackdrop").hidden = true;
        closeQuickViewModal();
      }
    });
  }

  function registerPwaServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").then(function () {
        swRegistered = true;
      }).catch(function () {});
    });
  }

  async function loadCatalogState() {
    const baseUrl = resolveStateJsonUrl();
    try {
      const r1 = await fetch(baseUrl);
      if (!r1.ok) throw new Error("HTTP " + r1.status);
      return await r1.json();
    } catch (_firstErr) {
      const r2 = await fetch(baseUrl + "?retry=" + Date.now(), { cache: "reload" });
      if (!r2.ok) throw new Error("No se pudo recuperar data/state.json (HTTP " + r2.status + ")");
      return await r2.json();
    }
  }

  window.SI_DIAGNOSE = function () {
    const stores = APP_STATE ? Object.values(APP_STATE.stores || {}) : [];
    return {
      loaded: Boolean(APP_STATE),
      engineVersion: APP_STATE ? APP_STATE.engine_version : null,
      theme: document.documentElement.getAttribute("data-theme") || "dark",
      pwaServiceWorkerRegistered: swRegistered,
      resolvedDataUrl: resolveStateJsonUrl(),
      totalProducts: INDEXED_PRODUCTS.length,
      healthyConnectors: stores.filter(function (s) { return s.health_status === "HEALTHY"; }).length,
      authRequiredConnectors: stores.filter(function (s) { return s.health_status === "AUTH_REQUIRED"; }).length,
      multistoreProducts: INDEXED_PRODUCTS.filter(function (p) { return p._offers.length >= 2; }).length,
      productsWithHdGallery: INDEXED_PRODUCTS.filter(function (p) { return p._gallery.length >= 2; }).length,
      reyesMagosProducts: INDEXED_PRODUCTS.filter(function (p) { return Boolean(p._reyes); }).length,
      savedRadarCount: Object.keys(savedRadarMap).length,
      domRenderedMainCards: document.querySelectorAll("#dealsGrid .deal-card").length,
      domRenderedReyesCards: document.querySelectorAll("#reyesGrid .deal-card").length,
      focusedComparisonKey: focusedComparisonKey,
      activeQuickViewKey: activeQuickViewKey
    };
  };

  async function boot() {
    loadSavedRadar();
    wireExternalBrandAndRepoLinks();
    initTheme();
    initTabs();
    applyInitialUrlState();
    bindEvents();
    registerPwaServiceWorker();

    try {
      APP_STATE = await loadCatalogState();
      renderAll();
    } catch (err) {
      document.getElementById("lastSyncText").textContent = "Error al cargar catálogo: " + err.message;
      document.getElementById("kpiProducts").textContent = "Reintentar";
    }
  }

  boot();
})();
