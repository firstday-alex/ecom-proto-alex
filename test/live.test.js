import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db/index.js';
import { parseLivePage, templateFromBodyClass, storeLive, typeHint } from '../src/storefront/live.js';
import { applyEdits, textUnits, parseHtml, cleanSection, ctaTexts } from '../src/storefront/dom.js';
import { sectionFlags } from '../src/flags/index.js';
import { renderComposition } from '../src/render/compose.js';

// Synthetic, test-only page shaped like a Shopify storefront render.
const PAGE = `<!doctype html><html class="no-js" lang="en"><head>
<link rel="stylesheet" href="//firstday.com/cdn/shop/t/1/assets/base.css?v=1">
<script src="//firstday.com/cdn/x.js"></script>
<style>:root{--c:#2c3d50}</style></head>
<body class="template-page  lp-test   ab-toggle-pdp" data-button-round>
<div id="shopify-section-sections--1__header">HEADER</div>
<main id="MainContent" class="content-for-layout">
<section id="shopify-section-template--42__hero_AbC123" class="shopify-section hero-banner-section">
  <script>track()</script>
  <h1 class="hero__h">Kids need <span class="accent">real</span> nutrients*</h1>
  <p>Up to 73% fewer nutrients &amp; more.</p>
  <picture><source srcset="//firstday.com/a.webp"><img src="//firstday.com/a.jpg" alt=""></picture>
  <img data-src="//firstday.com/lazy.jpg" alt="">
  <a class="btn hero__cta" href="/products/x">Save 20% today</a>
</section>
<section id="shopify-section-template--42__faq_ZZ9" class="shopify-section faq-section"><h2>FAQ</h2><p>Question?</p></section>
</main></body></html>`;

