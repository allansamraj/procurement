/**
 * Procurement Decisions Routes (AI Decision Store)
 * POST /api/decisions        — Save procurement decision
 * GET  /api/decisions        — Get procurement history
 * GET  /api/decisions/:id    — Get single decision
 * PUT  /api/decisions/:id    — Update decision status
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── POST /api/decisions ───────────────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const {
      decision_type, context = {}, outcome, ai_reasoning, confidence_score,
      supplier_id, purchase_order_id, status = 'pending', created_by
    } = req.body;

    if (!decision_type) return res.status(400).json({ success: false, error: { message: 'decision_type is required', status: 400 } });

    const result = await query(`
      INSERT INTO procurement_decisions
        (decision_type, context, outcome, ai_reasoning, confidence_score,
         supplier_id, purchase_order_id, status, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *
    `, [
      decision_type, JSON.stringify(context), outcome, ai_reasoning,
      confidence_score, supplier_id || null, purchase_order_id || null, status, created_by
    ]);

    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── GET /api/decisions ────────────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 50, decision_type, status, supplier_id, since } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (decision_type) { params.push(`%${decision_type}%`); conditions.push(`decision_type ILIKE $${params.length}`); }
    if (status)        { params.push(status);                conditions.push(`status = $${params.length}`); }
    if (supplier_id)   { params.push(supplier_id);           conditions.push(`supplier_id = $${params.length}`); }
    if (since)         { params.push(since);                 conditions.push(`created_at >= $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), offset);

    const [rows, countRes] = await Promise.all([
      query(`
        SELECT d.*, s.supplier_name, po.purchase_order_id_original
        FROM procurement_decisions d
        LEFT JOIN dim_suppliers s ON s.supplier_id = d.supplier_id
        LEFT JOIN fact_purchase_orders po ON po.purchase_order_id = d.purchase_order_id
        ${where}
        ORDER BY d.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}
      `, params),
      query(`SELECT COUNT(*)::INT as count FROM procurement_decisions ${where}`, params.slice(0, params.length - 2)),
    ]);

    success(res, rows.rows, {
      total: countRes.rows[0].count,
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countRes.rows[0].count / parseInt(limit)),
    });
  } catch (err) { next(err); }
});

// ── GET /api/decisions/stats/overview ─────────────────────────────────────────
router.get('/stats/overview', async (req, res, next) => {
  try {
    const [totals, byType, byStatus, timeline] = await Promise.all([
      query(`SELECT COUNT(*)::INT AS total,
                    ROUND(AVG(confidence_score)::NUMERIC, 3) AS avg_confidence,
                    COUNT(CASE WHEN status='approved' THEN 1 END)::INT AS approved,
                    COUNT(CASE WHEN status='rejected' THEN 1 END)::INT AS rejected,
                    COUNT(CASE WHEN status='pending' THEN 1 END)::INT AS pending
             FROM procurement_decisions`),
      query(`SELECT decision_type, COUNT(*)::INT AS count, ROUND(AVG(confidence_score)::NUMERIC,3) AS avg_confidence
             FROM procurement_decisions GROUP BY decision_type ORDER BY count DESC`),
      query(`SELECT status, COUNT(*)::INT AS count FROM procurement_decisions GROUP BY status`),
      query(`SELECT DATE_TRUNC('day', created_at)::DATE AS day, COUNT(*)::INT AS decisions
             FROM procurement_decisions GROUP BY 1 ORDER BY 1 DESC LIMIT 30`),
    ]);
    success(res, {
      totals: totals.rows[0],
      by_type: byType.rows,
      by_status: byStatus.rows,
      daily_timeline: timeline.rows,
    });
  } catch (err) { next(err); }
});

// ── GET /api/decisions/:id ────────────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query(`
      SELECT d.*, s.supplier_name FROM procurement_decisions d
      LEFT JOIN dim_suppliers s ON s.supplier_id = d.supplier_id
      WHERE d.id=$1
    `, [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Decision not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── PUT /api/decisions/:id ────────────────────────────────────────────────────
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, outcome, ai_reasoning, confidence_score } = req.body;
    const result = await query(`
      UPDATE procurement_decisions SET
        status           = COALESCE($1, status),
        outcome          = COALESCE($2, outcome),
        ai_reasoning     = COALESCE($3, ai_reasoning),
        confidence_score = COALESCE($4, confidence_score),
        updated_at       = NOW()
      WHERE id = $5 RETURNING *
    `, [status, outcome, ai_reasoning, confidence_score, id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
