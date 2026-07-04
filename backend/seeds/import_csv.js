/**
 * ProcureMind AI — CSV Seed Importer
 * Works with PostgreSQL and SQLite (auto-detected)
 */
require('dotenv').config();
const fs   = require('fs');
const path = require('path');
const csv  = require('csv-parser');
const os   = require('os');

// ── Resolve CSV paths ──────────────────────────────────────────────────────────
const DOWNLOADS = path.join(os.homedir(), 'Downloads');

function resolveCsv(filename) {
  const candidates = [
    path.join(__dirname, '../../data', filename),
    path.join(__dirname, '../data', filename),
    path.join(DOWNLOADS, filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`CSV not found: ${filename}\nChecked:\n  ${candidates.join('\n  ')}`);
}

// ── CSV parser ─────────────────────────────────────────────────────────────────
function parseCSV(filePath) {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', row => rows.push(row))
      .on('end',  () => resolve(rows))
      .on('error', reject);
  });
}

// ── Sanitizers ─────────────────────────────────────────────────────────────────
const toStr  = v => (v == null || v === '') ? null : String(v).trim();
const toNum  = v => (v == null || v === '' || isNaN(Number(v))) ? null : Number(v);
const toDate = v => {
  if (!v || v === '') return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
};
const toBool = v => {
  if (v == null || v === '') return null;
  return ['true','yes','1','True','Yes'].includes(String(v).trim()) ? 1 : 0;
};

// ── Detect engine ──────────────────────────────────────────────────────────────
async function detectEngine() {
  if (process.env.DB_ENGINE === 'sqlite') return 'sqlite';
  try {
    const { Pool } = require('pg');
    const config = {};
    if (process.env.DATABASE_URL) {
      config.connectionString = process.env.DATABASE_URL;
      if (process.env.DB_SSL !== 'false') config.ssl = { rejectUnauthorized: false };
    } else {
      config.host = process.env.DB_HOST || 'localhost';
      config.port = parseInt(process.env.DB_PORT) || 5432;
      config.database = process.env.DB_NAME || 'procuremind';
      config.user = process.env.DB_USER || 'procuremind_user';
      config.password = process.env.DB_PASSWORD || 'procuremind_pass';
    }
    config.connectionTimeoutMillis = 5000;
    const pool = new Pool(config);
    await pool.query('SELECT 1');
    await pool.end();
    return 'postgres';
  } catch {
    return 'sqlite';
  }
}

// ── PostgreSQL bulk upsert ─────────────────────────────────────────────────────
async function pgBulkUpsert(client, table, rows, conflictCol) {
  if (!rows.length) return 0;
  const BATCH = 200;
  let count = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const cols = Object.keys(batch[0]);
    const placeholders = batch.map((_, ri) =>
      `(${cols.map((_, ci) => `$${ri * cols.length + ci + 1}`).join(',')})`
    ).join(',');
    const values = batch.flatMap(row => cols.map(c => row[c]));
    const updateSet = cols
      .filter(c => c !== conflictCol)
      .map(c => `${c} = EXCLUDED.${c}`)
      .join(',');
    await client.query(
      `INSERT INTO ${table} (${cols.join(',')}) VALUES ${placeholders}
       ON CONFLICT (${conflictCol}) DO UPDATE SET ${updateSet}`,
      values
    );
    count += batch.length;
  }
  return count;
}

// ── SQLite bulk upsert ─────────────────────────────────────────────────────────
function sqliteBulkUpsert(db, table, rows) {
  if (!rows.length) return 0;
  const cols = Object.keys(rows[0]);
  const placeholders = cols.map(() => '?').join(',');
  const stmt = db.prepare(
    `INSERT OR REPLACE INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`
  );
  const insertMany = db.transaction(items => {
    for (const row of items) {
      stmt.run(cols.map(c => row[c]));
    }
  });
  insertMany(rows);
  return rows.length;
}

// ══════════════════════════════════════════════════════════════════════════════
// IMPORTERS
// ══════════════════════════════════════════════════════════════════════════════

async function importSuppliers(engine, client, db) {
  console.log('📦 Importing dim_suppliers...');
  const raw = await parseCSV(resolveCsv('dim_suppliers.csv'));
  const rows = raw.map(r => ({
    supplier_id:   toStr(r['Supplier_ID']),
    supplier_name: toStr(r['Supplier_Name']),
    source_system: toStr(r['Source_System']),
  })).filter(r => r.supplier_id);
  const count = engine === 'postgres'
    ? await pgBulkUpsert(client, 'dim_suppliers', rows, 'supplier_id')
    : sqliteBulkUpsert(db, 'dim_suppliers', rows);
  console.log(`   ✅ ${count} suppliers`);
  return count;
}

