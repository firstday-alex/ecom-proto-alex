import express from 'express';
import path from 'node:path';
import { config, ROOT, envReport, envFile, hasShopify, hasClientCredentials } from './config.js';
import { getDb } from './db/index.js';
import { recordVerified } from './harvest/verified.js';
import { seed } from './harvest/seed.js';
import { installAuth } from './auth.js';
import { api } from './routes/api.js';
import { preview } from './routes/preview.js';

// Startup report: which settings were found (names only — values are never printed).
if (!envReport.found) console.log(`No .env file found at ${envFile} — copy .env.example to .env.`);
else if (envReport.rtf) console.log(`.env at ${envFile} was saved as rich text (RTF) and cannot be read. Re-save it as plain text (TextEdit: Format → Make Plain Text).`);
else {
  const set = envReport.keys.filter((k) => !envReport.empty.includes(k));
  console.log(`Settings read from ${envFile}: ${set.join(', ') || '(none with values)'}${envReport.empty.length ? `  · empty: ${envReport.empty.join(', ')}` : ''}`);
  if (envReport.overriddenByShell.length) console.log(`  Note: ${envReport.overriddenByShell.join(', ')} also set in your shell; the shell value wins.`);
}
console.log(hasShopify() ? `Shopify: ${hasClientCredentials() ? 'client ID + secret' : 'static token'} for ${config.shop} (read-only)` : 'Shopify: not configured — previews use cached harvests only.');

const db = getDb();
if (!db.prepare('SELECT COUNT(*) n FROM templates').get().n) seed();
recordVerified();

export const app = express();
app.set('trust proxy', 1); // Render terminates TLS in front of the app
app.disable('x-powered-by');
app.get('/healthz', (_req, res) => res.send('ok'));
installAuth(app);
app.use('/api', api);
app.use('/preview', preview);
app.use(express.static(path.join(ROOT, 'public')));
const server = app.listen(config.port, () => {
  console.log(`\nModule preview is running (Shopify access is read-only).`);
  console.log(`  Open in your browser:  http://localhost:${config.port}`);
  console.log(`  Leave this window open while you use it. Press Ctrl+C here to stop.\n`);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\nPort ${config.port} is already in use — the app is probably already running in another Terminal window.`);
    console.error(`  Use that one (http://localhost:${config.port}), or stop it with:  lsof -ti :${config.port} | xargs kill`);
    console.error(`  Or run this copy on another port:  PORT=3001 npm start\n`);
    process.exit(1);
  }
  throw e;
});
