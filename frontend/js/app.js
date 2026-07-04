/**
 * ProcureMind AI — Main App Controller
 */

// ── Utilities ─────────────────────────────────────────────────────────────────
const fmt = {
  currency: (n, sym = '$') => n == null ? '—' : `${sym}${Number(n).toLocaleString('en', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`,
  number:   (n) => n == null ? '—' : Number(n).toLocaleString(),
  pct:      (n) => n == null ? '—' : `${Number(n).toFixed(1)}%`,
  dec2:     (n) => n == null ? '—' : Number(n).toFixed(2),
  dec3:     (n) => n == null ? '—' : Number(n).toFixed(3),
  score:    (n) => n == null ? '—' : Number(n).toFixed(1),
  date:     (s) => s ? new Date(s).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' }) : '—',
  shorten:  (s, len = 28) => s && s.length > len ? s.slice(0, len) + '…' : (s || '—'),
};

function statusBadge(status) {
  const map = {
    'Delivered': 'badge-green', 'delivered': 'badge-green',
    'Pending': 'badge-yellow', 'pending': 'badge-yellow',
    'Cancelled': 'badge-red', 'cancelled': 'badge-red', 'rejected': 'badge-red',
    'In Transit': 'badge-blue', 'approved': 'badge-green',
    'High': 'badge-green', 'Low': 'badge-yellow', 'Medium': 'badge-blue',
  };
  const cls = map[status] || 'badge-gray';
  return `<span class="badge ${cls}">${status || '—'}</span>`;
}

function scoreBar(score, max = 1) {
  const pct = Math.min(100, Math.max(0, (score / max) * 100));
  const color = pct >= 75 ? 'hsl(152,68%,46%)' : pct >= 50 ? 'hsl(38,92%,55%)' : 'hsl(350,80%,60%)';
  return `<div class="score-bar-wrap">
    <div class="score-bar-bg"><div class="score-bar-fill" style="width:${pct}%;background:${color}"></div></div>
    <span class="score-text">${fmt.dec2(score)}</span>
  </div>`;
}

function countUp(el, target, decimals = 0, prefix = '') {
  if (!el) return;
  const start = 0;
  const duration = 900;
  const startTime = performance.now();
  const update = (now) => {
    const elapsed = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - elapsed, 3);
    const val = start + (target - start) * eased;
    el.textContent = prefix + (decimals > 0 ? val.toFixed(decimals) : Math.round(val).toLocaleString());
    if (elapsed < 1) requestAnimationFrame(update);
  };
  requestAnimationFrame(update);
}

// ── Page state ────────────────────────────────────────────────────────────────
let currentPage = 'overview';
let state = { suppliers: { page: 1, data: [] }, orders: { page: 1, data: [] } };

// ── Navigation ────────────────────────────────────────────────────────────────
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const pageEl = document.getElementById(`page-${page}`);
  if (pageEl) pageEl.classList.add('active');
  const navEl = document.querySelector(`[data-page="${page}"]`);
  if (navEl) navEl.classList.add('active');
  currentPage = page;
  updateTitle(page);
  loadPage(page);
}

function updateTitle(page) {
  const titles = {
    overview:    ['Overview', 'Procurement Command Center'],
    suppliers:   ['Supplier Performance', 'Vendor reliability & KPI metrics'],
    orders:      ['Purchase Orders', 'Order management & lifecycle tracking'],
    spend:       ['Spend Analytics', 'Expenditure trends & category analysis'],
    inventory:   ['Inventory Overview', 'Supply chain events & stock insights'],
    kpis:        ['Procurement KPIs', 'Key performance indicators & AI decisions'],
  };
  const [title, sub] = titles[page] || ['Dashboard', ''];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = sub;
}

