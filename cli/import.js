// Usage: npm run import -- <URL or template> <file>
// Load a template body fetched elsewhere (e.g. via the read-only Shopify connector) into the
// harvest cache. Accepts either the raw template JSON or an Admin GraphQL theme-files response.
import fs from 'node:fs';
import { getDb } from '../src/db/index.js';
import { recordVerified } from '../src/harvest/verified.js';
import { seed } from '../src/harvest/seed.js';
import { storeRawTemplate } from '../src/harvest/harvest.js';
import { parseSource } from '../src/shopify/resolve.js';
import { printInventory } from './_format.js';

const [input, file] = process.argv.slice(2);
if (!input || !file) { console.error('Usage: npm run import -- <url|template> <file>'); process.exit(1); }
const db = getDb();
if (!db.prepare('SELECT COUNT(*) n FROM templates').get().n) seed();
recordVerified();
const src = parseSource(input);
if (!src.templatePath) { console.error('Give a template name or a URL with ?view= (no API lookup in import mode).'); process.exit(1); }

const text = fs.readFileSync(file, 'utf8');
let content = text, theme = null, byteSize = null;
try {
  const j = JSON.parse(text);
  const t = j?.data?.themes?.nodes?.[0];
  if (t) {
    const f = t.files.nodes.find((n) => n.filename === src.templatePath);
    if (!f) { console.error(`Response does not contain ${src.templatePath}`); process.exit(1); }
    content = f.body.content; theme = { id: t.id, name: t.name }; byteSize = Number(f.size);
  }
} catch { /* raw template JSON with a banner comment — parsed below */ }

const r = storeRawTemplate(src, content, { db, theme, byteSize });
console.log(`Imported ${src.templatePath} (${r.template.byte_size} bytes${theme ? `, theme ${theme.name}` : ''}).`);
printInventory(r.template, r.sections, r.findings);
