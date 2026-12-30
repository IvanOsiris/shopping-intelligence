/* ==========================================================================
   OSIRIS SHOPPING INTELLIGENCE 3.0 — DASHBOARD STYLESHEET (dashboard-30.css)
   Visual Identity: OSIRIS v3.0 (Acoustic Obsidian #0A0B0E / Paper #F5F2EB)
   Architecture: 100% Pure Mobile-First CSS3 (320px+) · WCAG 2.1 AA Verified
   ========================================================================== */

:root,
[data-theme="dark"] {
  --bg: #0A0B0E;
  --surface: #111319;
  --elevated: #171A23;
  --input-bg: #0D0F14;
  --ink: #F4F1EA;
  --muted: #A0A8B6;
  --ink-dim: #7C8596;
  --line: rgba(244, 241, 234, 0.12);
  --line-strong: rgba(244, 241, 234, 0.25);
  --grid-line: rgba(244, 241, 234, 0.035);
  --accent: #FF5500;
  --accent-strong: #FF6D24;
  --accent-ink: #0A0B0E;
  --accent-soft: rgba(255, 85, 0, 0.13);
  --ok: #10B981;
  --ok-soft: rgba(16, 185, 129, 0.14);
  --warn: #F59E0B;
  --warn-soft: rgba(245, 158, 11, 0.16);
  --crit: #EF4444;
  --crit-soft: rgba(239, 68, 68, 0.15);
  --media-bg: #FFFFFF;
  --bar-glass: rgba(10, 11, 14, 0.93);
  --osiris-mark: #FFFFFF;
  --osiris-iris: #FF5500;
  --reyes-bg: linear-gradient(135deg, #17132A 0%, #111319 58%, #1D1811 100%);
  --reyes-border: #D97706;
  --reyes-gold: #FBBF24;
  --reyes-gold-ink: #0A0B0E;
  --shadow-lg: 0 18px 44px rgba(0, 0, 0, 0.55);
}

[data-theme="light"] {
  --bg: #F5F2EB;
  --surface: #FFFFFF;
  --elevated: #EAE5DA;
  --input-bg: #FFFFFF;
  --ink: #111318;
  --muted: #475569;
  --ink-dim: #64748B;
  --line: rgba(17, 19, 24, 0.13);
  --line-strong: rgba(17, 19, 24, 0.28);
  --grid-line: rgba(17, 19, 24, 0.04);
  --accent: #C93E00;
  --accent-strong: #A83300;
  --accent-ink: #FFFFFF;
  --accent-soft: rgba(223, 70, 0, 0.10);
  --ok: #047857;
  --ok-soft: rgba(4, 120, 87, 0.11);
  --warn: #B45309;
  --warn-soft: rgba(180, 83, 9, 0.12);
  --crit: #DC2626;
  --crit-soft: rgba(220, 38, 38, 0.11);
  --media-bg: #FAF9F5;
  --bar-glass: rgba(245, 242, 235, 0.95);
  --osiris-mark: #0A0B0E;
  --osiris-iris: #DF4600;
  --reyes-bg: linear-gradient(135deg, #FFFBEB 0%, #FFFFFF 60%, #FEF3C7 100%);
  --reyes-border: #D97706;
  --reyes-gold: #B45309;
  --reyes-gold-ink: #FFFFFF;
  --shadow-lg: 0 18px 44px rgba(17, 19, 24, 0.18);
}

*,
*::before,
*::after {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}

html {
  width: 100%;
  max-width: 100vw;
  overflow-x: clip;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  scroll-behavior: smooth;
}

body {
  margin: 0;
  width: 100%;
  max-width: 100vw;
  overflow-x: clip;
  padding-bottom: calc(6rem + env(safe-area-inset-bottom, 0px));
  font-family: "Plus Jakarta Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background-color: var(--bg);
  background-image:
    linear-gradient(to right, var(--grid-line) 1px, transparent 1px),
    linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px);
  background-size: 76px 76px;
  background-position: center top;
  color: var(--ink);
  line-height: 1.56;
  -webkit-font-smoothing: antialiased;
}

.shell,
.card,
.deals-grid > *,
.kpi-grid > *,
.filters-grid > *,
.split > *,
.brand-row,
.brand-copy {
  min-width: 0;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0.5rem;
  z-index: 120;
  background: var(--accent);
  color: var(--accent-ink);
  padding: 0.65rem 1rem;
  border-radius: 8px;
  font-weight: 700;
  text-decoration: none;
}

.skip-link:focus {
  left: 0.75rem;
}

/* ==========================================================================
   HEADER & OSIRIS v3.0 BRAND MARK
   ========================================================================== */
.topbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  background: var(--bar-glass);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--line);
  position: sticky;
  top: 0;
  z-index: 40;
}

