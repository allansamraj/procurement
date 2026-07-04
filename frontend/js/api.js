/**
 * ProcureMind AI — API Client
 * Typed API calls for all backend endpoints
 */

const API_BASE = window.location.origin + '/api';

class APIClient {
  constructor(base = API_BASE) {
    this.base = base;
    this._cache = new Map();
  }

  async _fetch(path, opts = {}) {
    const { cache, headers, ...fetchOpts } = opts;
    const url = `${this.base}${path}`;
    const cacheKey = url + JSON.stringify(opts);

    if (cache && this._cache.has(cacheKey)) {
      const { data, expires } = this._cache.get(cacheKey);
      if (Date.now() < expires) return data;
    }

    try {
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json', ...headers },
        ...fetchOpts,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);

      if (cache) {
        this._cache.set(cacheKey, { data: json, expires: Date.now() + cache });
      }
      return json;
    } catch (err) {
      console.error(`API error [${path}]:`, err.message);
      throw err;
    }
  }

  get(path, params = {}, opts = {}) {
    const qs = new URLSearchParams(params).toString();
    return this._fetch(`${path}${qs ? '?' + qs : ''}`, { method: 'GET', ...opts });
  }

  post(path, body)   { return this._fetch(path, { method: 'POST',   body: JSON.stringify(body) }); }
  put(path, body)    { return this._fetch(path, { method: 'PUT',    body: JSON.stringify(body) }); }
  delete(path)       { return this._fetch(path, { method: 'DELETE' }); }

  // ── Dashboard ─────────────────────────────────────────────────
  async getKPIs()              { return this.get('/dashboard/kpis', {}, { cache: 30000 }); }
  async getSpendByCategory()   { return this.get('/dashboard/spend-by-category', {}, { cache: 30000 }); }
  async getSupplierPerformance() { return this.get('/dashboard/supplier-performance', {}, { cache: 30000 }); }
  async getInventoryOverview() { return this.get('/dashboard/inventory-overview', {}, { cache: 30000 }); }
  async getOrderTrends()       { return this.get('/dashboard/order-trends', {}, { cache: 30000 }); }
  async getHealth()            { return this.get('/health'); }

  // ── Suppliers ─────────────────────────────────────────────────
  async getSuppliers(params = {})         { return this.get('/suppliers', params); }
  async getSupplier(id)                   { return this.get(`/suppliers/${id}`); }
  async getVendorPerformance(params = {}) { return this.get('/suppliers/analytics/vendor-performance', params); }

  // ── Purchase Orders ───────────────────────────────────────────
  async getPurchaseOrders(params = {}) { return this.get('/purchase-orders', params); }
  async getPOStats()                   { return this.get('/purchase-orders/stats/summary'); }

  // ── Spend ─────────────────────────────────────────────────────
  async getSpendTransactions(params = {}) { return this.get('/spend-transactions', params); }
  async getSpendAnalysis(params = {})     { return this.get('/spend-transactions/analytics/spend-analysis', params); }

  // ── Supply Chain ──────────────────────────────────────────────
  async getSupplyChainEvents(params = {}) { return this.get('/supply-chain-events', params); }

  // ── Product Catalog ───────────────────────────────────────────
  async getProducts(params = {})       { return this.get('/product-catalog', params); }
  async getProductSummary()            { return this.get('/product-catalog/analytics/summary'); }

  // ── AI Memory ─────────────────────────────────────────────────
  async saveMemory(data)               { return this.post('/memory', data); }
  async getMemory(params = {})         { return this.get('/memory', params); }

  // ── Procurement Decisions ─────────────────────────────────────
  async saveDecision(data)             { return this.post('/decisions', data); }
  async getDecisions(params = {})      { return this.get('/decisions', params); }
  async getDecisionStats()             { return this.get('/decisions/stats/overview'); }

  clearCache() { this._cache.clear(); }
}

window.api = new APIClient();
