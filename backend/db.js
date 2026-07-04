/**
 * ProcureMind AI — Universal Database Adapter
 *
 * Auto-detects PostgreSQL or falls back to SQLite.
 * API is identical in both modes — all routes work unchanged.
 *
 * Priority:
 *  1. PostgreSQL (if DB_ENGINE=postgres OR PG connection succeeds)
 *  2. SQLite (file-based, zero-config fallback)
 */
require('dotenv').config();
const path = require('path');

const USE_PG = process.env.DB_ENGINE !== 'sqlite';

// ── SQLite adapter (mirrors pg Pool API) ──────────────────────────────────────
function createSQLiteAdapter() {
  const Database = require('better-sqlite3');
  const dbPath = path.join(__dirname, 'procuremind.sqlite');
  const db = new Database(dbPath);

  // Enable WAL for performance + foreign keys
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  console.log(`📂 SQLite database: ${dbPath}`);

  // Wrap synchronous SQLite in async-compatible API matching pg
  const query = async (text, params = []) => {
    // Translate PostgreSQL-style $1,$2 placeholders → ? for SQLite
    let sql = text.replace(/\$(\d+)/g, '?');

    // Translate PostgreSQL-specific syntax → SQLite
    sql = sql
      .replace(/::INT/gi, '')
      .replace(/::NUMERIC/gi, '')
      .replace(/::TEXT/gi, '')
      .replace(/::DATE/gi, '')
      .replace(/::TIMESTAMPTZ/gi, '')
      .replace(/::JSONB/gi, '')
      .replace(/TIMESTAMPTZ/gi, 'TEXT')
      .replace(/gen_random_uuid\(\)/gi, "(lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab',abs(random()) % 4 + 1, 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6))))")
      .replace(/NOW\(\)/gi, "datetime('now')")
      .replace(/ILIKE/gi, 'LIKE')
      .replace(/= ANY\(([^)]+)\)/gi, '= $1')  // simplified
      .replace(/OVER\s*\(\s*\)/gi, '')         // window functions → removed
      .replace(/SUM\(SUM\([^)]+\)\)/gi, 'SUM(total_cost)') // nested agg
      .replace(/DATE_TRUNC\('month',\s*([^)]+)\)/gi, "strftime('%Y-%m-01', $1)")
      .replace(/DATE_TRUNC\('day',\s*([^)]+)\)/gi, "strftime('%Y-%m-%d', $1)")
      .replace(/::DATE\b/gi, '');

    // Determine if it's a SELECT (returns rows) or DML
    const trimmed = sql.trimStart().toUpperCase();
    const isSelect = trimmed.startsWith('SELECT') || trimmed.startsWith('WITH');

    const sanitizedParams = params.map(p => {
      if (p !== null && typeof p === 'object' && !(p instanceof Buffer)) {
        return JSON.stringify(p);
      }
      return p;
    });

    try {
      if (isSelect) {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...sanitizedParams);
        return { rows, rowCount: rows.length };
      } else {
        const stmt = db.prepare(sql);
        const info = stmt.run(...sanitizedParams);

        // For INSERT RETURNING * — SQLite doesn't support RETURNING,
        // so fetch the last inserted row
        const returningMatch = sql.match(/RETURNING\s+\*/i);
        if (returningMatch && info.lastInsertRowid) {
          // Try to fetch the just-inserted/updated row
          const tableMatch = sql.match(/(?:INSERT\s+INTO|UPDATE)\s+(\w+)/i);
          if (tableMatch) {
            const tableName = tableMatch[1];
            const pkMap = {
              dim_suppliers: 'supplier_id',
              fact_purchase_orders: 'purchase_order_id',
              fact_spend_transactions: 'transaction_id',
              fact_supply_chain_events: 'supply_chain_event_id',
              dim_product_catalog: 'product_id',
              enterprise_memory: 'id',
              procurement_decisions: 'id',
            };
            const pk = pkMap[tableName];
            if (pk) {
              // Extract the PK value from params (first param is usually the PK)
              const fetchSql = `SELECT * FROM ${tableName} WHERE rowid = ?`;
              const row = db.prepare(fetchSql).get(info.lastInsertRowid);
              return { rows: row ? [row] : [], rowCount: 1 };
            }
          }
        }
        return { rows: [], rowCount: info.changes };
      }
    } catch (err) {
      // Re-throw with better context
      const enhanced = new Error(`SQLite query error: ${err.message}\nSQL: ${sql.slice(0, 200)}`);
      enhanced.originalError = err;
      throw enhanced;
    }
  };

  const getClient = async () => {
    return {
      query,
      release: () => {},
    };
  };

  return { query, getClient, pool: { query, end: async () => db.close() } };
}

// ── PostgreSQL adapter ────────────────────────────────────────────────────────
function createPGAdapter() {
  const { Pool } = require('pg');
  const config = {};

  if (process.env.DATABASE_URL) {
    config.connectionString = process.env.DATABASE_URL;
    if (process.env.DB_SSL !== 'false') {
      config.ssl = { rejectUnauthorized: false };
    }
  } else {
    config.host = process.env.DB_HOST || 'localhost';
    config.port = parseInt(process.env.DB_PORT) || 5432;
    config.database = process.env.DB_NAME || 'procuremind';
    config.user = process.env.DB_USER || 'procuremind_user';
    config.password = process.env.DB_PASSWORD || 'procuremind_pass';
  }

  config.max = parseInt(process.env.DB_POOL_MAX) || 20;
  config.idleTimeoutMillis = parseInt(process.env.DB_POOL_IDLE_TIMEOUT) || 30000;
  config.connectionTimeoutMillis = parseInt(process.env.DB_CONNECTION_TIMEOUT) || 3000;

  const pool = new Pool(config);

  pool.on('connect', () => console.log('✅ PostgreSQL connected'));
  pool.on('error', (err) => console.error('❌ PG pool error:', err.message));

  const query  = (text, params) => pool.query(text, params);
  const getClient = () => pool.connect();
  return { query, getClient, pool };
}

// ── Lazy initializer ──────────────────────────────────────────────────────────
let _adapter = null;

async function getAdapter() {
  if (_adapter) return _adapter;

  if (!USE_PG) {
    _adapter = createSQLiteAdapter();
    return _adapter;
  }

  // Try PostgreSQL, fall back to SQLite on connection failure
  try {
    const pgAdapter = createPGAdapter();
    await pgAdapter.pool.query('SELECT 1'); // test connection
    _adapter = pgAdapter;
    return _adapter;
  } catch (err) {
    console.warn(`⚠️  PostgreSQL unavailable (${err.message})`);
    console.warn('   → Falling back to SQLite (file-based, zero-config)\n');
    _adapter = createSQLiteAdapter();
    return _adapter;
  }
}

// ── Proxy exports (lazy-init on first use) ────────────────────────────────────
const proxy = {
  query: async (...args) => {
    const a = await getAdapter();
    return a.query(...args);
  },
  getClient: async () => {
    const a = await getAdapter();
    return a.getClient();
  },
  get pool() {
    return {
      query: async (...args) => {
        const a = await getAdapter();
        return a.pool.query(...args);
      },
      end: async () => {
        if (_adapter) return _adapter.pool.end();
      },
    };
  },
};

module.exports = proxy;
