const express = require('express');
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const {
  getDashboardDischargeStatus,
  getDashboardUnitStatus,
} = require('../services/dashboard-summary');

const router = express.Router();
const DASHBOARD_ROLES = ['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it'];

function parseIdPoli(value) {
  if (value === undefined || value === null || value === '' || value === 'semua') {
    return { ids: null };
  }
  const ids = String(value).split(',').map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
    return { error: 'Filter id_poli tidak valid.' };
  }
  return { ids: [...new Set(ids)] };
}

function buildUnitFilter(ids, column) {
  return ids
    ? ` AND ${column} IN (${ids.map(() => '?').join(', ')})`
    : '';
}

function getPeriodRange(period) {
  if (period === 'weekly') {
    return {
      dateCondition: `tanggal >= DATE_TRUNC('week', CURRENT_DATE)::date
        AND tanggal <= CURRENT_DATE`,
      targetCondition: `target_date >= DATE_TRUNC('week', CURRENT_DATE)::date
        AND target_date <= CURRENT_DATE`,
    };
  }
  if (period === 'monthly') {
    return {
      dateCondition: `tanggal >= DATE_TRUNC('month', CURRENT_DATE)::date
        AND tanggal <= CURRENT_DATE`,
      targetCondition: `target_date >= DATE_TRUNC('month', CURRENT_DATE)::date
        AND target_date <= CURRENT_DATE`,
    };
  }
  return {
    dateCondition: 'tanggal = CURRENT_DATE',
    targetCondition: 'target_date = CURRENT_DATE',
  };
}

