require('dotenv').config();

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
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

test(
  'Trigger audit Farmasi mencatat perubahan master dan transaksi',
  { skip: !integrationEnabled || isProduction },
  async () => {
    const databaseName = String(process.env.TEST_DB_NAME || '').trim();
    if (!/(^|[_-])test([_-]|$)/i.test(databaseName)) {
      throw new Error('Farmasi audit test wajib memakai TEST_DB_NAME yang mengandung "test".');
    }

    const client = new Client(getDatabaseConfig());
    const email = `farmasi-audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}@example.test`;
    const actor = `Farmasi Audit Integration Test ${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    let userId;
    let itemId;
    let transactionId;

    try {
      await client.connect();
      const userResult = await client.query(
        `INSERT INTO users (nama, email, password_hash, role)
         VALUES ($1, $2, $3, 'admin_it')
         RETURNING id_user`,
        [actor, email, 'not-used']
      );
      userId = userResult.rows[0].id_user;

      await client.query('BEGIN');
      await client.query('SELECT set_config($1, $2, TRUE)', ['app.audit_user', actor]);

      const itemResult = await client.query(
        `INSERT INTO logistik_obat
           (nama_item, kategori, satuan, jumlah, stock_threshold, created_by, updated_by)
         VALUES ('Audit Test Item', 'obat', 'tablet', 10, 3, $1, $1)
         RETURNING id_item`,
        [actor]
      );
      itemId = itemResult.rows[0].id_item;

      await client.query(
        `UPDATE logistik_obat
         SET jumlah = 12, stock_threshold = 4, updated_by = $1
         WHERE id_item = $2`,
        [actor, itemId]
      );

      const transactionResult = await client.query(
        `INSERT INTO transaksi_logistik
           (id_item, tanggal, jenis, jumlah, keterangan, created_by, updated_by)
         VALUES ($1, CURRENT_DATE, 'masuk', 2, 'Audit test', $2, $2)
         RETURNING id_transaksi`,
        [itemId, actor]
      );
      transactionId = transactionResult.rows[0].id_transaksi;

      await client.query(
        `UPDATE transaksi_logistik
         SET jumlah = 3, updated_by = $1
         WHERE id_transaksi = $2`,
        [actor, transactionId]
      );

      await client.query('DELETE FROM transaksi_logistik WHERE id_transaksi = $1', [transactionId]);
      await client.query('DELETE FROM logistik_obat WHERE id_item = $1', [itemId]);
      await client.query('COMMIT');

      const itemAudit = await client.query(
        `SELECT aksi, data_lama, data_baru
         FROM logistik_obat_audit
         WHERE dilakukan_oleh = $1
         ORDER BY id_audit`,
        [actor]
      );
      const transactionAudit = await client.query(
        `SELECT aksi, data_lama, data_baru
         FROM transaksi_logistik_audit
         WHERE dilakukan_oleh = $1
         ORDER BY id_audit`,
        [actor]
      );

      assert.deepEqual(itemAudit.rows.map((row) => row.aksi), ['tambah', 'ubah', 'hapus']);
      assert.deepEqual(transactionAudit.rows.map((row) => row.aksi), ['tambah', 'ubah', 'hapus']);
      assert.equal(itemAudit.rows[0].data_lama, null);
      assert.ok(itemAudit.rows[0].data_baru);
      assert.ok(itemAudit.rows[1].data_lama);
      assert.ok(itemAudit.rows[1].data_baru);
      assert.ok(transactionAudit.rows[1].data_lama);
      assert.ok(transactionAudit.rows[1].data_baru);
      assert.ok(transactionAudit.rows[2].data_lama);
      assert.equal(transactionAudit.rows[2].data_baru, null);
    } finally {
      if (client._connected) {
        await client.query('ROLLBACK').catch(() => {});
        await client.query(
          'DELETE FROM logistik_obat_audit WHERE dilakukan_oleh = $1',
          [actor]
        ).catch(() => {});
        await client.query(
          'DELETE FROM transaksi_logistik_audit WHERE dilakukan_oleh = $1',
          [actor]
        ).catch(() => {});
        if (userId) {
          await client.query('DELETE FROM users WHERE id_user = $1', [userId]);
        }
        await client.end();
      }
    }
  }
);

export {};
