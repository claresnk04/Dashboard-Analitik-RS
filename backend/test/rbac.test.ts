const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  CSRF_COOKIE_NAME,
  VALID_ROLES,
  authorizeRoles,
  getSessionIdFromToken,
  hashToken,
  requireCsrfToken,
} = require('../src/middleware/auth');

const ROOT = path.resolve(__dirname, '..');
const ALL_ROLES = [...VALID_ROLES];

function runAuthorization(allowedRoles, role) {
  let statusCode = null;
  let responseBody = null;
  let nextCalled = false;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  authorizeRoles(...allowedRoles)(
    { user: role ? { role } : null },
    response,
    () => {
      nextCalled = true;
    }
  );

  return { statusCode, responseBody, nextCalled };
}

function runCsrf(method, cookie = '', csrfHeader?: string) {
  let statusCode = null;
  let responseBody = null;
  let nextCalled = false;
  const headers = {};
  if (csrfHeader !== undefined) headers['x-csrf-token'] = csrfHeader;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  requireCsrfToken(
    { method, headers: { cookie, ...headers } },
    response,
    () => {
      nextCalled = true;
    }
  );

  return { statusCode, responseBody, nextCalled };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getRouteRoles(file, method, routePath) {
  const source = fs.readFileSync(path.join(ROOT, 'src', 'routes', file), 'utf8');
  const routePattern = new RegExp(
    `router\\.${method}\\(\\s*['"]${escapeRegExp(routePath)}['"]\\s*,\\s*authorizeRoles\\(([^)]*)\\)`
  );
  const match = source.match(routePattern);
  assert.ok(match, `Deklarasi role untuk ${method.toUpperCase()} ${file}:${routePath} tidak ditemukan.`);
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((item) => item[1]);
}

const routePolicies = [
  {
    name: 'Beranda dapat dibaca semua role',
    file: 'beranda.ts',
    method: 'get',
    path: '/',
    allowed: ALL_ROLES,
  },
  {
    name: 'Daftar unit dapat dibaca semua role',
    file: 'modules.ts',
    method: 'get',
    path: '/pelayanan/units',
    allowed: ALL_ROLES,
  },
  {
    name: 'Pelayanan dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/pelayanan',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Riwayat Pelayanan dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/pelayanan/riwayat',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Export data Pelayanan dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/pelayanan/export',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Export riwayat Pelayanan dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/pelayanan/riwayat/export',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Pelayanan dapat diubah petugas berwenang',
    file: 'modules.ts',
    method: 'post',
    path: '/pelayanan',
    allowed: ['pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Pelayanan lama dapat diedit petugas berwenang',
    file: 'modules.ts',
    method: 'put',
    path: '/pelayanan/:id',
    allowed: ['pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Tempat Tidur dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/tempat-tidur',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Riwayat Tempat Tidur dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/tempat-tidur/riwayat',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Export riwayat Tempat Tidur dapat dibaca role non-farmasi',
    file: 'modules.ts',
    method: 'get',
    path: '/tempat-tidur/riwayat/export',
    allowed: ['manajemen', 'pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Semua kategori Tempat Tidur dapat diedit petugas berwenang',
    file: 'modules.ts',
    method: 'put',
    path: '/tempat-tidur/:id',
    allowed: ['pelayanan_igd', 'admin_it'],
  },
  {
    name: 'Stok Farmasi dapat dibaca semua role terkait',
    file: 'modules.ts',
    method: 'get',
    path: '/farmasi',
    allowed: ALL_ROLES,
  },
  {
    name: 'Riwayat transaksi Farmasi dapat dibaca semua role terkait',
    file: 'farmasi.ts',
    method: 'get',
    path: '/transaksi',
    allowed: ALL_ROLES,
  },
  {
    name: 'Export riwayat transaksi Farmasi dapat dibaca semua role terkait',
    file: 'farmasi.ts',
    method: 'get',
    path: '/transaksi/export',
    allowed: ALL_ROLES,
  },
  {
    name: 'Audit Farmasi dapat dibaca semua role terkait',
    file: 'farmasi.ts',
    method: 'get',
    path: '/audit',
    allowed: ALL_ROLES,
  },
  {
    name: 'Master Farmasi hanya dapat diedit farmasi/admin IT',
    file: 'farmasi.ts',
    method: 'put',
    path: '/add/:id',
    allowed: ['farmasi', 'admin_it'],
  },
  {
    name: 'Restok Farmasi hanya dapat dilakukan farmasi/admin IT',
    file: 'farmasi.ts',
    method: 'post',
    path: '/buy',
    allowed: ['farmasi', 'admin_it'],
  },
  {
    name: 'Import Farmasi hanya dapat dilakukan farmasi/admin IT',
    file: 'modules.ts',
    method: 'post',
    path: '/farmasi/import',
    allowed: ['farmasi', 'admin_it'],
  },
];

test.describe('RBAC middleware', () => {
  for (const policy of routePolicies) {
    test(`${policy.name}: deklarasi route sesuai matriks`, () => {
      const actualRoles = getRouteRoles(policy.file, policy.method, policy.path);
      assert.deepEqual(
        actualRoles,
        policy.allowed,
        `${policy.method.toUpperCase()} ${policy.path} memiliki role yang tidak sesuai.`
      );
    });

    test(`${policy.name}: role yang diizinkan lolos middleware`, () => {
      for (const role of policy.allowed) {
        const result = runAuthorization(policy.allowed, role);
        assert.equal(result.nextCalled, true, `${role} seharusnya diizinkan.`);
        assert.equal(result.statusCode, null);
      }
    });

    test(`${policy.name}: role lain ditolak dengan 403`, () => {
      const deniedRoles = ALL_ROLES.filter((role) => !policy.allowed.includes(role));
      for (const role of deniedRoles) {
        const result = runAuthorization(policy.allowed, role);
        assert.equal(result.nextCalled, false, `${role} seharusnya ditolak.`);
        assert.equal(result.statusCode, 403);
        assert.equal(result.responseBody?.code, 'FORBIDDEN');
      }

      const missingTokenResult = runAuthorization(policy.allowed, null);
      assert.equal(missingTokenResult.nextCalled, false);
      assert.equal(missingTokenResult.statusCode, 403);
    });
  }
});

test.describe('CSRF middleware', () => {
  const csrfToken = 'csrf-token-untuk-pengujian';
  const csrfCookie = `${CSRF_COOKIE_NAME}=${csrfToken}`;

  test('request GET tidak memerlukan CSRF token', () => {
    const result = runCsrf('GET');
    assert.equal(result.nextCalled, true);
    assert.equal(result.statusCode, null);
  });

  test('request mutasi tanpa CSRF token ditolak', () => {
    const result = runCsrf('POST', csrfCookie);
    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 403);
    assert.equal(result.responseBody?.code, 'CSRF_INVALID');
  });

  test('request mutasi tanpa cookie CSRF juga ditolak', () => {
    const result = runCsrf('DELETE');
    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 403);
    assert.equal(result.responseBody?.code, 'CSRF_INVALID');
  });

  test('request mutasi dengan token yang cocok diizinkan', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const result = runCsrf(method, csrfCookie, csrfToken);
      assert.equal(result.nextCalled, true, `${method} seharusnya lolos.`);
      assert.equal(result.statusCode, null);
    }
  });

  test('logout menggunakan middleware CSRF dan login tetap berada sebelum middleware global', () => {
    const authRoutes = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'auth.ts'), 'utf8');
    const server = fs.readFileSync(path.join(ROOT, 'src', 'server.ts'), 'utf8');
    assert.match(authRoutes, /router\.post\(['"]\/logout['"]\s*,\s*requireCsrfToken\s*,/);
    assert.ok(
      server.indexOf("app.use('/api/auth', authRoutes);")
        < server.indexOf("app.use('/api', requireCsrfToken);")
    );
  });
});

test('Endpoint riwayat Farmasi memakai pagination dan export tidak dibatasi LIMIT 100', () => {
  const farmasiRoutes = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'farmasi.ts'), 'utf8');
  assert.match(farmasiRoutes, /page_size/);
  assert.match(farmasiRoutes, /total_pages/);
  assert.match(farmasiRoutes, /router\.get\(['"]\/transaksi\/export['"]/);
  assert.match(farmasiRoutes, /router\.get\(['"]\/audit['"]/);
  assert.match(farmasiRoutes, /logistik_obat_audit/);
  assert.match(farmasiRoutes, /transaksi_logistik_audit/);
  assert.doesNotMatch(farmasiRoutes, /LIMIT\s+100\b/);
});

test('Endpoint Pelayanan dan Tempat Tidur memakai pagination server-side', () => {
  const modulesRoutes = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'modules.ts'), 'utf8');
  for (const routePath of [
    '/pelayanan',
    '/pelayanan/riwayat',
    '/tempat-tidur',
    '/tempat-tidur/riwayat',
  ]) {
    assert.match(modulesRoutes, new RegExp(`router\\.get\\(['"]${escapeRegExp(routePath)}['"]`));
  }
  assert.match(modulesRoutes, /parsePagination\(req\.query\)/);
  assert.match(modulesRoutes, /LIMIT \? OFFSET \?/);
  assert.match(modulesRoutes, /total_pages/);
});

test('Session backend menyimpan hash token dan mendukung pencabutan sesi', () => {
  const authMiddleware = fs.readFileSync(path.join(ROOT, 'src', 'middleware', 'auth.ts'), 'utf8');
  const authRoutes = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'auth.ts'), 'utf8');
  const migration = fs.readFileSync(
    path.join(ROOT, '..', 'docs', 'database', 'migrations', '005_add_revocable_user_sessions.sql'),
    'utf8'
  );
  const sessionId = '00000000-0000-4000-8000-000000000001';
  const token = `token-${sessionId}`;

  assert.equal(getSessionIdFromToken('token-tanpa-jwt'), null);
  assert.equal(hashToken(token).length, 64);
  assert.match(authMiddleware, /FROM user_sessions/);
  assert.match(authMiddleware, /revoked_at IS NULL/);
  assert.match(authMiddleware, /UPDATE user_sessions[\s\S]*revoked_at = CURRENT_TIMESTAMP/);
  assert.match(authRoutes, /INSERT INTO user_sessions/);
  assert.match(authRoutes, /revokeSession\(req\)/);
  assert.match(migration, /session_id UUID PRIMARY KEY/);
  assert.match(migration, /user_id INTEGER NOT NULL REFERENCES users/);
  assert.match(migration, /token_hash VARCHAR\(64\) NOT NULL/);
  assert.match(migration, /last_activity TIMESTAMP NOT NULL/);
  assert.match(migration, /expires_at TIMESTAMP NOT NULL/);
  assert.match(migration, /revoked_at TIMESTAMP NULL/);
});

export {};
