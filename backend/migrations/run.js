/**
 * ProcureMind AI — Smart Migration Runner
 * Auto-detects PostgreSQL or SQLite and runs the right schema
 */
require('dotenv').config();
const fs   = require('fs');
const path = require('path');

async function runMigrations() {
  console.log('\n🔄 ProcureMind AI — Running Migrations...\n');

  // ── Try PostgreSQL first ────────────────────────────────────────────────────
  if (process.env.DB_ENGINE !== 'sqlite') {
    try {
      const { Pool } = require('pg');
      const pool = new Pool({
        host:     process.env.DB_HOST     || 'localhost',
        port:     parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME     || 'procuremind',
        user:     process.env.DB_USER     || 'procuremind_user',
        password: process.env.DB_PASSWORD || 'procuremind_pass',
        connectionTimeoutMillis: 3000,
      });

      const client = await pool.connect();
      console.log('✅ PostgreSQL connected — running PG schema...');
      const sql = fs.readFileSync(path.join(__dirname, '001_create_tables.sql'), 'utf8');
      await client.query(sql);
      client.release();
      await pool.end();
      console.log('✅ PostgreSQL schema applied successfully!\n');
      return;
    } catch (err) {
      console.warn(`⚠️  PostgreSQL unavailable: ${err.message}`);
      console.warn('   → Switching to SQLite...\n');
    }
  }

  // ── SQLite fallback ─────────────────────────────────────────────────────────
  const Database = require('better-sqlite3');
  const dbPath = path.join(__dirname, '..', 'procuremind.sqlite');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const sql = fs.readFileSync(path.join(__dirname, '002_sqlite_schema.sql'), 'utf8');

  // Run each statement separately (SQLite requires it)
  const statements = sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'));

  for (const stmt of statements) {
    try {
      db.prepare(stmt).run();
    } catch (e) {
      if (!e.message.includes('already exists')) {
        console.warn(`  ⚠ Statement warning: ${e.message.slice(0, 80)}`);
      }
    }
  }

  db.close();
  console.log(`✅ SQLite schema applied: ${dbPath}\n`);
}

runMigrations().catch(err => {
  console.error('❌ Migration failed:', err.message);
  process.exit(1);
});
