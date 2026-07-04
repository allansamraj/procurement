/**
 * ProcureMind AI — Main Express Server
 * Enterprise AI Procurement Platform Backend
 */
require('dotenv').config();
const express   = require('express');
const cors      = require('cors');
const helmet    = require('helmet');
const morgan    = require('morgan');
const path      = require('path');
const { pool }  = require('./db');

const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

// ── Route modules ─────────────────────────────────────────────────────────────
const suppliersRouter          = require('./routes/suppliers');
const purchaseOrdersRouter     = require('./routes/purchase_orders');
const spendTransactionsRouter  = require('./routes/spend_transactions');
const supplyChainEventsRouter  = require('./routes/supply_chain_events');
const productCatalogRouter     = require('./routes/product_catalog');
const enterpriseMemoryRouter   = require('./routes/enterprise_memory');
const procurementDecisionsRouter = require('./routes/procurement_decisions');
const dashboardRouter          = require('./routes/dashboard');

// ── App setup ─────────────────────────────────────────────────────────────────
const app  = express();
const PORT = parseInt(process.env.PORT) || 3000;

// ── Security & Logging ────────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false,   // disabled so frontend can load CDN scripts
  crossOriginEmbedderPolicy: false,
}));
app.use(morgan('dev'));

// ── CORS ──────────────────────────────────────────────────────────────────────
const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow no-origin requests (curl, Postman, same-origin) and listed origins
    if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV === 'development') {
      callback(null, true);
    } else {
      callback(new Error(`CORS: Origin ${origin} not allowed`));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-ID', 'X-IdeaBoxAI-Token'],
  credentials: true,
}));

