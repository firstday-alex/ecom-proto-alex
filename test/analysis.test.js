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
