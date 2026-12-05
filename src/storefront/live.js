// Live storefront render: one public, read-only GET of the published page per template, cached in SQLite.
// Every template section's real theme output is extracted as-is (scripts removed), along with the
// theme's stylesheets. No Admin API token needed; nothing is ever written to Shopify.
import { getDb, now, tx } from '../db/index.js';
import { parseHtml, cleanSection } from './dom.js';
import { templatePath as tplPath } from '../shopify/resolve.js';
import { getTemplate } from '../harvest/harvest.js';

export const STOREFRONT = (process.env.STOREFRONT_ORIGIN || 'https://firstday.com').replace(/\/$/, '');
const UA = 'module-preview/1.0 (read-only preview tool)';

export function liveUrl(template) {
  if (!template?.source_url) throw new Error(`${template?.path ?? 'Template'} has no live URL recorded. Add it with its firstday.com URL.`);
  return new URL(template.source_url, STOREFRONT).toString();
}

async function getText(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow' });
  if (!r.ok) throw new Error(`GET ${url} → HTTP ${r.status}`);
  return r.text();
}

/** Parse a full storefront page into head CSS, html/body attributes and template sections in order. */
export function parseLivePage(html) {
  // <html>/<head>/<body> are read from the raw markup: storefront pages are not always well-formed enough for the parser to keep them.
  const root = parseHtml(html);
  const hs = html.search(/<head[\s>]/i), he = html.search(/<\/head>/i);
  const head = hs !== -1 && he > hs ? parseHtml(html.slice(html.indexOf('>', hs) + 1, he)) : root.querySelector('head');
  const css = [];
  if (head) {
    head.childNodes.forEach((n) => {
      if (n.nodeType !== 1) return;
      const tag = n.rawTagName.toLowerCase();
      if (tag === 'link' && /stylesheet/i.test(n.getAttribute('rel') || '')) {
        const href = n.getAttribute('href'); if (!href) return;
        css.push(`<link rel="stylesheet" href="${absolutise(href)}"${n.getAttribute('media') ? ` media="${n.getAttribute('media')}"` : ''}>`);
      } else if (tag === 'style') css.push(n.toString());
    });
  }
  const tagAttrs = (name) => { const m = html.match(new RegExp(`<${name}\\b([^>]*)>`, 'i')); return m ? parseHtml(`<div ${m[1]}></div>`).firstChild : null; };
  const htmlEl = tagAttrs('html'), body = tagAttrs('body');
  const bodyAttrs = attrString(body);
  const sections = [];
  let prefix = null, mainAttrs = '';
  for (const el of root.querySelectorAll('[id^="shopify-section-template--"]')) {
    const m = el.id.match(/^shopify-section-(template--\d+__)(.+)$/);
    if (!m) continue;
    if (!prefix) { prefix = m[1]; mainAttrs = attrString(el.parentNode); }
    const { html: cleaned, scripts } = cleanSection(el.toString());
    sections.push({ instance_id: m[2], html: cleaned, css_class: el.getAttribute('class') || '', scripts_removed: scripts });
  }
  const bodyClass = body?.getAttribute('class') || '';
  return { headCss: css.join('\n'), htmlClass: htmlEl?.getAttribute('class') || '', bodyAttrs, mainAttrs, bodyClass, prefix, sections };
}

const attrString = (el) => (el && el.attributes ? Object.entries(el.attributes).map(([k, v]) => (v === '' ? k : `${k}="${String(v).replace(/"/g, '&quot;')}"`)).join(' ') : '');

const absolutise = (href) => (href.startsWith('//') ? 'https:' + href : href.startsWith('/') ? STOREFRONT + href : href);

/** kind + suffix from the body class (e.g. "template-page  lp-BTS-master  ab-toggle-pdp"). */
export function templateFromBodyClass(bodyClass) {
  const parts = bodyClass.split(/\s+/).filter(Boolean);
  const t = parts.find((p) => /^template-(index|page|product|collection)$/.test(p));
  if (!t) return null;
  const kind = t.slice('template-'.length);
  const next = parts[parts.indexOf(t) + 1];
  const suffix = next && !/^ab-|^template-/.test(next) ? next : null;
  return { kind, suffix };
}

