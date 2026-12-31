const express = require('express');
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

function parseIdPoli(value) {
  if (value === undefined || value === null || value === '' || value === 'semua') {
    return { ids: null };
  }

  const parsedIds = String(value).split(',').map(Number);
  if (parsedIds.some((id) => !Number.isInteger(id) || id <= 0)) {
    return { error: 'Filter id_poli tidak valid.' };
  }
  return { ids: [...new Set(parsedIds)] };
}

function normalizePeriode(raw) {
  if (raw === 'bulanan' || raw === 'bulan_ini') return 'bulanan';
  if (raw === 'tahunan' || raw === '1_tahun') return 'tahunan';
  return 'harian';
}

function buildDateFilter(periode, alias = '') {
  const col = alias ? `${alias}.tanggal` : 'tanggal';
  if (periode === 'bulanan') {
    return `DATE_TRUNC('month', ${col}) = DATE_TRUNC('month', CURRENT_DATE)`;
  }
  if (periode === 'tahunan') {
    return `${col} >= CURRENT_DATE - INTERVAL '1 year'`;
  }
  return `${col} = CURRENT_DATE`;
}

router.use(authenticateToken);

// GET /api/beranda?periode=harian|bulanan|tahunan (atau hari_ini|bulan_ini|1_tahun)&id_poli=...
router.get('/', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it'), async (req, res) => {
  try {
    const periode = normalizePeriode(req.query.periode);
    const parsedIdPoli = parseIdPoli(req.query.id_poli);
    if (parsedIdPoli.error) {
      return res.status(400).json({ message: parsedIdPoli.error });
    }

    const visitDateFilter = buildDateFilter(periode);
    const igdDateFilter = buildDateFilter(periode, 'k');
    const visitParams = parsedIdPoli.ids || [];
    const visitIdFilter = parsedIdPoli.ids
      ? ` AND id_poli IN (${parsedIdPoli.ids.map((_, i) => `$${i + 1}`).join(', ')})`
      : '';

    // 1. KPI Kunjungan (mengikuti filter poli jika dipilih)
    const [[kunjunganRow]] = await db.query(
      `SELECT COALESCE(SUM(jumlah_pasien), 0)::int AS total_pasien
       FROM kunjungan_harian
       WHERE ${visitDateFilter}${visitIdFilter}`,
      visitParams
    );

    // 2. KPI BOR (%) — Seluruh RS
    const [[borRow]] = await db.query(
      `SELECT
         COALESCE(ROUND((SUM(terisi)::numeric / NULLIF(SUM(total_kapasitas), 0)) * 100, 1), 0) AS bor_persen
       FROM tempat_tidur`
    );

    // 3. KPI Waktu Tunggu IGD — Khusus IGD (pakai alias k.tanggal yang aman untuk semua periode)
    const [[igdRow]] = await db.query(
      `SELECT COALESCE(ROUND(AVG(k.rata_rata_tunggu_menit)::numeric, 1), 0) AS avg_tunggu
       FROM kunjungan_harian k
       INNER JOIN unit_poli u ON u.id_poli = k.id_poli
       WHERE (u.jenis_unit = 'igd' OR UPPER(u.nama_poli) = 'IGD')
         AND k.rata_rata_tunggu_menit IS NOT NULL
         AND ${igdDateFilter}`
    );

    // 4. Grafik Pasien (tren harian / bulanan)
    const trendQuery = periode === 'tahunan'
      ? `SELECT TO_CHAR(DATE_TRUNC('month', tanggal), 'YYYY-MM') AS label,
                SUM(jumlah_pasien)::int AS jumlah_pasien
         FROM kunjungan_harian
         WHERE ${visitDateFilter}${visitIdFilter}
         GROUP BY DATE_TRUNC('month', tanggal)
         ORDER BY DATE_TRUNC('month', tanggal) ASC
         LIMIT 12`
      : `SELECT TO_CHAR(tanggal, 'DD/MM') AS label,
                SUM(jumlah_pasien)::int AS jumlah_pasien
         FROM kunjungan_harian
         WHERE ${visitDateFilter}${visitIdFilter}
         GROUP BY tanggal
         ORDER BY tanggal ASC
         ${periode === 'harian' ? 'LIMIT 1' : 'LIMIT 31'}`;

    const [trendRows] = await db.query(trendQuery, visitParams);
    const trend = trendRows.map((r) => ({
      label: r.label,
      jumlah_pasien: Number(r.jumlah_pasien),
    }));

    // 5. Alert Aktif (menyaring id_poli jika difilter)
    const alertIdFilter = parsedIdPoli.ids
      ? `WHERE id_poli IN (${parsedIdPoli.ids.map((_, i) => `$${i + 1}`).join(', ')})`
      : '';
    const [alerts] = await db.query(
      `SELECT id_notif, id_poli, kategori, pesan, level, status_baca, created_at
       FROM notifikasi_kritis
       ${alertIdFilter}
       ORDER BY status_baca ASC,
                CASE level WHEN 'kritis' THEN 0 WHEN 'waspada' THEN 1 ELSE 2 END,
                created_at DESC
       LIMIT 3`,
      visitParams
    );

    const totalPasien = Number(kunjunganRow.total_pasien);
    const borPersen = Number(borRow.bor_persen || 0);
    const waktuTungguIgd = Number(igdRow.avg_tunggu || 0);

    return res.json({
      canEdit: false,
      periode,
      ringkasan: {
        total_pasien: totalPasien,
        bor_persen: borPersen,
        waktu_tunggu_igd: waktuTungguIgd,
      },
      kpi: {
        kunjungan: totalPasien,
        bor: borPersen,
        waktu_tunggu_igd: waktuTungguIgd,
      },
      trend,
      grafik: trend.map((item) => ({ label: item.label, total: item.jumlah_pasien })),
      alerts,
    });
  } catch (err) {
    console.error('Error GET /api/beranda:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat data beranda.',
    });
  }
});

module.exports = router;

export {};
