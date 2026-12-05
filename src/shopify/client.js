// Read-only Shopify Admin GraphQL client.
// Hard rule (spec + First Day org policy): queries only. Any document that declares a
// mutation or subscription operation is rejected before a network call is made.
import { config, hasShopify, hasClientCredentials } from '../config.js';

export class ReadOnlyViolation extends Error {}
export class ShopifyNotConfigured extends Error {}

/** Remove comments and string literals so keywords inside them don't count. */
function stripNoise(doc) {
  return doc
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/#[^\n\r]*/g, '');
}

/** Throws ReadOnlyViolation unless every operation in the document is a query. */
export function assertReadOnly(doc) {
  if (typeof doc !== 'string' || !doc.trim()) throw new ReadOnlyViolation('Empty GraphQL document');
  const clean = stripNoise(doc);
  if (/\b(mutation|subscription)\b/i.test(clean)) {
    throw new ReadOnlyViolation('Blocked: this app is read-only; mutations/subscriptions are never sent to Shopify.');
  }
  const t = clean.trim();
  // Only `query ...`, `{ ... }` (shorthand query) or fragment definitions are acceptable openers.
  if (!/^(query\b|\{|fragment\b)/.test(t)) {
    throw new ReadOnlyViolation('Blocked: document must be a query.');
  }
  return true;
}

// Client credentials grant (Dev Dashboard apps for the store's own organization).
// Token is valid 24h (expires_in 86399); cached in memory and refreshed 5 minutes early.
let cached = null; // { token, expiresAt }
export async function getAccessToken({ fetchImpl = fetch, nowMs = Date.now() } = {}) {
  if (!hasClientCredentials()) return config.token; // static token (legacy admin-created custom app)
  if (cached && cached.expiresAt > nowMs) return cached.token;
  const res = await fetchImpl(`https://${config.shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: config.clientId, client_secret: config.clientSecret }).toString(),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shopify token request failed: HTTP ${res.status} ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  cached = { token: json.access_token, expiresAt: nowMs + (Number(json.expires_in || 86399) - 300) * 1000, scope: json.scope };
  return cached.token;
}
export const _resetTokenCache = () => { cached = null; };

export async function query(doc, variables = {}, { fetchImpl = fetch } = {}) {
  assertReadOnly(doc);
  if (!hasShopify()) {
    throw new ShopifyNotConfigured('Set SHOPIFY_SHOP plus SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET (or a legacy SHOPIFY_ADMIN_TOKEN) — see .env.example.');
  }
  const url = `https://${config.shop}/admin/api/${config.apiVersion}/graphql.json`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await getAccessToken({ fetchImpl }) },
    body: JSON.stringify({ query: doc, variables }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Shopify HTTP ${res.status}: ${text.slice(0, 300)}`);
  const json = JSON.parse(text);
  if (json.errors?.length) {
    throw new Error('Shopify GraphQL error: ' + json.errors.map((e) => e.message).join('; '));
  }
  return json.data;
}
