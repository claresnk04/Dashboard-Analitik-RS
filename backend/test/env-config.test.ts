const assert = require('node:assert/strict');
const test = require('node:test');

const {
  DEFAULT_CORS_ORIGINS,
  loadSecurityConfig,
  parseCorsOrigins,
  parseTrustProxy,
} = require('../src/config/env');

function productionEnv(overrides = {}) {
  return {
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(64),
    AUTH_COOKIE_SECURE: 'true',
    AUTH_COOKIE_SAMESITE: 'lax',
    CORS_ORIGIN: 'https://dashboard.example.com',
    TRUST_PROXY: '1',
    ...overrides,
  };
}

test('validasi konfigurasi production menolak JWT_SECRET tidak aman', () => {
  assert.throws(
    () => loadSecurityConfig(productionEnv({ JWT_SECRET: 'dev-secret' })),
    /JWT_SECRET/
  );
  assert.throws(
    () => loadSecurityConfig(productionEnv({ JWT_SECRET: 'a'.repeat(31) })),
    /JWT_SECRET/
  );
  assert.throws(
    () => loadSecurityConfig(productionEnv({ JWT_SECRET: `your_jwt_secret_${'a'.repeat(40)}` })),
    /JWT_SECRET/
  );
});

test('validasi cookie production dan SameSite=None', () => {
  assert.throws(
    () => loadSecurityConfig(productionEnv({ AUTH_COOKIE_SECURE: 'false' })),
    /AUTH_COOKIE_SECURE/
  );
  assert.throws(
    () => loadSecurityConfig(productionEnv({ AUTH_COOKIE_SAMESITE: 'invalid' })),
    /AUTH_COOKIE_SAMESITE/
  );
  assert.throws(
    () => loadSecurityConfig({
      ...productionEnv(),
      NODE_ENV: 'development',
      AUTH_COOKIE_SECURE: 'false',
      AUTH_COOKIE_SAMESITE: 'none',
    }),
    /AUTH_COOKIE_SAMESITE/
  );
});

test('validasi CORS production menolak localhost dan wildcard', () => {
  assert.throws(
    () => loadSecurityConfig(productionEnv({ CORS_ORIGIN: 'http://localhost:5173' })),
    /CORS_ORIGIN/
  );
  assert.throws(
    () => loadSecurityConfig(productionEnv({ CORS_ORIGIN: '*' })),
    /CORS_ORIGIN/
  );
  assert.deepEqual(
    parseCorsOrigins({ NODE_ENV: 'development', CORS_ORIGIN: '' }),
    DEFAULT_CORS_ORIGINS
  );
});

test('TRUST_PROXY hanya menerima hop atau IP/subnet spesifik', () => {
  assert.equal(parseTrustProxy({ TRUST_PROXY: '1' }), 1);
  assert.equal(parseTrustProxy({ TRUST_PROXY: 'false' }), false);
  assert.equal(typeof parseTrustProxy({ TRUST_PROXY: '10.0.0.0/8' }), 'function');
  assert.throws(() => parseTrustProxy({ TRUST_PROXY: 'true' }), /TRUST_PROXY/);
  assert.throws(() => parseTrustProxy({ TRUST_PROXY: 'proxy.internal' }), /TRUST_PROXY/);
});

export {};
