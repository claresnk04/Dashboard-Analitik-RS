require('dotenv').config();

const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const test = require('node:test');
const { Client } = require('pg');

const integrationEnabled = process.env.RUN_INTEGRATION_TESTS === 'true';
const isProduction = process.env.NODE_ENV === 'production';

function getDatabaseConfig() {
  return {
    host: process.env.TEST_DB_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.TEST_DB_PORT || process.env.DB_PORT) || 5432,
    user: process.env.TEST_DB_USER || process.env.DB_USER || 'postgres',
    password: process.env.TEST_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.TEST_DB_NAME || process.env.DB_NAME || 'dashboard_analitik_rs',
  };
}

function assertSafeIntegrationDatabase() {
  const databaseName = String(process.env.TEST_DB_NAME || '').trim();
  if (!databaseName) {
    throw new Error(
      'Integration test diblokir: TEST_DB_NAME wajib diisi dan harus menunjuk database khusus test.'
    );
  }
  if (!/(^|[_-])test([_-]|$)/i.test(databaseName)) {
    throw new Error(
      `Integration test diblokir: nama database "${databaseName}" harus mengandung "test".`
    );
  }
}

function getSetCookies(headers) {
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const raw = headers.get('set-cookie') || '';
  return raw.split(/,(?=\s*rs_[^=]+=)/).filter(Boolean);
}

function getCookieValue(setCookies, name) {
  const cookie = setCookies.find((value) => value.startsWith(`${name}=`));
  if (!cookie) return '';
  return decodeURIComponent(cookie.split(';', 1)[0].slice(name.length + 1));
}

function getCookieHeader(setCookies) {
  return setCookies
    .map((cookie) => cookie.split(';', 1)[0])
    .join('; ');
}

function getSessionId(cookieHeader) {
  const authCookie = cookieHeader
    .split('; ')
    .find((cookie) => cookie.startsWith('rs_auth_token='));
  assert.ok(authCookie, 'Cookie autentikasi tidak ditemukan.');
  const token = decodeURIComponent(authCookie.split('=').slice(1).join('='));
  const payload = jwt.decode(token);
  assert.equal(typeof payload?.session_id, 'string');
  return payload.session_id;
}

async function createClient() {
  const client = new Client(getDatabaseConfig());
  await client.connect();
  return client;
}

