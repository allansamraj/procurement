/**
 * Spend Transactions & Spend Analysis Routes
 * GET  /api/spend-transactions
 * GET  /api/spend-transactions/:id
 * POST /api/spend-transactions
 * GET  /api/spend-analysis
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/spend-transactions ───────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const { page = 1, limit = 50, supplier_id, category, buyer_name, date_from, date_to } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (supplier_id) { params.push(supplier_id);     conditions.push(`supplier_id = $${params.length}`); }
    if (category)    { params.push(`%${category}%`); conditions.push(`product_category ILIKE $${params.length}`); }
    if (buyer_name)  { params.push(`%${buyer_name}%`); conditions.push(`buyer_name ILIKE $${params.length}`); }
    if (date_from)   { params.push(date_from);        conditions.push(`order_date >= $${params.length}`); }
    if (date_to)     { params.push(date_to);          conditions.push(`order_date <= $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit), offset);

    const [rows, countRes] = await Promise.all([
      query(`SELECT * FROM fact_spend_transactions ${where} ORDER BY order_date DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      query(`SELECT COUNT(*)::INT as count FROM fact_spend_transactions ${where}`, params.slice(0, params.length - 2)),
    ]);

    success(res, rows.rows, { total: countRes.rows[0].count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) { next(err); }
});

// ── GET /api/spend-transactions/:id ──────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM fact_spend_transactions WHERE transaction_id=$1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── POST /api/spend-transactions ──────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const { transaction_id, supplier_id, supplier_name, buyer_name, product_name,
            product_category, quantity, unit_price, total_cost, currency, order_date } = req.body;
    if (!transaction_id) return res.status(400).json({ success: false, error: { message: 'transaction_id is required', status: 400 } });
    const result = await query(`
      INSERT INTO fact_spend_transactions
        (transaction_id, supplier_id, supplier_name, buyer_name, product_name,
         product_category, quantity, unit_price, total_cost, currency, order_date)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *
    `, [transaction_id, supplier_id, supplier_name, buyer_name, product_name,
        product_category, quantity, unit_price, total_cost, currency, order_date]);
    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── GET /api/spend-analysis ───────────────────────────────────────────────────
router.get('/analytics/spend-analysis', async (req, res, next) => {
  try {
    const { date_from, date_to } = req.query;
    const conditions = [];
    const params = [];
    if (date_from) { params.push(date_from); conditions.push(`order_date >= $${params.length}`); }
    if (date_to)   { params.push(date_to);   conditions.push(`order_date <= $${params.length}`); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [overview, byCategory, bySupplier, byMonth, byBuyer, topProducts] = await Promise.all([
      query(`SELECT
               COUNT(*)::INT                                        AS total_transactions,
               ROUND(SUM(total_cost)::NUMERIC, 2)                  AS total_spend,
               ROUND(AVG(total_cost)::NUMERIC, 2)                  AS avg_transaction_value,
               ROUND(MAX(total_cost)::NUMERIC, 2)                  AS max_transaction,
               ROUND(MIN(total_cost)::NUMERIC, 2)                  AS min_transaction,
               COUNT(DISTINCT supplier_id)::INT                    AS unique_suppliers,
               COUNT(DISTINCT buyer_name)::INT                     AS unique_buyers
             FROM fact_spend_transactions ${where}`, params),

      query(`SELECT product_category,
                    COUNT(*)::INT                            AS transaction_count,
                    ROUND(SUM(total_cost)::NUMERIC, 2)      AS total_spend,
                    ROUND(AVG(total_cost)::NUMERIC, 2)      AS avg_spend,
                    ROUND(SUM(quantity)::NUMERIC, 0)        AS total_qty
             FROM fact_spend_transactions ${where}
             GROUP BY product_category ORDER BY total_spend DESC`, params),

      query(`SELECT supplier_name,
                    COUNT(*)::INT                            AS transaction_count,
                    ROUND(SUM(total_cost)::NUMERIC, 2)      AS total_spend,
                    ROUND(AVG(total_cost)::NUMERIC, 2)      AS avg_spend
             FROM fact_spend_transactions ${where}
             GROUP BY supplier_name ORDER BY total_spend DESC LIMIT 15`, params),

      query(`SELECT strftime('%Y-%m-01', order_date) AS month,
                    COUNT(*) AS transaction_count,
                    ROUND(SUM(total_cost), 2) AS monthly_spend
             FROM fact_spend_transactions
             ${where ? where + ' AND' : 'WHERE'} order_date IS NOT NULL
             GROUP BY strftime('%Y-%m-01', order_date)
             ORDER BY month DESC LIMIT 12`, params),

      query(`SELECT buyer_name, COUNT(*)::INT AS orders, ROUND(SUM(total_cost)::NUMERIC, 2) AS total_spend
             FROM fact_spend_transactions ${where}
             GROUP BY buyer_name ORDER BY total_spend DESC LIMIT 10`, params),

      query(`SELECT product_name, product_category,
                    COUNT(*)::INT                            AS purchase_count,
                    ROUND(SUM(total_cost)::NUMERIC, 2)      AS total_spend
             FROM fact_spend_transactions ${where}
             GROUP BY product_name, product_category ORDER BY total_spend DESC LIMIT 10`, params),
    ]);

    success(res, {
      overview: overview.rows[0],
      spend_by_category: byCategory.rows,
      spend_by_supplier: bySupplier.rows,
      spend_by_month: byMonth.rows,
      top_buyers: byBuyer.rows,
      top_products: topProducts.rows,
    });
  } catch (err) { next(err); }
});

module.exports = router;
