// Page composer: an ordered list of real section instances (any templates, repeats allowed), each rendered
// from the live storefront's own output for that instance, with copy/image edits applied on top.
// Structure is never changed: edits replace text inside existing text nodes or swap an existing image's src.
import { getDb } from '../db/index.js';
import { getTemplate, getSections } from '../harvest/harvest.js';
import { loadLive, getLivePage, getLiveSection, STOREFRONT, typeHint, basePath } from '../storefront/live.js';
import { applyEdits, ctaTexts, parseHtml, textUnits, WALK_JS } from '../storefront/dom.js';
import { sectionFlags } from '../flags/index.js';
import { META_CSS, previewStrip, manifest, unavailable } from './chrome.js';
import { esc } from '../content/richtext.js';
import { numbersIn } from '../analysis/modules.js';

const PART_RE = /<link[^>]*>|<style[\s\S]*?<\/style>/gi;

/**
 * @param {{title?, items:[{template_path, instance_id, edits?:[]}]}} comp
 * @param {{mode?: 'app'|'export'}} opts
 * @returns {{html, flags, sections}}
 */
export async function renderComposition(comp, { mode = 'app', db = getDb() } = {}) {
  const items = comp.items || [];
  const templates = [...new Set(items.map((i) => i.template_path))];
  const pages = new Map(), loadErrors = new Map();
  for (const t of templates) {
    try { await loadLive(t, { db }); pages.set(t, getLivePage(t, db)); }
    catch (e) { loadErrors.set(t, e.message); }
  }
  const footnoted = new Map();
  const isFootnoted = (t) => {
    if (!footnoted.has(t)) {
      const rows = db.prepare('SELECT html FROM live_sections WHERE template_path=?').all(t);
      footnoted.set(t, rows.some((r) => /[*†‡]/.test(textUnits(parseHtml(r.html)).map((u) => u.text).join(' '))));
    }
    return footnoted.get(t);
  };

  // Numbers that appear anywhere in the live copy of the templates involved, or in the brief: an edit that
  // introduces any other number is flagged for verification (the tool never decides a claim is true).
  const sourced = new Set(numbersIn(comp.brief || ''));
  for (const t of templates) for (const r of db.prepare('SELECT html FROM live_sections WHERE template_path=?').all(t)) for (const u of textUnits(parseHtml(r.html))) numbersIn(u.text).forEach((x) => sourced.add(x));
  const parts = [], flags = [], out = [], manifestSections = [];
  const notes = new Set();
  let scriptsRemoved = 0;
  items.forEach((item, n) => {
    const meta = secOf(item.template_path, db).find((s) => s.instance_id === item.instance_id) || {};
    const name = meta.name || null;
    const type = meta.type || null;
    const base = { n, template_path: item.template_path, instance_id: item.instance_id, name, type };
    const fail = (why) => {
      parts.push(`<div data-mp-item="${n}" style="padding:24px 16px">${unavailable(`${name || item.instance_id} (${item.template_path.replace('templates/', '')})`, why)}</div>`);
      flags.push({ level: 'error', rule: 'unavailable', instance_id: item.instance_id, message: `${name || item.instance_id}: ${why}` });
      manifestSections.push({ ...base, name: name || 'NOT RENDERED', type: type || '?', slotNotes: [esc(why)] });
      out.push({ ...base, ok: false, error: why });
    };
    if (loadErrors.has(item.template_path)) return fail(`live page could not be read (${loadErrors.get(item.template_path)})`);
    const live = getLiveSection(item.template_path, item.instance_id, db);
    if (!live) return fail(meta.disabled ? 'disabled in the theme — renders nothing on the live page' : 'not present on the live page (it may be hidden, disabled, or the page changed since the template was read)');
    const { html, applied, stale } = applyEdits(live.html, item.edits || []);
    scriptsRemoved += live.scripts_removed;
    parts.push(html.replace(/^(\s*<[a-zA-Z][\w-]*)/, `$1 data-mp-item="${n}"`));
    const sf = sectionFlags({ instance_id: item.instance_id, name, applied, stale, ctas: ctaTexts(live.html), footnoted: isFootnoted(item.template_path) });
    flags.push(...sf.map((f) => ({ ...f, n })));
    for (const e of applied.filter((x) => x.kind !== 'img')) {
      const un = numbersIn(e.text).filter((x) => !sourced.has(x));
      if (un.length) flags.push({ level: 'warn', rule: 'unsourced-number', n, k: e.k, instance_id: item.instance_id, message: `${name || item.instance_id}: ${un.join(', ')} does not appear in the live copy or the brief. Verify the claim before using it.` });
    }
    for (const e of applied.filter((x) => x.kind === 'img')) {
      if (String(e.src).startsWith('data:')) flags.push({ level: 'info', rule: 'local-image', n, k: e.k, instance_id: item.instance_id, message: `${name || item.instance_id}: image #${e.k} is an upload kept in this browser only (preview). Add it to Shopify Files before building the real page.` });
      else if (!/^https:\/\/(cdn\.shopify\.com|([\w-]+\.)?firstday\.com)\//.test(e.src)) flags.push({ level: 'warn', rule: 'external-image', n, k: e.k, instance_id: item.instance_id, message: `${name || item.instance_id}: image #${e.k} comes from outside Shopify/firstday.com. Check you have the rights to use it, and add it to Shopify Files before building.` });
    }
    const shownType = type || typeHint(live.css_class) || '?';
    const slotNotes = [
      `live render of <code>${esc(pages.get(item.template_path).url)}</code>, read ${esc(live.fetched_at.slice(0, 16).replace('T', ' '))} UTC`,
      ...applied.map((e) => e.kind === 'img' ? `image #${e.k} swapped → <code>${esc(e.src)}</code>` : `text #${e.k}: “${esc(clip(e.original))}” → “${esc(clip(e.text))}”`),
      ...stale.map((e) => `<strong>edit NOT applied</strong> (live copy changed): #${e.k} “${esc(clip(e.original))}”`),
    ];
    manifestSections.push({ ...base, name, type: shownType, slotNotes });
    out.push({ ...base, ok: true, type: shownType, applied: applied.length, stale: stale.length });
  });

  // Omitted + cross-template additions, relative to the first item's template.
  const baseTpl = items[0]?.template_path;
  const used = new Set(items.map((i) => `${i.template_path}|${i.instance_id}`));
  const omitted = [];
  if (baseTpl && pages.get(baseTpl)) {
    for (const id of JSON.parse(pages.get(baseTpl).section_order)) {
      if (!used.has(`${baseTpl}|${id}`)) {
        const m = secOf(baseTpl, db).find((s) => s.instance_id === id);
        omitted.push(`${m?.name || id} — ${id} (from ${baseTpl})`);
      }
    }
  }
  const additions = items.filter((i) => i.template_path !== baseTpl).map((i) => `${i.instance_id} — reused from ${i.template_path} (real section instance from another template, not a new module)`);
  const repeats = items.filter((i, idx) => items.findIndex((x) => x.template_path === i.template_path && x.instance_id === i.instance_id) !== idx);
  if (repeats.length) notes.add(`Repeated instances: ${repeats.map((r) => r.instance_id).join(', ')} (same section shown more than once).`);
  notes.add(`Rendered from the published theme's own HTML for each section (read-only storefront GET of ${STOREFRONT}). ${scriptsRemoved} theme script(s) were removed: sliders, tabs, accordions, videos and pop-ups show their initial state and are not interactive.`);
  notes.add('Media shim: autoplay videos (data-fd-autoplay) are started and revealed by a small preview script that re-implements the theme\'s ptu-media behaviour; all other theme JS is removed.');
  notes.add('Header, footer, announcement bar and drawers are layout sections and are not included.');
  notes.add('Fonts: the theme loads sofia-pro from Adobe Typekit, which may only serve firstday.com. If it is blocked here, text falls back to the browser default and line breaks can differ from live.');
  if (templates.length > 1) notes.add(`Theme CSS merged from ${templates.length} templates; page/body classes come from ${baseTpl}.`);

  // Head: stylesheets + head styles from every template involved (de-duplicated).
  const head = [], seen = new Set();
  for (const t of templates) for (const p of (pages.get(t)?.head_css.match(PART_RE) || [])) { if (!seen.has(p)) { seen.add(p); head.push(p); } }
  const bp = pages.get(baseTpl) || {};
  const title = comp.title || 'Page prototype';
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const editsData = items.map((i) => (i.edits || []).filter((e) => e.kind !== 'img'));
  const html = `<!DOCTYPE html>
<html class="${esc(bp.html_class || '')}" lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<base href="${STOREFRONT}/" target="_blank">
<title>PREVIEW — ${esc(title)}</title>
${head.join('\n')}
<style>${META_CSS}
.mp-meta{position:relative;z-index:2147483000}
${mode === 'app' ? 'mp-edit{outline:1px dashed rgba(180,35,24,.55);outline-offset:1px}\n[data-mp-img]{outline:2px dashed rgba(180,35,24,.55)}' : ''}
</style>
</head>
<body ${bp.body_attrs || ''}>
${previewStrip({ title, generatedAt })}
<main ${bp.main_attrs || ''}>
${parts.join('\n')}
</main>
${manifest({ sections: manifestSections, omitted, additions, notes: [...notes] })}
${MEDIA_SHIM}
${mode === 'app' ? editorScript(editsData) : ''}
</body></html>`;
  return { html, flags, sections: out, omitted, additions };
}

const MEDIA_SHIM = `<script>(function(){var ok=!matchMedia('(prefers-reduced-motion: reduce)').matches;
document.querySelectorAll('video[data-fd-autoplay]').forEach(function(v){
  var host=v.parentElement; v.muted=true; v.preload='auto';
  v.addEventListener('playing',function(){ if(host) host.classList.add('is-video-ready'); });
  if(ok){ v.autoplay=true; v.load(); var p=v.play(); if(p&&p.catch) p.catch(function(){}); }
});})();</script>`;

/** Section inventory for a preview id; "path#owner" ids share the template's Admin inventory when one exists. */
export function secOf(id, db = getDb()) {
  const own = getSections(id, db), base = id.includes('#') ? getSections(basePath(id), db) : [];
  return base.some((s) => s.source === 'raw') ? base : own.length ? own : base;
}

const clip = (s, n = 70) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/** In-preview script (app mode only): click-to-pick text/images, live typing, overflow measurement. */
function editorScript(editsData) {
  return `<script>
(function(){
${WALK_JS}
var EDITS = ${JSON.stringify(editsData).replace(/</g, '\\u003c')};
var editing = true;
function itemEl(n){ return document.querySelector('[data-mp-item="'+n+'"]'); }
function post(m){ parent.postMessage(Object.assign({mp:true}, m), '*'); }
// It's a preview: links and forms never navigate or submit.
document.addEventListener('submit', function(e){ e.preventDefault(); }, true);
var box = document.createElement('div');
box.style.cssText = 'position:absolute;pointer-events:none;border:2px solid #2f6fed;border-radius:3px;z-index:2147483646;display:none';
document.body.appendChild(box);
function textAt(x, y){
  var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  if (!r && document.caretPositionFromPoint) { var p = document.caretPositionFromPoint(x, y); if (p) r = { startContainer: p.offsetNode }; }
  if (!r) return null;
  var node = r.startContainer;
  if (node.nodeType !== 3 && !(node.tagName && node.tagName.toLowerCase() === 'mp-edit')) return null;
  var ed = node.nodeType === 3 && node.parentNode.closest ? node.parentNode.closest('mp-edit') : null; if (ed) node = ed;
  var item = (node.nodeType === 3 ? node.parentNode : node).closest('[data-mp-item]'); if (!item) return null;
  var units = mpTextUnits(item);
  for (var i = 0; i < units.length; i++) if (units[i].node === node) return { n: +item.dataset.mpItem, k: units[i].k, node: node, text: units[i].text, isEdit: !!units[i].isEdit };
  return null;
}
function hostRect(node){ var el = node.nodeType === 3 ? node.parentNode : node; return el.getBoundingClientRect(); }
document.addEventListener('mousemove', function(e){
  if (!editing) return;
  var t = textAt(e.clientX, e.clientY), img = !t && e.target.tagName === 'IMG' ? e.target : null;
  var r = t ? hostRect(t.node) : img ? img.getBoundingClientRect() : null;
  if (!r) { box.style.display = 'none'; return; }
  box.style.display = 'block'; box.style.left = (r.left + scrollX - 2) + 'px'; box.style.top = (r.top + scrollY - 2) + 'px'; box.style.width = (r.width + 4) + 'px'; box.style.height = (r.height + 4) + 'px';
}, true);
document.addEventListener('click', function(e){
  var a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault();
  if (!editing) return;
  var t = textAt(e.clientX, e.clientY);
  if (t) { e.preventDefault(); e.stopPropagation(); post({ type: 'pick', kind: 'text', n: t.n, k: t.k, text: t.text, isEdit: t.isEdit }); return; }
  if (e.target.tagName === 'IMG') {
    var item = e.target.closest('[data-mp-item]'); if (!item) return;
    e.preventDefault(); e.stopPropagation();
    var imgs = item.querySelectorAll('img'), k = Array.prototype.indexOf.call(imgs, e.target);
    var orig = e.target.getAttribute('data-mp-img') ? null : (e.target.currentSrc || e.target.src);
    post({ type: 'pick', kind: 'img', n: +item.dataset.mpItem, k: k, src: e.target.getAttribute('src'), shown: orig, w: e.target.naturalWidth, h: e.target.naturalHeight });
  }
}, true);
window.addEventListener('message', function(e){
  var m = e.data || {}; if (!m.mp) return;
  if (m.type === 'editing') { editing = !!m.on; box.style.display = 'none'; }
  if (m.type === 'scroll') { var el = itemEl(m.n); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  if (m.type === 'set') {
    var el = itemEl(m.n); if (!el) return;
    var u = mpTextUnits(el)[m.k]; if (!u) return;
    if (m.original != null) { var L = EDITS[m.n] = EDITS[m.n] || []; if (!L.some(function(x){ return x.k === m.k; })) L.push({ k: m.k, original: m.original, text: m.text }); }
    if (u.node.nodeType === 3) { var w = document.createElement('mp-edit'); w.dataset.k = m.k; u.node.parentNode.replaceChild(w, u.node); w.textContent = m.text; }
    else u.node.textContent = m.text;
    measureSoon();
  }
});
// Overflow / growth measurement for every edited text, at the current width. Reported, never fixed.
function block(el){ while (el && el !== document.body) { var d = getComputedStyle(el).display; if (d !== 'inline' && d !== 'contents') return el; el = el.parentElement; } return document.body; }
function measure(){
  var flags = [];
  EDITS.forEach(function(list, n){
    var item = itemEl(n); if (!item) return;
    item.querySelectorAll('mp-edit').forEach(function(ed){
      var k = +ed.dataset.k, e = list.filter(function(x){ return x.k === k; })[0]; if (!e) return;
      var b = block(ed), cs = getComputedStyle(b);
      var lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2;
      var now = ed.textContent, h1 = b.getBoundingClientRect().height;
      var over = b.scrollWidth > b.clientWidth + 1 || ((cs.overflow + cs.overflowY).indexOf('hidden') !== -1 && b.scrollHeight > b.clientHeight + 1);
      ed.textContent = e.original; var h0 = b.getBoundingClientRect().height; ed.textContent = now;
      var l0 = Math.max(1, Math.round(h0 / lh)), l1 = Math.max(1, Math.round(h1 / lh));
      if (over) flags.push({ level: 'error', rule: 'overflow', n: n, k: k, message: 'Text #' + k + ' overflows its box at ' + innerWidth + 'px.' });
      else if (h1 - h0 > lh * 0.5) flags.push({ level: 'warn', rule: 'grew', n: n, k: k, message: 'Text #' + k + ' grew from ~' + l0 + ' to ~' + l1 + ' lines at ' + innerWidth + 'px (+' + Math.round(h1 - h0) + 'px).' });
    });
  });
  post({ type: 'measure', width: innerWidth, flags: flags });
}
var mt; function measureSoon(){ clearTimeout(mt); mt = setTimeout(measure, 150); }
(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve()).then(function(){ setTimeout(measure, 300); });
addEventListener('load', measureSoon); addEventListener('resize', measureSoon);
post({ type: 'ready' });
})();
</script>`;
}
