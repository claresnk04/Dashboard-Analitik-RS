const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, '..', 'docs', 'database', 'migrations');
const RUNNER_PATH = path.join(ROOT, 'scripts', 'migrate.ts');

function getMigrationNames() {
  return fs.readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d{3}_.+\.sql$/i.test(name))
    .sort();
}

test('migration PostgreSQL memiliki versi unik dan urutan jelas', () => {
  const names = getMigrationNames();
  const versions = names.map((name) => name.slice(0, 3));
  assert.equal(new Set(versions).size, versions.length);
  assert.deepEqual(versions, [...versions].sort());
  assert.ok(names.length >= 8);
});

test('migration executable tidak memakai sintaks MySQL legacy', () => {
  for (const name of getMigrationNames()) {
    const content = fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
    assert.doesNotMatch(content, /\bAUTO_INCREMENT\b/i, `${name} masih memakai AUTO_INCREMENT.`);
    assert.doesNotMatch(content, /\bUNSIGNED\b/i, `${name} masih memakai UNSIGNED.`);
    assert.doesNotMatch(content, /\bON UPDATE CURRENT_TIMESTAMP\b/i, `${name} masih memakai ON UPDATE.`);
  }
});

test('migration runner memiliki checksum, transaction, dan advisory lock', () => {
  const runner = fs.readFileSync(RUNNER_PATH, 'utf8');
  assert.match(runner, /schema_migrations/);
  assert.match(runner, /checksum/);
  assert.match(runner, /pg_advisory_lock/);
  assert.match(runner, /BEGIN/);
  assert.match(runner, /COMMIT/);
  assert.match(runner, /ROLLBACK/);
  assert.match(runner, /duplicateVersions/);
});

test('migration Farmasi memiliki tabel audit dan trigger perubahan', () => {
  const migrationPath = path.join(MIGRATIONS_DIR, '007_add_farmasi_audit.sql');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS logistik_obat_audit/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS transaksi_logistik_audit/);
  assert.match(migration, /trg_logistik_obat_audit/);
  assert.match(migration, /trg_transaksi_logistik_audit/);
  assert.match(migration, /AFTER INSERT OR UPDATE OR DELETE/);
});

test('migration 015 menambahkan status dan waktu selesai pada barrier discharge', () => {
  const migrationPath = path.join(MIGRATIONS_DIR, '015_add_discharge_barrier_status.sql');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS status VARCHAR\(20\) NOT NULL DEFAULT 'ACTIVE'/);
  assert.match(migration, /CHECK \(status IN \('ACTIVE', 'RESOLVED'\)\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL/);
});

export {};
