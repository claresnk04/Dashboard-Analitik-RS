const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'test';

const db = require('../src/config/db');
const originalDbQuery = db.query;
const app = require('../src/server');

function startServer() {
  const server = app.listen(0, '127.0.0.1');
  return new Promise((resolve: (server: import('node:http').Server) => void) => {
    server.once('listening', () => resolve(server));
  });
}

test('Endpoint health mengembalikan 200 jika PostgreSQL tersedia', async () => {
  db.query = async (sql) => {
    assert.equal(sql, 'SELECT 1');
    return [[], {}];
  };

  const server = await startServer();
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Server address is unavailable.');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      status: 'ok',
      service: 'dashboard-analitik-rs-backend',
      database: 'ok',
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Endpoint health mengembalikan 503 jika PostgreSQL tidak tersedia', async () => {
  db.query = async () => {
    throw new Error('detail koneksi database tidak boleh dikirim ke client');
  };

  const server = await startServer();
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Server address is unavailable.');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.deepEqual(body, {
      status: 'error',
      service: 'dashboard-analitik-rs-backend',
      database: 'unavailable',
    });
    assert.equal(JSON.stringify(body).includes('detail koneksi'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test.after(() => {
  db.query = originalDbQuery;
  if (originalNodeEnv === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = originalNodeEnv;
  }
});

export {};