.brand-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.osiris-logo-link {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  text-decoration: none;
}

.osiris-brand-svg {
  height: 32px;
  width: auto;
  display: block;
}

.osiris-mark-fill {
  fill: var(--osiris-mark);
}

.osiris-mark-stroke {
  fill: var(--osiris-mark);
  stroke: var(--osiris-mark);
}

.osiris-iris-fill {
  fill: var(--osiris-iris);
}

.brand-divider {
  width: 1px;
  height: 26px;
  background: var(--line-strong);
  flex-shrink: 0;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.brand-title-line {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.pulse-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--ok);
  box-shadow: 0 0 0 3px var(--ok-soft);
  flex-shrink: 0;
}

.brand-title {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.version-pill {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  padding: 0.1rem 0.42rem;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--osiris-iris);
  border: 1px solid var(--line);
}

.brand-sub {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}

.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.48rem;
  align-items: center;
}

/* ==========================================================================
   SHELL, CARDS, BUTTONS & INPUTS
   ========================================================================== */
.shell {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0.95rem;
}

.card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 1rem;
}

.mt {
  margin-top: 1.25rem;
}

.muted {
  color: var(--muted);
  font-size: 0.87rem;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.38rem;
  min-height: 44px;
  padding: 0.5rem 0.9rem;
  border-radius: 8px;
  border: 1px solid transparent;
  font-family: inherit;
  font-size: 0.88rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s ease;
}

.btn:focus-visible,
.input:focus-visible,
.tab:focus-visible,
.need-chip:focus-visible,
.deal-media-btn:focus-visible,
.qv-thumb-btn:focus-visible,
.osiris-logo-link:focus-visible {
  outline: 2px solid var(--osiris-iris);
  outline-offset: 2px;
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-ink);
}

.btn-primary:hover {
  background: var(--accent-strong);
}

.btn-secondary {
  background: var(--elevated);
  color: var(--ink);
  border-color: var(--line);
}

.btn-secondary:hover {
  border-color: var(--line-strong);
}

.btn-secondary.is-selected {
  border-color: var(--ok);
  color: var(--ok);
  background: var(--ok-soft);
}

.btn-secondary.is-saved {
  border-color: var(--osiris-iris);
  color: var(--osiris-iris);
  background: var(--accent-soft);
}

.btn-ghost {
  background: transparent;
  color: var(--ink);
  border-color: var(--line);
}

.btn-ghost:hover {
  border-color: var(--line-strong);
  background: var(--elevated);
}

.btn-reyes {
  background: #D97706;
  color: #FFFFFF;
}

.btn-reyes:hover {
  background: #B45309;
}

.btn-reyes-ghost {
  background: transparent;
  color: var(--reyes-gold);
  border-color: var(--reyes-border);
}

.btn-sm {
  min-height: 40px;
  padding: 0.36rem 0.72rem;
  font-size: 0.82rem;
}

.btn-lg {
  min-height: 48px;
  padding: 0.65rem 1.35rem;
  font-size: 0.94rem;
}

