// Catalog of everything that can be previewed:
//  - Admin API (when configured): every JSON template in the live theme, each mapped to a published page/
//    product/collection that uses it (or, if none does, rendered on a stand-in owner via ?view= — flagged).
//  - Public sitemap (always): every published page, product and collection URL on the storefront.
// Both are read-only. The result is cached in SQLite and refreshed on request.
import { getDb, now } from './db/index.js';
import { hasShopify } from './config.js';
import { query } from './shopify/client.js';
import { THEME_TEMPLATES, PAGES_LIST, PRODUCTS_LIST, COLLECTIONS_LIST } from './shopify/queries.js';
import { STOREFRONT } from './storefront/live.js';

const PREVIEWABLE = ['index', 'page', 'product', 'collection'];
const FALLBACK_PRODUCT = 'kids-enrichment-vitamin';

export async function allPages(doc, pick, q = query, { maxPages = 40 } = {}) {
  const out = []; let after = null;
  for (let i = 0; i < maxPages; i++) {
    let d;
    for (let tries = 0; ; tries++) { // back off when Shopify's rate limit is hit
      try { d = await q(doc, { after }); break; }
      catch (e) { if (tries >= 5 || !/throttl|HTTP 429/i.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 2000 * (tries + 1))); }
    }
    const conn = pick(d);
    out.push(...conn.nodes);
    if (!conn.pageInfo.hasNextPage) break;
    after = conn.pageInfo.endCursor;
  }
  return out;
}

/** "templates/page.lp-BTS-master.json" → {kind:'page', suffix:'lp-BTS-master'}; null for non-previewable kinds. */
export function splitTemplate(filename) {
  const m = filename.match(/^templates\/([a-z_]+)(?:\.(.+))?\.json$/);
  if (!m || !PREVIEWABLE.includes(m[1])) return null;
  return { kind: m[1], suffix: m[2] ?? null };
}

export async function adminTemplates(q = query) {
  const files = await allPages(THEME_TEMPLATES, (d) => d.themes.nodes[0].files, q);
  const [pages, products, collections] = await Promise.all([
    allPages(PAGES_LIST, (d) => d.pages, q),
    allPages(PRODUCTS_LIST, (d) => d.products, q),
    allPages(COLLECTIONS_LIST, (d) => d.collections, q),
  ]);
  const owners = { page: pages.filter((p) => p.isPublished), product: products.filter((p) => p.onlineStoreUrl), collection: collections };
  const users = (kind, suffix) => (owners[kind] || []).filter((o) => (o.templateSuffix || null) === suffix);
  const out = [];
  for (const f of files) {
    const t = splitTemplate(f.filename); if (!t) continue;
    const { kind, suffix } = t;
    const view = suffix ? `?view=${encodeURIComponent(suffix)}` : '';
    let url, owner = null, ownerMatch = 'exact', usedBy = 0;
    if (kind === 'index') { url = '/' + view; ownerMatch = 'n/a'; }
    else {
      const u = users(kind, suffix); usedBy = u.length;
      const base = kind === 'page' ? 'pages' : kind === 'product' ? 'products' : 'collections';
      if (u.length) { owner = u[0]; url = `/${base}/${owner.handle}`; }
      else {
        // No published owner uses this template: render it on a stand-in owner via ?view= (content comes from that owner).
        ownerMatch = 'stand-in';
        owner = kind === 'product' ? (owners.product.find((p) => p.handle === FALLBACK_PRODUCT) || owners.product[0])
          : kind === 'page' ? (owners.page.find((p) => !p.templateSuffix) || owners.page[0]) : { handle: 'all', title: 'All' };
        url = `/${base}/${owner?.handle}${view}`;
      }
    }
    out.push({ templatePath: f.filename, kind, suffix, url, title: owner?.title || null, handle: owner?.handle || null, ownerMatch, usedBy, size: Number(f.size) || null, source: 'theme' });
  }
  return out;
}

async function getText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'module-preview/1.0 (read-only preview tool)' } });
  if (!r.ok) throw new Error(`GET ${url} → HTTP ${r.status}`);
  return r.text();
}
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));

export async function sitemapEntries() {
  const index = locs(await getText(`${STOREFRONT}/sitemap.xml`));
  const out = [{ url: '/', kind: 'index', handle: null, title: 'Home page', source: 'sitemap' }];
  for (const sm of index.filter((u) => /sitemap_(pages|products|collections)_\d+\.xml/.test(u))) {
    for (const loc of locs(await getText(sm))) {
      const u = new URL(loc);
      const m = u.pathname.match(/^\/(pages|products|collections)\/([^/]+)$/);
      if (!m) continue;
      const kind = { pages: 'page', products: 'product', collections: 'collection' }[m[1]];
      out.push({ url: u.pathname, kind, handle: m[2], title: null, source: 'sitemap' });
    }
  }
  return out;
}

export function getCatalog(db = getDb()) {
  const row = db.prepare('SELECT * FROM catalog WHERE id=1').get();
  return row ? { ...JSON.parse(row.json), fetched_at: row.fetched_at, sources: row.sources } : null;
}

export async function buildCatalog({ db = getDb() } = {}) {
  const errors = [];
  let templates = [], pages = [];
  if (hasShopify()) { try { templates = await adminTemplates(); } catch (e) { errors.push(`Theme template list (Admin API): ${e.message}`); } }
  try { pages = await sitemapEntries(); } catch (e) { errors.push(`Sitemap: ${e.message}`); }
  if (!templates.length && !pages.length) throw new Error(errors.join(' · ') || 'Nothing found.');
  // Annotate sitemap pages with the template they use, when the Admin list knows it.
  const byUrl = new Map(templates.filter((t) => t.ownerMatch === 'exact').map((t) => [t.url, t.templatePath]));
  pages.forEach((p) => { if (byUrl.has(p.url)) p.templatePath = byUrl.get(p.url); });
  const sources = [templates.length && 'admin', pages.length && 'sitemap'].filter(Boolean).join('+');
  const data = { templates, pages, errors };
  db.prepare(`INSERT INTO catalog (id,json,fetched_at,sources) VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json, fetched_at=excluded.fetched_at, sources=excluded.sources`)
    .run(JSON.stringify(data), now(), sources);
  return getCatalog(db);
}
