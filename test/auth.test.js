import test from 'node:test';
import assert from 'node:assert/strict';
import { makeToken, verifyToken, authConfig } from '../src/auth.js';

test('session tokens verify, expire, and reject tampering or another secret', () => {
  const t = makeToken('s1', 1000);
  assert.equal(verifyToken('s1', t, 2000), true);
  assert.equal(verifyToken('s2', t, 2000), false);
  assert.equal(verifyToken('s1', t.replace(/^\d+/, '9999999999999'), 2000), false);
  assert.equal(verifyToken('s1', t, 1000 + 31 * 24 * 3600 * 1000), false);
  assert.equal(verifyToken('s1', 'garbage', 2000), false);
});

test('config: production flag, secret derived from password when SESSION_SECRET absent', () => {
  const a = authConfig({ APP_PASSWORD: 'pw', NODE_ENV: 'production' });
  assert.equal(a.production, true);
  assert.ok(a.secret.length > 20);
  assert.equal(authConfig({ APP_PASSWORD: 'pw', SESSION_SECRET: 'x' }).secret, 'x');
});