async function importPurchaseOrders(engine, client, db) {
  console.log('📦 Importing fact_purchase_orders...');
  const raw = await parseCSV(resolveCsv('fact_purchase_orders.csv'));
  const rows = raw.map(r => ({
    purchase_order_id:          toStr(r['Purchase_Order_ID']),
    purchase_order_id_original: toStr(r['Purchase_Order_ID_Original']),
    supplier_id:                toStr(r['Supplier_ID']),
    supplier_name:              toStr(r['Supplier_Name']),
    order_date:                 toDate(r['Order_Date']),
    delivery_date:              toDate(r['Delivery_Date']),
    product_category:           toStr(r['Product_Category']),
    order_status:               toStr(r['Order_Status']),
    quantity:                   toNum(r['Quantity']),
    unit_price:                 toNum(r['Unit_Price']),
    negotiated_price:           toNum(r['Negotiated_Price']),
    currency:                   toStr(r['Currency']),
    defective_units:            toNum(r['Defective_Units']),
    compliance_flag:            toStr(r['Compliance_Flag']),
    data_source:                toStr(r['Data_Source']),
  })).filter(r => r.purchase_order_id);
  const count = engine === 'postgres'
    ? await pgBulkUpsert(client, 'fact_purchase_orders', rows, 'purchase_order_id')
    : sqliteBulkUpsert(db, 'fact_purchase_orders', rows);
  console.log(`   ✅ ${count} purchase orders`);
  return count;
}

async function importSpendTransactions(engine, client, db) {
  console.log('📦 Importing fact_spend_transactions...');
  const raw = await parseCSV(resolveCsv('fact_spend_transactions.csv'));
  const rows = raw.map(r => ({
    transaction_id:          toStr(r['Transaction_ID']),
    transaction_id_original: toStr(r['Transaction_ID_Original']),
    supplier_id:             toStr(r['Supplier_ID']),
    supplier_name:           toStr(r['Supplier_Name']),
    buyer_name:              toStr(r['Buyer_Name']),
    product_name:            toStr(r['Product_Name']),
    product_category:        toStr(r['Product_Category']),
    quantity:                toNum(r['Quantity']),
    unit_price:              toNum(r['Unit_Price']),
    total_cost:              toNum(r['Total_Cost']),
    currency:                toStr(r['Currency']),
    order_date:              toDate(r['Order_Date']),
    data_source:             toStr(r['Data_Source']),
  })).filter(r => r.transaction_id);
  const count = engine === 'postgres'
    ? await pgBulkUpsert(client, 'fact_spend_transactions', rows, 'transaction_id')
    : sqliteBulkUpsert(db, 'fact_spend_transactions', rows);
  console.log(`   ✅ ${count} spend transactions`);
  return count;
}

async function importSupplyChainEvents(engine, client, db) {
  console.log('📦 Importing fact_supply_chain_events...');
  const raw = await parseCSV(resolveCsv('fact_supply_chain_events_upload_ready.csv'));
  const rows = raw.map(r => ({
    supply_chain_event_id:           toStr(r['Supply_Chain_Event_ID']),
    supplier_code_original:          toStr(r['Supplier_Code_Original']),
    raw_material_availability_units: toNum(r['Raw_Material_Availability_Units']),
    unit_price:                      toNum(r['Unit_Price']),
    lead_time_days:                  toNum(r['Lead_Time_Days']),
    supplier_reliability_score:      toNum(r['Supplier_Reliability_Score']),
    manufacturer_code:               toStr(r['Manufacturer_Code']),
    production_capacity_units:       toNum(r['Production_Capacity_Units']),
    machine_utilization_pct:         toNum(r['Machine_Utilization_Pct']),
    defect_rate_pct:                 toNum(r['Defect_Rate_Pct']),
    energy_cost_per_unit:            toNum(r['Energy_Cost_per_Unit']),
    logistics_code:                  toStr(r['Logistics_Code']),
    distance_to_market_km:           toNum(r['Distance_to_Market_KM']),
    fuel_cost_per_km:                toNum(r['Fuel_Cost_per_KM']),
    delivery_time_days:              toNum(r['Delivery_Time_Days']),
    vehicle_utilization_pct:         toNum(r['Vehicle_Utilization_Pct']),
    retailer_code:                   toStr(r['Retailer_Code']),
    forecasted_demand_units:         toNum(r['Forecasted_Demand_Units']),
    delivery_satisfaction_score:     toNum(r['Delivery_Satisfaction_Score']),
    total_cost:                      toNum(r['Total_Cost']),
    delivery_delay_days:             toNum(r['Delivery_Delay_Days']),
    cost_optimization_label:         toStr(r['Cost_Optimization_Label']),
    supplier_id:                     toStr(r['Supplier_ID']),
    data_quality_flag:               toStr(r['Data_Quality_Flag']),
    data_source:                     toStr(r['Data_Source']),
  })).filter(r => r.supply_chain_event_id);
  const count = engine === 'postgres'
    ? await pgBulkUpsert(client, 'fact_supply_chain_events', rows, 'supply_chain_event_id')
    : sqliteBulkUpsert(db, 'fact_supply_chain_events', rows);
  console.log(`   ✅ ${count} supply chain events`);
  return count;
}

