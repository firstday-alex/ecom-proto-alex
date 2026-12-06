import express from 'express';
import { getDb } from '../db/index.js';
import { findTemplate } from '../harvest/lookup.js';
import { harvest, getTemplate, getSections } from '../harvest/harvest.js';
import { hasShopify } from '../config.js';
import { renderableTypes } from '../render/registry.js';

export const api = express.Router();

api.get('/status', (_req, res) => res.json({ shopifyConfigured: hasShopify(), readOnly: true, renderableTypes: renderableTypes() }));

api.get('/templates', (_req, res) => {
  const db = getDb();
  res.json(db.prepare(`SELECT t.path, t.kind, t.suffix, t.handle, t.source_url, t.status, t.byte_size, t.seeded_at, t.harvested_at,
    (SELECT COUNT(*) FROM sections s WHERE s.template_path=t.path) AS sections,
    (SELECT COUNT(*) FROM sections s WHERE s.template_path=t.path AND s.disabled=0) AS enabled
    FROM templates t ORDER BY t.path`).all());
});

api.get('/inventory', async (req, res) => {
  try {
    const src = await findTemplate(String(req.query.source || ''));
    const tpl = getTemplate(src.templatePath);
    if (!tpl) return res.status(404).json({ error: `${src.templatePath} not registered; POST /api/harvest to fetch it once.`, source: src });
    let findings = [];
    try { findings = JSON.parse(tpl.notes).findings || []; } catch {}
    const { raw_json, ...meta } = tpl;
    const types = new Set(renderableTypes());
    res.json({ source: src, template: meta, findings, sections: getSections(src.templatePath).map(({ settings_json, custom_css_json, blocks_json, settings, custom_css, blocks, slot_refs_json, ...s }) => ({ ...s, renderable: types.has(s.type) })) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

api.post('/harvest', express.json(), async (req, res) => {
  try {
    const r = await harvest(String(req.body.source || ''), { force: Boolean(req.body.force) });
    const { raw_json, ...meta } = r.template;
    res.json({ fetched: r.fetched, template: meta, findings: r.findings, sectionCount: r.sections.length });
  } catch (e) { res.status(e.name === 'ShopifyNotConfigured' ? 503 : 400).json({ error: e.message }); }
});

// ---- Live render + page composer ----
import { loadLive, liveSectionList, getLivePage, openEntry, basePath } from '../storefront/live.js';
import { renderComposition, secOf } from '../render/compose.js';
import { ensureTemplates } from '../storefront/live.js';
import { imageLibrary, filesImages } from '../images.js';

api.get('/images/files', async (req, res) => {
  try { res.json(await filesImages({ force: req.query.refresh === '1' })); } catch (e) { res.status(500).json({ error: e.message }); }
});

api.get('/images', async (req, res) => {
  try { res.json(await imageLibrary({ force: req.query.refresh === '1' })); } catch (e) { res.status(500).json({ error: e.message }); }
});
import { getCatalog, buildCatalog } from '../catalog.js';

// Every previewable template/page (Admin theme template list + public sitemap), cached.
api.get('/catalog', async (req, res) => {
  try {
    let c = getCatalog();
    if (!c || req.query.refresh) c = await buildCatalog();
    const loaded = new Set(listLoaded());
    res.json({ ...c, loaded: [...loaded] });
  } catch (e) { res.status(502).json({ error: e.message }); }
});
const listLoaded = () => getDb().prepare('SELECT template_path FROM live_pages').all().map((r) => r.template_path);

// Open a catalog entry or any firstday.com URL: read the live page once, return its sections in order.
api.post('/live/open', express.json(), async (req, res) => {
  try {
    const r = await openEntry({ url: String(req.body.url || ''), templatePath: req.body.templatePath || null, force: Boolean(req.body.force) });
    const page = getLivePage(r.templatePath);
    res.json({ templatePath: r.templatePath, fetched: r.fetched, fetched_at: page.fetched_at, url: page.url, sections: liveSections(r.templatePath) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

api.post('/live/load', express.json(), async (req, res) => {
  try {
    const t = String(req.body.template_path || '');
    if (req.body.url) await ensureTemplates({ items: [{ template_path: t }], sources: { [t]: String(req.body.url) } });
    const r = await loadLive(t, { force: Boolean(req.body.force) });
    res.json({ fetched: r.fetched, fetched_at: r.page.fetched_at, url: r.page.url, sections: liveSections(t) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

api.get('/live/sections', (req, res) => {
  const t = String(req.query.t || '');
  const page = getLivePage(t);
  if (!page) return res.json({ loaded: false, sections: [] });
  res.json({ loaded: true, fetched_at: page.fetched_at, url: page.url, sections: liveSections(t) });
});

function liveSections(t) {
  const page = getLivePage(t);
  const live = new Map(liveSectionList(t).map((s) => [s.instance_id, s]));
  const inv = secOf(t);
  const rows = JSON.parse(page.section_order).map((id) => {
    const m = inv.find((s) => s.instance_id === id) || {};
    return { instance_id: id, name: m.name || null, type: m.type || null, summary: m.summary || null, live: true, bytes: live.get(id)?.bytes };
  });
  for (const m of inv) if (!live.has(m.instance_id)) rows.push({ instance_id: m.instance_id, name: m.name, type: m.type, summary: m.summary, live: false, disabled: Boolean(m.disabled) });
  return rows;
}

// Back-compat: add by URL.
api.post('/live/add', express.json(), async (req, res) => {
  try {
    const r = await openEntry({ url: String(req.body.source || ''), force: true });
    let note = null;
    if (hasShopify()) { try { await harvest(basePath(r.templatePath).replace(/^templates\//, '').replace(/\.json$/, '')); } catch (e) { note = `Admin names unavailable (${e.message}).`; } }
    res.json({ templatePath: r.templatePath, note, sections: liveSections(r.templatePath) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---- Module analysis + brief rewrite ----
import { analyseComposition, sourceNumbers, validateAnswer, callClaude, aiConfigured, buildUserPrompt, SYSTEM_PROMPT, OUTPUT_SCHEMA, parsePastedAnswer, MODEL } from '../analysis/rewrite.js';

api.post('/analyze', express.json({ limit: '4mb' }), async (req, res) => {
  try { await ensureTemplates(req.body); res.json({ modules: await analyseComposition(req.body || {}) }); } catch (e) { res.status(400).json({ error: e.message }); }
});

api.get('/ai/status', (_req, res) => res.json({ configured: aiConfigured(), model: MODEL }));

async function rewriteInput(body) {
  const comp = { items: body.items || [], brief: body.brief };
  await ensureTemplates({ items: comp.items, sources: body.sources });
  const brief = String(body.brief || '').trim();
  if (brief.length < 15) throw new Error('Write a brief first: who the page is for, what it sells, the angle and the offer.');
  let modules = await analyseComposition(comp);
  if (Array.isArray(body.only) && body.only.length) { const only = new Set(body.only); modules = modules.map((m) => (only.has(m.n) ? m : { ...m, rewritable: false, note: m.note || 'not selected' })); }
  return { comp, brief, modules };
}

// Claude rewrite (needs ANTHROPIC_API_KEY on the server).
api.post('/rewrite', express.json({ limit: '4mb' }), async (req, res) => {
  try {
    const { comp, brief, modules } = await rewriteInput(req.body || {});
    const r = await callClaude(brief, modules);
    res.json({ ...validateAnswer(r.answer, modules, sourceNumbers(comp, brief)), page_summary: r.answer.page_summary || '', usage: r.usage, model: r.model });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

// Manual path (no API key): the prompt to paste into a Claude chat, and validation of the pasted answer.
api.post('/rewrite/prompt', express.json({ limit: '4mb' }), async (req, res) => {
  try {
    const { brief, modules } = await rewriteInput(req.body || {});
    res.json({ prompt: `${SYSTEM_PROMPT}\n\n${buildUserPrompt(brief, modules)}\n\nAnswer with only a JSON object that matches this JSON Schema:\n${JSON.stringify(OUTPUT_SCHEMA)}` });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
api.post('/rewrite/import', express.json({ limit: '4mb' }), async (req, res) => {
  try {
    const { comp, brief, modules } = await rewriteInput(req.body || {});
    const answer = parsePastedAnswer(req.body.answer);
    res.json({ ...validateAnswer(answer, modules, sourceNumbers(comp, brief)), page_summary: answer.page_summary || '' });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// Compose → preview HTML + flags. mode=export returns a standalone file (no editor script).
api.post('/compose', express.json({ limit: '4mb' }), async (req, res) => {
  try {
    const mode = req.query.mode === 'export' ? 'export' : 'app';
    await ensureTemplates(req.body);
    const r = await renderComposition(req.body || { items: [] }, { mode });
    if (mode === 'export') {
      const name = String(req.body.title || 'prototype').replace(/[^\w-]+/g, '-').slice(0, 60);
      res.set('Content-Disposition', `attachment; filename="${name}.html"`);
      return res.type('html').send(r.html);
    }
    res.json(r);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