// ── Page loader dispatcher ────────────────────────────────────────────────────
async function loadPage(page) {
  switch (page) {
    case 'overview':  await loadOverview(); break;
    case 'suppliers': await loadSuppliers(); break;
    case 'orders':    await loadOrders(); break;
    case 'spend':     await loadSpend(); break;
    case 'inventory': await loadInventory(); break;
    case 'kpis':      await loadKPIs(); break;
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// OVERVIEW PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadOverview() {
  try {
    const [kpisRes, spendRes, perfRes, trendsRes] = await Promise.all([
      api.getKPIs(), api.getSpendByCategory(), api.getSupplierPerformance(), api.getOrderTrends()
    ]);
    const kpis = kpisRes.data;
    renderOverviewKPIs(kpis);
    renderSpendDoughnut(spendRes.data);
    renderMonthlyTrend(trendsRes.data.monthly_trend);
    renderTopSuppliers(perfRes.data.slice(0, 6));
    renderOrderStatus(trendsRes.data.status_breakdown);
  } catch (e) { console.error('Overview load error:', e); }
}

function renderOverviewKPIs(k) {
  const cards = [
    { id: 'kpi-spend',       val: k.total_spend,             label: 'Total Spend',        icon: '💰', accent: 'accent-green', prefix: '$', suffix: '', note: `${fmt.number(k.total_transactions)} transactions`, trend: 'up' },
    { id: 'kpi-orders',      val: k.total_purchase_orders,   label: 'Total Purchase Orders', icon: '📋', accent: '',          suffix: '', note: `${k.po_delivery_rate_pct}% delivered`, trend: 'up' },
    { id: 'kpi-suppliers',   val: k.active_spend_suppliers,   label: 'Active Suppliers',   icon: '🏢', accent: '',          suffix: '', note: `Out of ${k.total_suppliers} total`, trend: 'neutral' },
    { id: 'kpi-rating',      val: k.avg_supplier_rating,     label: 'Average Supplier Rating', icon: '⭐', accent: 'accent-warm', suffix: ' / 5', note: 'catalog reference avg', trend: 'neutral', dec: 2 },
    { id: 'kpi-savings',     val: k.total_savings,           label: 'Negotiated Savings', icon: '📉', accent: 'accent-green', prefix: '$', suffix: '', note: 'vs. list price', trend: 'up' },
    { id: 'kpi-reliability', val: k.platform_reliability,    label: 'Avg Reliability',    icon: '🛡️', accent: 'accent-warm', suffix: '', note: 'across supply chain', trend: 'neutral', dec: 3 },
    { id: 'kpi-leadtime',    val: k.avg_lead_time_days,      label: 'Avg Lead Time',      icon: '⏱️', accent: '',          suffix: ' days', note: 'supply chain average', trend: 'neutral', dec: 1 },
    { id: 'kpi-ai',          val: k.ai_total_decisions,      label: 'AI Decisions',       icon: '🤖', accent: 'accent-purple', suffix: '', note: `${k.ai_approved_decisions} approved`, trend: 'up' },
  ];

  const grid = document.getElementById('overview-kpi-grid');
  grid.innerHTML = cards.map(c => `
    <div class="kpi-card ${c.accent}">
      <div class="kpi-header">
        <div class="kpi-icon">${c.icon}</div>
        <span class="kpi-trend ${c.trend}">${c.trend === 'up' ? '↑' : c.trend === 'down' ? '↓' : '→'}</span>
      </div>
      <div class="kpi-value" id="${c.id}">—</div>
      <div class="kpi-label">${c.label}</div>
      <div class="kpi-sub">${c.note}</div>
    </div>
  `).join('');

  // Animate counts
  cards.forEach(c => {
    const el = document.getElementById(c.id);
    if (!el) return;
    const raw = parseFloat(c.val) || 0;
    const dec = c.dec || 0;
    if (c.prefix) el.textContent = c.prefix;
    countUp(el, raw, dec, c.prefix || '');
    if (c.suffix) {
      // append suffix after animation
      setTimeout(() => { if (el) el.textContent = (c.prefix || '') + (dec > 0 ? raw.toFixed(dec) : Math.round(raw).toLocaleString()) + c.suffix; }, 950);
    }
  });
}

function renderSpendDoughnut(items) {
  if (!items?.length) return;
  const top = items.slice(0, 7);
  const labels = top.map(i => i.product_category);
  const data = top.map(i => parseFloat(i.total_spend));
  ChartFactory.doughnut('chart-spend-donut', labels, data, ChartFactory.COLORS.palette);

  const legend = document.getElementById('spend-donut-legend');
  if (legend) {
    legend.innerHTML = top.map((item, i) => `
      <div class="donut-item">
        <div class="donut-dot" style="background:${ChartFactory.COLORS.palette[i % 8]}"></div>
        <span class="donut-label">${fmt.shorten(item.product_category, 20)}</span>
        <span class="donut-val">${fmt.pct(item.spend_pct)}</span>
      </div>
    `).join('');
  }
}

function renderMonthlyTrend(months) {
  if (!months?.length) return;
  const sorted = [...months].sort((a, b) => new Date(a.month) - new Date(b.month)).slice(-12);
  const labels = sorted.map(m => new Date(m.month).toLocaleDateString('en', { month: 'short', year: '2-digit' }));
  const spendData = sorted.map(m => parseFloat(m.spend) || 0);
  const countData = sorted.map(m => parseInt(m.orders) || 0);
  ChartFactory.line('chart-monthly-trend', labels, [
    { label: 'Spend ($)', data: spendData, color: ChartFactory.COLORS.primary },
    { label: 'Orders', data: countData, color: ChartFactory.COLORS.accent, fill: false, yAxisID: 'y1' },
  ], {
    scales: {
      ...ChartFactory.charts['chart-monthly-trend']?.options?.scales,
      x: { ...ChartFactory.charts?.x, grid: { color: 'rgba(255,255,255,0.05)', drawBorder: false }, ticks: { color: 'hsl(220,10%,45%)', font: { size: 11 } }, border: { display: false } },
      y:  { position: 'left',  grid: { color: 'rgba(255,255,255,0.05)', drawBorder: false }, ticks: { color: 'hsl(220,10%,45%)', font: { size: 11 }, callback: v => '$' + (v >= 1e6 ? (v/1e6).toFixed(1)+'M' : v >= 1e3 ? (v/1e3).toFixed(0)+'K' : v) }, border: { display: false } },
      y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { color: 'hsl(175,84%,45%)', font: { size: 11 } }, border: { display: false } },
    },
  });
}

