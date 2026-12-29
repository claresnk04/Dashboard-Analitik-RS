require('dotenv').config();

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const test = require('node:test');
const { Client } = require('pg');
const { cleanupExpiredSessions } = require('../src/jobs/sessionCleanup');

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
  if (!databaseName || !/(^|[_-])test([_-]|$)/i.test(databaseName)) {
    throw new Error('Session cleanup test wajib memakai TEST_DB_NAME yang mengandung "test".');
  }
}

test(
  'cleanupExpiredSessions tidak menghapus sesi aktif dan menghormati masa retensi',
  { skip: !integrationEnabled || isProduction },
  async () => {
    assertSafeIntegrationDatabase();

    if (process.env.TEST_DB_NAME) process.env.DB_NAME = process.env.TEST_DB_NAME;
    if (process.env.TEST_DB_HOST) process.env.DB_HOST = process.env.TEST_DB_HOST;
    if (process.env.TEST_DB_PORT) process.env.DB_PORT = process.env.TEST_DB_PORT;
    if (process.env.TEST_DB_USER) process.env.DB_USER = process.env.TEST_DB_USER;
    if (process.env.TEST_DB_PASSWORD !== undefined) {
      process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD;
    }

    const client = new Client(getDatabaseConfig());
    const email = `session-cleanup-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
    const sessionIds = {
      active: crypto.randomUUID(),
      recentExpired: crypto.randomUUID(),
      oldRevoked: crypto.randomUUID(),
      oldExpired: crypto.randomUUID(),
    };
    let userId;

    try {
      await client.connect();
      const userResult = await client.query(
        `INSERT INTO users (nama, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin_it')
         RETURNING id_user`,
        ['Session Cleanup Test', email, 'not-used']
      );
      userId = userResult.rows[0].id_user;

      await client.query(
        `INSERT INTO user_sessions
           (session_id, user_id, token_hash, last_activity, expires_at, revoked_at)
         VALUES
           ($1, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 day', NULL),
           ($2, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP - INTERVAL '2 days', NULL),
           ($3, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 day',
             CURRENT_TIMESTAMP - INTERVAL '10 days'),
           ($4, $5, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP - INTERVAL '10 days', NULL)`,
        [
          sessionIds.active,
          sessionIds.recentExpired,
          sessionIds.oldRevoked,
          sessionIds.oldExpired,
          userId,
          'a'.repeat(64),
        ]
      );

      const db = {
        execute(sql, params = []) {
          let index = 0;
          const postgresSql = sql.replace(/\?/g, () => `$${++index}`);
          return client.query(postgresSql, params).then((result) => [
            result.rows,
            { affectedRows: result.rowCount },
          ]);
        },
      };
      const deleted = await cleanupExpiredSessions(db, 7);
      assert.equal(deleted, 2);

      const remaining = await client.query(
        'SELECT session_id FROM user_sessions WHERE user_id = $1',
        [userId]
      );
      const remainingIds = remaining.rows.map((row) => row.session_id);
      assert.ok(remainingIds.includes(sessionIds.active));
      assert.ok(remainingIds.includes(sessionIds.recentExpired));
      assert.ok(!remainingIds.includes(sessionIds.oldRevoked));
      assert.ok(!remainingIds.includes(sessionIds.oldExpired));
    } finally {
      if (userId) {
        await client.query('DELETE FROM users WHERE id_user = $1', [userId]);
      }
      await client.end();
    }
  }
);

export {};
