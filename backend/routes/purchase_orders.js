/**
 * Purchase Orders Routes
 * GET    /api/purchase-orders
 * GET    /api/purchase-orders/:id
 * POST   /api/purchase-orders
 * PUT    /api/purchase-orders/:id
 * DELETE /api/purchase-orders/:id
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/purchase-orders ──────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const {
      page = 1, limit = 50, supplier_id, status, category,
      date_from, date_to, sort = 'order_date', order = 'desc',
      compliance_flag
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (supplier_id)     { params.push(supplier_id);         conditions.push(`po.supplier_id = $${params.length}`); }
    if (status)          { params.push(status);              conditions.push(`po.order_status ILIKE $${params.length}`); }
    if (category)        { params.push(`%${category}%`);     conditions.push(`po.product_category ILIKE $${params.length}`); }
    if (date_from)       { params.push(date_from);           conditions.push(`po.order_date >= $${params.length}`); }
    if (date_to)         { params.push(date_to);             conditions.push(`po.order_date <= $${params.length}`); }
    if (compliance_flag) { params.push(compliance_flag);     conditions.push(`po.compliance_flag = $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const allowedSorts = ['order_date','delivery_date','quantity','unit_price','negotiated_price','order_status','supplier_name'];
    const sortCol = allowedSorts.includes(sort) ? `po.${sort}` : 'po.order_date';
    const orderDir = order === 'asc' ? 'ASC' : 'DESC';

    params.push(parseInt(limit), offset);

    const [rows, countRes] = await Promise.all([
      query(`
        SELECT po.*, s.source_system
        FROM fact_purchase_orders po
        LEFT JOIN dim_suppliers s ON s.supplier_id = po.supplier_id
        ${where}
        ORDER BY ${sortCol} ${orderDir}
        LIMIT $${params.length - 1} OFFSET $${params.length}
      `, params),
      query(`SELECT COUNT(*)::INT as count FROM fact_purchase_orders po ${where}`, params.slice(0, params.length - 2)),
    ]);

    success(res, rows.rows, {
      total: countRes.rows[0].count,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countRes.rows[0].count / parseInt(limit)),
    });
  } catch (err) { next(err); }
});

// ── GET /api/purchase-orders/stats ───────────────────────────────────────────
router.get('/stats/summary', async (req, res, next) => {
  try {
    const [statusBreakdown, categoryBreakdown, monthly, savings] = await Promise.all([
      query(`SELECT order_status, COUNT(*)::INT as count,
                    ROUND(SUM(quantity * unit_price)::NUMERIC, 2) as total_value
             FROM fact_purchase_orders GROUP BY order_status ORDER BY count DESC`),
      query(`SELECT product_category, COUNT(*)::INT as count,
                    ROUND(AVG(unit_price)::NUMERIC, 2) as avg_price
             FROM fact_purchase_orders GROUP BY product_category ORDER BY count DESC`),
      query(`SELECT DATE_TRUNC('month', order_date)::DATE as month, COUNT(*)::INT as count,
                    ROUND(SUM(quantity * negotiated_price)::NUMERIC, 2) as total_spend
             FROM fact_purchase_orders WHERE order_date IS NOT NULL
             GROUP BY 1 ORDER BY 1 DESC LIMIT 12`),
      query(`SELECT ROUND(SUM((unit_price - negotiated_price) * quantity)::NUMERIC, 2) AS total_savings,
                    ROUND(AVG(unit_price)::NUMERIC, 2) AS avg_unit_price,
                    ROUND(AVG(negotiated_price)::NUMERIC, 2) AS avg_negotiated_price,
                    ROUND(AVG(CASE WHEN unit_price > 0 THEN (unit_price - negotiated_price)/unit_price * 100 END)::NUMERIC, 2) AS avg_discount_pct
             FROM fact_purchase_orders WHERE negotiated_price IS NOT NULL`),
    ]);

    success(res, {
      status_breakdown: statusBreakdown.rows,
      category_breakdown: categoryBreakdown.rows,
      monthly_trend: monthly.rows,
      savings_analysis: savings.rows[0],
    });
  } catch (err) { next(err); }
});

// ── GET /api/purchase-orders/:id ──────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT po.*, s.supplier_name as supplier_display_name, s.source_system
      FROM fact_purchase_orders po
      LEFT JOIN dim_suppliers s ON s.supplier_id = po.supplier_id
      WHERE po.purchase_order_id = $1
    `, [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Purchase order not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── POST /api/purchase-orders ─────────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const {
      purchase_order_id, supplier_id, supplier_name, order_date, delivery_date,
      product_category, order_status, quantity, unit_price, negotiated_price,
      currency, defective_units, compliance_flag
    } = req.body;
    if (!purchase_order_id) return res.status(400).json({ success: false, error: { message: 'purchase_order_id is required', status: 400 } });
    const result = await query(`
      INSERT INTO fact_purchase_orders
        (purchase_order_id, supplier_id, supplier_name, order_date, delivery_date,
         product_category, order_status, quantity, unit_price, negotiated_price,
         currency, defective_units, compliance_flag)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (purchase_order_id) DO UPDATE SET
        supplier_id=EXCLUDED.supplier_id, order_status=EXCLUDED.order_status,
        updated_at=NOW()
      RETURNING *
    `, [purchase_order_id, supplier_id, supplier_name, order_date, delivery_date,
        product_category, order_status, quantity, unit_price, negotiated_price,
        currency, defective_units, compliance_flag]);
    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── PUT /api/purchase-orders/:id ──────────────────────────────────────────────
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { order_status, delivery_date, defective_units, compliance_flag } = req.body;
    const result = await query(`
      UPDATE fact_purchase_orders
      SET order_status   = COALESCE($1, order_status),
          delivery_date  = COALESCE($2, delivery_date),
          defective_units= COALESCE($3, defective_units),
          compliance_flag= COALESCE($4, compliance_flag),
          updated_at     = NOW()
      WHERE purchase_order_id = $5 RETURNING *
    `, [order_status, delivery_date, defective_units, compliance_flag, id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── DELETE /api/purchase-orders/:id ──────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM fact_purchase_orders WHERE purchase_order_id=$1 RETURNING purchase_order_id', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, { deleted: result.rows[0].purchase_order_id });
  } catch (err) { next(err); }
});

module.exports = router;
