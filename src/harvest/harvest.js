// Harvest-once pipeline: URL/template → (size check) → raw template JSON → inventory → SQLite.
// A template's raw JSON is fetched at most once; later calls read the cache unless force=true.
import { getDb, now, tx } from '../db/index.js';
import { query as defaultQuery } from '../shopify/client.js';
import { THEME_FILE_SIZES, THEME_FILE_BODY } from '../shopify/queries.js';
import { resolveSource } from '../shopify/resolve.js';
import { parseTemplateJson, extractInventory, diffInventories } from './inventory.js';

export async function checkTemplateSize(templatePath, { q = defaultQuery } = {}) {
  const data = await q(THEME_FILE_SIZES, { names: [templatePath] });
  const theme = data.themes.nodes[0];
  const file = theme?.files?.nodes?.[0];
  return { theme: theme ? { id: theme.id, name: theme.name } : null, exists: Boolean(file), size: file ? Number(file.size) : null };
}

export function getTemplate(path, db = getDb()) {
  return db.prepare('SELECT * FROM templates WHERE path = ?').get(path);
}

export function getSections(path, db = getDb()) {
  return db.prepare('SELECT * FROM sections WHERE template_path = ? ORDER BY order_idx').all(path).map((r) => ({
    ...r,
    disabled: Boolean(r.disabled),
    settings: r.settings_json ? JSON.parse(r.settings_json) : null,
    custom_css: r.custom_css_json ? JSON.parse(r.custom_css_json) : null,
    blocks: r.blocks_json ? JSON.parse(r.blocks_json) : null,
    slot_refs: r.slot_refs_json ? JSON.parse(r.slot_refs_json) : [],
  }));
}

/**
 * Ensure a template's raw JSON is cached. Returns { template, sections, fetched, findings }.
 * @param {string} input URL or template name
 */
export async function harvest(input, { force = false, q = defaultQuery, db = getDb() } = {}) {
  const src = await resolveSource(input, { q });
  const existing = getTemplate(src.templatePath, db);
  if (existing?.status === 'raw_harvested' && !force) {
    return { source: src, template: existing, sections: getSections(src.templatePath, db), fetched: false, findings: safeFindings(existing.notes) };
  }
  const size = await checkTemplateSize(src.templatePath, { q });
  if (!size.exists) {
    throw new Error(`Template file ${src.templatePath} not found on the live theme (missing files return empty, not an error — recheck the suffix).`);
  }
  const data = await q(THEME_FILE_BODY, { names: [src.templatePath] });
  const file = data.themes.nodes[0].files.nodes[0];
  const content = file?.body?.content;
  if (!content) throw new Error(`Template ${src.templatePath} returned no text body.`);
  return storeRawTemplate(src, content, { db, theme: size.theme, byteSize: Number(file.size) });
}

/** Persist a raw template body (also used by tests and by manual import). */
export function storeRawTemplate(src, content, { db = getDb(), theme = null, byteSize = null } = {}) {
  const tpl = parseTemplateJson(content);
  const inv = extractInventory(tpl);
  const seeded = getSections(src.templatePath, db); // previous inventory: seed on first harvest, prior raw on re-harvest
  const findings = seeded.length ? diffInventories(seeded, inv) : [];
  const seedSummary = new Map();
  for (const s of seeded) seedSummary.set(s.instance_id, s.summary);
  const resolvedId = new Map(findings.filter((f) => f.kind === 'id_resolved').map((f) => [f.instance_id, f.message.match(/id (\S+) →/)[1]]));

  const ts = now();
  tx(db, () => {
    db.prepare(`INSERT INTO templates (path, kind, suffix, handle, source_url, byte_size, status, harvested_at, raw_json, notes)
      VALUES (?, ?, ?, ?, ?, ?, 'raw_harvested', ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET byte_size=excluded.byte_size, status='raw_harvested', harvested_at=excluded.harvested_at,
        raw_json=excluded.raw_json, handle=COALESCE(templates.handle, excluded.handle),
        source_url=COALESCE(templates.source_url, excluded.source_url)`)
      .run(src.templatePath, src.kind, src.suffix ?? null, src.handle ?? null, src.handle ? `/${src.kind === 'page' ? 'pages' : 'products'}/${src.handle}` : null,
        byteSize ?? Buffer.byteLength(content), ts, content, theme ? `theme ${theme.name} (${theme.id})` : 'imported');
    db.prepare('DELETE FROM sections WHERE template_path = ?').run(src.templatePath);
    const ins = db.prepare(`INSERT INTO sections (template_path, instance_id, type, name, order_idx, disabled, summary, settings_json, custom_css_json, blocks_json, slot_refs_json, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'raw')`);
    for (const s of inv) {
      const summary = seedSummary.get(s.instance_id) ?? seedSummary.get(resolvedId.get(s.instance_id)) ?? null;
      ins.run(src.templatePath, s.instance_id, s.type, s.name, s.order_idx, s.disabled ? 1 : 0, summary?.replace(/^\[partial id in recipes — raw harvest needed\] /, '') ?? null,
        JSON.stringify(s.settings), JSON.stringify(s.custom_css), JSON.stringify(s.blocks), JSON.stringify(s.slot_refs));
    }
    // Recipe values keyed to a truncated id follow the resolved id.
    for (const [full, partial] of resolvedId) {
      db.prepare('UPDATE recipe_values SET instance_id = ? WHERE template_path = ? AND instance_id = ?').run(full, src.templatePath, partial);
    }
  });
  db.prepare('UPDATE templates SET notes = ? WHERE path = ?').run(JSON.stringify({ theme, findings }), src.templatePath);
  return { source: src, template: getTemplate(src.templatePath, db), sections: getSections(src.templatePath, db), fetched: true, findings };
}

function safeFindings(notes) {
  try { return JSON.parse(notes).findings || []; } catch { return []; }
}