/** Fetch (once) and cache the live render for a registered template. */
export async function loadLive(templatePath, { force = false, db = getDb(), fetchImpl } = {}) {
  const cached = db.prepare('SELECT * FROM live_pages WHERE template_path=?').get(templatePath);
  if (cached && !force && !cached.error) return { fetched: false, page: cached };
  const template = getTemplate(templatePath, db);
  if (!template) throw new Error(`The server restarted and no longer knows ${templatePath.replace(/^templates\//, '')}. Open the page again from the list on the left; your edits are kept in your browser.`);
  const url = liveUrl(template);
  const parsed = parseLivePage(await getText(url, fetchImpl));
  if (!parsed.sections.length) throw new Error(`No template sections found in ${url} (page layout changed, or the request was blocked).`);
  storeLive(templatePath, url, parsed, db);
  return { fetched: true, page: db.prepare('SELECT * FROM live_pages WHERE template_path=?').get(templatePath) };
}

export function storeLive(templatePath, url, parsed, db = getDb()) {
  const t = now();
  tx(db, () => {
    db.prepare(`INSERT INTO live_pages (template_path,url,fetched_at,head_css,html_class,body_attrs,main_attrs,prefix,section_order,error)
      VALUES (?,?,?,?,?,?,?,?,?,NULL) ON CONFLICT(template_path) DO UPDATE SET url=excluded.url, fetched_at=excluded.fetched_at,
      head_css=excluded.head_css, html_class=excluded.html_class, body_attrs=excluded.body_attrs, main_attrs=excluded.main_attrs, prefix=excluded.prefix,
      section_order=excluded.section_order, error=NULL`)
      .run(templatePath, url, t, parsed.headCss, parsed.htmlClass, parsed.bodyAttrs, parsed.mainAttrs, parsed.prefix, JSON.stringify(parsed.sections.map((s) => s.instance_id)));
    db.prepare('DELETE FROM live_sections WHERE template_path=?').run(templatePath);
    const ins = db.prepare('INSERT INTO live_sections (template_path,instance_id,html,css_class,scripts_removed,fetched_at) VALUES (?,?,?,?,?,?)');
    for (const s of parsed.sections) ins.run(templatePath, s.instance_id, s.html, s.css_class, s.scripts_removed, t);
  });
}

export const getLivePage = (templatePath, db = getDb()) => db.prepare('SELECT * FROM live_pages WHERE template_path=?').get(templatePath);
export const getLiveSection = (templatePath, id, db = getDb()) => db.prepare('SELECT * FROM live_sections WHERE template_path=? AND instance_id=?').get(templatePath, id);
export const liveSectionList = (templatePath, db = getDb()) => db.prepare('SELECT instance_id, css_class, scripts_removed, length(html) AS bytes FROM live_sections WHERE template_path=?').all(templatePath);

const KIND_BY_DIR = { pages: 'page', products: 'product', collections: 'collection' };
/** "/pages/x" → {kind:'page', handle:'x'}; "/" → {kind:'index'}. */
export function kindFromPath(pathname) {
  if (pathname === '/' || pathname === '') return { kind: 'index', handle: null };
  const m = pathname.match(/^\/(pages|products|collections)\/([^/]+)\/?$/);
  if (!m) throw new Error(`Unsupported URL ${pathname} (expected /, /pages/…, /products/… or /collections/…).`);
  return { kind: KIND_BY_DIR[m[1]], handle: decodeURIComponent(m[2]) };
}
const normUrl = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '').replace(/\/$/, '') || '/';
/** The id a template's preview is stored under: the template path, or "path#owner" when the same template is opened on a different page. */
export const basePath = (id) => String(id).split('#')[0];

/**
 * Open any storefront URL (optionally with a known template path) for previewing. Reads the published page once
 * (read-only), registers the template if new, and caches every template section. The template comes from
 * ?view= or the page's body class, never guessed from the handle.
 */
