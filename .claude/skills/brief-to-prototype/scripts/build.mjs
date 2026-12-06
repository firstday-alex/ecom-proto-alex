#!/usr/bin/env node
// Build a prototype from a composition (+ optional rewrite answer) against a running local app.
// Usage: node build.mjs <comp.json> [answer.json] [--name School-Partners] [--url http://localhost:3999]
// Writes prototypes/<name>.json (open in the app: ⋯ → Open prototype file…) and prototypes/<name>.html.
// Read-only: it only calls the app's own endpoints, which read the storefront and Shopify.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const name = opt('--name', null);
const base = opt('--url', process.env.MP_URL || 'http://localhost:3999');
const [compPath, answerPath] = args;
if (!compPath) { console.error('usage: build.mjs <comp.json> [answer.json] [--name N] [--url U]'); process.exit(2); }

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../../..');
const comp = JSON.parse(fs.readFileSync(compPath, 'utf8'));
const post = async (p, body, raw) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${p}: ${r.status} ${await r.text()}`);
  return raw ? r.text() : r.json();
};

if (answerPath) {
  const answer = fs.readFileSync(answerPath, 'utf8');
  const v = await post('/api/rewrite/import', { ...comp, answer });
  for (const w of v.warnings) console.log('WARN', w);
  for (const p of v.proposals) {
    const item = comp.items[p.n];
    item.edits = item.edits || [];
    if (p.new_purpose) item.purpose = p.new_purpose;
    for (const e of p.edits) {
      item.edits = item.edits.filter((x) => !(x.kind === 'text' && x.k === e.k));
      item.edits.push({ kind: 'text', k: e.k, original: e.original, text: e.text });
      if (e.unsourced.length) console.log(`UNSOURCED module ${p.n + 1} #${e.k}: ${e.unsourced.join(', ')}`);
      if (e.longer) console.log(`LONGER module ${p.n + 1} #${e.k}: ${e.longer}% of original`);
    }
    for (const f of p.image_flags) console.log(`IMAGE module ${p.n + 1} #${f.k}: ${f.reason} (${f.src})`);
  }
}

const r = await post('/api/compose', comp);
console.log('sections:', r.sections.map((s) => `${s.n + 1}. ${s.name || s.instance_id} ${s.ok ? `applied ${s.applied}${s.stale ? ` STALE ${s.stale}` : ''}` : `UNAVAILABLE ${s.error || ''}`}`).join(' | '));
console.log(r.flags.length ? r.flags.map((f) => `FLAG ${f.level} ${f.rule}: ${f.message}`).join('\n') : 'flags: none (server-side; overflow is measured in the browser — check screenshots/app)');

const out = name || String(comp.title || 'prototype').replace(/[^\w-]+/g, '-').slice(0, 60);
fs.mkdirSync(path.join(repo, 'prototypes'), { recursive: true });
fs.writeFileSync(path.join(repo, 'prototypes', `${out}.json`), JSON.stringify({ ...comp, format: 'module-preview/prototype@1' }, null, 2));
fs.writeFileSync(path.join(repo, 'prototypes', `${out}.html`), await post('/api/compose?mode=export', comp, true));
console.log(`wrote prototypes/${out}.json and prototypes/${out}.html`);