test('parseLivePage: head CSS, body/main attrs, template sections in order, scripts removed, lazy images', () => {
  const p = parseLivePage(PAGE);
  assert.match(p.headCss, /<link rel="stylesheet" href="https:\/\/firstday\.com\/cdn\/shop\/t\/1\/assets\/base\.css\?v=1">/);
  assert.match(p.headCss, /--c:#2c3d50/);
  assert.doesNotMatch(p.headCss, /x\.js/);
  assert.equal(p.prefix, 'template--42__');
  assert.deepEqual(p.sections.map((s) => s.instance_id), ['hero_AbC123', 'faq_ZZ9']);
  assert.match(p.mainAttrs, /id="MainContent"/);
  assert.match(p.bodyAttrs, /template-page/);
  const hero = p.sections[0];
  assert.equal(hero.scripts_removed, 1);
  assert.doesNotMatch(hero.html, /<script/);
  assert.match(hero.html, /src="\/\/firstday\.com\/lazy\.jpg"/);
  assert.deepEqual(templateFromBodyClass(p.bodyClass), { kind: 'page', suffix: 'lp-test' });
  assert.deepEqual(templateFromBodyClass('template-product  ab-toggle-pdp'), { kind: 'product', suffix: null });
  assert.equal(typeHint(hero.css_class), 'hero-banner?');
});

test('textUnits: non-whitespace text nodes in document order, entities decoded', () => {
  const { html } = cleanSection(parseLivePage(PAGE).sections[0].html);
  const t = textUnits(parseHtml(html)).map((u) => u.text);
  assert.deepEqual(t, ['Kids need', 'real', 'nutrients*', 'Up to 73% fewer nutrients & more.', 'Save 20% today']);
});

test('applyEdits: replaces text in place, swaps images, refuses stale edits', () => {
  const html = parseLivePage(PAGE).sections[0].html;
  const r = applyEdits(html, [
    { kind: 'text', k: 3, original: 'Up to 73% fewer nutrients & more.', text: 'New <b>copy</b>' },
    { kind: 'text', k: 0, original: 'Something that is not there', text: 'x' },
    { kind: 'img', k: 0, original: '//firstday.com/a.jpg', src: 'https://cdn.shopify.com/new.jpg' },
  ]);
  assert.equal(r.applied.length, 2);
  assert.equal(r.stale.length, 1);
  assert.equal(r.stale[0].found, 'Kids need');
  assert.match(r.html, /<mp-edit data-k="3">New &lt;b&gt;copy&lt;\/b&gt;<\/mp-edit>/);  // escaped: copy can't inject markup
  assert.match(r.html, /<img src="https:\/\/cdn\.shopify\.com\/new\.jpg"/);
  assert.doesNotMatch(r.html, /a\.webp/); // <picture> sources would override the swap
  assert.match(r.html, /Kids need/);     // stale edit left the live copy untouched
  // Ordinals are stable after an edit (the edited unit still counts once).
  assert.equal(textUnits(parseHtml(r.html))[3].text, 'New <b>copy</b>');
  assert.equal(textUnits(parseHtml(r.html)).length, 5);
});

test('flags: removed mark, unmarked stat, CTA mismatch, stale edit', () => {
  const html = parseLivePage(PAGE).sections[0].html;
  const edits = [
    { kind: 'text', k: 2, original: 'nutrients*', text: 'nutrients' },
    { kind: 'text', k: 3, original: 'Up to 73% fewer nutrients & more.', text: 'Now 25% off and 50% fewer nutrients.' },
  ];
  const { applied, stale } = applyEdits(html, [...edits, { kind: 'text', k: 0, original: 'gone', text: 'x' }]);
  const flags = sectionFlags({ instance_id: 'hero_AbC123', name: 'Hero', applied, stale, ctas: ctaTexts(html), footnoted: true });
  const rules = flags.map((f) => f.rule).sort();
  assert.ok(rules.includes('mark-removed'));
  assert.ok(rules.includes('stat-unmarked'));
  assert.ok(rules.includes('stale-edit'));
  assert.ok(rules.includes('cta-review') || rules.includes('cta-mismatch'));
  // CTA mismatch when the copy's number changes but the CTA keeps the old one.
  const f2 = sectionFlags({ instance_id: 'h', applied: [{ kind: 'text', k: 3, original: 'Save 20% on first order', text: 'Save 30% on first order' }], stale: [], ctas: [{ text: 'Save 20% today', ks: [9] }], footnoted: false });
  assert.equal(f2.find((f) => f.rule === 'cta-mismatch')?.level, 'warn');
});

test('renderComposition: strip + manifest, edits applied, omissions, cross-template, unavailable', async () => {
  const db = openDb(':memory:');
  const parsed = parseLivePage(PAGE);
  for (const t of ['templates/page.lp-test.json', 'templates/page.other.json']) {
    db.prepare(`INSERT INTO templates (path,kind,suffix,source_url,handle,status) VALUES (?,?,?,?,?,'seeded')`).run(t, 'page', 'x', '/pages/x', 'x');
    storeLive(t, 'https://firstday.com/pages/x', parsed, db);
  }
  db.prepare(`INSERT INTO sections (template_path,instance_id,type,name,order_idx,disabled,source) VALUES ('templates/page.lp-test.json','hero_AbC123','hero-banner','Hero',0,0,'raw')`).run();
  const r = await renderComposition({ title: 'T', items: [
    { template_path: 'templates/page.lp-test.json', instance_id: 'hero_AbC123', edits: [{ kind: 'text', k: 0, original: 'Kids need', text: 'Every kid needs' }] },
    { template_path: 'templates/page.other.json', instance_id: 'faq_ZZ9' },
    { template_path: 'templates/page.lp-test.json', instance_id: 'does_not_exist' },
  ] }, { db });
  assert.match(r.html, /PREVIEW — not live/);
  assert.match(r.html, /Section manifest/);
  assert.match(r.html, /<base href="https:\/\/firstday\.com\/"/);
  assert.match(r.html, /<section data-mp-item="0" id="shopify-section-template--42__hero_AbC123"/);
  assert.match(r.html, /<mp-edit data-k="0">Every kid needs<\/mp-edit>/);
  assert.match(r.html, /faq_ZZ9 \(from templates\/page\.lp-test\.json\)/); // omitted from the base template
  assert.match(r.html, /reused from templates\/page\.other\.json/);
  assert.match(r.html, /mp-unavailable/);
  assert.equal(r.flags.find((f) => f.rule === 'unavailable')?.instance_id, 'does_not_exist');
  assert.doesNotMatch(r.html, /track\(\)/);
  const exp = await renderComposition({ items: [{ template_path: 'templates/page.lp-test.json', instance_id: 'hero_AbC123' }] }, { db, mode: 'export' });
  assert.doesNotMatch(exp.html, /mpTextUnits/); // no editor script in exports
});

import { splitTemplate, adminTemplates } from '../src/catalog.js';
import { openEntry, kindFromPath } from '../src/storefront/live.js';

test('catalog: theme templates mapped to published owners, stand-in owners flagged', async () => {
  assert.deepEqual(splitTemplate('templates/page.lp-BTS-master.json'), { kind: 'page', suffix: 'lp-BTS-master' });
  assert.deepEqual(splitTemplate('templates/index.json'), { kind: 'index', suffix: null });
  assert.equal(splitTemplate('templates/customers/login.json'), null);
  assert.equal(splitTemplate('templates/cart.json'), null);
  const conn = (nodes) => ({ nodes, pageInfo: { hasNextPage: false, endCursor: null } });
  const fake = async (doc) => {
    if (/ThemeTemplates/.test(doc)) return { themes: { nodes: [{ files: conn([{ filename: 'templates/page.lp-a.json', size: '10' }, { filename: 'templates/product.view-b.json', size: '20' }, { filename: 'templates/index.hp.json', size: '5' }, { filename: 'templates/cart.json', size: '1' }]) }] } };
    if (/PagesList/.test(doc)) return { pages: conn([{ handle: 'draft', templateSuffix: 'lp-a', isPublished: false }, { handle: 'live-a', title: 'Live A', templateSuffix: 'lp-a', isPublished: true }, { handle: 'plain', templateSuffix: null, isPublished: true }]) };
    if (/ProductsList/.test(doc)) return { products: conn([{ handle: 'kids-enrichment-vitamin', title: 'Kids', templateSuffix: 'other', onlineStoreUrl: 'x' }]) };
    if (/CollectionsList/.test(doc)) return { collections: conn([]) };
    throw new Error('unexpected ' + doc);
  };
  const t = await adminTemplates(fake);
  assert.equal(t.length, 3);
  const page = t.find((x) => x.kind === 'page');
  assert.equal(page.url, '/pages/live-a'); assert.equal(page.ownerMatch, 'exact');   // unpublished owner skipped
  const prod = t.find((x) => x.kind === 'product');
  assert.equal(prod.url, '/products/kids-enrichment-vitamin?view=view-b'); assert.equal(prod.ownerMatch, 'stand-in');
  assert.equal(t.find((x) => x.kind === 'index').url, '/?view=hp');
});

test('openEntry: template from body class, never the handle; same template on another page gets its own id', async () => {
  const db = openDb(':memory:');
  const fetchImpl = async () => ({ ok: true, text: async () => PAGE });
  assert.deepEqual(kindFromPath('/'), { kind: 'index', handle: null });
  const a = await openEntry({ url: 'https://firstday.com/pages/one' }, { db, fetchImpl });
  assert.equal(a.templatePath, 'templates/page.lp-test.json');
  const b = await openEntry({ url: '/pages/two' }, { db, fetchImpl });
  assert.equal(b.templatePath, 'templates/page.lp-test.json#two');
  const again = await openEntry({ url: '/pages/one', templatePath: 'templates/page.lp-test.json' }, { db, fetchImpl: async () => { throw new Error('should use cache'); } });
  assert.equal(again.fetched, false);
  await assert.rejects(openEntry({ url: 'https://example.com/pages/x' }, { db, fetchImpl }), /firstday\.com/);
});

test('ensureTemplates: a server that forgot a template restores it from the prototype source link', async () => {
  const { ensureTemplates, getLivePage } = await import('../src/storefront/live.js');
  const db = openDb(':memory:');
  let hits = 0;
  const fetchImpl = async (url) => { hits++; assert.match(url, /firstday\.com\/pages\/one$/); return { ok: true, text: async () => PAGE }; };
  const comp = { sources: { 'templates/page.lp-test.json': 'https://firstday.com/pages/one' }, items: [{ template_path: 'templates/page.lp-test.json', instance_id: 'x' }] };
  await ensureTemplates(comp, { db, fetchImpl });
  assert.ok(getLivePage('templates/page.lp-test.json', db));
  await ensureTemplates(comp, { db, fetchImpl });
  assert.equal(hits, 1); // only re-read once
  await ensureTemplates({ items: [{ template_path: 'templates/page.unknown.json' }] }, { db, fetchImpl }); // no source: left to report as unavailable
  assert.equal(hits, 1);
});

test('applyEdits keeps the space between a replaced headline part and the next element', async () => {
  const { applyEdits } = await import('../src/storefront/dom.js');
  const html = '<h1>Join the \n<span class="hl">First Day Care Collective</span>\n</h1>';
  const r = applyEdits(html, [{ kind: 'text', k: 0, original: 'Join the', text: 'Join our' }]);
  assert.match(r.html, /<mp-edit data-k="0">Join our<\/mp-edit> \n<span/);
});