test(
  'autentikasi HTTP: cookie, CSRF, logout revocation, dan idle timeout',
  { skip: !integrationEnabled || isProduction },
  async () => {
    assertSafeIntegrationDatabase();

    // Set env database sebelum server dimuat agar app dan test memakai database yang sama.
    if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;
    if (process.env.TEST_DB_HOST) process.env.DB_HOST = process.env.TEST_DB_HOST;
    if (process.env.TEST_DB_PORT) process.env.DB_PORT = process.env.TEST_DB_PORT;
    if (process.env.TEST_DB_USER) process.env.DB_USER = process.env.TEST_DB_USER;
    if (process.env.TEST_DB_PASSWORD !== undefined) {
      process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD;
    }

    const originalIdleTimeout = process.env.IDLE_TIMEOUT_MINUTES;
    const email = `integration-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
    const password = `Integration-${crypto.randomBytes(12).toString('hex')}`;
    const passwordHash = await bcrypt.hash(password, 4);
    const originalLoginRateLimitMax = process.env.LOGIN_RATE_LIMIT_MAX;
    const originalLoginRateLimitWindowMs = process.env.LOGIN_RATE_LIMIT_WINDOW_MS;
    process.env.LOGIN_RATE_LIMIT_MAX = '2';
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS = '60000';
    const app = require('../src/server');
    const appDb = require('../src/config/db');
    const client = await createClient();
    let server;

    try {
      const userResult = await client.query(
        `INSERT INTO users (nama, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin_it')
         RETURNING id_user`,
        ['Integration Auth Test', email, passwordHash]
      );
      const userId = userResult.rows[0].id_user;

      server = app.listen(0, '127.0.0.1');
      await new Promise((resolve) => server.once('listening', resolve));
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(loginResponse.status, 200);
      const loginBody = await loginResponse.json();
      assert.equal(loginBody.user.email, undefined);
      assert.equal(loginBody.user.role, 'admin_it');
      assert.equal(loginBody.token, undefined);
      assert.equal(loginBody.access_token, undefined);
      assert.ok(Number.isFinite(loginBody.idle_timeout_seconds));

      const loginCookies = getSetCookies(loginResponse.headers);
      const authSetCookie = loginCookies.find((cookie) => cookie.startsWith('rs_auth_token='));
      const csrfSetCookie = loginCookies.find((cookie) => cookie.startsWith('rs_csrf_token='));
      assert.match(authSetCookie || '', /HttpOnly/i);
      assert.ok(csrfSetCookie, 'Cookie CSRF tidak dibuat.');
      const cookieHeader = getCookieHeader(loginCookies);
      const csrfToken = getCookieValue(loginCookies, 'rs_csrf_token');
      assert.equal(loginBody.csrf_token, csrfToken);
      const sessionId = getSessionId(cookieHeader);

      const sessionResult = await client.query(
        'SELECT session_id, user_id, revoked_at FROM user_sessions WHERE session_id = $1',
        [sessionId]
      );
      assert.equal(sessionResult.rows[0]?.user_id, userId);
      assert.equal(sessionResult.rows[0]?.revoked_at, null);

      const meResponse = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: cookieHeader },
      });
      assert.equal(meResponse.status, 200);
      const meBody = await meResponse.json();
      assert.equal(meBody.user.role, 'admin_it');
      assert.equal(meBody.idle_timeout_seconds, loginBody.idle_timeout_seconds);

      const missingCookieResponse = await fetch(`${baseUrl}/api/auth/me`);
      assert.equal(missingCookieResponse.status, 401);
      assert.equal((await missingCookieResponse.json()).code, 'TOKEN_MISSING');

      const csrfMissingResponse = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: cookieHeader },
      });
      assert.equal(csrfMissingResponse.status, 403);
      assert.equal((await csrfMissingResponse.json()).code, 'CSRF_INVALID');

      const csrfInvalidResponse = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': 'token-salah',
        },
      });
      assert.equal(csrfInvalidResponse.status, 403);
      assert.equal((await csrfInvalidResponse.json()).code, 'CSRF_INVALID');

      const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
      });
      assert.equal(logoutResponse.status, 200);
      assert.match(getSetCookies(logoutResponse.headers).join('; '), /Max-Age=0/);

      const revokedMeResponse = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: cookieHeader },
      });
      assert.equal(revokedMeResponse.status, 401);
      assert.equal((await revokedMeResponse.json()).code, 'SESSION_REVOKED');

      const revokedSessionResult = await client.query(
        'SELECT revoked_at FROM user_sessions WHERE session_id = $1',
        [sessionId]
      );
      assert.ok(revokedSessionResult.rows[0]?.revoked_at);

      const idleLoginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      assert.equal(idleLoginResponse.status, 200);
      const idleCookies = getSetCookies(idleLoginResponse.headers);
      const idleCookieHeader = getCookieHeader(idleCookies);
      const idleSessionId = getSessionId(idleCookieHeader);

      process.env.IDLE_TIMEOUT_MINUTES = '1';
      await client.query(
        `UPDATE user_sessions
         SET last_activity = CURRENT_TIMESTAMP - INTERVAL '2 minutes'
         WHERE session_id = $1`,
        [idleSessionId]
      );

      const idleResponse = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: idleCookieHeader },
      });
      assert.equal(idleResponse.status, 401);
      assert.equal((await idleResponse.json()).code, 'IDLE_TIMEOUT');

      const idleSessionResult = await client.query(
        'SELECT revoked_at FROM user_sessions WHERE session_id = $1',
        [idleSessionId]
      );
      assert.ok(idleSessionResult.rows[0]?.revoked_at);

      const firstFailedLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: `${password}-salah` }),
      });
      assert.equal(firstFailedLogin.status, 401);

      const secondFailedLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: `${password}-salah` }),
      });
      assert.equal(secondFailedLogin.status, 401);

      const rateLimitedLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: `${password}-salah` }),
      });
      assert.equal(rateLimitedLogin.status, 429);
      assert.equal((await rateLimitedLogin.json()).code, 'LOGIN_RATE_LIMITED');
      assert.ok(Number(rateLimitedLogin.headers.get('retry-after')) > 0);
    } finally {
      if (originalIdleTimeout === undefined) {
        delete process.env.IDLE_TIMEOUT_MINUTES;
      } else {
        process.env.IDLE_TIMEOUT_MINUTES = originalIdleTimeout;
      }
      if (originalLoginRateLimitMax === undefined) {
        delete process.env.LOGIN_RATE_LIMIT_MAX;
      } else {
        process.env.LOGIN_RATE_LIMIT_MAX = originalLoginRateLimitMax;
      }
      if (originalLoginRateLimitWindowMs === undefined) {
        delete process.env.LOGIN_RATE_LIMIT_WINDOW_MS;
      } else {
        process.env.LOGIN_RATE_LIMIT_WINDOW_MS = originalLoginRateLimitWindowMs;
      }
      if (server) await new Promise((resolve) => server.close(resolve));
      await client.query('DELETE FROM users WHERE email = $1', [email]);
      await client.end();
      await appDb.end();
    }
  }
);

export {};
