// Usage: npm run inventory -- <firstday URL | page.SUFFIX | product.SUFFIX>   (no arg: list registry)
import { getDb } from '../src/db/index.js';
import { seed } from '../src/harvest/seed.js';
import { findTemplate } from '../src/harvest/lookup.js';
import { getTemplate, getSections } from '../src/harvest/harvest.js';
import { printInventory } from './_format.js';

const db = getDb();
if (!db.prepare('SELECT COUNT(*) n FROM templates').get().n) seed();
const arg = process.argv[2];
if (!arg) {
  console.log('Template registry:');
  for (const t of db.prepare('SELECT path, status, byte_size, source_url FROM templates').all())
    console.log(`  ${t.path}  [${t.status}]${t.byte_size ? ` ${t.byte_size} B` : ''}  ${t.source_url ?? ''}`);
  process.exit(0);
}
try {
  const src = await findTemplate(arg);
  const tpl = getTemplate(src.templatePath);
  if (!tpl) { console.log(`${src.templatePath} is not registered yet. Run: npm run harvest -- "${arg}"`); process.exit(1); }
  if (src.via) console.log(`(resolved via ${src.via})`);
  let findings = [];
  try { findings = JSON.parse(tpl.notes).findings || []; } catch {}
  printInventory(tpl, getSections(src.templatePath), findings);
} catch (e) { console.error('Error:', e.message); process.exit(1); }
