// Usage: npm run setup
// Asks for the Shopify client ID/secret and the team password in the terminal and writes .env.
// Secrets are typed hidden and never printed. Other lines in .env are kept.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = path.join(ROOT, '.env');

// One readline interface for every question (several interfaces on stdin lose typed/pasted input).
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
let muted = false;
const origWrite = rl._writeToOutput?.bind(rl);
if (origWrite) rl._writeToOutput = (s) => { if (muted && !/\r|\n/.test(s)) rl.output.write('*'.repeat(Math.min(s.length, 1))); else origWrite(s); };
const lineQueue = [];
let waiting = null;
rl.on('line', (l) => { if (waiting) { const w = waiting; waiting = null; w(l); } else lineQueue.push(l); });
rl.on('close', () => { if (waiting) { const w = waiting; waiting = null; w(''); } });
const nextLine = () => new Promise((res) => { if (lineQueue.length) res(lineQueue.shift()); else waiting = res; });

async function ask(question, { hidden = false, current = '' } = {}) {
  const hint = current ? (hidden ? ' [already set — press Enter to keep]' : ` [${current}]`) : '';
  process.stdout.write(`${question}${hint}: `);
  muted = hidden && process.stdin.isTTY;
  const a = await nextLine();
  muted = false;
  if (hidden && process.stdin.isTTY) process.stdout.write('\n');
  return a.trim() || current || '';
}

// Read existing values (tolerating export, quotes, CRLF, BOM).
const existing = {};
let lines = [];
if (fs.existsSync(ENV)) {
  const text = fs.readFileSync(ENV, 'utf8').replace(/^﻿/, '');
  if (/^\{\\rtf/.test(text)) { console.log('Your current .env was saved as rich text by TextEdit — replacing it with a plain-text one.'); }
  else {
    lines = text.split(/\r?\n/);
    for (const l of lines) {
      const m = l.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m) existing[m[1]] = m[2].replace(/^["'“”‘’]|["'“”‘’]$/g, '');
    }
  }
}

console.log(`\nSetting up ${ENV}\nPaste each value and press Enter. Secrets show as * while you type.\n`);
const values = {
  SHOPIFY_SHOP: await ask('Shop domain', { current: existing.SHOPIFY_SHOP || 'first-day-inc.myshopify.com' }),
  SHOPIFY_CLIENT_ID: await ask('Shopify Client ID (Dev Dashboard → your app → Settings)', { hidden: true, current: existing.SHOPIFY_CLIENT_ID }),
  SHOPIFY_CLIENT_SECRET: await ask('Shopify Client secret', { hidden: true, current: existing.SHOPIFY_CLIENT_SECRET }),
  APP_PASSWORD: await ask('Team password for the login screen (optional locally)', { hidden: true, current: existing.APP_PASSWORD }),
};
values.SHOPIFY_API_VERSION = existing.SHOPIFY_API_VERSION || '2025-10';
rl.close();

// Rewrite: update keys in place, append missing ones, keep everything else.
const done = new Set();
const out = lines.filter((l, i) => !(i === lines.length - 1 && l === '')).map((l) => {
  const m = l.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
  if (m && m[1] in values) { done.add(m[1]); return `${m[1]}=${values[m[1]]}`; }
  return l;
});
for (const [k, v] of Object.entries(values)) if (!done.has(k)) out.push(`${k}=${v}`);
fs.writeFileSync(ENV, out.join('\n') + '\n', { mode: 0o600 });
fs.chmodSync(ENV, 0o600); // readable by you only

console.log('\nSaved. What .env now contains (lengths only, values hidden):');
for (const k of ['SHOPIFY_SHOP', 'SHOPIFY_CLIENT_ID', 'SHOPIFY_CLIENT_SECRET', 'APP_PASSWORD']) {
  const v = values[k] || '';
  console.log(`  ${k.padEnd(22)} ${v ? `set (${v.length} characters)` : 'EMPTY'}`);
}
console.log('\nNext: npm start   then open http://localhost:3000\n');
