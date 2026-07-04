/**
 * Supply Chain Events Routes
 * GET /api/supply-chain-events
 * GET /api/supply-chain-events/:id
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/supply-chain-events ──────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 50, supplier_id, cost_label, min_reliability } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (supplier_id)     { params.push(supplier_id);              conditions.push(`supplier_id = $${params.length}`); }
    if (cost_label)      { params.push(cost_label);               conditions.push(`cost_optimization_label ILIKE $${params.length}`); }
    if (min_reliability) { params.push(parseFloat(min_reliability)); conditions.push(`supplier_reliability_score >= $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), offset);

    const [rows, countRes] = await Promise.all([
      query(`SELECT * FROM fact_supply_chain_events ${where} ORDER BY supply_chain_event_id ASC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      query(`SELECT COUNT(*)::INT as count FROM fact_supply_chain_events ${where}`, params.slice(0, params.length - 2)),
    ]);

    success(res, rows.rows, { total: countRes.rows[0].count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) { next(err); }
});

// ── GET /api/supply-chain-events/analytics/inventory-overview ─────────────────
router.get('/analytics/inventory-overview', async (req, res, next) => {
  try {
    const [overview, byLabel, capacityUtil, reliability, topReliable, delayAnalysis] = await Promise.all([
      query(`SELECT
               COUNT(*)::INT                                        AS total_events,
               ROUND(AVG(supplier_reliability_score)::NUMERIC, 4)  AS avg_reliability,
               ROUND(AVG(defect_rate_pct)::NUMERIC, 4)             AS avg_defect_rate,
               ROUND(AVG(lead_time_days)::NUMERIC, 2)              AS avg_lead_time,
               ROUND(AVG(delivery_time_days)::NUMERIC, 2)          AS avg_delivery_time,
               ROUND(AVG(machine_utilization_pct)::NUMERIC, 2)     AS avg_machine_util,
               ROUND(SUM(raw_material_availability_units)::NUMERIC, 0) AS total_raw_material,
               ROUND(SUM(production_capacity_units)::NUMERIC, 0)   AS total_production_capacity,
               ROUND(AVG(forecasted_demand_units)::NUMERIC, 0)     AS avg_forecasted_demand
             FROM fact_supply_chain_events`),

      query(`SELECT cost_optimization_label, COUNT(*)::INT AS count,
                    ROUND(AVG(total_cost)::NUMERIC, 2) AS avg_cost,
                    ROUND(AVG(supplier_reliability_score)::NUMERIC, 4) AS avg_reliability
             FROM fact_supply_chain_events GROUP BY cost_optimization_label ORDER BY count DESC`),

      query(`SELECT
               CASE
                 WHEN machine_utilization_pct < 50 THEN 'Under-Utilized (<50%)'
                 WHEN machine_utilization_pct < 75 THEN 'Moderate (50-75%)'
                 WHEN machine_utilization_pct < 90 THEN 'Optimal (75-90%)'
                 ELSE 'Over-Utilized (>90%)'
               END AS utilization_bucket,
               COUNT(*)::INT AS count
             FROM fact_supply_chain_events WHERE machine_utilization_pct IS NOT NULL
             GROUP BY 1 ORDER BY 2 DESC`),

      query(`SELECT
               CASE
                 WHEN supplier_reliability_score < 0.6  THEN 'Low (<0.6)'
                 WHEN supplier_reliability_score < 0.75 THEN 'Medium (0.6-0.75)'
                 WHEN supplier_reliability_score < 0.9  THEN 'High (0.75-0.9)'
                 ELSE 'Excellent (≥0.9)'
               END AS reliability_bucket,
               COUNT(*)::INT AS count
             FROM fact_supply_chain_events WHERE supplier_reliability_score IS NOT NULL
             GROUP BY 1 ORDER BY 2 DESC`),

      query(`SELECT s.supplier_name, s.supplier_id,
                    ROUND(AVG(sce.supplier_reliability_score)::NUMERIC, 4) AS avg_reliability,
                    ROUND(AVG(sce.defect_rate_pct)::NUMERIC, 4)            AS avg_defect_rate,
                    COUNT(*)::INT                                           AS event_count
             FROM fact_supply_chain_events sce
             JOIN dim_suppliers s ON s.supplier_id = sce.supplier_id
             GROUP BY s.supplier_id, s.supplier_name
             ORDER BY avg_reliability DESC LIMIT 10`),

      query(`SELECT
               CASE
                 WHEN delivery_delay_days < 0 THEN 'Early'
                 WHEN delivery_delay_days = 0 THEN 'On-Time'
                 WHEN delivery_delay_days <= 3 THEN 'Slightly Late (1-3 days)'
                 WHEN delivery_delay_days <= 7 THEN 'Late (4-7 days)'
                 ELSE 'Very Late (>7 days)'
               END AS delay_category,
               COUNT(*)::INT AS count
             FROM fact_supply_chain_events WHERE delivery_delay_days IS NOT NULL
             GROUP BY 1 ORDER BY 2 DESC`),
    ]);

    success(res, {
      overview: overview.rows[0],
      cost_label_breakdown: byLabel.rows,
      capacity_utilization: capacityUtil.rows,
      reliability_distribution: reliability.rows,
      top_reliable_suppliers: topReliable.rows,
      delivery_delay_analysis: delayAnalysis.rows,
    });
  } catch (err) { next(err); }
});

// ── GET /api/supply-chain-events/:id ─────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM fact_supply_chain_events WHERE supply_chain_event_id=$1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
