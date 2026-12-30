require('dotenv').config();

const bcrypt = require('bcryptjs');
if (process.env.MIGRATION_DB_USER) {
  process.env.DB_HOST = process.env.MIGRATION_DB_HOST || process.env.DB_HOST;
  process.env.DB_PORT = process.env.MIGRATION_DB_PORT || process.env.DB_PORT;
  process.env.DB_USER = process.env.MIGRATION_DB_USER;
  process.env.DB_PASSWORD = process.env.MIGRATION_DB_PASSWORD || process.env.DB_PASSWORD;
  process.env.DB_NAME = process.env.MIGRATION_DB_NAME || process.env.DB_NAME;
}
const db = require('../src/config/db');

function requiredEnv(name) {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} wajib diisi pada file .env.`);
  }

  return value;
}

const DEMO_USERS = [
  {
    nama: 'Direktur Manajemen RS',
    email: 'manajemen@rumahsakit.go.id',
    password: requiredEnv('SEED_MANAJEMEN_PASSWORD'),
    role: 'manajemen',
  },
  {
    nama: 'Kepala Farmasi',
    email: 'farmasi@rumahsakit.go.id',
    password: requiredEnv('SEED_FARMASI_PASSWORD'),
    role: 'farmasi',
  },
  {
    nama: 'Admin Pelayanan & IGD',
    email: 'igd@rumahsakit.go.id',
    password: requiredEnv('SEED_IGD_PASSWORD'),
    role: 'pelayanan_igd',
  },
  {
    nama: 'Dokter RS',
    email: 'dokter@rumahsakit.go.id',
    password: requiredEnv('SEED_DOKTER_PASSWORD'),
    role: 'dokter',
  },
  {
    nama: 'Admin IT RS',
    email: 'admin@rumahsakit.go.id',
    password: requiredEnv('SEED_ADMIN_PASSWORD'),
    role: 'admin_it',
  },
  {
    nama: 'Kasir RS',
    email: 'kasir@rumahsakit.go.id',
    password: requiredEnv('SEED_KASIR_PASSWORD'),
    role: 'kasir',
  },
];

async function seedUsers() {
  try {
    for (const user of DEMO_USERS) {
      const passwordHash = await bcrypt.hash(user.password, 10);
      await db.execute(
         `INSERT INTO users (nama, email, password_hash, role)
          VALUES (?, ?, ?, ?)
          ON CONFLICT (email) DO UPDATE SET
            nama = EXCLUDED.nama,
            password_hash = EXCLUDED.password_hash,
            role = EXCLUDED.role`,
        [user.nama, user.email.trim().toLowerCase(), passwordHash, user.role]
      );
      console.log(`Seeded user: ${user.email} (${user.role})`);
    }
    console.log('Selesai seeding akun demo.');
  } catch (err) {
    console.error('Gagal melakukan seeding user:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

seedUsers();

export {};
