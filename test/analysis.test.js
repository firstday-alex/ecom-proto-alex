import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slotUnits, inferRole, numbersIn, NO_REWRITE } from '../src/analysis/modules.js';
import { validateAnswer, parsePastedAnswer, buildUserPrompt } from '../src/analysis/rewrite.js';

const HERO = `<div class="hero"><span class="badge">New</span><h1 class="heading">Focus that <span class="accent">lasts</span></h1>
  <p>Gummies kids love, dosed for 73% better focus.*</p><a class="btn" href="/x">Shop now</a></div>`;

test('slotUnits classifies eyebrow, heading parts, body and cta', () => {
  const u = slotUnits(HERO);
  const by = (s) => u.filter((x) => x.slot === s).map((x) => x.text);
  assert.deepEqual(by('eyebrow'), ['New']);
  assert.deepEqual(by('heading'), ['Focus that', 'lasts']);
  assert.ok(u.find((x) => x.text === 'lasts').accent);
  assert.equal(by('body').length, 1);
  assert.deepEqual(by('cta'), ['Shop now']);
});

test('inferRole uses id first, then headline, with evidence', () => {
  assert.equal(inferRole({ instance_id: 'fd_problem_signs_abc', html: '<p>x</p>' }).role, 'problem / symptoms');
  const faq = inferRole({ instance_id: 'x1', html: '<h2>Frequently asked questions</h2><p>a</p>' });
  assert.equal(faq.role, 'faq'); assert.match(faq.evidence, /headline/);
  const rev = inferRole({ instance_id: 'judge_me_reviews', html: '<p>Love it</p>' });
  assert.equal(rev.role, 'social proof'); assert.ok(NO_REWRITE.has(rev.role));
  assert.equal(inferRole({ instance_id: 'x2', html: HERO, index: 0 }).role, 'hero');
  assert.equal(inferRole({ instance_id: 'x3', html: '' , index: 5 }).confidence, 'low');
});

test('numbersIn normalises numeric claims', () => {
  assert.deepEqual(numbersIn('Save $29.99 — 73% of kids, 45-day guarantee, 2 weeks'), ['$29.99', '73%', '45-day', '2weeks']);
});

const MODS = [
  { n: 0, ok: true, instance_id: 'hero_1', role: 'hero', purpose: 'p', rewritable: true,
    slots: { eyebrow: [], heading: [{ k: 1, text: 'Focus that', original: 'Focus that' }], subheading: [], body: [{ k: 3, text: 'Dosed for 73% better focus.', original: 'Dosed for 73% better focus.' }], cta: [] } },
  { n: 1, ok: true, instance_id: 'rev', role: 'social proof', purpose: 'p', rewritable: false, slots: { eyebrow: [], heading: [], subheading: [], body: [{ k: 0, text: 'Love it', original: 'Love it' }], cta: [] } },
];

test('validateAnswer drops foreign units, refuses reviews, marks unsourced numbers and long text', () => {
  const answer = { page_summary: 's', modules: [
    { n: 0, new_purpose: 'np', notes: '', edits: [{ k: 1, text: 'Calm mornings' }, { k: 3, text: 'Dosed for 90% better focus, every single morning of the week.' }, { k: 99, text: 'x' }] },
    { n: 1, new_purpose: '', notes: '', edits: [{ k: 0, text: 'Hate it' }] },
    { n: 7, new_purpose: '', notes: '', edits: [] },
  ] };
  const { proposals, warnings } = validateAnswer(answer, MODS, new Set(['73%']));
  assert.equal(proposals.length, 1);
  const e = proposals[0].edits;
  assert.deepEqual(e.map((x) => x.k), [1, 3]);
  assert.deepEqual(e[1].unsourced, ['90%']);
  assert.ok(e[1].longer > 135);
  assert.equal(warnings.length, 3);
});

test('buildUserPrompt only offers rewritable modules; pasted answers tolerate fences', () => {
  const p = buildUserPrompt('A brief about sleep', MODS);
  assert.match(p, /"n": 0/); assert.doesNotMatch(p, /Love it/);
  assert.deepEqual(parsePastedAnswer('Here:\n```json\n{"page_summary":"a","modules":[]}\n```'), { page_summary: 'a', modules: [] });
  assert.throws(() => parsePastedAnswer('no json'));
});

import { sectionImages, imgKey } from '../src/images.js';

test('sectionImages lists images in picker order with alt and size; imgKey ignores size suffixes and hosts', () => {
  const imgs = sectionImages('<div><img src="//firstday.com/cdn/shop/files/a.webp?v=1&width=800" alt="Kid with lunch" width="800" height="600"><img src="data:image/gif;base64,x"><img data-src="https://cdn.shopify.com/s/files/1/0028/0533/4131/files/b_400x.png"></div>');
  assert.deepEqual(imgs.map((i) => [i.k, i.alt, i.w]), [[0, 'Kid with lunch', 800], [2, '', null]]);
  assert.equal(imgKey('//firstday.com/cdn/shop/files/b.png?v=2'), imgKey('https://cdn.shopify.com/s/files/1/0028/0533/4131/files/b_400x.png'));
});

test('validateAnswer keeps image flags only for real images of the module', () => {
  const mods = [{ ...MODS[0], images: [{ k: 0, src: 'https://x/a.webp', alt: '52% off' }] }];
  const { proposals } = validateAnswer({ modules: [{ n: 0, new_purpose: '', notes: '', edits: [], image_flags: [{ k: 0, reason: 'shows a discount' }, { k: 5, reason: 'x' }] }] }, mods, new Set());
  assert.deepEqual(proposals[0].image_flags.map((f) => [f.k, f.reason, f.alt]), [[0, 'shows a discount', '52% off']]);
});

test('filesImages reads every page of Shopify Files once, keeps alt + file name, then serves the cache', async () => {
  const { filesImages } = await import('../src/images.js');
  const { openDb } = await import('../src/db/index.js');
  const db = openDb(':memory:');
  const calls = [];
  const q = async (doc, vars) => {
    calls.push(vars.after);
    assert.match(doc, /media_type:IMAGE/); assert.doesNotMatch(doc, /mutation/);
    if (!vars.after) return { files: { nodes: [{ alt: 'Kids lunch flat-lay', createdAt: '2026-12-01T00:00:00Z', image: { url: 'https://cdn.shopify.com/s/files/1/0028/0533/4131/files/KDE_Hero%202.png?v=1', width: 800, height: 800 } }, {}], pageInfo: { hasNextPage: true, endCursor: 'c1' } } };
    return { files: { nodes: [{ alt: '', createdAt: '2025-01-01T00:00:00Z', image: { url: 'https://cdn.shopify.com/s/files/1/x/files/b.webp', width: 10, height: 20 } }], pageInfo: { hasNextPage: false, endCursor: null } } };
  };
  const r = await filesImages({ db, q });
  assert.deepEqual(r.images.map((i) => [i.file, i.alt, i.created]), [['KDE_Hero 2.png', 'Kids lunch flat-lay', '2026-12-01'], ['b.webp', '', '2025-01-01']]);
  assert.deepEqual(calls, [null, 'c1']);
  await filesImages({ db, q: async () => { throw new Error('should use cache'); } });
});