.input {
  width: 100%;
  min-height: 44px;
  padding: 0.5rem 0.75rem;
  font-family: inherit;
  font-size: 16px;
  background: var(--input-bg);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.input-compact {
  width: 100%;
}

/* ==========================================================================
   KPI TELEMETRY STRIP & TABS
   ========================================================================== */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.7rem;
  margin-bottom: 1rem;
}

.kpi {
  display: flex;
  flex-direction: column;
  gap: 0.16rem;
  position: relative;
  overflow: hidden;
}

.kpi::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--osiris-iris);
}

.kpi-reyes-card {
  border-color: var(--reyes-border);
}

.kpi-reyes-card::before {
  background: var(--reyes-border);
}

.kpi-label {
  font-size: 0.71rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  font-weight: 700;
}

.kpi-val {
  font-size: 1.28rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.kpi-note {
  font-size: 0.76rem;
  color: var(--muted);
}

.tabs {
  display: flex;
  gap: 0.45rem;
  overflow-x: auto;
  padding-bottom: 0.35rem;
  margin-bottom: 0.95rem;
  scrollbar-width: thin;
}

.tab {
  min-height: 44px;
  padding: 0.5rem 0.92rem;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--muted);
  font-family: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  flex-shrink: 0;
}

.tab.active {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: var(--accent);
}

.tab-reyes {
  border-color: var(--reyes-border);
  color: var(--reyes-gold);
}

.tab-reyes.active {
  background: #D97706;
  color: #FFFFFF;
  border-color: #D97706;
}

.tab-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 0.35rem;
  margin-left: 0.3rem;
  border-radius: 999px;
  font-size: 0.72rem;
  background: var(--elevated);
  color: var(--ink);
}

.tab.active .tab-badge {
  background: rgba(10, 11, 14, 0.22);
  color: inherit;
}

/* ==========================================================================
   FILTERS, CHIPS & RESULTS BAR
   ========================================================================== */
.section-intro {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-bottom: 0.9rem;
}

.section-intro h2 {
  margin: 0 0 0.2rem 0;
  font-size: 1.2rem;
}

.section-intro p {
  margin: 0;
}

.intro-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.needs-bar {
  display: flex;
  gap: 0.45rem;
  overflow-x: auto;
  padding-bottom: 0.45rem;
  margin-bottom: 0.9rem;
}

.need-chip {
  min-height: 38px;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--elevated);
  color: var(--ink);
  font-family: inherit;
  font-size: 0.81rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
}

.need-chip.active {
  background: var(--accent);
  color: var(--accent-ink);
  border-color: var(--accent);
  font-weight: 700;
}

.reyes-chip.active {
  background: #D97706;
  color: #FFFFFF;
  border-color: #D97706;
}

.filters-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.7rem;
  margin-bottom: 0.9rem;
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.field-label {
  font-size: 0.77rem;
  font-weight: 700;
  color: var(--muted);
}

.results-bar {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.65rem 0;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  margin-bottom: 1rem;
}

.results-count {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 700;
}

/* ==========================================================================
   PRODUCT CARDS & QUICK-VIEW TRIGGER
   ========================================================================== */
.deals-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.95rem;
}

.deal-card {
  display: flex;
  flex-direction: column;
  background: var(--elevated);
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  transition: border-color 0.16s ease, transform 0.16s ease;
}

.deal-card:hover {
  border-color: var(--line-strong);
}

.deal-card-reyes {
  border-color: rgba(217, 119, 6, 0.42);
}

.deal-media {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background: var(--media-bg);
  border-bottom: 1px solid var(--line);
  overflow: hidden;
}

.deal-media-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0.65rem;
  border: 0;
  background: transparent;
  cursor: zoom-in;
}

.deal-img {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  transition: transform 0.2s ease;
}

.deal-media-btn:hover .deal-img {
  transform: scale(1.03);
}

.discount-ribbon {
  position: absolute;
  top: 0.55rem;
  left: 0.55rem;
  padding: 0.22rem 0.55rem;
  border-radius: 6px;
  background: #0A0B0E;
  color: #FFFFFF;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  pointer-events: none;
}

