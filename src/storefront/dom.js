// HTML helpers for live-rendered sections: cleaning, the editable-text walk, and applying edits.
// The text walk here MUST match WALK_JS (the in-browser copy used by the click-to-edit script):
// same skipped tags, same "non-whitespace text node" rule, same <mp-edit> handling.
import { parse, TextNode } from 'node-html-parser';
import { esc } from '../content/richtext.js';

export const SKIP_TAGS = ['script', 'style', 'noscript', 'template', 'svg', 'iframe', 'textarea', 'select', 'option', 'head', 'title'];
const PARSE_OPTS = { comment: false, blockTextElements: { script: true, noscript: true, style: true, pre: true, textarea: true } };

export const parseHtml = (html) => parse(html, PARSE_OPTS);
export const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const decode = (raw) => parse(`<b>${raw}</b>`).firstChild.text;

/** Editable text units in document order: [{k, node, text, isEdit}] (k = ordinal within the section). */
export function textUnits(root) {
  const out = [];
  const visit = (n) => {
    if (n.nodeType === 3) {
      const t = n.text;
      if (t.trim()) out.push({ k: out.length, node: n, text: norm(t) });
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = (n.rawTagName || '').toLowerCase();
    if (tag === 'mp-edit') { out.push({ k: out.length, node: n, text: norm(n.text), isEdit: true }); return; }
    if (SKIP_TAGS.includes(tag)) return;
    n.childNodes.forEach(visit);
  };
  visit(root);
  return out;
}

/** Images in document order (k = ordinal within the section). */
export const imageUnits = (root) => root.querySelectorAll('img').map((node, k) => ({ k, node, src: node.getAttribute('src') || node.getAttribute('data-src') || '' }));

/** Clean a live section: drop scripts/noscript (counted), un-lazy images. Structure is otherwise untouched. */
export function cleanSection(html) {
  const root = parseHtml(html);
  let scripts = 0;
  root.querySelectorAll('script').forEach((s) => { scripts++; s.remove(); });
  root.querySelectorAll('noscript').forEach((s) => s.remove());
  root.querySelectorAll('img, source, video').forEach((el) => {
    const ds = el.getAttribute('data-src'); const dss = el.getAttribute('data-srcset');
    const src = el.getAttribute('src') || '';
    if (ds && (!src || src.startsWith('data:'))) el.setAttribute('src', ds);
    if (dss && !el.getAttribute('srcset')) el.setAttribute('srcset', dss);
  });
  return { html: root.toString(), scripts };
}

/**
 * Apply edits to a section's HTML. Every edit carries the original text/src it was made against;
 * if the live section no longer has that original at that position the edit is NOT applied and is
 * reported as stale (never silently re-targeted).
 * edits: [{kind:'text', k, original, text} | {kind:'img', k, original, src}]
 */
export function applyEdits(html, edits = []) {
  const root = parseHtml(html);
  const units = textUnits(root), imgs = imageUnits(root);
  const applied = [], stale = [];
  for (const e of edits) {
    if (e.kind === 'img') {
      const u = imgs[e.k];
      if (!u || (e.original && !sameSrc(u.src, e.original))) { stale.push({ ...e, found: u?.src ?? null }); continue; }
      const img = u.node;
      img.setAttribute('src', e.src); img.removeAttribute('srcset'); img.removeAttribute('data-src'); img.removeAttribute('data-srcset'); img.removeAttribute('sizes');
      img.setAttribute('data-mp-img', String(e.k));
      const pic = img.parentNode;
      if (pic && (pic.rawTagName || '').toLowerCase() === 'picture') pic.querySelectorAll('source').forEach((s) => s.remove());
      applied.push(e);
      continue;
    }
    const u = units[e.k];
    if (!u || u.text !== norm(e.original)) { stale.push({ ...e, found: u?.text ?? null }); continue; }
    const raw = u.node.nodeType === 3 ? u.node.rawText : u.node.innerHTML;
    const lead = u.node.nodeType === 3 ? raw.match(/^\s*/)[0] : '', trail = u.node.nodeType === 3 ? raw.match(/\s*$/)[0] : '';
    const el = parse(`<mp-edit data-k="${e.k}">${esc(e.text)}</mp-edit>`).firstChild;
    const parent = u.node.parentNode;
    parent.exchangeChild(u.node, el);
    // Keep the spaces around the original text (insertAdjacentHTML drops whitespace-only strings).
    const at = parent.childNodes.indexOf(el);
    if (trail) parent.childNodes.splice(at + 1, 0, new TextNode(trail, parent));
    if (lead) parent.childNodes.splice(at, 0, new TextNode(lead, parent));
    applied.push(e);
  }
  return { html: root.toString(), applied, stale };
}

const sameSrc = (a, b) => stripQ(a) === stripQ(b);
const stripQ = (u) => String(u || '').replace(/^https?:/, '').replace(/[?#].*$/, '');

/** Texts of buttons/links that look like CTAs, with their unit ordinals (for CTA-mismatch flags). */
export function ctaTexts(html) {
  const root = parseHtml(html);
  const units = textUnits(root);
  const byNode = new Map(units.map((u) => [u.node, u.k]));
  return root.querySelectorAll('button, a, input[type=submit]').map((el) => {
    const cls = (el.getAttribute('class') || '').toLowerCase();
    const isCta = el.rawTagName.toLowerCase() !== 'a' || /btn|button|cta/.test(cls);
    if (!isCta) return null;
    const ks = []; const walk = (n) => { if (byNode.has(n)) ks.push(byNode.get(n)); (n.childNodes || []).forEach(walk); }; walk(el);
    const text = norm(el.text || el.getAttribute('value'));
    return text ? { text, ks } : null;
  }).filter(Boolean);
}

export { decode };

/** Browser copy of textUnits (stringified into the editor script). Keep in sync with textUnits above. */
export const WALK_JS = `
var MP_SKIP = ${JSON.stringify(SKIP_TAGS)};
function mpTextUnits(root){
  var out=[];
  (function visit(n){
    if(n.nodeType===3){ if(n.nodeValue.trim()) out.push({k:out.length,node:n,text:n.nodeValue.replace(/\\s+/g,' ').trim()}); return; }
    if(n.nodeType!==1) return;
    var tag=n.tagName.toLowerCase();
    if(tag==='mp-edit'){ out.push({k:out.length,node:n,text:n.textContent.replace(/\\s+/g,' ').trim(),isEdit:true}); return; }
    if(MP_SKIP.indexOf(tag)!==-1) return;
    for(var c=n.firstChild;c;c=c.nextSibling) visit(c);
  })(root);
  return out;
}`;
