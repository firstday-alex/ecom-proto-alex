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
