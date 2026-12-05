import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Minimal .env loader (no dependency). Existing env vars win.
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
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