function renderTopSuppliers(suppliers) {
  const el = document.getElementById('overview-top-suppliers');
  if (!el) return;
  el.innerHTML = suppliers.map(s => `
    <div class="stat-row">
      <div class="stat-label">
        <span style="color:var(--brand-primary);font-weight:600;font-size:0.78rem;font-family:'JetBrains Mono',monospace">${s.supplier_id}</span>
        <span>${fmt.shorten(s.supplier_name, 18)}</span>
      </div>
      ${scoreBar(s.performance_score, 100)}
    </div>
  `).join('');
}

function renderOrderStatus(statuses) {
  if (!statuses?.length) return;
  const colorMap = { Delivered: ChartFactory.COLORS.success, Pending: ChartFactory.COLORS.warning, Cancelled: ChartFactory.COLORS.danger, 'In Transit': ChartFactory.COLORS.primary };
  const labels = statuses.map(s => s.order_status);
  const data   = statuses.map(s => parseInt(s.count));
  const colors = labels.map(l => colorMap[l] || ChartFactory.COLORS.palette[0]);
  ChartFactory.doughnut('chart-order-status', labels, data, colors);

  const legend = document.getElementById('order-status-legend');
  if (legend) {
    legend.innerHTML = statuses.map((s, i) => `
      <div class="donut-item">
        <div class="donut-dot" style="background:${colors[i]}"></div>
        <span class="donut-label">${s.order_status}</span>
        <span class="donut-val">${fmt.number(s.count)}</span>
      </div>
    `).join('');
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// SUPPLIER PERFORMANCE PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadSuppliers() {
  try {
    const [perfRes, vendorRes] = await Promise.all([
      api.getSupplierPerformance(), api.getVendorPerformance({ limit: 10 })
    ]);
    renderSupplierTable(perfRes.data);
    renderSupplierRadar(perfRes.data.slice(0, 5));
    renderSupplierBars(perfRes.data.slice(0, 8));
  } catch (e) { console.error('Supplier load error:', e); }
}

function renderSupplierTable(suppliers) {
  const tbody = document.getElementById('supplier-table-body');
  if (!tbody) return;
  tbody.innerHTML = suppliers.map(s => `
    <tr>
      <td class="mono">${s.supplier_id}</td>
      <td style="color:var(--text-primary);font-weight:500">${fmt.shorten(s.supplier_name, 22)}</td>
      <td>${scoreBar(s.reliability_score, 1)}</td>
      <td>${fmt.dec3(s.avg_defect_rate)}<span style="font-size:0.7rem;color:var(--text-muted)">%</span></td>
      <td>${fmt.dec2(s.avg_lead_time)}<span style="font-size:0.7rem;color:var(--text-muted)"> days</span></td>
      <td>${scoreBar(s.satisfaction_score, 1)}</td>
      <td style="color:var(--text-primary);font-weight:600">${fmt.number(s.total_orders)}</td>
      <td style="color:var(--brand-accent);font-weight:600">$${Number(s.total_spend || 0).toLocaleString()}</td>
      <td>${scoreBar(s.performance_score, 100)}</td>
    </tr>
  `).join('');
}

function renderSupplierRadar(suppliers) {
  const labels = ['Reliability', 'Defect-Free', 'Lead Time', 'Satisfaction', 'Orders'];
  const datasets = suppliers.map(s => ({
    label: s.supplier_name,
    color: ChartFactory.COLORS.palette[suppliers.indexOf(s)],
    data: [
      (s.reliability_score || 0) * 100,
      100 - (s.avg_defect_rate || 0) * 100,
      Math.max(0, 100 - (s.avg_lead_time || 0) * 3),
      (s.satisfaction_score || 0) * 100,
      Math.min(100, (s.total_orders || 0) / 5),
    ],
  }));
  ChartFactory.radar('chart-supplier-radar', labels, datasets);
}

function renderSupplierBars(suppliers) {
  ChartFactory.horizontalBar(
    'chart-supplier-perf-bar',
    suppliers.map(s => fmt.shorten(s.supplier_name, 18)),
    suppliers.map(s => parseFloat(s.performance_score) || 0),
    {
      scales: {
        x: { min: 0, max: 100, grid: { color: 'rgba(255,255,255,0.05)', drawBorder: false }, ticks: { color: 'hsl(220,10%,45%)' }, border: { display: false } },
        y: { grid: { display: false }, ticks: { color: 'hsl(220,12%,65%)' }, border: { display: false } },
      },
    }
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PURCHASE ORDERS PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadOrders() {
  try {
    const [ordersRes, trendsRes] = await Promise.all([
      api.getPurchaseOrders({ page: state.orders.page, limit: 30 }),
      api.getOrderTrends()
    ]);
    renderOrdersTable(ordersRes.data);
    renderOrderCategoryBar(trendsRes.data.category_breakdown);
    renderOrderMonthly(trendsRes.data.monthly_trend);
    renderOrdersMeta(ordersRes.meta);
  } catch (e) { console.error('Orders load error:', e); }
}

function renderOrdersTable(orders) {
  const tbody = document.getElementById('orders-table-body');
  if (!tbody) return;
  tbody.innerHTML = orders.map(o => `
    <tr>
      <td class="mono">${o.purchase_order_id}</td>
      <td style="color:var(--text-primary)">${fmt.shorten(o.supplier_name, 18)}</td>
      <td>${fmt.date(o.order_date)}</td>
      <td>${fmt.date(o.delivery_date)}</td>
      <td><span class="badge badge-blue" style="font-size:0.68rem">${o.product_category || '—'}</span></td>
      <td>${statusBadge(o.order_status)}</td>
      <td style="color:var(--text-primary)">${fmt.number(o.quantity)}</td>
      <td>$${fmt.dec2(o.unit_price)}</td>
      <td style="color:var(--brand-accent);font-weight:600">$${fmt.dec2(o.negotiated_price)}</td>
      <td>${o.compliance_flag === 'Yes' ? '<span class="badge badge-green">✓ Yes</span>' : '<span class="badge badge-gray">—</span>'}</td>
    </tr>
  `).join('');
}

function renderOrderCategoryBar(categories) {
  if (!categories?.length) return;
  const top = categories.slice(0, 7);
  ChartFactory.bar('chart-order-category', top.map(c => c.product_category), [{
    label: 'Orders', data: top.map(c => parseInt(c.count)),
  }]);
}

function renderOrderMonthly(months) {
  if (!months?.length) return;
  const sorted = [...months].sort((a, b) => new Date(a.month) - new Date(b.month));
  ChartFactory.line('chart-order-monthly', sorted.map(m => new Date(m.month).toLocaleDateString('en', { month: 'short', year: '2-digit' })), [{
    label: 'Orders', data: sorted.map(m => parseInt(m.orders) || 0), color: ChartFactory.COLORS.secondary
  }]);
}

function renderOrdersMeta(meta) {
  const el = document.getElementById('orders-pagination-info');
  if (el) el.textContent = `${meta.total} total orders — Page ${meta.page} of ${meta.pages}`;
}

// ══════════════════════════════════════════════════════════════════════════════
// SPEND ANALYTICS PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadSpend() {
  try {
    const [spendRes, catRes] = await Promise.all([
      api.getSpendAnalysis(), api.getSpendByCategory()
    ]);
    const data = spendRes.data;
    renderSpendKPIs(data.overview);
    renderSpendCategoryBar(data.spend_by_category);
    renderSpendMonthly(data.spend_by_month);
    renderSpendSuppliers(data.spend_by_supplier);
    renderSpendProducts(data.top_products);
  } catch (e) { console.error('Spend load error:', e); }
}

function renderSpendKPIs(o) {
  const map = [
    ['spend-kpi-total',   o.total_spend,         '$'],
    ['spend-kpi-avg',     o.avg_transaction_value,'$'],
    ['spend-kpi-txn',     o.total_transactions,   ''],
    ['spend-kpi-buyers',  o.unique_buyers,         ''],
  ];
  map.forEach(([id, val, prefix]) => {
    const el = document.getElementById(id);
    if (el) countUp(el, parseFloat(val) || 0, 0, prefix);
  });
}

function renderSpendCategoryBar(items) {
  if (!items?.length) return;
  const top = items.slice(0, 8);
  ChartFactory.bar('chart-spend-category', top.map(i => i.product_category), [{
    label: 'Total Spend', data: top.map(i => parseFloat(i.total_spend) || 0), color: ChartFactory.COLORS.primary
  }]);
}

function renderSpendMonthly(months) {
  if (!months?.length) return;
  const sorted = [...months].sort((a, b) => new Date(a.month) - new Date(b.month));
  ChartFactory.line('chart-spend-monthly', sorted.map(m => new Date(m.month).toLocaleDateString('en', { month: 'short', year: '2-digit' })), [{
    label: 'Monthly Spend', data: sorted.map(m => parseFloat(m.monthly_spend) || 0), color: ChartFactory.COLORS.accent
  }]);
}

function renderSpendSuppliers(suppliers) {
  const el = document.getElementById('spend-supplier-list');
  if (!el || !suppliers?.length) return;
  const max = parseFloat(suppliers[0]?.total_spend) || 1;
  el.innerHTML = suppliers.slice(0, 8).map((s, i) => `
    <div class="stat-row">
      <div class="stat-label"><span style="color:var(--text-muted);min-width:18px">#${i+1}</span> ${fmt.shorten(s.supplier_name, 20)}</div>
      <div class="stat-bar-row" style="gap:8px;flex:1;margin-left:8px">
        <div class="bar" style="flex:1;height:5px;background:var(--bg-overlay);border-radius:9999px;overflow:hidden">
          <div class="bar-fill" style="height:100%;width:${(parseFloat(s.total_spend)/max*100).toFixed(1)}%;background:var(--grad-primary);border-radius:9999px;"></div>
        </div>
        <span style="font-size:0.78rem;font-weight:600;color:var(--brand-accent);min-width:70px;text-align:right">$${Number(s.total_spend||0).toLocaleString()}</span>
      </div>
    </div>
  `).join('');
}

function renderSpendProducts(products) {
  const tbody = document.getElementById('spend-products-body');
  if (!tbody) return;
  tbody.innerHTML = products.map((p, i) => `
    <tr>
      <td style="color:var(--text-muted)">#${i+1}</td>
      <td style="color:var(--text-primary)">${fmt.shorten(p.product_name, 30)}</td>
      <td><span class="badge badge-blue" style="font-size:0.67rem">${p.product_category}</span></td>
      <td>${fmt.number(p.purchase_count)}</td>
      <td style="color:var(--brand-accent);font-weight:600">$${Number(p.total_spend||0).toLocaleString()}</td>
    </tr>
  `).join('');
}

// ══════════════════════════════════════════════════════════════════════════════
// INVENTORY OVERVIEW PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadInventory() {
  try {
    const [invRes, prodRes] = await Promise.all([
      api.getInventoryOverview(),
      api.getProducts({ limit: 50 })
    ]);
    const d = invRes.data;
    renderInventoryKPIs(d.totals);
    renderCostLabelDoughnut(d.cost_label_breakdown);
    renderLeadTimeBar(d.lead_time_distribution);
    renderReliabilityTiers(d.reliability_tiers);
    renderInventoryCatalog(prodRes.data);
  } catch (e) { console.error('Inventory load error:', e); }
}

function renderInventoryCatalog(products) {
  const tbody = document.getElementById('inventory-catalog-body');
  if (!tbody) return;
  if (!products?.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="text-center" style="padding:32px;color:var(--text-muted)">No products found</td></tr>';
    return;
  }
  tbody.innerHTML = products.map(p => `
    <tr>
      <td class="mono">${p.product_id}</td>
      <td style="color:var(--text-primary);font-weight:500">${fmt.shorten(p.product_name, 35)}</td>
      <td><span class="badge badge-blue" style="font-size:0.68rem">${p.product_category_l1 || '—'}</span></td>
      <td>${fmt.shorten(p.supplier_name, 20)}</td>
      <td>${scoreBar(p.supplier_rating, 5)}</td>
      <td style="color:var(--brand-accent);font-weight:600">${fmt.currency(p.unit_price, '₹')}</td>
      <td>${p.is_assured_seller ? '<span class="badge badge-green">✓ Assured</span>' : '<span class="badge badge-gray">—</span>'}</td>
    </tr>
  `).join('');
}

function renderInventoryKPIs(t) {
  const map = [
    ['inv-kpi-raw',        t.total_raw_material,      ''],
    ['inv-kpi-capacity',   t.avg_production_capacity, ''],
    ['inv-kpi-util',       t.avg_machine_util,         '','%'],
    ['inv-kpi-lead',       t.avg_lead_time,            '','d'],
    ['inv-kpi-demand',     t.avg_demand,               ''],
    ['inv-kpi-delayed',    t.delayed_deliveries,       ''],
  ];
  map.forEach(([id, val, prefix, suffix]) => {
    const el = document.getElementById(id);
    if (el) {
      countUp(el, parseFloat(val) || 0, suffix === '%' ? 1 : suffix === 'd' ? 1 : 0, prefix);
      if (suffix) setTimeout(() => { if(el) el.textContent = el.textContent + suffix; }, 950);
    }
  });
}

function renderCostLabelDoughnut(items) {
  if (!items?.length) return;
  const colors = { High: ChartFactory.COLORS.danger, Low: ChartFactory.COLORS.success, Medium: ChartFactory.COLORS.warning };
  ChartFactory.doughnut('chart-cost-label', items.map(i => i.cost_optimization_label), items.map(i => parseInt(i.count)),
    items.map(i => colors[i.cost_optimization_label] || ChartFactory.COLORS.primary));
  const legend = document.getElementById('cost-label-legend');
  if (legend) {
    legend.innerHTML = items.map(i => `
      <div class="donut-item">
        <div class="donut-dot" style="background:${colors[i.cost_optimization_label] || ChartFactory.COLORS.primary}"></div>
        <span class="donut-label">${i.cost_optimization_label} Cost</span>
        <span class="donut-val">${fmt.number(i.count)}</span>
      </div>
    `).join('');
  }
}

function renderLeadTimeBar(items) {
  if (!items?.length) return;
  ChartFactory.bar('chart-lead-time', items.map(i => i.bucket), [{
    label: 'Events', data: items.map(i => parseInt(i.count)), color: ChartFactory.COLORS.secondary
  }]);
}

function renderReliabilityTiers(tiers) {
  const el = document.getElementById('reliability-tiers-list');
  if (!el || !tiers?.length) return;
  const total = tiers.reduce((s, t) => s + parseInt(t.count), 0);
  const colors = { Excellent: 'var(--brand-success)', Good: 'var(--brand-accent)', Average: 'var(--brand-warning)', Poor: 'var(--brand-danger)' };
  el.innerHTML = tiers.map(t => `
    <div class="stat-row">
      <div class="stat-label">
        <span style="width:10px;height:10px;border-radius:50%;background:${colors[t.tier]||'var(--brand-primary)'};display:inline-block"></span>
        ${t.tier}
      </div>
      <div class="stat-bar-row" style="flex:1;gap:8px;margin-left:8px">
        <div class="bar" style="flex:1;height:5px;background:var(--bg-overlay);border-radius:9999px;overflow:hidden">
          <div style="height:100%;width:${(t.count/total*100).toFixed(1)}%;background:${colors[t.tier]||'var(--brand-primary)'};border-radius:9999px"></div>
        </div>
        <span style="color:var(--text-primary);font-weight:600;font-size:0.8rem">${fmt.number(t.count)}</span>
        <span style="color:var(--text-muted);font-size:0.72rem">${(t.count/total*100).toFixed(1)}%</span>
      </div>
    </div>
  `).join('');
}

// ══════════════════════════════════════════════════════════════════════════════
// KPIs PAGE
// ══════════════════════════════════════════════════════════════════════════════
async function loadKPIs() {
  try {
    const [kpisRes, decRes, prodRes] = await Promise.all([
      api.getKPIs(), api.getDecisionStats(), api.getProductSummary()
    ]);
    renderFullKPIs(kpisRes.data);
    renderDecisionStats(decRes.data);
    renderProductSummary(prodRes.data);
  } catch (e) { console.error('KPI load error:', e); }
}

function renderFullKPIs(k) {
  const grid = document.getElementById('full-kpi-grid');
  if (!grid) return;
  const rows = [
    { label: 'Total Suppliers',         val: k.total_suppliers,          icon: '🏢', cls: '' },
    { label: 'Active Spend Suppliers',  val: k.active_spend_suppliers,   icon: '✅', cls: 'accent-green' },
    { label: 'Purchase Orders',         val: k.total_purchase_orders,    icon: '📋', cls: '' },
    { label: 'Delivery Rate',           val: k.po_delivery_rate_pct,     icon: '🚚', cls: 'accent-green', suffix: '%' },
    { label: 'Gross Order Value',       val: k.gross_order_value,        icon: '💵', cls: '', prefix: '$' },
    { label: 'Net Negotiated Value',    val: k.net_negotiated_value,     icon: '🤝', cls: 'accent-green', prefix: '$' },
    { label: 'Total Savings',           val: k.total_savings,            icon: '📉', cls: 'accent-green', prefix: '$' },
    { label: 'Total Defective Units',   val: k.total_defective_units,    icon: '⚠️', cls: 'accent-red' },
    { label: 'Total Spend',             val: k.total_spend,              icon: '💰', cls: '', prefix: '$' },
    { label: 'Total Transactions',      val: k.total_transactions,       icon: '🔄', cls: '' },
    { label: 'Avg Transaction',         val: k.avg_transaction_value,    icon: '📊', cls: '', prefix: '$' },
    { label: 'Active Buyers',           val: k.active_buyers,            icon: '👤', cls: '' },
    { label: 'Platform Reliability',    val: k.platform_reliability,     icon: '⭐', cls: 'accent-warm', dec: 3 },
    { label: 'Avg Defect Rate',         val: k.avg_defect_rate,          icon: '🔍', cls: '', dec: 3, suffix: '%' },
    { label: 'Avg Lead Time',           val: k.avg_lead_time_days,       icon: '⏱️', cls: '', dec: 1, suffix: ' d' },
    { label: 'Avg Satisfaction',        val: k.avg_satisfaction,         icon: '😊', cls: 'accent-green', dec: 3 },
  ];
  grid.innerHTML = rows.map(r => `
    <div class="kpi-card ${r.cls}">
      <div class="kpi-header"><div class="kpi-icon">${r.icon}</div></div>
      <div class="kpi-value" style="font-size:1.5rem">${r.prefix||''}${Number(r.val||0).toLocaleString()}${r.suffix||''}</div>
      <div class="kpi-label">${r.label}</div>
    </div>
  `).join('');
}

function renderDecisionStats(d) {
  const el = document.getElementById('decision-stats-body');
  if (!el || !d) return;
  const t = d.totals;
  el.innerHTML = `
    <div class="stat-list">
      <div class="stat-row"><span class="stat-label">Total Decisions</span><span class="stat-value">${fmt.number(t.total)}</span></div>
      <div class="stat-row"><span class="stat-label">Approved</span><span class="stat-value" style="color:var(--brand-success)">${fmt.number(t.approved)}</span></div>
      <div class="stat-row"><span class="stat-label">Rejected</span><span class="stat-value" style="color:var(--brand-danger)">${fmt.number(t.rejected)}</span></div>
      <div class="stat-row"><span class="stat-label">Pending</span><span class="stat-value" style="color:var(--brand-warning)">${fmt.number(t.pending)}</span></div>
      <div class="stat-row"><span class="stat-label">Avg Confidence</span><span class="stat-value">${fmt.dec3(t.avg_confidence)}</span></div>
    </div>
    <div style="margin-top:16px;font-size:0.8rem;color:var(--text-secondary)">By Type:</div>
    ${d.by_type.map(b => `
      <div class="stat-row">
        <span class="stat-label">${b.decision_type}</span>
        <span class="stat-value">${fmt.number(b.count)}</span>
      </div>
    `).join('')}
  `;
}

function renderProductSummary(d) {
  const el = document.getElementById('product-stats-body');
  if (!el || !d) return;
  const o = d.overview;
  el.innerHTML = `
    <div class="stat-list">
      <div class="stat-row"><span class="stat-label">Total Products</span><span class="stat-value">${fmt.number(o.total_products)}</span></div>
      <div class="stat-row"><span class="stat-label">Unique Suppliers</span><span class="stat-value">${fmt.number(o.unique_suppliers)}</span></div>
      <div class="stat-row"><span class="stat-label">Avg Price</span><span class="stat-value">${fmt.currency(o.avg_price, '₹')}</span></div>
      <div class="stat-row"><span class="stat-label">Avg Rating</span><span class="stat-value">${fmt.dec2(o.avg_rating)} ⭐</span></div>
      <div class="stat-row"><span class="stat-label">Assured Sellers</span><span class="stat-value" style="color:var(--brand-success)">${fmt.number(o.assured_count)}</span></div>
    </div>
    <div style="margin-top:16px;font-size:0.8rem;color:var(--text-secondary)">Top Categories:</div>
    ${d.by_category.slice(0,5).map(c => `
      <div class="stat-row">
        <span class="stat-label">${fmt.shorten(c.product_category_l1, 20)}</span>
        <span class="stat-value">${fmt.number(c.count)}</span>
      </div>
    `).join('')}
  `;
}

// ══════════════════════════════════════════════════════════════════════════════
// APP INIT
// ══════════════════════════════════════════════════════════════════════════════
async function checkHealth() {
  try {
    const h = await api.getHealth();
    const dot  = document.getElementById('status-dot');
    const text = document.getElementById('status-text');
    if (h.status === 'healthy') {
      if (dot)  dot.className = 'status-dot';
      if (text) text.textContent = 'Connected';
    }
  } catch {
    const dot  = document.getElementById('status-dot');
    const text = document.getElementById('status-text');
    if (dot)  { dot.className = 'status-dot offline'; }
    if (text) text.textContent = 'Offline';
  }
}

function updateClock() {
  const el = document.getElementById('time-display');
  if (el) el.textContent = new Date().toLocaleTimeString('en', { hour12: false });
}

function bindNav() {
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    item.addEventListener('click', () => navigate(item.dataset.page));
  });
}

function bindRefresh() {
  const btn = document.getElementById('btn-refresh');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    api.clearCache();
    btn.classList.add('spinning');
    await loadPage(currentPage);
    btn.classList.remove('spinning');
  });
}

async function init() {
  bindNav();
  bindRefresh();
  setInterval(updateClock, 1000);
  updateClock();
  await checkHealth();
  setInterval(checkHealth, 30000);
  navigate('overview');
}

document.addEventListener('DOMContentLoaded', init);
