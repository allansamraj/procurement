/**
 * Enterprise Memory Routes (AI Context Store)
 * POST /api/memory       — Save enterprise memory
 * GET  /api/memory       — Get enterprise memory
 * DELETE /api/memory/:id — Delete a memory entry
 */
const router = require('express').Router();
const { query } = require('../db');

const success = (res, data, meta = {}) =>
  res.json({ success: true, data, meta, timestamp: new Date().toISOString() });

// ── POST /api/memory ──────────────────────────────────────────────────────────
router.post('/', async (req, res, next) => {
  try {
    const { session_id, role, content, metadata = {}, tags = [] } = req.body;
    if (!session_id || !role || !content) {
      return res.status(400).json({ success: false, error: { message: 'session_id, role, and content are required', status: 400 } });
    }
    if (!['user', 'assistant', 'system', 'tool'].includes(role)) {
      return res.status(400).json({ success: false, error: { message: 'role must be: user, assistant, system, or tool', status: 400 } });
    }
    const result = await query(`
      INSERT INTO enterprise_memory (session_id, role, content, metadata, tags)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `, [session_id, role, content, JSON.stringify(metadata), tags]);

    res.status(201).json({ success: true, data: result.rows[0], timestamp: new Date().toISOString() });
  } catch (err) { next(err); }
});

// ── GET /api/memory ───────────────────────────────────────────────────────────
router.get('/', async (req, res, next) => {
  try {
    const { session_id, role, tag, limit = 100, since } = req.query;
    const conditions = [];
    const params = [];

    if (session_id) { params.push(session_id); conditions.push(`session_id = $${params.length}`); }
    if (role)       { params.push(role);        conditions.push(`role = $${params.length}`); }
    if (tag)        { params.push(tag);         conditions.push(`$${params.length} = ANY(tags)`); }
    if (since)      { params.push(since);       conditions.push(`created_at >= $${params.length}`); }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(parseInt(limit));

    const result = await query(`
      SELECT * FROM enterprise_memory ${where}
      ORDER BY created_at ASC
      LIMIT $${params.length}
    `, params);

    // Group by session for structured output
    const sessions = {};
    for (const row of result.rows) {
      if (!sessions[row.session_id]) sessions[row.session_id] = [];
      sessions[row.session_id].push(row);
    }

    success(res, { messages: result.rows, sessions }, {
      total: result.rows.length,
      session_count: Object.keys(sessions).length,
    });
  } catch (err) { next(err); }
});

// ── GET /api/memory/:session_id ───────────────────────────────────────────────
router.get('/:session_id', async (req, res, next) => {
  try {
    const { session_id } = req.params;
    const { limit = 200 } = req.query;
    const result = await query(`
      SELECT * FROM enterprise_memory WHERE session_id=$1
      ORDER BY created_at ASC LIMIT $2
    `, [session_id, parseInt(limit)]);
    success(res, result.rows, { total: result.rows.length, session_id });
  } catch (err) { next(err); }
});

// ── DELETE /api/memory/:id ────────────────────────────────────────────────────
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM enterprise_memory WHERE id=$1 RETURNING id', [req.params.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, error: { message: 'Memory entry not found', status: 404 } });
    success(res, { deleted: result.rows[0].id });
  } catch (err) { next(err); }
});

// ── DELETE /api/memory/session/:session_id ────────────────────────────────────
router.delete('/session/:session_id', async (req, res, next) => {
  try {
    const result = await query('DELETE FROM enterprise_memory WHERE session_id=$1', [req.params.session_id]);
    success(res, { deleted_count: result.rowCount, session_id: req.params.session_id });
  } catch (err) { next(err); }
});

module.exports = router;
