// URL / template-name → template file path.
// Gotcha (verified): a page's template suffix is NOT its handle.
import { query } from './client.js';
import { PAGE_SUFFIX, PRODUCT_SUFFIX } from './queries.js';

/** Parse input without network. Returns what can be known statically. */
export function parseSource(input) {
  const s = String(input).trim();
  // Direct template references: "page.lp-BTS-master", "templates/product.x.json", "product"
  const tm = s.replace(/\.json$/, '').match(/^(?:templates\/)?(page|product)(?:\.([^/?#]+))?$/);
  if (tm) {
    const [, kind, suffix] = tm;
    return { kind, suffix: suffix ?? null, handle: null, templatePath: templatePath(kind, suffix), needsLookup: false };
  }
  let url;
  try { url = new URL(s.startsWith('http') ? s : `https://firstday.com${s.startsWith('/') ? '' : '/'}${s}`); }
  catch { throw new Error(`Not a firstday.com URL or template name: ${s}`); }
  const parts = url.pathname.split('/').filter(Boolean);
  const pi = parts.indexOf('products');
  const gi = parts.indexOf('pages');
  if (pi !== -1 && parts[pi + 1]) {
    const handle = parts[pi + 1];
    const view = url.searchParams.get('view');
    // ?view=SUFFIX names the template directly.
    if (view) return { kind: 'product', handle, suffix: view, templatePath: templatePath('product', view), needsLookup: false, via: 'view-param' };
    return { kind: 'product', handle, suffix: undefined, templatePath: null, needsLookup: true };
  }
  if (gi !== -1 && parts[gi + 1]) {
    return { kind: 'page', handle: parts[gi + 1], suffix: undefined, templatePath: null, needsLookup: true };
  }
  throw new Error(`Unsupported URL (expected /pages/<handle> or /products/<handle>): ${s}`);
}

export function templatePath(kind, suffix) {
  return suffix ? `templates/${kind}.${suffix}.json` : `templates/${kind}.json`;
}

/** Full resolution: falls back to the Admin API for templateSuffix when needed. */
export async function resolveSource(input, { q = query } = {}) {
  const p = parseSource(input);
  if (!p.needsLookup) return p;
  const doc = p.kind === 'page' ? PAGE_SUFFIX : PRODUCT_SUFFIX;
  const data = await q(doc, { q: `handle:${p.handle}` });
  const node = (p.kind === 'page' ? data.pages : data.products).nodes[0];
  if (!node) throw new Error(`No ${p.kind} with handle "${p.handle}"`);
  const suffix = node.templateSuffix || null; // null → templates/<kind>.json
  return { ...p, suffix, templatePath: templatePath(p.kind, suffix), needsLookup: false, via: 'templateSuffix', ownerId: node.id };
}
