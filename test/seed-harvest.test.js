import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { seed } from '../src/harvest/seed.js';
import { harvest, getSections } from '../src/harvest/harvest.js';
import { findSlotRefs, parseTemplateJson } from '../src/harvest/inventory.js';

const UNI = 'templates/product.uniified-default-v2.json';

test('seed parses both harvested templates from the recipes file', () => {
  const db = openDb(':memory:');
  const p = seed({ db });
  const bts = p.sections.filter((s) => s.template_path === 'templates/page.lp-BTS-master.json');
  const uni = p.sections.filter((s) => s.template_path === UNI);
  assert.equal(bts.length, 18);
  assert.equal(bts.filter((s) => s.disabled).length, 1);     // homepage_video_section: "disabled on BTS"
  assert.equal(new Set(uni.map((s) => Math.floor(s.order))).size, 17);  // 17 numbered entries (one lists 2 ids)
  assert.ok(uni.find((s) => s.instance_id === 'pdp_v2_two_up_zBFdcp' && s.type === 'pdp-v2-two-up'));
  assert.equal(uni.filter((s) => s.partial_id).length, 3);
  const mob = db.prepare(`SELECT order_json FROM render_orders WHERE instance_id='pdp_v2_two_up_zBFdcp' AND breakpoint='mobile'`).get();
  assert.deepEqual(JSON.parse(mob.order_json), ['heading', 'media', 'badge', 'body', 'cta']);
  assert.ok(db.prepare(`SELECT 1 FROM assets WHERE url LIKE '%HD-720p%'`).get());
});

test('metafield slot references are detected in settings', () => {
  const refs = findSlotRefs({ heading: '{{ product.metafields.custom.section_dosage.value.header.value }}' });
  assert.deepEqual([refs[0].owner, refs[0].namespace, refs[0].key, refs[0].field], ['product', 'custom', 'section_dosage', 'header']);
});

test('Shopify banner comment is stripped before JSON.parse', () => {
  assert.deepEqual(parseTemplateJson('/*\n * auto-generated\n */\n{"a":1}'), { a: 1 });
});

// Synthetic, test-only template shaped like a Shopify template JSON. Not real theme data.
const FIXTURE = JSON.stringify({
  sections: {
    pdp_v2_two_up_zBFdcp: { type: 'pdp-v2-two-up', name: 'Dosage', settings: { heading: '{{ product.metafields.custom.section_dosage.value.header.value }}' }, custom_css: ['h2 {letter-spacing: 0;}'] },
    'cbd9ad2b-1111-2222': { type: 'collapsible-content', settings: {} },
    brand_new_x: { type: 'rich-text', settings: {}, disabled: true },
  },
  order: ['pdp_v2_two_up_zBFdcp', 'cbd9ad2b-1111-2222', 'brand_new_x'],
});

test('harvest fetches once, caches, reports recipe drift; second call makes no API calls', async () => {
  const db = openDb(':memory:');
  seed({ db });
  const calls = [];
  const q = async (doc, vars) => {
    calls.push(doc.match(/query (\w+)/)[1]);
    if (doc.includes('ThemeFileSizes')) return { themes: { nodes: [{ id: 't', name: 'Production', files: { nodes: [{ filename: vars.names[0], size: String(FIXTURE.length) }] } }] } };
    if (doc.includes('ThemeFileBody')) return { themes: { nodes: [{ id: 't', name: 'Production', files: { nodes: [{ filename: vars.names[0], size: String(FIXTURE.length), body: { content: FIXTURE } }] } }] } };
    throw new Error('unexpected ' + doc);
  };
  const src = 'https://firstday.com/products/kids-enrichment-vitamin?view=uniified-default-v2';
  const r1 = await harvest(src, { q, db });
  assert.equal(r1.fetched, true);
  assert.deepEqual(calls, ['ThemeFileSizes', 'ThemeFileBody']);
  const kinds = r1.findings.map((f) => f.kind);
  assert.ok(kinds.includes('id_resolved'));      // cbd9ad2b-... → cbd9ad2b-1111-2222
  assert.ok(kinds.includes('new_in_live'));      // brand_new_x
  assert.ok(kinds.includes('missing_in_live'));  // e.g. main
  const dosage = getSections(UNI, db).find((s) => s.instance_id === 'pdp_v2_two_up_zBFdcp');
  assert.equal(dosage.name, 'Dosage');
  assert.deepEqual(dosage.custom_css, ['h2 {letter-spacing: 0;}']);
  assert.match(dosage.summary, /DOSAGE MODULE/);  // seeded recipe summary carried onto the raw row
  const r2 = await harvest(src, { q, db });
  assert.equal(r2.fetched, false);
  assert.equal(calls.length, 2);
  assert.equal(r2.findings.length, r1.findings.length);
});

test('missing template file is reported, not treated as empty', async () => {
  const db = openDb(':memory:');
  const q = async () => ({ themes: { nodes: [{ id: 't', name: 'Production', files: { nodes: [] } }] } });
  await assert.rejects(harvest('page.does-not-exist', { q, db }), /recheck the suffix/);
});
