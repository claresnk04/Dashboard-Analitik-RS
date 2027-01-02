import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const FRONTEND_SRC = path.resolve(__dirname, '../../frontend/src');
const APP_SOURCE = fs.readFileSync(path.join(FRONTEND_SRC, 'App.tsx'), 'utf8');
const APP_SHELL_SOURCE = fs.readFileSync(
  path.join(FRONTEND_SRC, 'components', 'AppShell.tsx'),
  'utf8'
);
const CLIENT_SOURCE = fs.readFileSync(
  path.join(FRONTEND_SRC, 'api', 'client.ts'),
  'utf8'
);
const CONTEXT_SOURCE = fs.readFileSync(
  path.join(FRONTEND_SRC, 'context', 'ConnectionStatusContext.tsx'),
  'utf8'
);
const BADGE_SOURCE = fs.readFileSync(
  path.join(FRONTEND_SRC, 'components', 'ConnectionStatusBadge.tsx'),
  'utf8'
);

test('ConnectionStatusProvider membungkus aplikasi dan memantau endpoint /health', () => {
  assert.match(APP_SOURCE, /<ConnectionStatusProvider>/);
  assert.match(CONTEXT_SOURCE, /apiClient\.get[\s\S]*?'\/health'/);
  assert.match(CONTEXT_SOURCE, /responseStatus === 503 \? 'database' : 'server'/);
  assert.match(CONTEXT_SOURCE, /window\.addEventListener\('online', handleOnline\)/);
  assert.match(CONTEXT_SOURCE, /window\.addEventListener\('offline', handleOffline\)/);
  assert.match(CONTEXT_SOURCE, /document\.addEventListener\('visibilitychange', handleVisibilityChange\)/);
  assert.match(CONTEXT_SOURCE, /DISCONNECTED_POLL_INTERVAL_MS/);
  assert.match(CONTEXT_SOURCE, /CONNECTED_POLL_INTERVAL_MS/);
});

test('interceptor apiClient memperbarui status koneksi tanpa loop pada /health', () => {
  assert.match(CLIENT_SOURCE, /export function setConnectionListeners\(/);
  assert.match(CLIENT_SOURCE, /const isHealthRequest = requestUrl\.includes\('\/health'\)/);
  assert.match(CLIENT_SOURCE, /if \(!isHealthRequest && !isCanceled\)/);
  assert.match(CLIENT_SOURCE, /if \(!error\.response\)\s*\{\s*connectionFailureHandler\?\.\('server'\)/);
  assert.match(CLIENT_SOURCE, /else if \(status && status < 500\)\s*\{\s*connectionSuccessHandler\?\.\(\)/);
});

test('AppShell menampilkan badge status koneksi di header desktop & mobile serta banner saat terputus', () => {
  const badgeMatches = [...APP_SHELL_SOURCE.matchAll(/<ConnectionStatusBadge\s*\/>/g)];
  assert.equal(badgeMatches.length, 2);
  assert.match(
    APP_SHELL_SOURCE,
    /className="desktop-topbar-actions"[\s\S]*?<ConnectionStatusBadge\s*\/>/
  );
  assert.match(
    APP_SHELL_SOURCE,
    /className="pwa-status-right"[\s\S]*?<ConnectionStatusBadge\s*\/>/
  );
  assert.match(APP_SHELL_SOURCE, /<ConnectionStatusBanner\s*\/>/);
  assert.match(BADGE_SOURCE, /Terhubung/);
  assert.match(BADGE_SOURCE, /Terputus/);
  assert.match(BADGE_SOURCE, /role="alert"/);
  assert.match(BADGE_SOURCE, /Coba Lagi/);
});

export {};
