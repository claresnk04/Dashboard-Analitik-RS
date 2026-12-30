require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const MIGRATIONS_DIRS = [
  path.resolve(process.cwd(), '../docs/database/migrations'),
  path.resolve(process.cwd(), 'migrations'),
];
const LOCK_KEY = 'dashboard-analitik-rs:migrations';
const MIGRATION_FILE_PATTERN = /^(\d{3})_(.+)\.sql$/i;

type MigrationRecord = {
  version: string;
  name: string;
  filePath: string;
  content: string;
  checksum: string;
};

type AppliedMigration = {
  version: string;
  name: string;
  checksum: string;
  applied_at: Date;
  execution_time_ms: number;
};

const SCHEMA_MIGRATIONS_SQL = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(20) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    checksum CHAR(64) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    execution_time_ms INTEGER NOT NULL DEFAULT 0
  )
`;

function getDatabaseConfig() {
  return {
    host: process.env.MIGRATION_DB_HOST || process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.MIGRATION_DB_PORT || process.env.DB_PORT) || 5432,
    user: process.env.MIGRATION_DB_USER || process.env.DB_USER || 'postgres',
    password: process.env.MIGRATION_DB_PASSWORD ?? process.env.DB_PASSWORD ?? '',
    database: process.env.MIGRATION_DB_NAME || process.env.DB_NAME || 'dashboard_analitik_rs',
  };
}

function getMigrationFiles() {
  const migrationDirectories = MIGRATIONS_DIRS.filter((directory) => fs.existsSync(directory));
  if (migrationDirectories.length === 0) {
    throw new Error(`Folder migration tidak ditemukan: ${MIGRATIONS_DIRS.join(', ')}`);
  }

  const files = migrationDirectories.flatMap((directory) => (
    fs.readdirSync(directory, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .map((name) => {
        const match = name.match(MIGRATION_FILE_PATTERN);
        if (!match) return null;
        const filePath = path.join(directory, name);
        const content = fs.readFileSync(filePath, 'utf8');
        return {
          version: match[1],
          name,
          filePath,
          content,
          checksum: crypto.createHash('sha256').update(content).digest('hex'),
        };
      })
      .filter((migration): migration is MigrationRecord => migration !== null)
  ))
    .sort((left, right) => left.version.localeCompare(right.version));

  const duplicateVersions = files
    .map((migration) => migration.version)
    .filter((version, index, versions) => versions.indexOf(version) !== index);
  if (duplicateVersions.length > 0) {
    throw new Error(`Versi migration duplikat: ${[...new Set(duplicateVersions)].join(', ')}`);
  }

  return files;
}

async function acquireLock(client) {
  await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [LOCK_KEY]);
}

async function releaseLock(client) {
  await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [LOCK_KEY]);
}

async function ensureSchemaMigrationsTable(client) {
  await client.query(SCHEMA_MIGRATIONS_SQL);
}

async function getAppliedMigrations(client: import('pg').Client) {
  const result = await client.query<AppliedMigration>(
    `SELECT version, name, checksum, applied_at, execution_time_ms
     FROM schema_migrations
     ORDER BY version`
  );
  return new Map<string, AppliedMigration>(
    result.rows.map((row): [string, AppliedMigration] => [row.version, row])
  );
}

async function runMigrations(client, migrations) {
  await client.query('BEGIN');
  try {
    await ensureSchemaMigrationsTable(client);
    const applied = await getAppliedMigrations(client);

    for (const migration of migrations) {
      const existing = applied.get(migration.version);
      if (existing) {
        if (existing.checksum !== migration.checksum) {
          throw new Error(
            `Checksum migration ${migration.name} berubah. `
              + 'Jangan mengubah migration yang sudah diterapkan; buat migration baru.'
          );
        }
        console.log(`SKIP ${migration.name} (sudah diterapkan).`);
        continue;
      }

      const startedAt = Date.now();
      console.log(`APPLY ${migration.name}...`);
      await client.query(migration.content);
      await client.query(
        `INSERT INTO schema_migrations
           (version, name, checksum, applied_at, execution_time_ms)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP, $4)`,
        [migration.version, migration.name, migration.checksum, Date.now() - startedAt]
      );
      console.log(`DONE  ${migration.name}.`);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function runStatus(client, migrations) {
  const tableResult = await client.query(`SELECT to_regclass('public.schema_migrations') AS table_name`);
  if (!tableResult.rows[0].table_name) {
    console.log('schema_migrations belum ada. Semua migration berstatus PENDING.');
    migrations.forEach((migration) => console.log(`PENDING ${migration.name}`));
    return;
  }

  const applied = await getAppliedMigrations(client);
  migrations.forEach((migration) => {
    const existing = applied.get(migration.version);
    if (!existing) {
      console.log(`PENDING ${migration.name}`);
    } else if (existing.checksum !== migration.checksum) {
      console.log(`CHANGED ${migration.name} (checksum berbeda)`);
    } else {
      console.log(`APPLIED ${migration.name} @ ${existing.applied_at}`);
    }
  });

  for (const [version, existing] of applied) {
    if (!migrations.some((migration) => migration.version === version)) {
      console.log(`UNKNOWN version=${version} name=${existing.name}`);
    }
  }
}

async function assertBaselineDatabase(client) {
  const requiredTables = [
    'users',
    'kunjungan_harian',
    'kunjungan_harian_audit',
    'tempat_tidur',
    'tempat_tidur_audit',
    'logistik_obat_audit',
    'transaksi_logistik_audit',
    'user_sessions',
  ];
  const missingTables = [];
  for (const table of requiredTables) {
    const result = await client.query('SELECT to_regclass($1) AS table_name', [`public.${table}`]);
    if (!result.rows[0].table_name) missingTables.push(table);
  }
  if (missingTables.length > 0) {
    throw new Error(
      `Database belum siap untuk baseline. Tabel yang hilang: ${missingTables.join(', ')}. `
        + 'Gunakan npm run migrate pada database baru.'
    );
  }

  const triggerResult = await client.query(
    `SELECT COUNT(*)::int AS total
     FROM pg_trigger
      WHERE tgname IN (
        'trg_kunjungan_harian_audit',
        'trg_tempat_tidur_audit',
        'trg_logistik_obat_audit',
        'trg_transaksi_logistik_audit'
      )
       AND NOT tgisinternal`
  );
  if (Number(triggerResult.rows[0].total) < 4) {
    throw new Error('Trigger audit belum lengkap. Jalankan migration 006 sebelum membuat baseline.');
  }
}

async function createBaseline(client, migrations) {
  await client.query('BEGIN');
  try {
    await ensureSchemaMigrationsTable(client);
    const applied = await getAppliedMigrations(client);
    if (applied.size > 0) {
      throw new Error('Baseline tidak dijalankan karena schema_migrations sudah berisi data.');
    }

    await assertBaselineDatabase(client);
    for (const migration of migrations) {
      await client.query(
        `INSERT INTO schema_migrations
           (version, name, checksum, applied_at, execution_time_ms)
         VALUES ($1, $2, $3, CURRENT_TIMESTAMP, 0)`,
        [migration.version, migration.name, migration.checksum]
      );
    }
    await client.query('COMMIT');
    console.log(`Baseline berhasil dibuat untuk ${migrations.length} migration.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  const command = process.argv[2] || 'up';
  if (!['up', 'status', 'baseline'].includes(command)) {
    throw new Error('Perintah tidak valid. Gunakan: up, status, atau baseline.');
  }

  const migrations = getMigrationFiles();
  const client = new Client(getDatabaseConfig());
  await client.connect();
  try {
    if (command === 'status') {
      await runStatus(client, migrations);
      return;
    }

    await acquireLock(client);
    try {
      if (command === 'baseline') {
        await createBaseline(client, migrations);
      } else {
        await runMigrations(client, migrations);
      }
    } finally {
      await releaseLock(client);
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Migration gagal: ${error.message}`);
  process.exitCode = 1;
});

export {};
