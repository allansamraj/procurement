# ProcureMind AI — Enterprise Procurement Platform

A PostgreSQL-backed enterprise AI procurement platform with REST APIs and a modern dark glassmorphism dashboard.

## Quick Start

### Option 1: PostgreSQL via Postgres.app (Recommended for macOS)

1. **Download and install Postgres.app**:
   - Go to https://postgresapp.com/
   - Download, drag to Applications, click "Initialize"
   - Click "Open psql" to verify it's running

2. **Create the database**:
   ```bash
   # In the psql terminal that opens:
   CREATE USER procuremind_user WITH PASSWORD 'procuremind_pass';
   CREATE DATABASE procuremind OWNER procuremind_user;
   GRANT ALL PRIVILEGES ON DATABASE procuremind TO procuremind_user;
   \q
   ```

3. **Run the backend**:
   ```bash
   cd backend
   npm run migrate    # Create tables
   npm run seed       # Import CSV data (~4,000 rows)
   npm run dev        # Start server at http://localhost:3000
   ```

### Option 2: Homebrew PostgreSQL

```bash
# Install Homebrew first (https://brew.sh)
brew install postgresql@15
brew services start postgresql@15

# Add to PATH (Apple Silicon)
echo 'export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"' >> ~/.zshrc
source ~/.zshrc

# Create database
createdb procuremind
psql -d procuremind -c "CREATE USER procuremind_user WITH PASSWORD 'procuremind_pass'; GRANT ALL ON DATABASE procuremind TO procuremind_user;"

# Run backend
cd backend
npm run migrate && npm run seed && npm run dev
```

### Option 3: Docker

```bash
# Start PostgreSQL
docker compose up -d

# Wait ~5 seconds, then:
cd backend
npm run migrate && npm run seed && npm run dev
```

---

## Environment Configuration

Edit `backend/.env` to match your PostgreSQL setup:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=procuremind
DB_USER=procuremind_user
DB_PASSWORD=procuremind_pass
PORT=3000
```

For **Postgres.app** with default settings (no password), use:
```env
DB_HOST=/var/run/postgresql   # or DB_HOST=localhost
DB_USER=allansamraj           # your macOS username
DB_PASSWORD=
```

---

## CSV Data Sources

Place CSV files in `data/` folder OR the script auto-detects from `~/Downloads/`:

| File | Rows | Description |
|------|------|-------------|
| `dim_suppliers.csv` | 293 | Supplier master data |
| `fact_purchase_orders.csv` | 777 | Purchase order transactions |
| `fact_spend_transactions.csv` | 500 | Spend analysis data |
| `fact_supply_chain_events_upload_ready.csv` | 2,342 | Supply chain events |
| `dim_product_catalog_retail_reference.csv` | 546 | Product reference catalog |

---

## REST API Reference

Base URL: `http://localhost:3000`

### Core Data APIs

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/suppliers` | List suppliers (paginated, searchable) |
| `GET` | `/api/suppliers/:id` | Get supplier + performance summary |
| `POST` | `/api/suppliers` | Create supplier |
| `PUT` | `/api/suppliers/:id` | Update supplier |
| `DELETE` | `/api/suppliers/:id` | Delete supplier |
| `GET` | `/api/suppliers/analytics/vendor-performance` | Vendor KPI scores |
| `GET` | `/api/purchase-orders` | List purchase orders |
| `GET` | `/api/purchase-orders/stats/summary` | PO statistics |
| `GET` | `/api/purchase-orders/:id` | Get purchase order |
| `POST` | `/api/purchase-orders` | Create purchase order |
| `PUT` | `/api/purchase-orders/:id` | Update purchase order |
| `DELETE` | `/api/purchase-orders/:id` | Delete purchase order |
| `GET` | `/api/spend-transactions` | List spend transactions |
| `GET` | `/api/spend-transactions/analytics/spend-analysis` | Full spend analytics |
| `GET` | `/api/supply-chain-events` | List supply chain events |
| `GET` | `/api/supply-chain-events/analytics/inventory-overview` | Inventory analytics |
| `GET` | `/api/product-catalog` | Product catalog (filterable) |
| `GET` | `/api/product-catalog/analytics/summary` | Catalog statistics |

### AI Integration APIs (for IdeaBoxAI)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/memory` | **Save Enterprise Memory** — store AI context |
| `GET` | `/api/memory` | **Get Enterprise Memory** — retrieve context |
| `GET` | `/api/memory/:session_id` | Get memory for specific session |
| `DELETE` | `/api/memory/:id` | Delete memory entry |
| `DELETE` | `/api/memory/session/:session_id` | Clear session |
| `POST` | `/api/decisions` | **Save Procurement Decision** |
| `GET` | `/api/decisions` | **Get Procurement History** |
| `GET` | `/api/decisions/stats/overview` | Decision analytics |
| `PUT` | `/api/decisions/:id` | Update decision status |

