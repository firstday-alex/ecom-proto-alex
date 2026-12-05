import test from 'node:test';
import assert from 'node:assert/strict';
import { assertReadOnly, query, ReadOnlyViolation } from '../src/shopify/client.js';
import * as Q from '../src/shopify/queries.js';

test('every shipped query passes the read-only guard', () => {
  for (const [name, doc] of Object.entries(Q)) assert.ok(assertReadOnly(doc), name);
});

test('mutations and subscriptions are rejected', () => {
  for (const doc of [
    'mutation { themeFilesUpsert(themeId: "x", files: []) { userErrors { message } } }',
    'mutation M($id: ID!) { metafieldsSet(metafields: []) { userErrors { message } } }',
    'query A { shop { name } }\nmutation B { x }',
    '  subscription { x }',
    'MUTATION { x }',
  ]) assert.throws(() => assertReadOnly(doc), ReadOnlyViolation, doc);
});

test('keywords inside strings/comments do not trip the guard; non-query openers do', () => {
  assert.ok(assertReadOnly('query { pages(query: "title:mutation") { nodes { id } } } # mutation'));
  assert.throws(() => assertReadOnly('themeFilesUpsert { x }'), ReadOnlyViolation);
  assert.throws(() => assertReadOnly(''), ReadOnlyViolation);
});

test('a blocked mutation never reaches the network', async () => {
  let called = false;
  await assert.rejects(query('mutation { x }', {}, { fetchImpl: () => { called = true; } }), ReadOnlyViolation);
  assert.equal(called, false);
});

test('client credentials: token fetched once, cached, sent on queries, secret never in query body', async () => {
  const { config } = await import('../src/config.js');
  const { _resetTokenCache } = await import('../src/shopify/client.js');
  Object.assign(config, { shop: 'example.myshopify.com', token: '', clientId: 'cid', clientSecret: 'csecret' });
  _resetTokenCache();
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith('/admin/oauth/access_token')) {
      assert.match(opts.body, /grant_type=client_credentials/);
      return { ok: true, text: async () => JSON.stringify({ access_token: 'tok123', expires_in: 86399, scope: 'read_themes' }) };
    }
    assert.equal(opts.headers['X-Shopify-Access-Token'], 'tok123');
    assert.doesNotMatch(opts.body, /csecret/);
    return { ok: true, status: 200, text: async () => JSON.stringify({ data: { shop: { name: 'x' } } }) };
  };
  await query('query { shop { name } }', {}, { fetchImpl });
  await query('query { shop { name } }', {}, { fetchImpl });
  assert.equal(calls.filter((c) => c.url.endsWith('access_token')).length, 1);
  Object.assign(config, { clientId: '', clientSecret: '' });
});
