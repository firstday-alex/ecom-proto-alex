import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSource, resolveSource } from '../src/shopify/resolve.js';

test('?view= names the product template directly', () => {
  const r = parseSource('https://firstday.com/products/kids-enrichment-vitamin?view=uniified-default-v2');
  assert.equal(r.templatePath, 'templates/product.uniified-default-v2.json');
  assert.equal(r.handle, 'kids-enrichment-vitamin');
});

test('template names parse without network', () => {
  assert.equal(parseSource('page.lp-BTS-master').templatePath, 'templates/page.lp-BTS-master.json');
  assert.equal(parseSource('templates/product.json').templatePath, 'templates/product.json');
});

test('page suffix comes from templateSuffix, not the handle', async () => {
  const q = async (_doc, vars) => { assert.equal(vars.q, 'handle:tdk-behind-the-science-lp'); return { pages: { nodes: [{ id: 'gid://shopify/Page/1', templateSuffix: 'lp-BTS-master' }] } }; };
  const r = await resolveSource('https://firstday.com/pages/tdk-behind-the-science-lp', { q });
  assert.equal(r.templatePath, 'templates/page.lp-BTS-master.json');
});

test('null product suffix → templates/product.json', async () => {
  const q = async () => ({ products: { nodes: [{ id: 'gid://shopify/Product/1', templateSuffix: null }] } });
  assert.equal((await resolveSource('/products/some-thing', { q })).templatePath, 'templates/product.json');
});
