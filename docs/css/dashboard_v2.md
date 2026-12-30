:root,
[data-theme="dark"] {
  --bg: #0a0e17;
  --surface: #121826;
  --elevated: #1a2336;
  --ink: #f1f5f9;
  --muted: #94a3b8;
  --line: #25324a;
  --accent: #3b82f6;
  --accent-strong: #2563eb;
  --ok: #10b981;
  --ok-soft: rgba(16, 185, 129, 0.14);
  --warn: #f59e0b;
  --warn-soft: rgba(245, 158, 11, 0.16);
  --crit: #ef4444;
  --media-bg: #ffffff;
}

[data-theme="light"] {
  --bg: #f8fafc;
  --surface: #ffffff;
  --elevated: #f1f5f9;
  --ink: #0f172a;
  --muted: #475569;
  --line: #cbd5e1;
  --accent: #1d4ed8;
  --accent-strong: #1e40af;
  --ok: #047857;
  --ok-soft: rgba(4, 120, 87, 0.1);
  --warn: #b45309;
  --warn-soft: rgba(180, 83, 9, 0.12);
  --crit: #dc2626;
  --media-bg: #f8fafc;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  padding-bottom: 5.5rem;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--ink);
  line-height: 1.55;
  overflow-x: hidden;
}

.topbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  position: sticky;
  top: 0;
  z-index: 30;
}

.brand-row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
}

.pulse-dot {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--ok);
  flex-shrink: 0;
}

.brand-title {
  margin: 0;
  font-size: 1.02rem;
  letter-spacing: 0.04em;
}

.brand-sub {
  margin: 0;
  font-size: 0.82rem;
  color: var(--muted);
}

.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.shell {
  max-width: 1380px;
  margin: 0 auto;
  padding: 1rem;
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
  font-size: 0.88rem;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border-radius: 8px;
  border: 1px solid transparent;
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}

.btn:focus-visible,
.input:focus-visible,
.tab:focus-visible,
.need-chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.btn-primary {
  background: var(--accent);
  color: #ffffff;
}

.btn-primary:hover {
  background: var(--accent-strong);
}

.btn-secondary {
  background: var(--elevated);
  color: var(--ink);
  border-color: var(--line);
}

.btn-secondary.is-selected {
  border-color: var(--ok);
  color: var(--ok);
  background: var(--ok-soft);
}

.btn-ghost {
  background: transparent;
  color: var(--muted);
  border-color: var(--line);
}

.btn-sm {
  min-height: 40px;
  padding: 0.38rem 0.75rem;
  font-size: 0.85rem;
}

.btn-lg {
  min-height: 48px;
  padding: 0.65rem 1.4rem;
  font-size: 0.95rem;
}

.input {
  width: 100%;
  min-height: 44px;
  padding: 0.5rem 0.75rem;
  font-size: 16px;
  background: var(--elevated);
  color: var(--ink);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.input-compact {
  width: auto;
  min-width: 195px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.kpi {
  display: flex;
  flex-direction: column;
  gap: 0.18rem;
}

.kpi-label {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.kpi-val {
  font-size: 1.5rem;
  line-height: 1.2;
}

.kpi-note {
  font-size: 0.8rem;
  color: var(--muted);
}

.tabs {
  display: flex;
  gap: 0.45rem;
  overflow-x: auto;
  padding-bottom: 0.45rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--line);
}

.tab {
  min-height: 44px;
  padding: 0.5rem 0.95rem;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted);
  font-weight: 600;
  font-size: 0.9rem;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
}

.tab.active {
  background: var(--elevated);
  color: var(--ink);
  border-color: var(--line);
}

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

.needs-bar {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding-bottom: 0.55rem;
  margin-bottom: 0.95rem;
}

.need-chip {
  min-height: 40px;
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--elevated);
  color: var(--ink);
  font-size: 0.86rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
}

.need-chip.active {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.filters-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.7rem;
  padding: 0.85rem;
  background: var(--elevated);
  border: 1px solid var(--line);
  border-radius: 10px;
  margin-bottom: 0.95rem;
}

.filter-field {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  min-width: 0;
}

.field-label {
  font-size: 0.79rem;
  font-weight: 600;
  color: var(--muted);
}

.results-bar {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  margin-bottom: 1rem;
}

.results-count {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 600;
}

.toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.9rem;
}

.toolbar h2 {
  margin: 0;
  font-size: 1.12rem;
}

.table-filters {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.deals-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}

.deal-card {
  background: var(--elevated);
  border: 1px solid var(--line);
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.deal-media {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background: var(--media-bg);
  border-bottom: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.deal-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: 0.55rem;
  display: block;
}

.discount-ribbon {
  position: absolute;
  top: 0.6rem;
  left: 0.6rem;
  background: #047857;
  color: #ffffff;
  font-weight: 800;
  font-size: 0.84rem;
  padding: 0.24rem 0.6rem;
  border-radius: 999px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
}

.score-pill {
  position: absolute;
  top: 0.6rem;
  right: 0.6rem;
}

.deal-body {
  padding: 0.95rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  flex: 1;
}

.deal-meta-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  font-size: 0.8rem;
  color: var(--muted);
}

.cat-tag {
  font-weight: 600;
  color: var(--accent);
}