async function importProductCatalog(engine, client, db) {
  console.log('📦 Importing dim_product_catalog...');
  const raw = await parseCSV(resolveCsv('dim_product_catalog_retail_reference.csv'));
  const rows = raw.map(r => ({
    product_id:               toStr(r['Product_ID']),
    product_id_original:      toStr(r['Product_ID_Original']),
    product_uid_original:     toStr(r['Product_UID_Original']),
    product_name:             toStr(r['Product_Name']),
    supplier_id:              toStr(r['Supplier_ID']),
    supplier_name:            toStr(r['Supplier_Name']),
    supplier_rating:          toNum(r['Supplier_Rating']),
    unit_price:               toNum(r['Unit_Price']),
    currency:                 toStr(r['Currency']),
    list_price_original_text: toStr(r['List_Price_Original_Text']),
    discount_pct_text:        toStr(r['Discount_Pct_Text']),
    is_assured_seller:        toBool(r['Is_Assured_Seller']),
    product_category_l1:      toStr(r['Product_Category_L1']),
    product_category_l2:      toStr(r['Product_Category_L2']),
    product_category_l3:      toStr(r['Product_Category_L3']),
    product_category_l4:      toStr(r['Product_Category_L4']),
    country_of_origin:        toStr(r['Country_of_Origin']),
    generic_name:             toStr(r['Generic_Name']),
    manufactured_by:          toStr(r['Manufactured_By']),
    avg_rating:               toNum(r['Avg_Rating']),
    reviews_count:            toNum(r['Reviews_Count']),
    ratings_count:            toNum(r['Ratings_Count']),
    scraped_date:             toStr(r['Scraped_Date']),
    data_source:              toStr(r['Data_Source']),
  })).filter(r => r.product_id);
  const count = engine === 'postgres'
    ? await pgBulkUpsert(client, 'dim_product_catalog', rows, 'product_id')
    : sqliteBulkUpsert(db, 'dim_product_catalog', rows);
  console.log(`   ✅ ${count} products`);
  return count;
}

// ── Main ───────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n🚀 ProcureMind AI — CSV Data Import\n');

  const engine = await detectEngine();
  console.log(`🗄️  Engine: ${engine.toUpperCase()}\n`);

  if (engine === 'postgres') {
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
    const pool = new Pool(config);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const totals = {};
      totals.suppliers      = await importSuppliers('postgres', client, null);
      totals.purchaseOrders = await importPurchaseOrders('postgres', client, null);
      totals.spendTxns      = await importSpendTransactions('postgres', client, null);
      totals.scEvents       = await importSupplyChainEvents('postgres', client, null);
      totals.products       = await importProductCatalog('postgres', client, null);
      await client.query('COMMIT');
      printSummary(totals);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  } else {
    const Database = require('better-sqlite3');
    const dbPath = path.join(__dirname, '..', 'procuremind.sqlite');
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    try {
      const totals = {};
      totals.suppliers      = await importSuppliers('sqlite', null, db);
      totals.purchaseOrders = await importPurchaseOrders('sqlite', null, db);
      totals.spendTxns      = await importSpendTransactions('sqlite', null, db);
      totals.scEvents       = await importSupplyChainEvents('sqlite', null, db);
      totals.products       = await importProductCatalog('sqlite', null, db);
      printSummary(totals);
    } finally {
      db.close();
    }
  }
}

function printSummary(t) {
  console.log('\n📊 Import Summary:');
  console.log(`   Suppliers:           ${t.suppliers}`);
  console.log(`   Purchase Orders:     ${t.purchaseOrders}`);
  console.log(`   Spend Transactions:  ${t.spendTxns}`);
  console.log(`   Supply Chain Events: ${t.scEvents}`);
  console.log(`   Products:            ${t.products}`);
  console.log(`   Total rows:          ${Object.values(t).reduce((a,b)=>a+b,0)}`);
  console.log('\n✅ All CSV data imported successfully!\n');
}

main().catch(err => {
  console.error('\n❌ Import failed:', err.message);
  process.exit(1);
});
