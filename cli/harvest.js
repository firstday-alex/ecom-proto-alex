// Usage: npm run harvest -- <firstday URL | page.SUFFIX | product.SUFFIX> [--force]
// One-time, read-only fetch of a template's raw JSON into SQLite.
import { getDb } from '../src/db/index.js';
import { seed } from '../src/harvest/seed.js';
import { harvest } from '../src/harvest/harvest.js';
import { printInventory } from './_format.js';

const db = getDb();
if (!db.prepare('SELECT COUNT(*) n FROM templates').get().n) seed();
const args = process.argv.slice(2);
const force = args.includes('--force');
const input = args.find((a) => !a.startsWith('--'));
if (!input) { console.error('Usage: npm run harvest -- <url|template> [--force]'); process.exit(1); }
try {
  const r = await harvest(input, { force });
  console.log(r.fetched ? `Fetched raw template once (${r.template.byte_size} bytes) and cached it.` : 'Already harvested — served from cache (use --force to re-fetch).');
  printInventory(r.template, r.sections, r.findings);
} catch (e) { console.error('Error:', e.message); process.exit(1); }