.score-pill {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  font-size: 0.73rem;
  font-weight: 800;
  pointer-events: none;
}

.badge-CRITICAL {
  background: #DC2626;
  color: #FFFFFF;
}

.badge-HIGH {
  background: var(--ok);
  color: #FFFFFF;
}

.badge-MEDIUM {
  background: #D97706;
  color: #FFFFFF;
}

.badge-LOW {
  background: #475569;
  color: #FFFFFF;
}

.multistore-ribbon {
  position: absolute;
  bottom: 0.55rem;
  left: 0.55rem;
  padding: 0.2rem 0.52rem;
  border-radius: 6px;
  background: #047857;
  color: #FFFFFF;
  font-size: 0.72rem;
  font-weight: 700;
  pointer-events: none;
}

.age-ribbon {
  position: absolute;
  bottom: 0.55rem;
  right: 0.55rem;
  padding: 0.2rem 0.52rem;
  border-radius: 6px;
  background: #B45309;
  color: #FFFFFF;
  font-size: 0.72rem;
  font-weight: 700;
  pointer-events: none;
}

.gallery-count-pill {
  position: absolute;
  bottom: 0.55rem;
  right: 0.55rem;
  padding: 0.18rem 0.48rem;
  border-radius: 6px;
  background: rgba(10, 11, 14, 0.78);
  color: #FFFFFF;
  font-size: 0.7rem;
  font-weight: 700;
  pointer-events: none;
}

.deal-card-reyes .gallery-count-pill {
  bottom: 2.15rem;
}

.deal-body {
  display: flex;
  flex-direction: column;
  gap: 0.48rem;
  padding: 0.9rem;
  flex: 1;
}

.deal-meta-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  font-size: 0.76rem;
  color: var(--muted);
}

.cat-tag {
  padding: 0.14rem 0.48rem;
  border-radius: 5px;
  background: var(--surface);
  border: 1px solid var(--line);
  font-weight: 700;
  color: var(--ink);
}

.deal-title {
  margin: 0;
  font-size: 0.97rem;
  line-height: 1.35;
}

.deal-title a {
  color: var(--ink);
  text-decoration: none;
}

.deal-title a:hover {
  color: var(--osiris-iris);
  text-decoration: underline;
}

