import assert from 'node:assert/strict';
import test from 'node:test';
import { CORS_ORIGINS, normalizeOrigin } from './securityMiddleware';

/**
 * Regression tests for the Electron desktop login failure (2026-12-17):
 * Node's WHATWG URL parser reports `url.origin === 'null'` for custom
 * standard schemes, so `app://my-dash` used to be normalized to `'null'`.
 * That made the deployed backend omit Access-Control-Allow-Origin for the
 * Electron renderer (fetch failed with "Failed to fetch") and let the CSRF
 * origin guard treat the real Electron origin as untrusted.
 */
test('normalizeOrigin keeps custom scheme origins with a host', () => {
  assert.equal(normalizeOrigin('app://my-dash'), 'app://my-dash');
  assert.equal(normalizeOrigin('app://my-dash/'), 'app://my-dash');
});

test('normalizeOrigin never yields the opaque "null" origin', () => {
  assert.equal(normalizeOrigin('null'), '');
  assert.equal(normalizeOrigin(''), '');
});

test('normalizeOrigin strips paths/trailing slashes from http origins', () => {
  assert.equal(
    normalizeOrigin('https://my-dash-ten.vercel.app/'),
    'https://my-dash-ten.vercel.app',
  );
  assert.equal(
    normalizeOrigin('http://localhost:5173/some/path'),
    'http://localhost:5173',
  );
});

test('CORS allowlist contains the Electron origin and not "null"', () => {
  assert.ok(CORS_ORIGINS.includes('app://my-dash'));
  assert.ok(!CORS_ORIGINS.includes('null'));
});
