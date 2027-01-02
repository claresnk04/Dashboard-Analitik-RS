const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const MIGRATIONS_DIRS = [
  path.join(ROOT, '..', 'docs', 'database', 'migrations'),
  path.join(ROOT, 'migrations'),
];
const MIGRATIONS_DIR = MIGRATIONS_DIRS[0];
const RUNNER_PATH = path.join(ROOT, 'scripts', 'migrate.ts');

function getMigrationNames() {
  return MIGRATIONS_DIRS.flatMap((directory) => (
    fs.readdirSync(directory)
      .filter((name) => /^\d{3}_.+\.sql$/i.test(name))
  )).sort();
}

function getMigrationPath(name) {
  const directory = MIGRATIONS_DIRS.find((candidate) => fs.existsSync(path.join(candidate, name)));
  return path.join(directory, name);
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
    const content = fs.readFileSync(getMigrationPath(name), 'utf8');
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

test('migration 017 menambahkan role dokter dan mempertahankan pelayanan_igd', () => {
  const migration = fs.readFileSync(
    path.join(ROOT, '..', 'docs', 'database', 'migrations', '017_add_dokter_role.sql'),
    'utf8'
  );
  assert.match(migration, /'dokter'/);
  assert.match(migration, /'pelayanan_igd'/);
  assert.match(migration, /users_role_check/);
});

test('migration 018 menghubungkan target discharge ke tempat tidur dan memberi hak update', () => {
  const migration = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '018_link_discharge_targets_to_beds.sql'),
    'utf8'
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS id_tt INTEGER NULL/);
  assert.match(migration, /REFERENCES public\.tempat_tidur\(id_tt\)/);
  assert.match(migration, /GRANT SELECT, UPDATE ON TABLE public\.tempat_tidur TO dashboard_app/);
});

test('migration 019 menambahkan sumber input per timestamp dengan nilai yang dibatasi', () => {
  const migration = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '019_add_discharge_input_sources.sql'),
    'utf8'
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS doctor_visit_source VARCHAR\(10\) NULL/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS discharge_order_source VARCHAR\(10\) NULL/);
  assert.match(migration, /CHECK \(doctor_visit_source IN \('MANUAL', 'FOTO', 'DOKUMEN'\)\)/);
  assert.match(migration, /CHECK \(discharge_order_source IN \('MANUAL', 'FOTO', 'DOKUMEN'\)\)/);
});

test('migration 015 menambahkan status dan waktu selesai pada barrier discharge', () => {
  const migrationPath = path.join(MIGRATIONS_DIR, '015_add_discharge_barrier_status.sql');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS status VARCHAR\(20\) NOT NULL DEFAULT 'ACTIVE'/);
  assert.match(migration, /CHECK \(status IN \('ACTIVE', 'RESOLVED'\)\)/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL/);
});

test('migration 021 menambahkan catatan penyelesaian, aktor penyelesai, dan audit barrier discharge', () => {
  const migrationPath = path.join(MIGRATIONS_DIR, '021_add_discharge_barrier_resolution_note.sql');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS resolution_note TEXT NULL/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS resolved_by BIGINT NULL/);
  assert.match(migration, /discharge_barriers_resolution_note_length_check/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.discharge_barriers_audit/);
  assert.match(migration, /trg_discharge_barriers_audit/);
  assert.match(migration, /SECURITY DEFINER/);
});

export {};