// ── Body parsing ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ── Static frontend ───────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../frontend')));

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  try {
    let dbInfo = {};
    try {
      // Try PostgreSQL-specific version query
      const dbRes = await pool.query('SELECT NOW() AS time, version() AS pg_version');
      dbInfo = {
        connected: true,
        engine: 'postgresql',
        server_time: dbRes.rows[0].time,
        pg_version: dbRes.rows[0].pg_version.split(' ').slice(0, 2).join(' '),
      };
    } catch {
      // SQLite fallback health check
      const dbRes = await pool.query("SELECT datetime('now') AS time");
      dbInfo = {
        connected: true,
        engine: 'sqlite',
        server_time: dbRes.rows[0].time,
        db_file: 'procuremind.sqlite',
      };
    }
    res.json({
      status: 'healthy',
      service: 'ProcureMind AI Backend',
      version: '1.0.0',
      database: dbInfo,
      uptime_seconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      status: 'unhealthy',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// ── API info ──────────────────────────────────────────────────────────────────
app.get('/api', (req, res) => {
  res.json({
    name: 'ProcureMind AI — REST API',
    version: '1.0.0',
    description: 'Enterprise AI Procurement Platform',
    endpoints: {
      health:               'GET  /api/health',
      suppliers:            'GET|POST /api/suppliers',
      supplier_detail:      'GET|PUT|DELETE /api/suppliers/:id',
      vendor_performance:   'GET  /api/suppliers/analytics/vendor-performance',
      purchase_orders:      'GET|POST /api/purchase-orders',
      po_stats:             'GET  /api/purchase-orders/stats/summary',
      po_detail:            'GET|PUT|DELETE /api/purchase-orders/:id',
      spend_transactions:   'GET|POST /api/spend-transactions',
      spend_analysis:       'GET  /api/spend-transactions/analytics/spend-analysis',
      supply_chain_events:  'GET  /api/supply-chain-events',
      inventory_overview:   'GET  /api/supply-chain-events/analytics/inventory-overview',
      product_catalog:      'GET|POST /api/product-catalog',
      product_catalog_summary: 'GET /api/product-catalog/analytics/summary',
      enterprise_memory:    'GET|POST /api/memory',
      memory_by_session:    'GET  /api/memory/:session_id',
      procurement_decisions:'GET|POST /api/decisions',
      decision_stats:       'GET  /api/decisions/stats/overview',
      dashboard_kpis:       'GET  /api/dashboard/kpis',
      dashboard_spend:      'GET  /api/dashboard/spend-by-category',
      dashboard_suppliers:  'GET  /api/dashboard/supplier-performance',
      dashboard_inventory:  'GET  /api/dashboard/inventory-overview',
      dashboard_trends:     'GET  /api/dashboard/order-trends',
    },
    integrations: {
      ideaboxai: {
        memory_endpoint:    'POST /api/memory',
        decision_endpoint:  'POST /api/decisions',
        session_header:     'X-Session-ID',
        auth_header:        'X-IdeaBoxAI-Token',
      }
    },
    timestamp: new Date().toISOString(),
  });
});

// OpenAPI specification endpoint
app.get('/api/openapi.json', (req, res) => {
  res.sendFile(path.join(__dirname, 'openapi.json'));
});

// ── Mount routes ──────────────────────────────────────────────────────────────
app.use('/api/suppliers',           suppliersRouter);
app.use('/api/purchase-orders',     purchaseOrdersRouter);
app.use('/api/spend-transactions',  spendTransactionsRouter);
app.use('/api/supply-chain-events', supplyChainEventsRouter);
app.use('/api/product-catalog',     productCatalogRouter);
app.use('/api/memory',              enterpriseMemoryRouter);
app.use('/api/decisions',           procurementDecisionsRouter);
app.use('/api/dashboard',           dashboardRouter);

// ── Explicit Endpoints for IdeaBoxAI & Prompt Compatibility ──────────────────

// Get Supplier (handles both /api/get-supplier/:id and /api/get-supplier?id=...)
app.get('/api/get-supplier/:id', (req, res, next) => {
  req.url = `/${req.params.id}`;
  suppliersRouter(req, res, next);
});
app.get('/api/get-supplier', (req, res, next) => {
  const id = req.query.id || req.query.supplier_id;
  if (id) {
    req.url = `/${id}`;
    suppliersRouter(req, res, next);
  } else {
    req.url = '/';
    suppliersRouter(req, res, next);
  }
});

// Get Purchase Orders
app.get('/api/get-purchase-orders', (req, res, next) => {
  req.url = '/';
  purchaseOrdersRouter(req, res, next);
});

// Get Spend Analysis
app.get('/api/spend-analysis', (req, res, next) => {
  req.url = '/analytics/spend-analysis';
  spendTransactionsRouter(req, res, next);
});
app.get('/api/get-spend-analysis', (req, res, next) => {
  req.url = '/analytics/spend-analysis';
  spendTransactionsRouter(req, res, next);
});

// Get Vendor Performance
app.get('/api/vendor-performance', (req, res, next) => {
  req.url = '/analytics/vendor-performance';
  suppliersRouter(req, res, next);
});
app.get('/api/get-vendor-performance', (req, res, next) => {
  req.url = '/analytics/vendor-performance';
  suppliersRouter(req, res, next);
});

// Get Product Catalog
app.get('/api/get-product-catalog', (req, res, next) => {
  req.url = '/';
  productCatalogRouter(req, res, next);
});

// Save Enterprise Memory
app.post('/api/save-enterprise-memory', (req, res, next) => {
  req.url = '/';
  enterpriseMemoryRouter(req, res, next);
});

// Get Enterprise Memory
app.get('/api/get-enterprise-memory', (req, res, next) => {
  req.url = '/';
  enterpriseMemoryRouter(req, res, next);
});

// Save Procurement Decisions
app.post('/api/save-procurement-decisions', (req, res, next) => {
  req.url = '/';
  procurementDecisionsRouter(req, res, next);
});

// Get Procurement History
app.get('/api/get-procurement-history', (req, res, next) => {
  req.url = '/';
  procurementDecisionsRouter(req, res, next);
});
app.use('/api/procurement-history', (req, res, next) => {
  req.url = '/';
  procurementDecisionsRouter(req, res, next);
});

// ── SPA fallback (serve frontend for non-API routes) ─────────────────────────
app.get('*', (req, res) => {
  if (!req.path.startsWith('/api')) {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
  }
});

// ── Error handlers ────────────────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

// ── Start ─────────────────────────────────────────────────────────────────────
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`\n🚀 ProcureMind AI Backend running on http://localhost:${PORT}`);
    console.log(`📊 Dashboard: http://localhost:${PORT}`);
    console.log(`📡 API Docs:  http://localhost:${PORT}/api`);
    console.log(`💊 Health:    http://localhost:${PORT}/api/health\n`);
  });
}

module.exports = app;