.deal-title {
  margin: 0;
  font-size: 1.02rem;
  line-height: 1.38;
  font-weight: 700;
}

.deal-title a {
  color: var(--ink);
  text-decoration: none;
}

.deal-title a:hover {
  text-decoration: underline;
}

.badges-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.38rem;
}

.rec-badge {
  display: inline-block;
  padding: 0.2rem 0.55rem;
  border-radius: 6px;
  font-size: 0.76rem;
  font-weight: 700;
  background: var(--warn-soft);
  color: var(--warn);
  border: 1px solid var(--warn);
}

.rec-badge-value {
  background: var(--ok-soft);
  color: var(--ok);
  border-color: var(--ok);
}

.price-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 0.65rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.price-line {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.55rem;
}

.price-cur {
  font-size: 1.38rem;
  font-weight: 800;
  color: var(--ink);
}

.price-old {
  font-size: 0.92rem;
  color: var(--muted);
  text-decoration: line-through;
}

.savings-line {
  font-size: 0.83rem;
  font-weight: 700;
  color: var(--ok);
}

.deal-desc {
  margin: 0;
  font-size: 0.88rem;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.feat-list {
  margin: 0;
  padding-left: 1.1rem;
  font-size: 0.83rem;
  color: var(--ink);
}

.feat-list li {
  margin-bottom: 0.15rem;
}

.audience-note {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
  border-left: 3px solid var(--accent);
  padding-left: 0.55rem;
}

.alt-banner {
  width: 100%;
  text-align: left;
  background: var(--ok-soft);
  border: 1px dashed var(--ok);
  color: var(--ink);
  border-radius: 8px;
  padding: 0.5rem 0.65rem;
  font-size: 0.82rem;
  cursor: pointer;
}

.alt-banner strong {
  color: var(--ok);
}

.card-actions {
  margin-top: auto;
  padding-top: 0.45rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.card-actions-sub {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.45rem;
}

.badge {
  display: inline-block;
  padding: 0.22rem 0.58rem;
  border-radius: 999px;
  font-size: 0.73rem;
  font-weight: 700;
  color: #ffffff;
}

.badge-CRITICAL { background: var(--crit); }
.badge-HIGH { background: #d97706; color: #ffffff; }
.badge-MEDIUM { background: var(--accent); }
.badge-LOW { background: #475569; }

.pill {
  display: inline-block;
  padding: 0.18rem 0.58rem;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  border: 1px solid var(--line);
}

.pill-ok { color: var(--ok); border-color: var(--ok); }
.pill-err { color: var(--crit); border-color: var(--crit); }

.breakdown {
  font-size: 0.82rem;
  color: var(--muted);
  border-top: 1px solid var(--line);
  padding-top: 0.45rem;
}

.breakdown summary {
  cursor: pointer;
  font-weight: 600;
}

.load-more-wrap {
  margin-top: 1.35rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
}

.split {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
}

.chart-box {
  min-height: 215px;
  background: var(--elevated);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.65rem;
  display: flex;
  align-items: center;
  justify-content: center;
}

.chart-detail {
  margin-top: 0.85rem;
  font-size: 0.88rem;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
}

.tbl {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.88rem;
}

.tbl th,
.tbl td {
  padding: 0.65rem 0.55rem;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: top;
}

.tbl th.num,
.tbl td.num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.steps-list {
  padding-left: 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.compare-dock-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 40;
  padding: 0.65rem 1rem;
  pointer-events: none;
}

.compare-dock {
  max-width: 1120px;
  margin: 0 auto;
  background: var(--surface);
  border: 2px solid var(--accent);
  border-radius: 12px;
  padding: 0.75rem 1rem;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  pointer-events: auto;
}

.compare-dock-info {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(10, 14, 23, 0.78);
  padding: 1rem;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow-y: auto;
}

.modal-backdrop[hidden],
.compare-dock-wrap[hidden],
.view-panel[hidden],
.load-more-wrap[hidden] {
  display: none;
}

.modal-card {
  width: 100%;
  max-width: 1060px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 1.1rem;
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.modal-head h2 {
  margin: 0 0 0.2rem 0;
  font-size: 1.15rem;
}

.cmp-thumb {
  width: 84px;
  height: 84px;
  object-fit: contain;
  background: var(--media-bg);
  border-radius: 8px;
  padding: 4px;
  border: 1px solid var(--line);
}

@media (min-width: 640px) {
  .topbar {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    padding: 0.9rem 1.5rem;
  }

  .section-intro {
    flex-direction: row;
    justify-content: space-between;
    align-items: flex-start;
  }

  .filters-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .filter-search {
    grid-column: span 2;
  }

  .results-bar {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }

  .table-filters {
    flex-direction: row;
  }

  .deals-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .card-actions {
    flex-direction: row;
    flex-wrap: wrap;
  }

  .card-actions > .btn-primary {
    flex: 1;
  }

  .compare-dock {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
}

@media (min-width: 1024px) {
  .kpi-grid {
    grid-template-columns: repeat(4, 1fr);
  }

  .filters-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .filter-search {
    grid-column: span 1;
  }

  .deals-grid {
    grid-template-columns: repeat(3, 1fr);
  }

  .split {
    grid-template-columns: 1fr 1.65fr;
    align-items: start;
  }

  .toolbar {
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .btn {
    transition: none;
  }
}
