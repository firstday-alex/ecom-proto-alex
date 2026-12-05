// Shared-password gate. Fails closed: in production the app will not serve without APP_PASSWORD.
// Session = signed cookie "<expiresMs>.<hmac>" (no server state). HttpOnly, SameSite=Lax, Secure in prod.
import crypto from 'node:crypto';
import express from 'express';

const COOKIE = 'mp_session';
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

export function authConfig(env = process.env) {
  const password = env.APP_PASSWORD || '';
  const production = env.NODE_ENV === 'production';
  // SESSION_SECRET (Render generates one). Fallback derives from the password so changing it logs everyone out.
  const secret = env.SESSION_SECRET || (password ? crypto.createHash('sha256').update('mp:' + password).digest('hex') : '');
  return { password, production, secret };
}

const sign = (secret, v) => crypto.createHmac('sha256', secret).update(String(v)).digest('base64url');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function makeToken(secret, now = Date.now()) {
  const exp = now + MAX_AGE_MS;
  return `${exp}.${sign(secret, exp)}`;
}

export function verifyToken(secret, token, now = Date.now()) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !secret) return false;
  return safeEqual(sig, sign(secret, exp)) && Number(exp) > now;
}

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

const loginPage = (error = '') => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Module Preview — sign in</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef0f3;font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;color:#1f2733}
form{background:#fff;padding:28px;border-radius:10px;box-shadow:0 1px 4px rgba(0,0,0,.12);width:320px}
h1{font-size:18px;margin:0 0 4px}p{margin:0 0 16px;color:#5b6573;font-size:12px}
input{width:100%;padding:9px 10px;border:1px solid #c9d0d8;border-radius:6px;font:inherit;box-sizing:border-box}
button{margin-top:12px;width:100%;padding:9px;border:0;border-radius:6px;background:#1f2733;color:#fff;font:inherit;cursor:pointer}
.err{color:#b42318;margin-top:10px;font-size:12px}</style></head><body>
<form method="post" action="/login"><h1>Module Preview</h1><p>First Day internal tool · read-only</p>
<input type="password" name="password" placeholder="Team password" autofocus required autocomplete="current-password">
<button type="submit">Sign in</button>${error ? `<div class="err">${error}</div>` : ''}</form></body></html>`;

/** Mount /login, /logout and the gate. Call before all other routes. */
export function installAuth(app, env = process.env) {
  const cfg = authConfig(env);
  if (!cfg.password) {
    if (cfg.production) {
      console.error('APP_PASSWORD is not set — refusing to serve in production.');
      app.use((req, res) => (req.path === '/healthz' ? res.send('ok') : res.status(503).send('APP_PASSWORD is not set on the server. The app stays locked until it is.')));
      return cfg;
    }
    console.warn('No APP_PASSWORD set, so no login screen on this machine (fine for local use).');
    return cfg;
  }
  const attempts = new Map(); // ip → {n, reset}
  const limited = (ip) => {
    const now = Date.now(), a = attempts.get(ip) || { n: 0, reset: now + 60_000 };
    if (now > a.reset) { a.n = 0; a.reset = now + 60_000; }
    a.n++; attempts.set(ip, a);
    return a.n > 10;
  };
  const cookieFlags = `Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_MS / 1000}${cfg.production ? '; Secure' : ''}`;

  app.get('/login', (_req, res) => res.type('html').send(loginPage()));
  app.post('/login', express.urlencoded({ extended: false }), (req, res) => {
    if (limited(req.ip)) return res.status(429).type('html').send(loginPage('Too many attempts — wait a minute.'));
    if (!safeEqual(req.body?.password || '', cfg.password)) return res.status(401).type('html').send(loginPage('Wrong password.'));
    res.setHeader('Set-Cookie', `${COOKIE}=${makeToken(cfg.secret)}; ${cookieFlags}`);
    res.redirect(303, '/');
  });
  app.get('/logout', (_req, res) => {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    res.redirect(303, '/login');
  });
  app.use((req, res, next) => {
    if (req.path === '/healthz') return next();
    if (verifyToken(cfg.secret, readCookie(req, COOKIE))) return next();
    if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Not signed in' });
    res.redirect(303, '/login');
  });
  return cfg;
}
