// Live storefront render: one public, read-only GET of the published page per template, cached in SQLite.
// Every template section's real theme output is extracted as-is (scripts removed), along with the
// theme's stylesheets. No Admin API token needed; nothing is ever written to Shopify.
import { getDb, now, tx } from '../db/index.js';
import { parseHtml, cleanSection } from './dom.js';
import { parseSource, templatePath as tplPath } from '../shopify/resolve.js';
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
  const root = parseHtml(html);
  const head = root.querySelector('head');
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
  const htmlEl = root.querySelector('html'), body = root.querySelector('body');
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
  const t = parts.find((p) => /^template-(page|product)$/.test(p));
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
  if (!template) throw new Error(`${templatePath} is not registered.`);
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

/**
 * Register a template straight from a live URL (no Admin token needed). The template path comes from
 * ?view= or the page's body class; sections come from the live page. Names/types are filled in later
 * if the raw template is harvested via the Admin API.
 */
export async function registerFromLive(input, { db = getDb(), fetchImpl } = {}) {
  const p = parseSource(input);
  if (!p.handle) throw new Error('Give a firstday.com page or product URL.');
  const url = new URL(String(input).startsWith('http') ? input : STOREFRONT + (String(input).startsWith('/') ? '' : '/') + input);
  const pathAndQuery = url.pathname + (url.searchParams.get('view') ? `?view=${url.searchParams.get('view')}` : '');
  const parsed = parseLivePage(await getText(STOREFRONT + pathAndQuery, fetchImpl));
  const fromBody = templateFromBodyClass(parsed.bodyClass);
  const kind = p.kind, suffix = p.suffix ?? fromBody?.suffix ?? null;
  if (fromBody && fromBody.kind !== kind) throw new Error(`Page reports template kind ${fromBody.kind}, expected ${kind}.`);
  const path = tplPath(kind, suffix);
  if (!parsed.sections.length) throw new Error(`No template sections found at ${url}.`);
  const t = now();
  tx(db, () => {
    const exists = db.prepare('SELECT 1 FROM templates WHERE path=?').get(path);
    if (!exists) {
      db.prepare(`INSERT INTO templates (path,kind,suffix,source_url,handle,status,seeded_at,notes) VALUES (?,?,?,?,?,'seeded',?,?)`)
        .run(path, kind, suffix, pathAndQuery, p.handle, t, JSON.stringify({ via: 'live page (body class)', findings: [] }));
      const ins = db.prepare(`INSERT INTO sections (template_path,instance_id,type,name,order_idx,disabled,summary,source) VALUES (?,?,?,?,?,0,?, 'live')`);
      parsed.sections.forEach((s, i) => ins.run(path, s.instance_id, typeHint(s.css_class), null, i, 'Discovered on the live page; name/type confirmed only after an Admin API harvest.'));
    } else if (!getTemplate(path, db).source_url) {
      db.prepare('UPDATE templates SET source_url=? WHERE path=?').run(pathAndQuery, path);
    }
  });
  storeLive(path, STOREFRONT + pathAndQuery, parsed, db);
  return { templatePath: path, sections: parsed.sections.length, created: true };
}

/** "shopify-section pdp-v2-two-up-section" → "pdp-v2-two-up?" (a hint only, marked with "?"). */
export function typeHint(cssClass) {
  const c = String(cssClass).split(/\s+/).find((x) => x !== 'shopify-section' && x.endsWith('-section'));
  return c ? c.replace(/-section$/, '') + '?' : null;
}
