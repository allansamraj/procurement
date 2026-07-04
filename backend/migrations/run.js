/**
 * ProcureMind AI — Smart Migration Runner
 * Connects via DATABASE_URL (Neon/cloud) or individual DB_* vars, falls back to SQLite
 */
require('dotenv').config();
const fs   = require('fs');
const path = require('path');

async function runMigrations() {
  console.log('\n🔄 ProcureMind AI — Running Migrations...\n');

  // ── Try PostgreSQL first (via DATABASE_URL or individual vars) ───────────────
  if (process.env.DB_ENGINE !== 'sqlite') {
    try {
      const { Pool } = require('pg');

      const config = {};
      if (process.env.DATABASE_URL) {
        config.connectionString = process.env.DATABASE_URL;
        if (process.env.DB_SSL !== 'false') {
          config.ssl = { rejectUnauthorized: false };
        }
        console.log('🔗 Using DATABASE_URL (Neon/cloud)...');
      } else {
        config.host     = process.env.DB_HOST     || 'localhost';
        config.port     = parseInt(process.env.DB_PORT) || 5432;
        config.database = process.env.DB_NAME     || 'procuremind';
        config.user     = process.env.DB_USER     || 'procuremind_user';
        config.password = process.env.DB_PASSWORD || 'procuremind_pass';
        console.log(`🔗 Using ${config.host}:${config.port}/${config.database}...`);
      }
      config.connectionTimeoutMillis = 5000;

      const pool = new Pool(config);
      const client = await pool.connect();

      console.log('✅ PostgreSQL connected — applying schema...');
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

  // ── SQLite fallback ──────────────────────────────────────────────────────────
  const Database = require('better-sqlite3');
  const dbPath = path.join(__dirname, '..', 'procuremind.sqlite');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const sql = fs.readFileSync(path.join(__dirname, '002_sqlite_schema.sql'), 'utf8');
  const statements = sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0 && !s.startsWith('--'));

  for (const stmt of statements) {
    try {
      db.prepare(stmt).run();
    } catch (e) {
      if (!e.message.includes('already exists')) {
        console.warn(`  ⚠ ${e.message.slice(0, 80)}`);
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