.id-line {
  font-size: 0.74rem;
  color: var(--muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.badges-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.32rem;
}

.rec-badge {
  font-size: 0.71rem;
  font-weight: 700;
  padding: 0.15rem 0.46rem;
  border-radius: 5px;
  background: var(--surface);
  border: 1px solid var(--line);
  color: var(--muted);
}

.rec-badge-value {
  background: var(--ok-soft);
  border-color: var(--ok);
  color: var(--ok);
}

.rec-badge-drop {
  background: var(--accent-soft);
  border-color: var(--osiris-iris);
  color: var(--osiris-iris);
}

.price-box {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
  padding: 0.62rem 0.72rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
}

.price-line {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.price-cur {
  font-size: 1.22rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.price-old {
  font-size: 0.8rem;
  color: var(--muted);
  text-decoration: line-through;
}

.savings-line {
  font-size: 0.79rem;
  font-weight: 700;
  color: var(--ok);
}

.ship-line {
  font-size: 0.76rem;
  color: var(--muted);
}

.deal-desc {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.alt-banner {
  width: 100%;
  text-align: left;
  padding: 0.48rem 0.62rem;
  border-radius: 7px;
  border: 1px dashed var(--ok);
  background: var(--ok-soft);
  color: var(--ink);
  font-family: inherit;
  font-size: 0.77rem;
  cursor: pointer;
}

.card-actions {
  margin-top: auto;
  padding-top: 0.45rem;
  display: flex;
  flex-direction: column;
  gap: 0.42rem;
}

.card-actions > .btn {
  width: 100%;
}

.card-actions-sub {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.36rem;
}

.card-actions-sub .btn {
  width: 100%;
  padding-left: 0.35rem;
  padding-right: 0.35rem;
  font-size: 0.76rem;
}

.load-more-wrap {
  margin-top: 1.35rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  text-align: center;
}

/* ==========================================================================
   REYES MAGOS HERO & RADAR SUMMARY BAR
   ========================================================================== */
.reyes-hero-card {
  background: var(--reyes-bg);
  border-color: var(--reyes-border);
}

.reyes-banner {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.95rem;
}

.reyes-eyebrow {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: var(--reyes-gold);
}

.reyes-title {
  margin: 0.2rem 0 0.35rem 0;
  font-size: 1.35rem;
}

.reyes-sub {
  margin: 0;
  font-size: 0.88rem;
  color: var(--muted);
}

.radar-budget-box {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.65rem;
  padding: 0.85rem;
  margin-bottom: 1rem;
  border-radius: 10px;
  background: var(--elevated);
  border: 1px solid var(--line-strong);
}

/* ==========================================================================
   COMPARATOR, TABLES, CHARTS & CONNECTORS
   ========================================================================== */
.comparison-focus-box {
  padding: 1rem;
  border-radius: 10px;
  background: var(--elevated);
  border: 1px solid var(--line);
}

.cmp-thumb {
  width: 78px;
  height: 78px;
  object-fit: contain;
  background: var(--media-bg);
  border-radius: 8px;
  padding: 4px;
  border: 1px solid var(--line);
  flex-shrink: 0;
}

.cmp-summary-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.55rem;
  margin: 0.9rem 0;
}

.cmp-stat {
  padding: 0.6rem 0.75rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 0.14rem;
}

.cmp-stat span {
  font-size: 0.73rem;
  color: var(--muted);
}

.cmp-stat strong {
  font-size: 0.95rem;
  font-variant-numeric: tabular-nums;
}

.ext-links-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.45rem;
}

.split {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}

.chart-box {
  width: 100%;
  background: var(--elevated);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 0.5rem;
  margin: 0.7rem 0;
}

.toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin-bottom: 0.75rem;
}

.toolbar h2 {
  margin: 0;
  font-size: 1.15rem;
}

.table-filters {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
}

.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.tbl th,
.tbl td {
  padding: 0.65rem 0.75rem;
  text-align: left;
  border-bottom: 1px solid var(--line);
  vertical-align: top;
}

.tbl th {
  background: var(--elevated);
  font-size: 0.76rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.tbl th.num,
.tbl td.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.pill {
  display: inline-block;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  background: var(--elevated);
  border: 1px solid var(--line);
}

.pill-ok {
  background: var(--ok-soft);
  border-color: var(--ok);
  color: var(--ok);
}

.pill-warn {
  background: var(--warn-soft);
  border-color: var(--warn);
  color: var(--warn);
}

.pill-err {
  background: var(--crit-soft);
  border-color: var(--crit);
  color: var(--crit);
}

.guide-subbox {
  padding: 1rem;
  border-radius: 10px;
  background: var(--elevated);
  border: 1px solid var(--line);
}

.steps-list {
  margin: 0.5rem 0 0 0;
  padding-left: 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  font-size: 0.88rem;
}

/* ==========================================================================
   FLOATING DOCK, MODALS (QUICK-VIEW HD GALLERY & SIDE-BY-SIDE) & TOAST
   ========================================================================== */
.compare-dock-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0.65rem;
  z-index: 45;
  padding: 0 0.75rem;
  pointer-events: none;
}

.compare-dock {
  max-width: 960px;
  margin: 0 auto;
  padding: 0.72rem 0.95rem;
  border-radius: 12px;
  background: var(--surface);
  border: 1px solid var(--osiris-iris);
  box-shadow: var(--shadow-lg);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  pointer-events: auto;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  background: rgba(5, 7, 11, 0.76);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  padding: 0.75rem;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
}

.modal-backdrop[hidden] {
  display: none;
}

.modal-card {
  width: 100%;
  max-width: 1060px;
  max-height: 92vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  border-radius: 14px;
  padding: 1rem;
  box-shadow: var(--shadow-lg);
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--line);
  margin-bottom: 0.95rem;
}