### Dashboard APIs

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/dashboard/kpis` | All platform KPIs |
| `GET` | `/api/dashboard/spend-by-category` | Spend breakdown |
| `GET` | `/api/dashboard/supplier-performance` | Supplier scores |
| `GET` | `/api/dashboard/inventory-overview` | Inventory stats |
| `GET` | `/api/dashboard/order-trends` | Monthly trends |

### Health & Info

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Server & DB health |
| `GET` | `/api` | API index & docs |

---

## IdeaBoxAI Integration

### Save Memory (AI calls this to persist context)
```json
POST /api/memory
{
  "session_id": "user-session-abc123",
  "role": "assistant",
  "content": "I found 3 suppliers with reliability > 0.9...",
  "metadata": { "intent": "supplier_lookup" },
  "tags": ["suppliers", "reliability"]
}
```

### Save Decision (AI logs procurement decisions)
```json
POST /api/decisions
{
  "decision_type": "supplier_selection",
  "context": { "query": "Best supplier for electronics" },
  "outcome": "Recommend SUP000010 - TechMart Inc.",
  "ai_reasoning": "Highest reliability score (0.92) with lowest defect rate",
  "confidence_score": 0.87,
  "supplier_id": "SUP000010",
  "status": "approved",
  "created_by": "ProcureMind AI Executive"
}
```

### Request Headers for IdeaBoxAI
```
X-Session-ID: <session-id>
X-IdeaBoxAI-Token: procuremind_ai_secret_2024
Content-Type: application/json
```

---

## Database Schema

```
dim_suppliers          → Supplier master (FK source for all fact tables)
  ↑
  ├── fact_purchase_orders      (supplier_id FK)
  ├── fact_spend_transactions   (supplier_id FK)
  ├── fact_supply_chain_events  (supplier_id FK)
  └── dim_product_catalog       (supplier_id FK)

enterprise_memory      → AI conversation context store
procurement_decisions  → AI decision log with confidence scores
```

---

## Dashboard Pages

1. **Overview** — 8 KPI cards, monthly spend/order trend, spend by category donut, top suppliers
2. **Supplier Performance** — Radar chart, performance bar chart, full supplier table with scores
3. **Purchase Orders** — Orders by category bar, monthly trend, full orders table
4. **Spend Analytics** — 4 KPIs, category bar, monthly trend, supplier spend ranking, top products
5. **Inventory Overview** — 6 inventory KPIs, cost optimization donut, lead time bars, reliability tiers
6. **Procurement KPIs** — 16 platform KPIs, AI decision log, product catalog summary, IdeaBoxAI endpoint reference

---

## Production Vercel Deployment

This application is ready to be deployed to **Vercel** with a serverless Express backend and PostgreSQL database.

### 1. Provision a Cloud PostgreSQL Database
Get a PostgreSQL database connection string (e.g. from Supabase, Neon, Render, AWS RDS, or Vercel Postgres).
- Ensure the connection string looks like: `postgres://<user>:<password>@<host>:<port>/<database>`

### 2. Run Database Migrations & Seed Data
Since Vercel serverless functions have execution timeout limits, you should initialize and seed your cloud database before deploying:
```bash
# Set DATABASE_URL locally to point to your cloud database
export DATABASE_URL="postgres://..."

# Run migrations and seed data
cd backend
npm run setup
```

### 3. Deploy to Vercel
- Install the Vercel CLI: `npm install -g vercel`
- Run `vercel` in the root of the project:
  ```bash
  vercel
  ```
- Configure the following Environment Variables in the Vercel Dashboard:
  - `DATABASE_URL`: Your cloud PostgreSQL connection string
  - `DB_SSL`: `true` (standard for cloud DB hosts)
  - `CORS_ORIGINS`: `https://ideaboxai.com` (enables access for IdeaBoxAI agent)
  - `NODE_ENV`: `production`

---

## Project Structure

```
procurement/
├── docker-compose.yml       # PostgreSQL 15 (Local)
├── setup.sh                 # One-click setup script (Local)
├── vercel.json              # Vercel Serverless routing config
├── README.md                # This file
├── data/                    # Seed CSV datasets (version-controlled)
│   ├── dim_suppliers.csv
│   ├── fact_purchase_orders.csv
│   ├── fact_spend_transactions.csv
│   ├── fact_supply_chain_events_upload_ready.csv
│   └── dim_product_catalog_retail_reference.csv
├── backend/
│   ├── server.js            # Express app entry point / Vercel entrypoint
│   ├── db.js                # Auto-detecting Universal DB adapter (PG/SQLite)
│   ├── .env                 # Local configuration
│   ├── .env.example         # Production env template
│   ├── package.json
│   ├── migrations/
│   │   ├── 001_create_tables.sql
│   │   ├── 002_sqlite_schema.sql
│   │   └── run.js
│   ├── seeds/
│   │   └── import_csv.js    # Dual-engine CSV importer (PG/SQLite)
│   ├── middleware/
│   │   └── errorHandler.js
│   └── routes/
│       ├── suppliers.js
│       ├── purchase_orders.js
│       ├── spend_transactions.js
│       ├── supply_chain_events.js
│       ├── product_catalog.js
│       ├── enterprise_memory.js
│       ├── procurement_decisions.js
│       └── dashboard.js
└── frontend/
    ├── index.html           # Single-page dashboard UI (Dark Glassmorphism)
    ├── css/styles.css       # Layouts, tokens, & animated states
    └── js/
        ├── api.js           # API fetch client
        ├── charts.js        # Chart.js configs
        └── app.js           # Controller binding charts & metrics
```
