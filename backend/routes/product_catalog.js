/**
 * Product Catalog Routes
 * GET    /api/product-catalog
 * GET    /api/product-catalog/:id
 * POST   /api/product-catalog
 * PUT    /api/product-catalog/:id
 * DELETE /api/product-catalog/:id
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── GET /api/product-catalog ──────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const {
      page = 1, limit = 50, supplier_id, category_l1, search,
      min_price, max_price, country, is_assured, sort = 'product_id', order = 'asc'
    } = req.query;

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = [];
    const params = [];

    if (supplier_id)  { params.push(supplier_id);         conditions.push(`supplier_id = $${params.length}`); }
    if (category_l1)  { params.push(`%${category_l1}%`);  conditions.push(`product_category_l1 ILIKE $${params.length}`); }
    if (search)       { params.push(`%${search}%`);        conditions.push(`(product_name ILIKE $${params.length} OR generic_name ILIKE $${params.length})`); }
    if (min_price)    { params.push(parseFloat(min_price)); conditions.push(`unit_price >= $${params.length}`); }
    if (max_price)    { params.push(parseFloat(max_price)); conditions.push(`unit_price <= $${params.length}`); }
    if (country)      { params.push(`%${country}%`);       conditions.push(`country_of_origin ILIKE $${params.length}`); }
    if (is_assured !== undefined) { params.push(is_assured === 'true'); conditions.push(`is_assured_seller = $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const allowedSorts = ['product_id','product_name','unit_price','avg_rating','supplier_name','supplier_rating'];
    const sortCol = allowedSorts.includes(sort) ? sort : 'product_id';
    const orderDir = order === 'desc' ? 'DESC' : 'ASC';
    params.push(parseInt(limit), offset);

    const [rows, countRes] = await Promise.all([
      query(`SELECT * FROM dim_product_catalog ${where} ORDER BY ${sortCol} ${orderDir} LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      query(`SELECT COUNT(*)::INT as count FROM dim_product_catalog ${where}`, params.slice(0, params.length - 2)),
    ]);

    success(res, rows.rows, { total: countRes.rows[0].count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) { next(err); }
});

// ── GET /api/product-catalog/analytics/summary ────────────────────────────────
router.get('/analytics/summary', async (req, res, next) => {
  try {
    const [overview, byCategory, byCountry, priceRanges] = await Promise.all([
      query(`SELECT COUNT(*)::INT AS total_products,
                    COUNT(DISTINCT supplier_id)::INT AS unique_suppliers,
                    ROUND(AVG(unit_price)::NUMERIC, 2) AS avg_price,
                    ROUND(MAX(unit_price)::NUMERIC, 2) AS max_price,
                    ROUND(MIN(unit_price)::NUMERIC, 2) AS min_price,
                    ROUND(AVG(avg_rating)::NUMERIC, 2) AS avg_rating,
                    COUNT(CASE WHEN is_assured_seller THEN 1 END)::INT AS assured_count
             FROM dim_product_catalog`),
      query(`SELECT product_category_l1, COUNT(*)::INT AS count, ROUND(AVG(unit_price)::NUMERIC,2) AS avg_price
             FROM dim_product_catalog GROUP BY product_category_l1 ORDER BY count DESC LIMIT 10`),
      query(`SELECT country_of_origin, COUNT(*)::INT AS count FROM dim_product_catalog GROUP BY country_of_origin ORDER BY count DESC LIMIT 10`),
      query(`SELECT
               CASE WHEN unit_price < 100 THEN 'Budget (<100)'
                    WHEN unit_price < 500 THEN 'Mid-Range (100-500)'
                    WHEN unit_price < 2000 THEN 'Premium (500-2000)'
                    ELSE 'Luxury (>2000)'
               END AS price_range, COUNT(*)::INT AS count
             FROM dim_product_catalog WHERE unit_price IS NOT NULL GROUP BY 1 ORDER BY 2 DESC`),
    ]);
    success(res, { overview: overview.rows[0], by_category: byCategory.rows, by_country: byCountry.rows, price_ranges: priceRanges.rows });
  } catch (err) { next(err); }
});

// ── GET /api/product-catalog/:id ──────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM dim_product_catalog WHERE product_id=$1', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Product not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── POST /api/product-catalog ─────────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const { product_id, product_name, supplier_id, unit_price, currency, product_category_l1 } = req.body;
    if (!product_id || !product_name) return res.status(400).json({ success: false, error: { message: 'product_id and product_name required', status: 400 } });
    const result = await query(`
      INSERT INTO dim_product_catalog (product_id, product_name, supplier_id, unit_price, currency, product_category_l1)
      VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (product_id) DO UPDATE SET product_name=EXCLUDED.product_name, unit_price=EXCLUDED.unit_price, updated_at=NOW()
      RETURNING *
    `, [product_id, product_name, supplier_id, unit_price, currency, product_category_l1]);
    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── PUT /api/product-catalog/:id ──────────────────────────────────────────────
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { product_name, unit_price, avg_rating } = req.body;
    const result = await query(`
      UPDATE dim_product_catalog SET
        product_name = COALESCE($1, product_name),
        unit_price   = COALESCE($2, unit_price),
        avg_rating   = COALESCE($3, avg_rating),
        updated_at   = NOW()
      WHERE product_id = $4 RETURNING *
    `, [product_name, unit_price, avg_rating, id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, result.rows[0]);
  } catch (err) { next(err); }
});

// ── DELETE /api/product-catalog/:id ──────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM dim_product_catalog WHERE product_id=$1 RETURNING product_id', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Not found', status: 404 } });
    success(res, { deleted: result.rows[0].product_id });
  } catch (err) { next(err); }
});

module.exports = router;
