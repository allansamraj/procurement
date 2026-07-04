-- ============================================================
-- ProcureMind AI — Database Schema
-- PostgreSQL 15
-- ============================================================

-- ─────────────────────────────────────────────
-- 1. DIMENSION: Suppliers
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dim_suppliers (
    supplier_id         VARCHAR(20)  PRIMARY KEY,
    supplier_name       VARCHAR(255) NOT NULL,
    source_system       VARCHAR(100),
    created_at          TIMESTAMPTZ  DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_name ON dim_suppliers(supplier_name);

-- ─────────────────────────────────────────────
-- 2. FACT: Purchase Orders
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fact_purchase_orders (
    purchase_order_id           VARCHAR(20)    PRIMARY KEY,
    purchase_order_id_original  VARCHAR(50),
    supplier_id                 VARCHAR(20)    REFERENCES dim_suppliers(supplier_id) ON DELETE SET NULL,
    supplier_name               VARCHAR(255),
    order_date                  DATE,
    delivery_date               DATE,
    product_category            VARCHAR(100),
    order_status                VARCHAR(50),
    quantity                    INTEGER,
    unit_price                  NUMERIC(15,4),
    negotiated_price            NUMERIC(15,4),
    currency                    VARCHAR(50),
    defective_units             NUMERIC(15,2),
    compliance_flag             VARCHAR(10),
    data_source                 VARCHAR(255),
    created_at                  TIMESTAMPTZ    DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ    DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_po_supplier_id   ON fact_purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_po_order_date    ON fact_purchase_orders(order_date);
CREATE INDEX IF NOT EXISTS idx_po_status        ON fact_purchase_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_po_category      ON fact_purchase_orders(product_category);

-- ─────────────────────────────────────────────
-- 3. FACT: Spend Transactions
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fact_spend_transactions (
    transaction_id              VARCHAR(20)    PRIMARY KEY,
    transaction_id_original     VARCHAR(50),
    supplier_id                 VARCHAR(20)    REFERENCES dim_suppliers(supplier_id) ON DELETE SET NULL,
    supplier_name               VARCHAR(255),
    buyer_name                  VARCHAR(255),
    product_name                VARCHAR(255),
    product_category            VARCHAR(100),
    quantity                    INTEGER,
    unit_price                  NUMERIC(15,4),
    total_cost                  NUMERIC(15,4),
    currency                    VARCHAR(50),
    order_date                  DATE,
    data_source                 VARCHAR(255),
    created_at                  TIMESTAMPTZ    DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ    DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_txn_supplier_id  ON fact_spend_transactions(supplier_id);
CREATE INDEX IF NOT EXISTS idx_txn_order_date   ON fact_spend_transactions(order_date);
CREATE INDEX IF NOT EXISTS idx_txn_category     ON fact_spend_transactions(product_category);
CREATE INDEX IF NOT EXISTS idx_txn_buyer        ON fact_spend_transactions(buyer_name);

-- ─────────────────────────────────────────────
-- 4. FACT: Supply Chain Events
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fact_supply_chain_events (
    supply_chain_event_id           VARCHAR(20)     PRIMARY KEY,
    supplier_code_original          VARCHAR(50),
    raw_material_availability_units INTEGER,
    unit_price                      NUMERIC(15,4),
    lead_time_days                  INTEGER,
    supplier_reliability_score      NUMERIC(5,4),
    manufacturer_code               VARCHAR(50),
    production_capacity_units       INTEGER,
    machine_utilization_pct         NUMERIC(6,2),
    defect_rate_pct                 NUMERIC(6,4),
    energy_cost_per_unit            NUMERIC(10,4),
    logistics_code                  VARCHAR(50),
    distance_to_market_km           INTEGER,
    fuel_cost_per_km                NUMERIC(10,4),
    delivery_time_days              INTEGER,
    vehicle_utilization_pct         NUMERIC(6,2),
    retailer_code                   VARCHAR(50),
    forecasted_demand_units         INTEGER,
    delivery_satisfaction_score     NUMERIC(5,4),
    total_cost                      NUMERIC(15,2),
    delivery_delay_days             INTEGER,
    cost_optimization_label         VARCHAR(50),
    supplier_id                     VARCHAR(20)     REFERENCES dim_suppliers(supplier_id) ON DELETE SET NULL,
    data_quality_flag               TEXT,
    data_source                     VARCHAR(255),
    created_at                      TIMESTAMPTZ     DEFAULT NOW(),
    updated_at                      TIMESTAMPTZ     DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sce_supplier_id          ON fact_supply_chain_events(supplier_id);
CREATE INDEX IF NOT EXISTS idx_sce_reliability          ON fact_supply_chain_events(supplier_reliability_score);
CREATE INDEX IF NOT EXISTS idx_sce_cost_label           ON fact_supply_chain_events(cost_optimization_label);
CREATE INDEX IF NOT EXISTS idx_sce_lead_time            ON fact_supply_chain_events(lead_time_days);

-- ─────────────────────────────────────────────
-- 5. DIMENSION: Product Catalog
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dim_product_catalog (
    product_id                  VARCHAR(20)     PRIMARY KEY,
    product_id_original         VARCHAR(100),
    product_uid_original        VARCHAR(100),
    product_name                TEXT,
    supplier_id                 VARCHAR(20)     REFERENCES dim_suppliers(supplier_id) ON DELETE SET NULL,
    supplier_name               VARCHAR(255),
    supplier_rating             NUMERIC(3,1),
    unit_price                  NUMERIC(15,4),
    currency                    VARCHAR(10),
    list_price_original_text    VARCHAR(100),
    discount_pct_text           VARCHAR(50),
    is_assured_seller           BOOLEAN,
    product_category_l1         VARCHAR(150),
    product_category_l2         VARCHAR(150),
    product_category_l3         VARCHAR(150),
    product_category_l4         VARCHAR(150),
    country_of_origin           VARCHAR(100),
    generic_name                TEXT,
    manufactured_by             VARCHAR(255),
    avg_rating                  NUMERIC(3,1),
    reviews_count               INTEGER,
    ratings_count               INTEGER,
    scraped_date                VARCHAR(20),
    data_source                 TEXT,
    created_at                  TIMESTAMPTZ     DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ     DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_supplier_id  ON dim_product_catalog(supplier_id);
CREATE INDEX IF NOT EXISTS idx_catalog_category_l1  ON dim_product_catalog(product_category_l1);
CREATE INDEX IF NOT EXISTS idx_catalog_price        ON dim_product_catalog(unit_price);

-- ─────────────────────────────────────────────
-- 6. AI: Enterprise Memory
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS enterprise_memory (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id      VARCHAR(100)    NOT NULL,
    role            VARCHAR(20)     NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    content         TEXT            NOT NULL,
    metadata        JSONB           DEFAULT '{}',
    tags            TEXT[]          DEFAULT '{}',
    created_at      TIMESTAMPTZ     DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memory_session   ON enterprise_memory(session_id);
CREATE INDEX IF NOT EXISTS idx_memory_role      ON enterprise_memory(role);
CREATE INDEX IF NOT EXISTS idx_memory_created   ON enterprise_memory(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_memory_tags      ON enterprise_memory USING GIN(tags);

-- ─────────────────────────────────────────────
-- 7. AI: Procurement Decisions
-- ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS procurement_decisions (
    id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    decision_type       VARCHAR(100)    NOT NULL,
    context             JSONB           DEFAULT '{}',
    outcome             TEXT,
    ai_reasoning        TEXT,
    confidence_score    NUMERIC(4,3),
    supplier_id         VARCHAR(20)     REFERENCES dim_suppliers(supplier_id) ON DELETE SET NULL,
    purchase_order_id   VARCHAR(20)     REFERENCES fact_purchase_orders(purchase_order_id) ON DELETE SET NULL,
    status              VARCHAR(50)     DEFAULT 'pending',
    created_by          VARCHAR(100),
    created_at          TIMESTAMPTZ     DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_decisions_type       ON procurement_decisions(decision_type);
CREATE INDEX IF NOT EXISTS idx_decisions_supplier   ON procurement_decisions(supplier_id);
CREATE INDEX IF NOT EXISTS idx_decisions_status     ON procurement_decisions(status);
CREATE INDEX IF NOT EXISTS idx_decisions_created    ON procurement_decisions(created_at DESC);

-- ─────────────────────────────────────────────
-- Trigger: auto-update updated_at
-- ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'dim_suppliers',
        'fact_purchase_orders',
        'fact_spend_transactions',
        'fact_supply_chain_events',
        'dim_product_catalog',
        'procurement_decisions'
    ]
    LOOP
        EXECUTE format('
            DROP TRIGGER IF EXISTS trg_updated_at ON %I;
            CREATE TRIGGER trg_updated_at
            BEFORE UPDATE ON %I
            FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
        ', t, t);
    END LOOP;
END
$$;
