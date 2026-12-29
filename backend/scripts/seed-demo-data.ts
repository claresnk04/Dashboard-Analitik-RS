require('dotenv').config();

if (process.env.MIGRATION_DB_USER) {
  process.env.DB_HOST = process.env.MIGRATION_DB_HOST || process.env.DB_HOST;
  process.env.DB_PORT = process.env.MIGRATION_DB_PORT || process.env.DB_PORT;
  process.env.DB_USER = process.env.MIGRATION_DB_USER;
  process.env.DB_PASSWORD = process.env.MIGRATION_DB_PASSWORD || process.env.DB_PASSWORD;
  process.env.DB_NAME = process.env.MIGRATION_DB_NAME || process.env.DB_NAME;
}
const db = require('../src/config/db');

async function seedDemoData() {
  try {
    // 1. Unit / Poli
    const [existingPoli] = await db.query('SELECT COUNT(*) AS cnt FROM unit_poli');
    if (Number(existingPoli[0].cnt) === 0) {
      await db.query(
        `INSERT INTO unit_poli (nama_poli, jenis_unit, target_pasien_harian) VALUES
         ('IGD', 'igd', 60),
         ('Poli Penyakit Dalam', 'rawat_jalan', 80),
         ('ICU', 'rawat_inap', 20),
         ('Rawat Inap Kelas 1', 'rawat_inap', 40)`
      );
      console.log('Seeded unit_poli');
    }

    const [polis] = await db.query('SELECT id_poli, nama_poli FROM unit_poli');
    const poliMap = Object.fromEntries(polis.map((p) => [p.nama_poli, p.id_poli]));

    // 2. Kunjungan harian (total ~1,284, waktu tunggu IGD ~4.6 mnt)
    const [existingKunjungan] = await db.query('SELECT COUNT(*) AS cnt FROM kunjungan_harian');
    if (Number(existingKunjungan[0].cnt) === 0 && poliMap['IGD'] && poliMap['Poli Penyakit Dalam']) {
      await db.query(
         `INSERT INTO kunjungan_harian (id_poli, tanggal, jumlah_pasien, rata_rata_tunggu_menit, jumlah_staf_jaga) VALUES
          (?, CURRENT_DATE - INTERVAL '4 days', 180, 4.4, 8),
          (?, CURRENT_DATE - INTERVAL '3 days', 240, 4.8, 8),
          (?, CURRENT_DATE - INTERVAL '2 days', 210, 4.5, 8),
          (?, CURRENT_DATE - INTERVAL '1 day', 300, 4.7, 9),
          (?, CURRENT_DATE, 258, 4.6, 9),
          (?, CURRENT_DATE, 96, NULL, 4)`,
        [
          poliMap['IGD'],
          poliMap['IGD'],
          poliMap['IGD'],
          poliMap['IGD'],
          poliMap['IGD'],
          poliMap['Poli Penyakit Dalam'],
        ]
      );
      console.log('Seeded kunjungan_harian');
    }

    // 3. Tempat tidur (ICU 19/20 = 95.0%, Kelas 1 84/105 = 80.0% -> total 103/125 = 82.4%)
    const [existingTT] = await db.query('SELECT COUNT(*) AS cnt FROM tempat_tidur');
    if (Number(existingTT[0].cnt) === 0 && poliMap['ICU'] && poliMap['Rawat Inap Kelas 1']) {
      await db.query(
         `INSERT INTO tempat_tidur (id_poli, kelas_ruang, total_kapasitas, terisi, tanggal_update) VALUES
          (?, 'ICU', 20, 19, CURRENT_DATE),
          (?, 'Kelas 1', 105, 84, CURRENT_DATE)`,
        [poliMap['ICU'], poliMap['Rawat Inap Kelas 1']]
      );
      console.log('Seeded tempat_tidur (BOR gabungan 82.4%)');
    }

    // 4. Logistik Obat
    const [existingObat] = await db.query('SELECT COUNT(*) AS cnt FROM logistik_obat');
    if (Number(existingObat[0].cnt) === 0) {
      await db.query(
        `INSERT INTO logistik_obat (nama_item, kategori, satuan, jumlah, stock_threshold) VALUES
         ('Amoxicillin 500mg', 'obat', 'strip', 120, 150),
         ('Paracetamol 500mg', 'obat', 'box', 85, 40),
         ('Infus RL 500ml', 'alkes', 'botol', 210, 100)`
      );
      console.log('Seeded logistik_obat');
    }

    // 5. Notifikasi Kritis (2 kritis + 1 waspada)
    const [existingNotif] = await db.query('SELECT COUNT(*) AS cnt FROM notifikasi_kritis');
    if (Number(existingNotif[0].cnt) === 0) {
      await db.query(
        `INSERT INTO notifikasi_kritis
           (kategori, id_poli, pesan, level, status_baca, created_at) VALUES
          ('bor', ?, 'BOR ICU mencapai 95.0% (19/20)|Melebihi batas aman 85%.', 'kritis', FALSE, NOW() - INTERVAL '2 minutes'),
          ('stok', NULL, 'Stok Amoxicillin 120/150 strip|Di bawah stock threshold.', 'kritis', FALSE, NOW() - INTERVAL '8 minutes'),
          ('igd', ?, 'Rasio Poli Dalam 24.0 pasien/staf|96 pasien ditangani 4 staf.', 'waspada', FALSE, NOW() - INTERVAL '15 minutes')`,
        [poliMap['ICU'] || null, poliMap['Poli Penyakit Dalam'] || null]
      );
      console.log('Seeded notifikasi_kritis');
    }

    console.log('Selesai seeding data demo operasional.');
  } catch (err) {
    console.error('Gagal melakukan seeding data demo:', err.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

seedDemoData();

export {};
