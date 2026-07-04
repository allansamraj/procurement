/**
 * Suppliers Routes — CRUD + search + vendor performance
 * GET    /api/suppliers
 * GET    /api/suppliers/:id
 * POST   /api/suppliers
 * PUT    /api/suppliers/:id
 * DELETE /api/suppliers/:id
 * GET    /api/vendor-performance
 */
const router = require('express').Router();
const { query } = require('../db');

// ── Helper ────────────────────────────────────────────────────────────────────
const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/suppliers ────────────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const {
      page = 1, limit = 50, search, source_system, sort = 'supplier_id', order = 'asc'
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(s.supplier_name ILIKE $${params.length} OR s.supplier_id ILIKE $${params.length})`);
    }
    if (source_system) {
      params.push(source_system);
      conditions.push(`s.source_system = $${params.length}`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const allowedSorts = ['supplier_id','supplier_name','source_system','po_count','total_spend'];
    const sortCol = allowedSorts.includes(sort) ? sort : 'supplier_id';
    const orderDir = order === 'desc' ? 'DESC' : 'ASC';

    params.push(parseInt(limit), offset);

    const sql = `
      SELECT
        s.*,
        COUNT(DISTINCT po.purchase_order_id)::INT  AS po_count,
        COUNT(DISTINCT txn.transaction_id)::INT     AS txn_count,
        ROUND(SUM(COALESCE(txn.total_cost, 0))::NUMERIC, 2) AS total_spend,
        ROUND(AVG(sce.supplier_reliability_score)::NUMERIC, 4) AS avg_reliability_score
      FROM dim_suppliers s
      LEFT JOIN fact_purchase_orders po ON po.supplier_id = s.supplier_id
      LEFT JOIN fact_spend_transactions txn ON txn.supplier_id = s.supplier_id
      LEFT JOIN fact_supply_chain_events sce ON sce.supplier_id = s.supplier_id
      ${where}
      GROUP BY s.supplier_id, s.supplier_name, s.source_system, s.created_at, s.updated_at
      ORDER BY ${sortCol} ${orderDir}
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `;

    const countSql = `SELECT COUNT(*)::INT AS count FROM dim_suppliers s ${where}`;

    const [rows, countRes] = await Promise.all([
      query(sql, params),
      query(countSql, params.slice(0, params.length - 2)),
    ]);

    const total = parseInt(countRes.rows[0]?.count || 0);

    success(res, rows.rows, {
      total,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(total / parseInt(limit)),
    });
  } catch (err) { next(err); }
});

// ── GET /api/suppliers/:id ────────────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const [supplier, orders, transactions, scEvents] = await Promise.all([
      query('SELECT * FROM dim_suppliers WHERE supplier_id = $1', [id]),
      query('SELECT * FROM fact_purchase_orders WHERE supplier_id = $1 ORDER BY order_date DESC LIMIT 10', [id]),
      query('SELECT * FROM fact_spend_transactions WHERE supplier_id = $1 ORDER BY order_date DESC LIMIT 10', [id]),
      query(`SELECT AVG(supplier_reliability_score) AS avg_reliability,
                    AVG(lead_time_days) AS avg_lead_time,
                    AVG(defect_rate_pct) AS avg_defect_rate,
                    AVG(delivery_satisfaction_score) AS avg_satisfaction,
                    COUNT(*) AS event_count
             FROM fact_supply_chain_events WHERE supplier_id = $1`, [id]),
    ]);

    if (!supplier.rows.length) return res.status(404).json({ success: false, error: { message: 'Supplier not found', status: 404 } });

    success(res, {
      ...supplier.rows[0],
      recent_orders: orders.rows,
      recent_transactions: transactions.rows,
      performance_summary: scEvents.rows[0],
    });
  } catch (err) { next(err); }
});

// ── POST /api/suppliers ───────────────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const { supplier_id, supplier_name, source_system } = req.body;
    if (!supplier_id || !supplier_name) return res.status(400).json({ success: false, error: { message: 'supplier_id and supplier_name are required', status: 400 } });

    const result = await query(
      `INSERT INTO dim_suppliers (supplier_id, supplier_name, source_system)
       VALUES ($1, $2, $3)
       ON CONFLICT (supplier_id) DO UPDATE SET supplier_name=$2, source_system=$3, updated_at=NOW()
       RETURNING *`,
      [supplier_id, supplier_name, source_system || null]
    );
    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── PUT /api/suppliers/:id ────────────────────────────────────────────────────
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { supplier_name, source_system } = req.body;
    const result = await query(
      `UPDATE dim_suppliers SET supplier_name=COALESCE($1, supplier_name), source_system=COALESCE($2, source_system), updated_at=NOW()
       WHERE supplier_id=$3 RETURNING *`,
      [supplier_name, source_system, id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Supplier not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── DELETE /api/suppliers/:id ─────────────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query('DELETE FROM dim_suppliers WHERE supplier_id=$1 RETURNING supplier_id', [id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Supplier not found', status: 404 } });
    success(res, { deleted: result.rows[0].supplier_id });
  } catch (err) { next(err); }
});

// ── GET /api/vendor-performance ───────────────────────────────────────────────
router.get('/analytics/vendor-performance', async (req, res, next) => {
  try {
    const { limit = 20, min_score } = req.query;
    const params = [parseInt(limit)];
    const having = min_score ? `HAVING AVG(sce.supplier_reliability_score) >= $2` : '';
    if (min_score) params.push(parseFloat(min_score));

    const result = await query(`
      SELECT
        s.supplier_id,
        s.supplier_name,
        ROUND(AVG(sce.supplier_reliability_score)::NUMERIC, 4)   AS reliability_score,
        ROUND(AVG(sce.defect_rate_pct)::NUMERIC, 4)              AS avg_defect_rate,
        ROUND(AVG(sce.lead_time_days)::NUMERIC, 2)               AS avg_lead_time_days,
        ROUND(AVG(sce.delivery_time_days)::NUMERIC, 2)           AS avg_delivery_time,
        ROUND(AVG(sce.delivery_satisfaction_score)::NUMERIC, 4)  AS avg_satisfaction,
        ROUND(AVG(sce.machine_utilization_pct)::NUMERIC, 2)      AS avg_machine_util,
        COUNT(sce.supply_chain_event_id)::INT                    AS event_count,
        COUNT(po.purchase_order_id)::INT                         AS po_count,
        ROUND(SUM(COALESCE(po.quantity * po.negotiated_price, 0))::NUMERIC, 2) AS negotiated_value
      FROM dim_suppliers s
      INNER JOIN fact_supply_chain_events sce ON sce.supplier_id = s.supplier_id
      LEFT JOIN fact_purchase_orders po ON po.supplier_id = s.supplier_id
      GROUP BY s.supplier_id, s.supplier_name
      ${having}
      ORDER BY reliability_score DESC
      LIMIT $1
    `, params);

    success(res, result.rows, { total: result.rows.length });
  } catch (err) { next(err); }
});

module.exports = router;
