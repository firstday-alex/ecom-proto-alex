// Resolve user input to a registered template without the network where possible.
import { getDb } from '../db/index.js';
import { parseSource } from '../shopify/resolve.js';
import { hasShopify } from '../config.js';
import { resolveSource } from '../shopify/resolve.js';

export async function findTemplate(input, db = getDb()) {
  const p = parseSource(input);
  if (p.templatePath) return { ...p, registered: Boolean(db.prepare('SELECT 1 FROM templates WHERE path=?').get(p.templatePath)) };
  // URL whose suffix needs an API lookup: try a template registered for that handle first.
  const row = db.prepare('SELECT path FROM templates WHERE handle = ? AND kind = ?').get(p.handle, p.kind);
  if (row && !hasShopify()) return { ...p, templatePath: row.path, registered: true, via: 'registry-by-handle (no token; suffix not re-verified)' };
  const r = await resolveSource(input);
  return { ...r, registered: Boolean(db.prepare('SELECT 1 FROM templates WHERE path=?').get(r.templatePath)) };
}