export async function openEntry({ url, templatePath = null, force = false }, { db = getDb(), fetchImpl } = {}) {
  const u = new URL(url, STOREFRONT + '/');
  if (u.origin !== new URL(STOREFRONT).origin && !/firstday\.com$/.test(u.hostname)) throw new Error('Only firstday.com URLs can be previewed.');
  const view = u.searchParams.get('view');
  const pathQ = (u.pathname.replace(/\/$/, '') || '/') + (view ? `?view=${encodeURIComponent(view)}` : '');
  const { kind, handle } = kindFromPath(u.pathname);
  let parsed = null, suffix = view || null;
  if (!templatePath) {
    parsed = parseLivePage(await getText(STOREFRONT + pathQ, fetchImpl));
    const b = templateFromBodyClass(parsed.bodyClass);
    if (b && b.kind !== kind) throw new Error(`Page reports template kind ${b.kind}, expected ${kind}.`);
    suffix = view || b?.suffix || null;
    templatePath = tplPath(kind, suffix);
  } else {
    const m = templatePath.match(/^templates\/[a-z_]+(?:\.(.+))?\.json$/); suffix = m?.[1] ?? null;
  }
  let id = templatePath;
  const row = getTemplate(id, db);
  if (row && row.source_url && normUrl(row.source_url) !== normUrl(pathQ)) id = `${templatePath}#${handle || 'home'}`;
  if (!getTemplate(id, db)) {
    db.prepare(`INSERT INTO templates (path,kind,suffix,source_url,handle,status,seeded_at,notes) VALUES (?,?,?,?,?,'seeded',?,?)`)
      .run(id, kind, suffix, pathQ, handle, now(), JSON.stringify({ via: 'live page', findings: [] }));
  } else if (!getTemplate(id, db).source_url) db.prepare('UPDATE templates SET source_url=? WHERE path=?').run(pathQ, id);
  const cached = getLivePage(id, db);
  if (cached && !force && !parsed && normUrl(cached.url) === normUrl(STOREFRONT + pathQ)) return { templatePath: id, fetched: false };
  if (!parsed) parsed = parseLivePage(await getText(STOREFRONT + pathQ, fetchImpl));
  if (!parsed.sections.length) throw new Error(`No template sections found at ${STOREFRONT + pathQ}.`);
  storeLive(id, STOREFRONT + pathQ, parsed, db);
  // Section list for templates without an Admin inventory: what the live page shows, in order.
  if (!db.prepare('SELECT 1 FROM sections WHERE template_path IN (?,?) LIMIT 1').get(id, basePath(id))) {
    const ins = db.prepare(`INSERT INTO sections (template_path,instance_id,type,name,order_idx,disabled,summary,source) VALUES (?,?,?,?,?,0,?,'live')`);
    parsed.sections.forEach((s, i) => ins.run(id, s.instance_id, typeHint(s.css_class), null, i, 'Discovered on the live page; name/type confirmed only after an Admin API harvest.'));
  }
  return { templatePath: id, fetched: true };
}

/** Back-compat wrapper: register from a URL. */
export const registerFromLive = (input, opts) => openEntry({ url: String(input).startsWith('http') || String(input).startsWith('/') ? input : '/' + input }, opts);

/** "shopify-section pdp-v2-two-up-section" → "pdp-v2-two-up?" (a hint only, marked with "?"). */
export function typeHint(cssClass) {
  const c = String(cssClass).split(/\s+/).find((x) => x !== 'shopify-section' && x.endsWith('-section'));
  return c ? c.replace(/-section$/, '') + '?' : null;
}

/**
 * Free hosting wipes the cache on every restart. Any request that carries a composition can re-register its
 * templates from the page each one came from (comp.sources), so nothing depends on the server remembering.
 */
export async function ensureTemplates(comp, { db = getDb(), fetchImpl } = {}) {
  const sources = comp?.sources || {};
  for (const t of new Set((comp?.items || []).map((i) => i.template_path).filter(Boolean))) {
    if (getTemplate(t, db)) continue;
    const src = sources[t] || (t.includes('#') ? '/pages/' + t.split('#')[1] : null);
    if (!src) continue; // reported as unavailable per section, with how to fix it
    const u = new URL(src, STOREFRONT + '/');
    if (u.origin !== new URL(STOREFRONT).origin && !/(^|\.)firstday\.com$/.test(u.hostname)) continue;
    const { kind, handle } = kindFromPath(u.pathname);
    const suffix = basePath(t).match(/^templates\/[a-z_]+(?:\.(.+))?\.json$/)?.[1] ?? null;
    const pathQ = (u.pathname.replace(/\/$/, '') || '/') + u.search;
    db.prepare(`INSERT INTO templates (path,kind,suffix,source_url,handle,status,seeded_at,notes) VALUES (?,?,?,?,?,'seeded',?,?)`)
      .run(t, kind, suffix, pathQ, handle, now(), JSON.stringify({ via: 'restored from prototype source', findings: [] }));
    try { await loadLive(t, { db, fetchImpl }); }
    catch (e) { db.prepare('DELETE FROM templates WHERE path=?').run(t); throw e; }
    const page = getLivePage(t, db);
    if (!db.prepare('SELECT 1 FROM sections WHERE template_path IN (?,?) LIMIT 1').get(t, basePath(t))) {
      const ins = db.prepare(`INSERT INTO sections (template_path,instance_id,type,name,order_idx,disabled,summary,source) VALUES (?,?,?,?,?,0,?,'live')`);
      JSON.parse(page.section_order).forEach((id, i) => { const row = getLiveSection(t, id, db); ins.run(t, id, typeHint(row?.css_class || ''), null, i, 'Discovered on the live page; name/type confirmed only after an Admin API harvest.'); });
    }
  }
}
