import test from 'node:test';
import assert from 'node:assert/strict';
import { headingHtml, render } from '../src/render/sections/pdp-v2-two-up.js';
import { parseBinding, resolveSetting } from '../src/render/bindings.js';
import { scopeCss } from '../src/render/scope-css.js';
import { richTextToHtml } from '../src/content/richtext.js';
import { withFallback } from '../src/render/fonts.js';

// Synthetic, test-only section (real setting KEYS; values chosen for the test).
const section = {
  instance_id: 'x', type: 'pdp-v2-two-up', custom_css: [],
  blocks: { blocks: {}, block_order: [] },
  settings: {
    media_position: 'right', section_bg_color: '#d7effa', card_radius: 12, media_aspect_mobile: '1600 / 900',
    heading: 'Literal [Accent] heading',
    badge_text: '{{ product.metafields.custom.sec.value.callout_label.value }}',
    body: '{{ product.metafields.custom.sec.value.description | metafield_tag }}',
    cta_text: '{{ product.metafields.custom.sec.value.cta_label.value }}',
    image: '{{ product.metafields.custom.sec.value.image.value }}',
    video: '{{ product.metafields.custom.sec.value.video.value }}',
    heading_font_family: "'sofia-pro', sans-serif",
  },
};
const okContent = new Map([['product:custom.sec', { ok: true, slots: {
  callout_label: { type: 'single_line_text_field', value: 'Did You Know?' },
  description: { type: 'rich_text_field', value: JSON.stringify({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: 'Bold', bold: true }, { type: 'text', value: ' rest' }] }] }) },
  cta_label: { type: 'single_line_text_field', value: 'Try Now' },
  image: { type: 'file_reference', value: null },
  video: { type: 'file_reference', value: 'gid://shopify/Video/1', media: { kind: 'video', poster: 'https://cdn.shopify.com/p.jpg', sources: [{ url: 'https://cdn.shopify.com/v.mp4', mime: 'video/mp4' }] } },
} }]]);

test('bracket syntax → accent span, mirroring the liquid split', () => {
  assert.equal(headingHtml('Most [It is dangerous.] end'), 'Most <span class="pdp-v2-two-up__heading-accent">It is dangerous.</span> end');
  assert.equal(headingHtml('<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;');
});

test('metafield bindings are parsed, including metafield_tag', () => {
  assert.deepEqual(parseBinding(section.settings.body), { owner: 'product', namespace: 'custom', key: 'sec', field: 'description', filter: 'metafield_tag' });
  assert.equal(parseBinding('Just The Tip Of The Iceberg'), null);
});

test('literal settings stay literal; bound slots read the metafield; empty image → placeholder', () => {
  const out = render({ section, content: okContent, scopeId: 's1' });
  assert.equal(out.slots.heading.source, 'setting');
  assert.equal(out.slots.badge.text, 'Did You Know?');
  assert.match(out.html, /<strong>Bold<\/strong> rest/);
  assert.match(out.html, /pdp-v2-two-up__image--placeholder/);
  assert.match(out.html, /poster="https:\/\/cdn\.shopify\.com\/p\.jpg\?width=1160"/);
  assert.match(out.html, /Literal <span class="pdp-v2-two-up__heading-accent">Accent<\/span> heading/);
});

test('failed metafield read renders visibly unavailable — never filler', () => {
  const bad = new Map([['product:custom.sec', { ok: false, slots: {}, error: 'HTTP 401' }]]);
  const out = render({ section, content: bad, scopeId: 's2' });
  for (const k of ['badge', 'body', 'cta', 'image', 'video']) assert.equal(out.slots[k].status, 'unavailable', k);
  assert.equal((out.html.match(/data-mp-unavailable/g) || []).length, 5);
  assert.doesNotMatch(out.html, /Did You Know|Try Now/);
  assert.equal(out.slots.heading.status, 'live'); // literal setting still renders
});

test('mobile reorders heading → media → badge → body → cta; desktop resets at 992px', () => {
  const { css } = render({ section, content: okContent, scopeId: 's3' });
  const ord = (c) => Number(css.match(new RegExp(`\\.pdp-v2-two-up__${c}\\{order:(\\d)`))[1]);
  assert.deepEqual(['heading', 'media', 'badge', 'body', 'cta'].map(ord), [1, 2, 3, 4, 5]);
  assert.match(css, /@media \(min-width: 992px\)/);
  assert.match(css, /aspect-ratio:var\(--ptu-media-aspect-mobile\)/);
});

test('edits replace slot values only and are marked edited', () => {
  const out = render({ section, content: okContent, edits: { callout_label: 'New badge', heading: 'New [head]' }, scopeId: 's4' });
  assert.equal(out.slots.badge.status, 'edited');
  assert.match(out.html, /New badge/);
  assert.match(out.html, /New <span class="pdp-v2-two-up__heading-accent">head<\/span>/);
});

test('custom_css is scoped to the section wrapper, including inside @media', () => {
  const s = scopeCss(['h2 { color: red; }', '@media (max-width: 600px) { .a, .b { margin: 0 } }'], '#w');
  assert.match(s, /#w h2\{ color: red; \}/);
  assert.match(s, /@media \(max-width: 600px\)\{#w \.a, #w \.b\{ margin: 0 \}/);
});

test('font fallback keeps the theme family first and discloses the substitute', () => {
  assert.equal(withFallback("'sofia-pro', sans-serif"), "'sofia-pro', 'Figtree', sans-serif");
  assert.equal(withFallback('gelica, serif'), "gelica, 'Lora', serif");
});

test('rich text escapes text content', () => {
  assert.equal(richTextToHtml({ type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', value: '<x>' }] }] }), '<p>&lt;x&gt;</p>');
});