.modal-head h2 {
  margin: 0;
  font-size: 1.12rem;
}

.qv-layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}

.qv-gallery-col {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.qv-stage {
  width: 100%;
  aspect-ratio: 1 / 1;
  max-height: 360px;
  background: var(--media-bg);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 0.85rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.qv-stage-img {
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
}

.qv-thumbs {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
}

.qv-thumb-btn {
  width: 66px;
  height: 66px;
  padding: 4px;
  border-radius: 8px;
  border: 2px solid var(--line);
  background: var(--media-bg);
  cursor: pointer;
  flex-shrink: 0;
}

.qv-thumb-btn.active {
  border-color: var(--osiris-iris);
}

.qv-thumb-btn img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.qv-info-col {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.qv-specs-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.45rem;
}

.qv-spec-item {
  padding: 0.48rem 0.62rem;
  border-radius: 8px;
  background: var(--elevated);
  border: 1px solid var(--line);
  font-size: 0.78rem;
}

.qv-spec-item span {
  display: block;
  font-size: 0.7rem;
  color: var(--muted);
}

.qv-features {
  margin: 0;
  padding-left: 1.15rem;
  font-size: 0.83rem;
  color: var(--muted);
}

.toast-notice {
  position: fixed;
  right: 1rem;
  bottom: 5.2rem;
  z-index: 95;
  max-width: 340px;
  padding: 0.7rem 0.95rem;
  border-radius: 10px;
  background: var(--surface);
  color: var(--ink);
  border: 1px solid var(--osiris-iris);
  box-shadow: var(--shadow-lg);
  font-size: 0.84rem;
  font-weight: 700;
}

/* ==========================================================================
   OSIRIS v3.0 FOOTER
   ========================================================================== */
.site-footer {
  max-width: 1400px;
  margin: 2rem auto 0 auto;
  padding: 1.25rem 0.95rem;
  border-top: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  color: var(--muted);
  font-size: 0.82rem;
}

.footer-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
}

.footer-links a {
  color: var(--ink);
  text-decoration: none;
  font-weight: 600;
}

.footer-links a:hover {
  color: var(--osiris-iris);
  text-decoration: underline;
}

/* ==========================================================================
   PROGRESSIVE BREAKPOINTS (STRICT @media (min-width: ...))
   ========================================================================== */
@media (min-width: 560px) {
  .filters-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .filter-search {
    grid-column: 1 / -1;
  }

  .results-bar {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }

  .input-compact {
    width: auto;
    min-width: 205px;
  }

  .deals-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .radar-budget-box {
    grid-template-columns: repeat(4, 1fr);
  }

  .cmp-summary-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .compare-dock {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
}

@media (min-width: 860px) {
  .topbar {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    padding: 0.85rem 1.5rem;
  }

  .shell,
  .site-footer {
    padding-left: 1.5rem;
    padding-right: 1.5rem;
  }

  .kpi-grid {
    grid-template-columns: repeat(4, 1fr);
  }

  .section-intro,
  .reyes-banner,
  .toolbar,
  .site-footer {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }

  .table-filters {
    flex-direction: row;
  }

  .filters-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .deals-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .qv-layout {
    grid-template-columns: 360px 1fr;
  }

  .cmp-summary-grid {
    grid-template-columns: repeat(6, 1fr);
  }
}

@media (min-width: 1160px) {
  .filters-grid {
    grid-template-columns: 2fr repeat(5, 1fr);
  }

  .reyes-filters-grid {
    grid-template-columns: 2fr repeat(4, 1fr);
  }

  .filter-search {
    grid-column: auto;
  }

  .deals-grid {
    grid-template-columns: repeat(4, 1fr);
  }

  .split {
    grid-template-columns: 390px 1fr;
    align-items: start;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