function getBedCategoryExpression() {
  return `CASE
    WHEN LOWER(u.jenis_unit) = 'igd'
      OR UPPER(u.nama_poli) LIKE '%IGD%'
      OR UPPER(t.kelas_ruang) LIKE '%IGD%'
      THEN 'IGD'
    WHEN UPPER(u.nama_poli) LIKE '%ICU%'
      OR UPPER(t.kelas_ruang) LIKE '%ICU%'
      THEN 'ICU'
    ELSE 'Rawat Inap'
  END`;
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

router.use(authenticateToken);

router.get(
  '/summary',
  authorizeRoles(...DASHBOARD_ROLES),
  async (req, res) => {
    try {
      const period = String(req.query.period || 'daily');
      if (!['daily', 'weekly', 'monthly'].includes(period)) {
        return res.status(400).json({
          message: 'Parameter period harus daily, weekly, atau monthly.',
        });
      }

      const parsedIdPoli = parseIdPoli(req.query.id_poli);
      if (parsedIdPoli.error) {
        return res.status(400).json({ message: parsedIdPoli.error });
      }
      const ids = parsedIdPoli.ids;
      const range = getPeriodRange(period);
      const visitIdFilter = buildUnitFilter(ids, 'k.id_poli');
      const bedIdFilter = buildUnitFilter(ids, 't.id_poli');
      const dischargeIdFilter = buildUnitFilter(ids, 'id_poli');
      const visitParams = ids || [];
      const dischargeParams = ids || [];
      const bedCategory = getBedCategoryExpression();

      const [
        visitResult,
        trendResult,
        bedResult,
        dischargeResult,
        barrierResult,
        pharmacyResult,
        lowestItemsResult,
        unitVisitResult,
        unitBedResult,
      ] = await Promise.all([
        db.query(
          `SELECT
             COALESCE(SUM(k.jumlah_pasien), 0)::int AS total_kunjungan,
             COALESCE(
               ROUND(
                 SUM(k.rata_rata_tunggu_menit * k.jumlah_pasien)
                   FILTER (
                     WHERE k.rata_rata_tunggu_menit IS NOT NULL
                       AND (u.jenis_unit = 'igd' OR UPPER(u.nama_poli) LIKE '%IGD%')
                   )
                 / NULLIF(SUM(k.jumlah_pasien)
                   FILTER (
                     WHERE k.rata_rata_tunggu_menit IS NOT NULL
                       AND (u.jenis_unit = 'igd' OR UPPER(u.nama_poli) LIKE '%IGD%')
                   ), 0),
                 1
               ),
               0
             ) AS waktu_tunggu_igd
           FROM kunjungan_harian k
           INNER JOIN unit_poli u ON u.id_poli = k.id_poli
           WHERE ${range.dateCondition}${visitIdFilter}`,
          visitParams
        ),
        db.query(
          `SELECT TO_CHAR(k.tanggal, 'DD/MM') AS label,
                  COALESCE(SUM(k.jumlah_pasien), 0)::int AS total_kunjungan
           FROM kunjungan_harian k
           WHERE ${range.dateCondition}${visitIdFilter}
           GROUP BY k.tanggal
           ORDER BY k.tanggal ASC`,
          visitParams
        ),
        db.query(
          `SELECT
             COALESCE(SUM(t.total_kapasitas), 0)::int AS kapasitas,
             COALESCE(SUM(t.terisi), 0)::int AS terisi,
             COALESCE(SUM(t.total_kapasitas - t.terisi), 0)::int AS tersedia,
             ${bedCategory} AS unit
           FROM tempat_tidur t
           INNER JOIN unit_poli u ON u.id_poli = t.id_poli
           WHERE TRUE${bedIdFilter}
           GROUP BY unit`,
          ids || []
        ),
        db.query(
          `SELECT status_farmasi, status_admin_bpjs, actual_discharge_at
           FROM public.discharge_targets
           WHERE ${range.targetCondition}${dischargeIdFilter}`,
          dischargeParams
        ),
        db.query(
          `SELECT COUNT(*)::int AS total
           FROM public.discharge_barriers b
           INNER JOIN public.discharge_targets t ON t.id_target = b.id_target
           WHERE b.status = 'ACTIVE'
             AND ${range.targetCondition.replace(/\btarget_date\b/g, 't.target_date')}
             ${buildUnitFilter(ids, 't.id_poli')}`,
          ids || []
        ),
        db.query(
          `SELECT
             COUNT(*)::int AS total_jenis_item,
             COALESCE(SUM(jumlah), 0)::int AS total_stok,
             COUNT(*) FILTER (WHERE jumlah <= stock_threshold)::int AS stok_kritis,
             COUNT(*) FILTER (
               WHERE jumlah > stock_threshold
                 AND jumlah <= stock_threshold * 1.5
             )::int AS stok_waspada
           FROM logistik_obat`
        ),
        db.query(
          `SELECT nama_item, kategori, satuan, jumlah, stock_threshold,
                  CASE
                    WHEN stock_threshold > 0 THEN jumlah::numeric / stock_threshold
                    WHEN jumlah = 0 THEN 0
                    ELSE NULL
                  END AS threshold_ratio
           FROM logistik_obat
           ORDER BY threshold_ratio ASC NULLS LAST, jumlah ASC, nama_item ASC
           LIMIT 10`
        ),
        db.query(
          `SELECT u.id_poli, u.nama_poli AS unit,
                  COALESCE(SUM(k.jumlah_pasien), 0)::int AS kunjungan,
                  COALESCE(
                    ROUND(
                      SUM(k.rata_rata_tunggu_menit * k.jumlah_pasien)
                        FILTER (WHERE k.rata_rata_tunggu_menit IS NOT NULL)
                      / NULLIF(SUM(k.jumlah_pasien)
                        FILTER (WHERE k.rata_rata_tunggu_menit IS NOT NULL), 0),
                      1
                    ),
                    0
                  ) AS waktu_tunggu
           FROM unit_poli u
           LEFT JOIN kunjungan_harian k
             ON k.id_poli = u.id_poli AND ${range.dateCondition}
           WHERE TRUE${buildUnitFilter(ids, 'u.id_poli')}
           GROUP BY u.id_poli, u.nama_poli
           ORDER BY u.nama_poli ASC`,
          ids || []
        ),
        db.query(
          `SELECT t.id_poli,
                  COALESCE(SUM(t.total_kapasitas), 0)::int AS kapasitas,
                  COALESCE(SUM(t.terisi), 0)::int AS terisi,
                  COALESCE(
                    ROUND(SUM(t.terisi)::numeric * 100 / NULLIF(SUM(t.total_kapasitas), 0), 1),
                    0
                  ) AS bor
           FROM tempat_tidur t
           WHERE TRUE${buildUnitFilter(ids, 't.id_poli')}
           GROUP BY t.id_poli`,
          ids || []
        ),
      ]);

      const visit = visitResult[0][0] || {};
      const bedRows = bedResult[0];
      const bedUsage = ['IGD', 'ICU', 'Rawat Inap'].map((unit) => {
        const row = bedRows.find((item) => item.unit === unit) || {};
        return {
          unit,
          kapasitas: numberValue(row.kapasitas),
          terisi: numberValue(row.terisi),
          tersedia: numberValue(row.tersedia),
        };
      });
      const bedCapacity = bedUsage.reduce((total, item) => total + item.kapasitas, 0);
      const bedOccupied = bedUsage.reduce((total, item) => total + item.terisi, 0);
      const borRs = bedCapacity > 0
        ? Number(((bedOccupied / bedCapacity) * 100).toFixed(1))
        : 0;

      const dischargeSummary = {
        PENDING: 0,
        BLOCKED: 0,
        READY: 0,
        DISCHARGED: 0,
      };
      dischargeResult[0].forEach((row) => {
        dischargeSummary[getDashboardDischargeStatus(row)] += 1;
      });

      const pharmacy = pharmacyResult[0][0] || {};
      const lowestItems = lowestItemsResult[0].map((row) => ({
        nama_item: row.nama_item,
        kategori: row.kategori,
        satuan: row.satuan,
        jumlah: numberValue(row.jumlah),
        stock_threshold: numberValue(row.stock_threshold),
        threshold_ratio: row.threshold_ratio === null
          ? null
          : numberValue(row.threshold_ratio),
      }));
      const visitRows = unitVisitResult[0];
      const bedByUnit = new Map<number, { bor: number }>(
        unitBedResult[0].map((row: { id_poli: number; bor: number }) => [
          Number(row.id_poli),
          { bor: numberValue(row.bor) },
        ] as const)
      );
      const unitSummary = visitRows.map((row) => {
        const unitBed: { bor: number } = bedByUnit.get(Number(row.id_poli)) || { bor: 0 };
        const bor = numberValue(unitBed.bor);
        const wait = numberValue(row.waktu_tunggu);
        return {
          unit: row.unit,
          kunjungan: numberValue(row.kunjungan),
          bor,
          waktu_tunggu: wait,
          status: getDashboardUnitStatus({ bor, waktu_tunggu: wait }),
        };
      });

      const alerts = [];
      if (borRs > 85) {
        alerts.push({
          type: 'bed_occupancy',
          title: 'BOR rumah sakit tinggi',
          detail: `BOR saat ini ${borRs.toFixed(1)}%, melewati batas 85%.`,
          priority: 'critical',
          route: '/tempat-tidur',
        });
      }
      const criticalStock = numberValue(pharmacy.stok_kritis);
      if (criticalStock > 0) {
        alerts.push({
          type: 'pharmacy_stock',
          title: 'Stok farmasi di bawah batas',
          detail: `${criticalStock} jenis item berada pada atau di bawah batas stok minimum.`,
          priority: 'critical',
          route: '/farmasi',
        });
      }
      const activeBarriers = numberValue(barrierResult[0][0]?.total);
      if (activeBarriers > 0) {
        alerts.push({
          type: 'discharge_barrier',
          title: 'Hambatan pasien pulang aktif',
          detail: `${activeBarriers} hambatan masih memerlukan tindak lanjut.`,
          priority: 'warning',
          route: '/discharge-tracker',
        });
      }
      const waitMinutes = numberValue(visit.waktu_tunggu_igd);
      if (waitMinutes > 5) {
        alerts.push({
          type: 'igd_wait',
          title: 'Waktu tunggu IGD tinggi',
          detail: `Rata-rata waktu tunggu IGD ${waitMinutes.toFixed(1)} menit.`,
          priority: 'critical',
          route: '/pelayanan',
        });
      }

      return res.json({
        period,
        kpis: {
          total_kunjungan: numberValue(visit.total_kunjungan),
          bor_rs: borRs,
          tt_tersedia: bedUsage.reduce((total, item) => total + item.tersedia, 0),
          waktu_tunggu_igd: waitMinutes,
          pasien_siap_pulang: dischargeSummary.READY,
          stok_kritis: criticalStock,
        },
        visit_trend: trendResult[0].map((row) => ({
          label: row.label,
          total_kunjungan: numberValue(row.total_kunjungan),
        })),
        bed_usage: bedUsage,
        discharge_summary: dischargeSummary,
        pharmacy_summary: {
          total_jenis_item: numberValue(pharmacy.total_jenis_item),
          total_stok: numberValue(pharmacy.total_stok),
          stok_kritis: criticalStock,
          stok_waspada: numberValue(pharmacy.stok_waspada),
          lowest_items: lowestItems,
        },
        unit_summary: unitSummary,
        alerts,
      });
    } catch (err) {
      console.error('Error GET /api/dashboard/summary:', err.message);
      return res.status(500).json({
        message: 'Gagal memuat ringkasan dashboard.',
      });
    }
  }
);

module.exports = router;

export {};
