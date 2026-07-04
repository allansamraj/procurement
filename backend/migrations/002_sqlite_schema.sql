-- ============================================================
-- ProcureMind AI — SQLite Schema (v2, ordered correctly)
-- Tables are created first, then indexes
-- ============================================================

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS dim_suppliers (
    supplier_id    TEXT PRIMARY KEY,
    supplier_name  TEXT NOT NULL,
    source_system  TEXT,
    created_at     TEXT DEFAULT (datetime('now')),
    updated_at     TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fact_purchase_orders (
    purchase_order_id           TEXT PRIMARY KEY,
    purchase_order_id_original  TEXT,
    supplier_id                 TEXT,
    supplier_name               TEXT,
    order_date                  TEXT,
    delivery_date               TEXT,
    product_category            TEXT,
    order_status                TEXT,
    quantity                    INTEGER,
    unit_price                  REAL,
    negotiated_price            REAL,
    currency                    TEXT,
    defective_units             REAL,
    compliance_flag             TEXT,
    data_source                 TEXT,
    created_at                  TEXT DEFAULT (datetime('now')),
    updated_at                  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fact_spend_transactions (
    transaction_id              TEXT PRIMARY KEY,
    transaction_id_original     TEXT,
    supplier_id                 TEXT,
    supplier_name               TEXT,
    buyer_name                  TEXT,
    product_name                TEXT,
    product_category            TEXT,
    quantity                    INTEGER,
    unit_price                  REAL,
    total_cost                  REAL,
    currency                    TEXT,
    order_date                  TEXT,
    data_source                 TEXT,
    created_at                  TEXT DEFAULT (datetime('now')),
    updated_at                  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fact_supply_chain_events (
    supply_chain_event_id           TEXT PRIMARY KEY,
    supplier_code_original          TEXT,
    raw_material_availability_units INTEGER,
    unit_price                      REAL,
    lead_time_days                  INTEGER,
    supplier_reliability_score      REAL,
    manufacturer_code               TEXT,
    production_capacity_units       INTEGER,
    machine_utilization_pct         REAL,
    defect_rate_pct                 REAL,
    energy_cost_per_unit            REAL,
    logistics_code                  TEXT,
    distance_to_market_km           INTEGER,
    fuel_cost_per_km                REAL,
    delivery_time_days              INTEGER,
    vehicle_utilization_pct         REAL,
    retailer_code                   TEXT,
    forecasted_demand_units         INTEGER,
    delivery_satisfaction_score     REAL,
    total_cost                      REAL,
    delivery_delay_days             INTEGER,
    cost_optimization_label         TEXT,
    supplier_id                     TEXT,
    data_quality_flag               TEXT,
    data_source                     TEXT,
    created_at                      TEXT DEFAULT (datetime('now')),
    updated_at                      TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dim_product_catalog (
    product_id                 TEXT PRIMARY KEY,
    product_id_original        TEXT,
    product_uid_original       TEXT,
    product_name               TEXT,
    supplier_id                TEXT,
    supplier_name              TEXT,
    supplier_rating            REAL,
    unit_price                 REAL,
    currency                   TEXT,
    list_price_original_text   TEXT,
    discount_pct_text          TEXT,
    is_assured_seller          INTEGER,
    product_category_l1        TEXT,
    product_category_l2        TEXT,
    product_category_l3        TEXT,
    product_category_l4        TEXT,
    country_of_origin          TEXT,
    generic_name               TEXT,
    manufactured_by            TEXT,
    avg_rating                 REAL,
    reviews_count              INTEGER,
    ratings_count              INTEGER,
    scraped_date               TEXT,
    data_source                TEXT,
    created_at                 TEXT DEFAULT (datetime('now')),
    updated_at                 TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS enterprise_memory (
    id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    session_id  TEXT NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('user','assistant','system','tool')),
    content     TEXT NOT NULL,
    metadata    TEXT DEFAULT '{}',
    tags        TEXT DEFAULT '[]',
    created_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS procurement_decisions (
    id                  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    decision_type       TEXT NOT NULL,
    context             TEXT DEFAULT '{}',
    outcome             TEXT,
    ai_reasoning        TEXT,
    confidence_score    REAL,
    supplier_id         TEXT,
    purchase_order_id   TEXT,
    status              TEXT DEFAULT 'pending',
    created_by          TEXT,
    created_at          TEXT DEFAULT (datetime('now')),
    updated_at          TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_suppliers_name       ON dim_suppliers(supplier_name);
CREATE INDEX IF NOT EXISTS idx_po_supplier_id       ON fact_purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_po_order_date        ON fact_purchase_orders(order_date);
CREATE INDEX IF NOT EXISTS idx_po_status            ON fact_purchase_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_po_category          ON fact_purchase_orders(product_category);
CREATE INDEX IF NOT EXISTS idx_txn_supplier_id      ON fact_spend_transactions(supplier_id);
CREATE INDEX IF NOT EXISTS idx_txn_order_date       ON fact_spend_transactions(order_date);
CREATE INDEX IF NOT EXISTS idx_txn_category         ON fact_spend_transactions(product_category);
CREATE INDEX IF NOT EXISTS idx_sce_supplier_id      ON fact_supply_chain_events(supplier_id);
CREATE INDEX IF NOT EXISTS idx_sce_reliability      ON fact_supply_chain_events(supplier_reliability_score);
CREATE INDEX IF NOT EXISTS idx_sce_cost_label       ON fact_supply_chain_events(cost_optimization_label);
CREATE INDEX IF NOT EXISTS idx_catalog_supplier_id  ON dim_product_catalog(supplier_id);
CREATE INDEX IF NOT EXISTS idx_catalog_category_l1  ON dim_product_catalog(product_category_l1);
CREATE INDEX IF NOT EXISTS idx_memory_session       ON enterprise_memory(session_id);
CREATE INDEX IF NOT EXISTS idx_memory_created       ON enterprise_memory(created_at);
CREATE INDEX IF NOT EXISTS idx_decisions_type       ON procurement_decisions(decision_type);
CREATE INDEX IF NOT EXISTS idx_decisions_status     ON procurement_decisions(status);
