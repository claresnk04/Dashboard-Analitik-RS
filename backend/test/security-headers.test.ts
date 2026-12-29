const assert = require('node:assert/strict');
const test = require('node:test');

const originalNodeEnv = process.env.NODE_ENV;
process.env.NODE_ENV = 'test';
const db = require('../src/config/db');
const originalDbQuery = db.query;
db.query = async () => [[], {}];
const app = require('../src/server');

test('Endpoint health mengirim security headers tanpa HSTS di non-production', async () => {
  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    assert.match(
      response.headers.get('content-security-policy') || '',
      /connect-src[^;]*http:\/\/localhost:5173/
    );
    assert.equal(response.headers.get('strict-transport-security'), null);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.query = originalDbQuery;
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
  }
});

export {};
