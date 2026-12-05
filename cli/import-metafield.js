// Usage: npm run import-metafield -- <product|page>:<handle> <namespace.key> <file>
// Store a metafield read fetched elsewhere (e.g. via the read-only Shopify connector) in the cache.
import fs from 'node:fs';
import { cacheMetafield, metafieldFromResponse, normaliseMetafield } from '../src/content/metafields.js';

const [owner, key, file] = process.argv.slice(2);
const m = owner?.match(/^(product|page):(.+)$/);
if (!m || !key || !file) { console.error('Usage: npm run import-metafield -- product:<handle> custom.<key> <file>'); process.exit(1); }
const mf = metafieldFromResponse(JSON.parse(fs.readFileSync(file, 'utf8')));
if (!mf) { console.error('No metafield in that response.'); process.exit(1); }
cacheMetafield({ ownerKind: m[1], owner: m[2], key, response: mf });
const n = normaliseMetafield(mf);
console.log(`Cached ${m[1]} "${m[2]}" ${key} (${n.metaobject?.type ?? mf.type}). Slots:`);
for (const [k, s] of Object.entries(n.slots)) console.log(`  ${k.padEnd(22)} ${s.type.padEnd(24)} ${s.media ? `[${s.media.kind}] ${s.media.gid}` : s.value === null ? '(empty)' : String(s.value).slice(0, 60)}`);
