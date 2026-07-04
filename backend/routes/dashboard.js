/**
 * Dashboard Aggregation Routes
 * GET /api/dashboard/kpis
 * GET /api/dashboard/spend-by-category
 * GET /api/dashboard/supplier-performance
 * GET /api/dashboard/inventory-overview
 * GET /api/dashboard/order-trends
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/dashboard/kpis ───────────────────────────────────────────────────
router.get('/kpis', async (req, res, next) => {
  try {
    const [suppliers, pos, spend, sce, memory, decisions, catalog] = await Promise.all([
      query(`SELECT
               COUNT(*)::INT                                             AS total_suppliers,
               COUNT(DISTINCT source_system)::INT                       AS source_systems
             FROM dim_suppliers`),
      query(`SELECT
               COUNT(*)::INT                                             AS total_orders,
               COUNT(CASE WHEN order_status='Delivered' THEN 1 END)::INT AS delivered,
               COUNT(CASE WHEN order_status='Pending' THEN 1 END)::INT   AS pending,
               COUNT(CASE WHEN order_status='Cancelled' THEN 1 END)::INT AS cancelled,
               ROUND(COUNT(CASE WHEN order_status='Delivered' THEN 1 END)::NUMERIC / NULLIF(COUNT(*),0) * 100, 1) AS delivery_rate_pct,
               ROUND(SUM(COALESCE(quantity * unit_price, 0))::NUMERIC, 2) AS gross_order_value,
               ROUND(SUM(COALESCE(quantity * negotiated_price, 0))::NUMERIC, 2) AS net_negotiated_value,
               ROUND(SUM(COALESCE(defective_units, 0))::NUMERIC, 0)      AS total_defective_units
             FROM fact_purchase_orders`),
      query(`SELECT
               COUNT(*)::INT                                             AS total_transactions,
               ROUND(SUM(total_cost)::NUMERIC, 2)                       AS total_spend,
               ROUND(AVG(total_cost)::NUMERIC, 2)                       AS avg_transaction,
               COUNT(DISTINCT supplier_id)::INT                         AS active_suppliers,
               COUNT(DISTINCT buyer_name)::INT                          AS active_buyers
             FROM fact_spend_transactions`),
      query(`SELECT
               COUNT(*)::INT                                             AS total_events,
               ROUND(AVG(supplier_reliability_score)::NUMERIC, 3)       AS platform_reliability_score,
               ROUND(AVG(defect_rate_pct)::NUMERIC, 3)                  AS avg_defect_rate,
               ROUND(AVG(lead_time_days)::NUMERIC, 1)                   AS avg_lead_time_days,
               ROUND(AVG(delivery_satisfaction_score)::NUMERIC, 3)      AS avg_satisfaction
             FROM fact_supply_chain_events`),
      query(`SELECT COUNT(*)::INT AS memory_entries FROM enterprise_memory`),
      query(`SELECT COUNT(*)::INT AS total_decisions,
                    COUNT(CASE WHEN status='approved' THEN 1 END)::INT AS approved_decisions
             FROM procurement_decisions`),
      query(`SELECT ROUND(AVG(supplier_rating)::NUMERIC, 2) AS avg_supplier_rating FROM dim_product_catalog`),
    ]);

    const poData  = pos.rows[0];
    const sceData = sce.rows[0];
    const spData  = spend.rows[0];
    const supData = suppliers.rows[0];
    const catData = catalog.rows[0];

    const grossVal = parseFloat(poData.gross_order_value) || 0;
    const netVal   = parseFloat(poData.net_negotiated_value) || 0;

    success(res, {
      // Supplier KPIs
      total_suppliers:          supData.total_suppliers,
      active_spend_suppliers:   spData.active_suppliers,
      avg_supplier_rating:      catData.avg_supplier_rating || 0,
      // Order KPIs
      total_purchase_orders:    poData.total_orders,
      po_delivery_rate_pct:     poData.delivery_rate_pct,
      po_pending_count:         poData.pending,
      po_cancelled_count:       poData.cancelled,
      gross_order_value:        poData.gross_order_value,
      net_negotiated_value:     poData.net_negotiated_value,
      total_savings:            (grossVal - netVal).toFixed(2),
      total_defective_units:    poData.total_defective_units,
      // Spend KPIs
      total_spend:              spData.total_spend,
      total_transactions:       spData.total_transactions,
      avg_transaction_value:    spData.avg_transaction,
      active_buyers:            spData.active_buyers,
      // Supply Chain KPIs
      platform_reliability:     sceData.platform_reliability_score,
      avg_defect_rate:          sceData.avg_defect_rate,
      avg_lead_time_days:       sceData.avg_lead_time_days,
      avg_satisfaction:         sceData.avg_satisfaction,
      // AI KPIs
      ai_memory_entries:        memory.rows[0].memory_entries,
      ai_total_decisions:       decisions.rows[0].total_decisions,
      ai_approved_decisions:    decisions.rows[0].approved_decisions,
    });
  } catch (err) { next(err); }
});

// ── GET /api/dashboard/spend-by-category ─────────────────────────────────────
router.get('/spend-by-category', async (req, res, next) => {
  try {
    const [catRes, totalRes] = await Promise.all([
      query(`SELECT product_category,
                    COUNT(*) AS transactions,
                    ROUND(SUM(total_cost), 2) AS total_spend,
                    ROUND(AVG(total_cost), 2) AS avg_spend
             FROM fact_spend_transactions
             GROUP BY product_category
             ORDER BY total_spend DESC`),
      query(`SELECT SUM(total_cost) AS grand_total FROM fact_spend_transactions`),
    ]);
    const grand = parseFloat(totalRes.rows[0]?.grand_total) || 1;
    const rows = catRes.rows.map(r => ({
      ...r,
      total_spend: parseFloat(r.total_spend),
      avg_spend: parseFloat(r.avg_spend),
      transactions: parseInt(r.transactions),
      spend_pct: parseFloat((parseFloat(r.total_spend) / grand * 100).toFixed(2)),
    }));
    success(res, rows, { total: rows.length });
  } catch (err) { next(err); }
});

// ── GET /api/dashboard/supplier-performance ───────────────────────────────────
router.get('/supplier-performance', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT
        s.supplier_id, s.supplier_name,
        ROUND(AVG(sce.supplier_reliability_score)::NUMERIC, 3) AS reliability_score,
        ROUND(AVG(sce.defect_rate_pct)::NUMERIC, 4)            AS avg_defect_rate,
        ROUND(AVG(sce.lead_time_days)::NUMERIC, 1)             AS avg_lead_time,
        ROUND(AVG(sce.delivery_satisfaction_score)::NUMERIC, 3) AS satisfaction_score,
        COUNT(DISTINCT po.purchase_order_id)::INT              AS total_orders,
        ROUND(SUM(COALESCE(txn.total_cost, 0))::NUMERIC, 2)   AS total_spend,
        -- composite performance score (0-100)
        ROUND((
          COALESCE(AVG(sce.supplier_reliability_score), 0) * 40 +
          (1 - COALESCE(AVG(sce.defect_rate_pct), 0) / 100) * 30 +
          COALESCE(AVG(sce.delivery_satisfaction_score), 0) * 30
        ) * 100, 1) AS performance_score
      FROM dim_suppliers s
      LEFT JOIN fact_supply_chain_events sce ON sce.supplier_id = s.supplier_id
      LEFT JOIN fact_purchase_orders po      ON po.supplier_id  = s.supplier_id
      LEFT JOIN fact_spend_transactions txn  ON txn.supplier_id = s.supplier_id
      GROUP BY s.supplier_id, s.supplier_name
      HAVING COUNT(sce.supply_chain_event_id) > 0
      ORDER BY performance_score DESC
      LIMIT 20
    `);
    success(res, result.rows, { total: result.rows.length });
  } catch (err) { next(err); }
});

// ── GET /api/dashboard/inventory-overview ────────────────────────────────────
router.get('/inventory-overview', async (req, res, next) => {
  try {
    const [totals, byLabel, leadTimeDist, reliabilityDist] = await Promise.all([
      query(`SELECT
               ROUND(AVG(raw_material_availability_units)::NUMERIC, 0)  AS avg_raw_material,
               ROUND(SUM(raw_material_availability_units)::NUMERIC, 0)  AS total_raw_material,
               ROUND(AVG(production_capacity_units)::NUMERIC, 0)        AS avg_production_capacity,
               ROUND(AVG(machine_utilization_pct)::NUMERIC, 2)          AS avg_machine_util,
               ROUND(AVG(forecasted_demand_units)::NUMERIC, 0)          AS avg_demand,
               ROUND(AVG(lead_time_days)::NUMERIC, 1)                   AS avg_lead_time,
               COUNT(CASE WHEN delivery_delay_days > 0 THEN 1 END)::INT AS delayed_deliveries,
               COUNT(*)::INT                                             AS total_events
             FROM fact_supply_chain_events`),
      query(`SELECT cost_optimization_label, COUNT(*)::INT AS count,
                    ROUND(AVG(total_cost)::NUMERIC, 2) AS avg_cost
             FROM fact_supply_chain_events GROUP BY cost_optimization_label`),
      query(`SELECT
               CASE WHEN lead_time_days <= 3 THEN '1-3 days'
                    WHEN lead_time_days <= 7 THEN '4-7 days'
                    WHEN lead_time_days <= 14 THEN '8-14 days'
                    ELSE '15+ days'
               END AS bucket, COUNT(*)::INT AS count
             FROM fact_supply_chain_events WHERE lead_time_days IS NOT NULL GROUP BY 1 ORDER BY MIN(lead_time_days)`),
      query(`SELECT
               CASE WHEN supplier_reliability_score >= 0.9  THEN 'Excellent'
                    WHEN supplier_reliability_score >= 0.75 THEN 'Good'
                    WHEN supplier_reliability_score >= 0.6  THEN 'Average'
                    ELSE 'Poor'
               END AS tier, COUNT(*)::INT AS count
             FROM fact_supply_chain_events WHERE supplier_reliability_score IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`),
    ]);
    success(res, {
      totals: totals.rows[0],
      cost_label_breakdown: byLabel.rows,
      lead_time_distribution: leadTimeDist.rows,
      reliability_tiers: reliabilityDist.rows,
    });
  } catch (err) { next(err); }
});

// ── GET /api/dashboard/order-trends ──────────────────────────────────────────
router.get('/order-trends', async (req, res, next) => {
  try {
    const [monthly, statusTrend, categoryTrend, topSuppliers] = await Promise.all([
      query(`SELECT DATE_TRUNC('month', order_date)::DATE AS month,
                    COUNT(*)::INT                             AS orders,
                    ROUND(SUM(quantity * negotiated_price)::NUMERIC, 2) AS spend
             FROM fact_purchase_orders WHERE order_date IS NOT NULL
             GROUP BY 1 ORDER BY 1 ASC`),
      query(`SELECT order_status, COUNT(*)::INT AS count FROM fact_purchase_orders GROUP BY order_status`),
      query(`SELECT product_category, COUNT(*)::INT AS count,
                    ROUND(SUM(quantity * unit_price)::NUMERIC, 2) AS value
             FROM fact_purchase_orders GROUP BY product_category ORDER BY count DESC LIMIT 8`),
      query(`SELECT supplier_name, COUNT(*)::INT AS orders,
                    ROUND(SUM(quantity * negotiated_price)::NUMERIC, 2) AS spend
             FROM fact_purchase_orders GROUP BY supplier_name ORDER BY spend DESC LIMIT 10`),
    ]);
    success(res, {
      monthly_trend: monthly.rows,
      status_breakdown: statusTrend.rows,
      category_breakdown: categoryTrend.rows,
      top_suppliers: topSuppliers.rows,
    });
  } catch (err) { next(err); }
});

module.exports = router;
