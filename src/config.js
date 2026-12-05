import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (no dependency). Existing non-empty env vars win.
// Tolerates `export KEY=value`, CRLF line endings, a BOM, and straight or curly quotes.
export const envFile = path.join(ROOT, '.env');
export const envReport = { found: fs.existsSync(envFile), keys: [], empty: [], overriddenByShell: [] };
if (envReport.found) {
  const text = fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '');
  if (/^\{\\rtf/.test(text)) envReport.rtf = true; // saved by TextEdit as rich text — unreadable
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    const key = m[1];
    const value = m[2].replace(/^["'\u201C\u201D\u2018\u2019]|["'\u201C\u201D\u2018\u2019]$/g, '');
    envReport.keys.push(key);
    if (!value) envReport.empty.push(key);
    if (process.env[key]) { if (value) envReport.overriddenByShell.push(key); continue; }
    process.env[key] = value;
  }
}

export const config = {
  shop: process.env.SHOPIFY_SHOP || '',
  // Token is only ever read here and passed to the client header. Never log it.
  token: process.env.SHOPIFY_ADMIN_TOKEN || '',
  // Dev Dashboard app (current Shopify model): client credentials grant, 24h tokens. Never log these.
  clientId: process.env.SHOPIFY_CLIENT_ID || '',
  clientSecret: process.env.SHOPIFY_CLIENT_SECRET || '',
  apiVersion: process.env.SHOPIFY_API_VERSION || '2025-10',
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.DB_PATH || path.join(ROOT, 'data', 'preview.db'),
  seedRecipes: path.join(ROOT, 'seed', 'firstday-recipes.md'),
};

export const hasClientCredentials = () => Boolean(config.clientId && config.clientSecret);
export const hasShopify = () => Boolean(config.shop && (config.token || hasClientCredentials()));
