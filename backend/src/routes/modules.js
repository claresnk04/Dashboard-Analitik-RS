const express = require('express');
const crypto = require('crypto');
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const {
  getPublicKey,
  sendCriticalPushNotification,
} = require('../services/push-notifications');

const router = express.Router();

const MODULE_PAGE_SIZE_DEFAULT = 20;
const MODULE_PAGE_SIZE_MAX = 100;

function parsePagination(query = {}) {
  const rawPage = query.page === undefined ? 1 : Number(query.page);
  const rawPageSize = query.page_size === undefined
    ? MODULE_PAGE_SIZE_DEFAULT
    : Number(query.page_size);

  if (
    !Number.isInteger(rawPage)
    || rawPage < 1
    || !Number.isInteger(rawPageSize)
    || rawPageSize < 1
    || rawPageSize > MODULE_PAGE_SIZE_MAX
  ) {
    return null;
  }

  return {
    page: rawPage,
    pageSize: rawPageSize,
    offset: (rawPage - 1) * rawPageSize,
  };
}

function paginationError() {
  return `Parameter pagination tidak valid. page_size maksimal ${MODULE_PAGE_SIZE_MAX}.`;
}

function getPaginationMeta(pagination, total) {
  return {
    page: pagination.page,
    page_size: pagination.pageSize,
    total,
    total_pages: Math.ceil(total / pagination.pageSize),
  };
}

function resolvePetugas(req) {
  const raw = typeof req.body?.petugas === 'string' ? req.body.petugas.trim() : '';
  if (raw) return raw.slice(0, 100);
  if (req.user?.nama) return `${req.user.nama}`.slice(0, 100);
  return 'Unknown';
}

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

function getBedCategory({ nama_poli = '', jenis_unit = '', kelas_ruang = '' } = {}) {
  const unitType = String(jenis_unit).trim().toLowerCase();
  const roomText = `${nama_poli} ${jenis_unit} ${kelas_ruang}`;

  if (
    unitType === 'igd'
    || /\bIGD\b/i.test(roomText)
    || /gawat darurat/i.test(roomText)
  ) {
    return 'igd';
  }
  if (
    unitType === 'icu'
    || /\bICU\b/i.test(roomText)
    || /intensive care/i.test(roomText)
  ) {
    return 'icu';
  }
  if (/(?:VVIP|VIP|Kelas\s*[1-3])/i.test(roomText)) {
    return 'rawat_inap';
  }
  return null;
}

async function insertCriticalNotification(connection, { id_poli, kategori, pesan }) {
  const [rows] = await connection.execute(
    `INSERT INTO notifikasi_kritis (id_poli, kategori, pesan, level, status_baca)
     VALUES (?, ?, ?, 'kritis', FALSE)
     RETURNING id_notif`,
    [id_poli || null, kategori, pesan]
  );
  return rows[0]?.id_notif || null;
}

function getBedSnapshot(room = {}) {
  return {
    id_tt: Number(room.id_tt),
    id_poli: Number(room.id_poli),
    nama_poli: room.nama_poli || null,
    jenis_unit: room.jenis_unit || null,
    kelas_ruang: room.kelas_ruang || null,
    total_kapasitas: Number(room.total_kapasitas) || 0,
    terisi: Number(room.terisi) || 0,
    tanggal_update: room.tanggal_update
      ? String(room.tanggal_update).slice(0, 10)
      : null,
  };
}

async function insertBedAudit(connection, {
  idTempatTidur,
  idPoli,
  dataLama,
  dataBaru,
  dilakukanOleh,
}) {
  await connection.execute(
    `INSERT INTO tempat_tidur_audit
       (id_tt, id_poli, aksi, data_lama, data_baru, dilakukan_oleh, dilakukan_pada)
     VALUES (?, ?, 'ubah', ?::jsonb, ?::jsonb, ?, CURRENT_TIMESTAMP)`,
    [
      idTempatTidur,
      idPoli,
      JSON.stringify(dataLama),
      JSON.stringify(dataBaru),
      dilakukanOleh,
    ]
  );
}

async function sendPushSafely(payload) {
  try {
    return await sendCriticalPushNotification(payload);
  } catch (err) {
    console.error('Gagal mengirim notifikasi Web Push:', err.message);
    return { sent: 0, failed: 1, warning: 'Web Push gagal dikirim.' };
  }
}

// Semua endpoint modul wajib autentikasi JWT
router.use(authenticateToken);

// Notifikasi Kritis (shared header badge & modal)
router.get('/notifikasi', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const levelFilter = ['kritis', 'waspada'].includes(req.query.level) ? req.query.level : 'semua';

    const whereClauses = [];
    const params = [];

    if (req.user.role === 'farmasi') {
      whereClauses.push("kategori = 'stok'");
    } else if (req.user.role === 'pelayanan_igd') {
      whereClauses.push("kategori IN ('bor', 'igd')");
    }

    const baseWhere = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const [allRows] = await db.execute(
      `SELECT id_notif, id_poli, kategori, pesan, level, status_baca, created_at
       FROM notifikasi_kritis
       ${baseWhere}
        ORDER BY status_baca ASC,
                 CASE level WHEN 'kritis' THEN 0 WHEN 'waspada' THEN 1 ELSE 2 END,
                 created_at DESC`,
      params
    );

    const counts = allRows.reduce(
      (acc, row) => {
        acc.semua += 1;
        if (row.level === 'kritis') acc.kritis += 1;
        if (row.level === 'waspada') acc.waspada += 1;
        if (!row.status_baca) acc.unread += 1;
        return acc;
      },
      { semua: 0, kritis: 0, waspada: 0, unread: 0 }
    );

    const items = levelFilter === 'semua'
      ? allRows
      : allRows.filter((row) => row.level === levelFilter);

    return res.json({
      unread_count: counts.unread,
      counts: {
        semua: counts.semua,
        kritis: counts.kritis,
        waspada: counts.waspada,
      },
      items,
    });
  } catch (err) {
    console.error('Error memuat notifikasi:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat notifikasi kritis.',
    });
  }
});

router.get('/notifikasi/push-key', authorizeRoles('manajemen'), (_req, res) => {
  const vapidPublicKey = getPublicKey();
  if (!vapidPublicKey) {
    return res.status(503).json({
      message: 'Web Push belum dikonfigurasi oleh administrator.',
    });
  }
  return res.json({ public_key: vapidPublicKey });
});

router.post('/notifikasi/subscription', authorizeRoles('manajemen'), async (req, res) => {
  const endpoint = req.body?.endpoint;
  const p256dh = req.body?.keys?.p256dh;
  const auth = req.body?.keys?.auth;

  if (
    typeof endpoint !== 'string'
    || typeof p256dh !== 'string'
    || typeof auth !== 'string'
    || !p256dh
    || !auth
  ) {
    return res.status(400).json({ message: 'Data subscription Web Push tidak valid.' });
  }

  let endpointUrl;
  try {
    endpointUrl = new URL(endpoint);
  } catch {
    return res.status(400).json({ message: 'Endpoint Web Push tidak valid.' });
  }
  if (endpointUrl.protocol !== 'https:') {
    return res.status(400).json({ message: 'Endpoint Web Push harus menggunakan HTTPS.' });
  }

  try {
    const endpointHash = crypto.createHash('sha256').update(endpoint).digest('hex');
    await db.execute(
      `INSERT INTO push_subscriptions
         (id_user, endpoint, endpoint_hash, p256dh, auth)
       VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (endpoint_hash) DO UPDATE SET
          id_user = EXCLUDED.id_user,
          endpoint = EXCLUDED.endpoint,
          p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          updated_at = CURRENT_TIMESTAMP`,
      [req.user.id_user, endpoint, endpointHash, p256dh, auth]
    );
    return res.status(201).json({ message: 'Perangkat berhasil berlangganan notifikasi.' });
  } catch (err) {
    console.error('Error menyimpan subscription Web Push:', err.message);
    return res.status(500).json({ message: 'Gagal menyimpan subscription Web Push.' });
  }
});

router.delete('/notifikasi/subscription', authorizeRoles('manajemen'), async (req, res) => {
  const endpoint = req.body?.endpoint;
  if (typeof endpoint !== 'string' || !endpoint) {
    return res.status(400).json({ message: 'Endpoint Web Push tidak valid.' });
  }

  try {
    const endpointHash = crypto.createHash('sha256').update(endpoint).digest('hex');
    await db.execute(
      'DELETE FROM push_subscriptions WHERE id_user = ? AND endpoint_hash = ?',
      [req.user.id_user, endpointHash]
    );
    return res.json({ message: 'Subscription Web Push dihapus.' });
  } catch (err) {
    console.error('Error menghapus subscription Web Push:', err.message);
    return res.status(500).json({ message: 'Gagal menghapus subscription Web Push.' });
  }
});

router.patch('/notifikasi/read-all', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    if (req.user.role === 'farmasi') {
      await db.execute(
        "UPDATE notifikasi_kritis SET status_baca = TRUE WHERE status_baca = FALSE AND kategori = 'stok'"
      );
    } else if (req.user.role === 'pelayanan_igd') {
      await db.execute(
        "UPDATE notifikasi_kritis SET status_baca = TRUE WHERE status_baca = FALSE AND kategori IN ('bor', 'igd')"
      );
    } else {
      await db.execute(
        'UPDATE notifikasi_kritis SET status_baca = TRUE WHERE status_baca = FALSE'
      );
    }

    return res.json({
      message: 'Semua notifikasi ditandai sudah dibaca.',
      unread_count: 0,
    });
  } catch (err) {
    console.error('Error menandai notifikasi dibaca:', err.message);
    return res.status(500).json({
      message: 'Gagal menandai notifikasi sudah dibaca.',
    });
  }
});

router.patch('/notifikasi/:id/read', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const idNotif = Number(req.params.id);
    if (!Number.isInteger(idNotif) || idNotif <= 0) {
      return res.status(400).json({ message: 'ID notifikasi tidak valid.' });
    }

    await db.execute(
      'UPDATE notifikasi_kritis SET status_baca = TRUE WHERE id_notif = ?',
      [idNotif]
    );

    return res.json({ message: 'Notifikasi ditandai sudah dibaca.' });
  } catch (err) {
    console.error('Error menandai satu notifikasi:', err.message);
    return res.status(500).json({
      message: 'Gagal memperbarui status notifikasi.',
    });
  }
});

router.get('/pelayanan/units', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (_req, res) => {
  try {
    const [items] = await db.query(
      'SELECT id_poli, nama_poli, jenis_unit FROM unit_poli ORDER BY nama_poli ASC'
    );
    return res.json({ items });
  } catch (err) {
    console.error('Error memuat daftar unit pelayanan:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat daftar unit pelayanan.',
    });
  }
});

// Pelayanan & IGD
router.get('/pelayanan', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    if (!pagination) {
      return res.status(400).json({ message: paginationError() });
    }
    const periode = ['harian', 'bulanan', 'tahunan'].includes(req.query.periode)
      ? req.query.periode
      : 'harian';
    const dateFilter = periode === 'harian'
      ? 'k.tanggal = CURRENT_DATE'
      : periode === 'bulanan'
        ? `k.tanggal >= DATE_TRUNC('month', CURRENT_DATE)::date
           AND k.tanggal < (DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '1 month')::date`
        : `k.tanggal >= DATE_TRUNC('year', CURRENT_DATE)::date
           AND k.tanggal < (DATE_TRUNC('year', CURRENT_DATE) + INTERVAL '1 year')::date`;
    const parsedIdPoli = parseIdPoli(req.query.id_poli);
    if (parsedIdPoli.error) {
      return res.status(400).json({ message: parsedIdPoli.error });
    }
    const whereClauses = [dateFilter];
    const params = [];
    if (parsedIdPoli.ids) {
      whereClauses.push(`k.id_poli IN (${parsedIdPoli.ids.map(() => '?').join(', ')})`);
      params.push(...parsedIdPoli.ids);
    }

    const countParams = [...params];
    const [countRows] = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM kunjungan_harian k
       INNER JOIN unit_poli u ON u.id_poli = k.id_poli
       WHERE ${whereClauses.join(' AND ')}`,
      countParams
    );
    const total = Number(countRows[0]?.total || 0);
    const dataParams = [...params, pagination.pageSize, pagination.offset];

    const [rows] = await db.query(
      `SELECT k.id_kunjungan, u.nama_poli, u.jenis_unit, k.tanggal, k.jumlah_pasien,
               k.id_poli, u.target_pasien_harian, k.rata_rata_tunggu_menit, k.jumlah_staf_jaga,
               k.created_by, k.created_at, k.updated_by, k.updated_at
       FROM kunjungan_harian k
        INNER JOIN unit_poli u ON u.id_poli = k.id_poli
        WHERE ${whereClauses.join(' AND ')}
        ORDER BY k.tanggal DESC, k.id_kunjungan DESC, u.nama_poli ASC
        LIMIT ? OFFSET ?`,
      dataParams
    );

    return res.json({
      canEdit: req.user.role === 'admin_it' || req.user.role === 'pelayanan_igd',
      items: rows,
      ...getPaginationMeta(pagination, total),
    });
  } catch (err) {
    console.error('Error memuat data pelayanan:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat data pelayanan & IGD.',
    });
  }
});

router.get('/pelayanan/export', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const periode = ['harian', 'bulanan', 'tahunan'].includes(req.query.periode)
      ? req.query.periode
      : 'harian';
    const dateFilter = periode === 'harian'
      ? 'k.tanggal = CURRENT_DATE'
      : periode === 'bulanan'
        ? `k.tanggal >= DATE_TRUNC('month', CURRENT_DATE)::date
           AND k.tanggal < (DATE_TRUNC('month', CURRENT_DATE) + INTERVAL '1 month')::date`
        : `k.tanggal >= DATE_TRUNC('year', CURRENT_DATE)::date
           AND k.tanggal < (DATE_TRUNC('year', CURRENT_DATE) + INTERVAL '1 year')::date`;
    const parsedIdPoli = parseIdPoli(req.query.id_poli);
    if (parsedIdPoli.error) {
      return res.status(400).json({ message: parsedIdPoli.error });
    }
    const whereClauses = [dateFilter];
    const params = [];
    if (parsedIdPoli.ids) {
      whereClauses.push(`k.id_poli IN (${parsedIdPoli.ids.map(() => '?').join(', ')})`);
      params.push(...parsedIdPoli.ids);
    }

    const [rows] = await db.query(
      `SELECT k.id_kunjungan, u.nama_poli, u.jenis_unit, k.tanggal, k.jumlah_pasien,
              k.id_poli, u.target_pasien_harian, k.rata_rata_tunggu_menit, k.jumlah_staf_jaga,
              k.created_by, k.created_at, k.updated_by, k.updated_at
       FROM kunjungan_harian k
       INNER JOIN unit_poli u ON u.id_poli = k.id_poli
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY k.tanggal DESC, k.id_kunjungan DESC, u.nama_poli ASC`,
      params
    );

    return res.json({ total: rows.length, items: rows });
  } catch (err) {
    console.error('Error export data pelayanan:', err.message);
    return res.status(500).json({
      message: 'Gagal menyiapkan export data pelayanan.',
    });
  }
});

router.get('/pelayanan/riwayat', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    if (!pagination) {
      return res.status(400).json({ message: paginationError() });
    }
    const periode = ['harian', 'bulanan', 'tahunan'].includes(req.query.periode)
      ? req.query.periode
      : 'harian';
    const parsedIdPoli = parseIdPoli(req.query.id_poli);
    if (parsedIdPoli.error) {
      return res.status(400).json({ message: parsedIdPoli.error });
    }

    const auditDateFilter = periode === 'harian'
      ? 'a.dilakukan_pada::date = CURRENT_DATE'
      : periode === 'bulanan'
        ? `a.dilakukan_pada >= DATE_TRUNC('month', CURRENT_TIMESTAMP)
           AND a.dilakukan_pada < (DATE_TRUNC('month', CURRENT_TIMESTAMP) + INTERVAL '1 month')`
        : `a.dilakukan_pada >= DATE_TRUNC('year', CURRENT_TIMESTAMP)
           AND a.dilakukan_pada < (DATE_TRUNC('year', CURRENT_TIMESTAMP) + INTERVAL '1 year')`;
    const whereClauses = [auditDateFilter];
    const params = [];
    if (parsedIdPoli.ids) {
      whereClauses.push(`a.id_poli IN (${parsedIdPoli.ids.map(() => '?').join(', ')})`);
      params.push(...parsedIdPoli.ids);
    }

    const [countRows] = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM kunjungan_harian_audit a
       WHERE ${whereClauses.join(' AND ')}`,
      params
    );
    const total = Number(countRows[0]?.total || 0);
    const dataParams = [...params, pagination.pageSize, pagination.offset];

    const [rows] = await db.query(
      `SELECT a.id_audit, a.id_kunjungan, a.id_poli, a.aksi,
              a.data_lama, a.data_baru, a.dilakukan_oleh, a.dilakukan_pada,
              COALESCE(a.data_baru->>'nama_poli', u.nama_poli) AS nama_poli,
              COALESCE(a.data_baru->>'jenis_unit', u.jenis_unit) AS jenis_unit
       FROM kunjungan_harian_audit a
       LEFT JOIN unit_poli u ON u.id_poli = a.id_poli
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY a.dilakukan_pada DESC, a.id_audit DESC
       LIMIT ? OFFSET ?`,
      dataParams
    );

    return res.json({
      items: rows,
      ...getPaginationMeta(pagination, total),
    });
  } catch (err) {
    console.error('Error memuat riwayat pelayanan:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat riwayat perubahan pelayanan.',
    });
  }
});

router.get('/pelayanan/riwayat/export', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const periode = ['harian', 'bulanan', 'tahunan'].includes(req.query.periode)
      ? req.query.periode
      : 'harian';
    const parsedIdPoli = parseIdPoli(req.query.id_poli);
    if (parsedIdPoli.error) {
      return res.status(400).json({ message: parsedIdPoli.error });
    }

    const auditDateFilter = periode === 'harian'
      ? 'a.dilakukan_pada::date = CURRENT_DATE'
      : periode === 'bulanan'
        ? `a.dilakukan_pada >= DATE_TRUNC('month', CURRENT_TIMESTAMP)
           AND a.dilakukan_pada < (DATE_TRUNC('month', CURRENT_TIMESTAMP) + INTERVAL '1 month')`
        : `a.dilakukan_pada >= DATE_TRUNC('year', CURRENT_TIMESTAMP)
           AND a.dilakukan_pada < (DATE_TRUNC('year', CURRENT_TIMESTAMP) + INTERVAL '1 year')`;
    const whereClauses = [auditDateFilter];
    const params = [];
    if (parsedIdPoli.ids) {
      whereClauses.push(`a.id_poli IN (${parsedIdPoli.ids.map(() => '?').join(', ')})`);
      params.push(...parsedIdPoli.ids);
    }

    const [rows] = await db.query(
      `SELECT a.id_audit, a.id_kunjungan, a.id_poli, a.aksi,
              a.data_lama, a.data_baru, a.dilakukan_oleh, a.dilakukan_pada,
              COALESCE(a.data_baru->>'nama_poli', u.nama_poli) AS nama_poli,
              COALESCE(a.data_baru->>'jenis_unit', u.jenis_unit) AS jenis_unit
       FROM kunjungan_harian_audit a
       LEFT JOIN unit_poli u ON u.id_poli = a.id_poli
       WHERE ${whereClauses.join(' AND ')}
       ORDER BY a.dilakukan_pada DESC, a.id_audit DESC`,
      params
    );

    return res.json({ total: rows.length, items: rows });
  } catch (err) {
    console.error('Error export riwayat pelayanan:', err.message);
    return res.status(500).json({
      message: 'Gagal menyiapkan export riwayat pelayanan.',
    });
  }
});

// Tempat Tidur (selaras SIRS)
router.get('/tempat-tidur', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    if (!pagination) {
      return res.status(400).json({ message: paginationError() });
    }
    const [countRows] = await db.query(
      'SELECT COUNT(*)::int AS total FROM tempat_tidur t'
    );
    const total = Number(countRows[0]?.total || 0);
    const dataParams = [pagination.pageSize, pagination.offset];
    const [rows] = await db.query(
      `SELECT t.id_tt, t.id_poli, u.nama_poli, u.jenis_unit, t.kelas_ruang,
               t.total_kapasitas, t.terisi,
               t.tanggal_update, t.updated_at, t.updated_by
       FROM tempat_tidur t
       INNER JOIN unit_poli u ON u.id_poli = t.id_poli
       ORDER BY t.kelas_ruang ASC
       LIMIT ? OFFSET ?`,
      dataParams
    );

    const items = rows.map((row) => ({
      ...row,
      kategori_tempat_tidur: getBedCategory(row),
      bor_persen: row.total_kapasitas > 0
        ? Number(((row.terisi / row.total_kapasitas) * 100).toFixed(1))
        : 0,
    }));

    return res.json({
      canEdit: req.user.role === 'admin_it' || req.user.role === 'pelayanan_igd',
      items,
      ...getPaginationMeta(pagination, total),
    });
  } catch (err) {
    console.error('Error memuat data tempat tidur:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat data tempat tidur.',
    });
  }
});

router.get('/tempat-tidur/riwayat', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const pagination = parsePagination(req.query);
    if (!pagination) {
      return res.status(400).json({ message: paginationError() });
    }
    const idTempatTidur = req.query.id_tt ? Number(req.query.id_tt) : null;
    const idPoli = req.query.id_poli ? Number(req.query.id_poli) : null;
    if (
      (idTempatTidur !== null && (!Number.isInteger(idTempatTidur) || idTempatTidur <= 0))
      || (idPoli !== null && (!Number.isInteger(idPoli) || idPoli <= 0))
    ) {
      return res.status(400).json({ message: 'Filter riwayat tempat tidur tidak valid.' });
    }

    const whereClauses = [];
    const params = [];
    if (idTempatTidur !== null) {
      whereClauses.push('a.id_tt = ?');
      params.push(idTempatTidur);
    }
    if (idPoli !== null) {
      whereClauses.push('a.id_poli = ?');
      params.push(idPoli);
    }

    const [countRows] = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM tempat_tidur_audit a
       ${whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : ''}`,
      params
    );
    const total = Number(countRows[0]?.total || 0);
    const dataParams = [...params, pagination.pageSize, pagination.offset];

    const [rows] = await db.query(
      `SELECT a.id_audit, a.id_tt, a.id_poli, a.aksi,
              a.data_lama, a.data_baru, a.dilakukan_oleh, a.dilakukan_pada,
              COALESCE(a.data_baru->>'nama_poli', u.nama_poli) AS nama_poli,
              COALESCE(a.data_baru->>'jenis_unit', u.jenis_unit) AS jenis_unit
       FROM tempat_tidur_audit a
       LEFT JOIN unit_poli u ON u.id_poli = a.id_poli
       ${whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : ''}
       ORDER BY a.dilakukan_pada DESC, a.id_audit DESC
       LIMIT ? OFFSET ?`,
      dataParams
    );

    return res.json({
      items: rows,
      ...getPaginationMeta(pagination, total),
    });
  } catch (err) {
    console.error('Error memuat riwayat tempat tidur:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat riwayat perubahan tempat tidur.',
    });
  }
});

router.get('/tempat-tidur/riwayat/export', authorizeRoles('manajemen', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const idTempatTidur = req.query.id_tt ? Number(req.query.id_tt) : null;
    const idPoli = req.query.id_poli ? Number(req.query.id_poli) : null;
    if (
      (idTempatTidur !== null && (!Number.isInteger(idTempatTidur) || idTempatTidur <= 0))
      || (idPoli !== null && (!Number.isInteger(idPoli) || idPoli <= 0))
    ) {
      return res.status(400).json({ message: 'Filter riwayat tempat tidur tidak valid.' });
    }

    const whereClauses = [];
    const params = [];
    if (idTempatTidur !== null) {
      whereClauses.push('a.id_tt = ?');
      params.push(idTempatTidur);
    }
    if (idPoli !== null) {
      whereClauses.push('a.id_poli = ?');
      params.push(idPoli);
    }

    const [rows] = await db.query(
      `SELECT a.id_audit, a.id_tt, a.id_poli, a.aksi,
              a.data_lama, a.data_baru, a.dilakukan_oleh, a.dilakukan_pada,
              COALESCE(a.data_baru->>'nama_poli', u.nama_poli) AS nama_poli,
              COALESCE(a.data_baru->>'jenis_unit', u.jenis_unit) AS jenis_unit
       FROM tempat_tidur_audit a
       LEFT JOIN unit_poli u ON u.id_poli = a.id_poli
       ${whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : ''}
       ORDER BY a.dilakukan_pada DESC, a.id_audit DESC`,
      params
    );

    return res.json({ total: rows.length, items: rows });
  } catch (err) {
    console.error('Error export riwayat tempat tidur:', err.message);
    return res.status(500).json({
      message: 'Gagal menyiapkan export riwayat tempat tidur.',
    });
  }
});

router.put('/tempat-tidur/:id', authorizeRoles('pelayanan_igd', 'admin_it'), async (req, res) => {
  const idTempatTidur = Number(req.params.id);
  const terisi = Number(req.body?.terisi);
  if (!Number.isInteger(idTempatTidur) || idTempatTidur <= 0) {
    return res.status(400).json({ message: 'ID tempat tidur tidak valid.' });
  }
  if (!Number.isInteger(terisi) || terisi < 0) {
    return res.status(400).json({ message: 'Jumlah terisi harus berupa bilangan bulat >= 0.' });
  }

  let connection;
  let room;
  let notification = null;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT t.id_tt, t.id_poli, u.nama_poli, u.jenis_unit, t.kelas_ruang,
              t.total_kapasitas, t.terisi
       FROM tempat_tidur t
       INNER JOIN unit_poli u ON u.id_poli = t.id_poli
       WHERE t.id_tt = ? FOR UPDATE`,
      [idTempatTidur]
    );
    room = rows[0];
    if (!room) {
      await connection.rollback();
      return res.status(404).json({ message: 'Data tempat tidur tidak ditemukan.' });
    }
    if (terisi > Number(room.total_kapasitas)) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Jumlah terisi tidak boleh melebihi total kapasitas.',
      });
    }

    const petugas = resolvePetugas(req);
    const [updatedRows] = await connection.execute(
      `UPDATE tempat_tidur
       SET terisi = ?, tanggal_update = CURRENT_DATE, updated_by = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id_tt = ?
       RETURNING id_tt, id_poli, kelas_ruang, total_kapasitas, terisi, tanggal_update,
                 updated_at, updated_by`,
      [terisi, petugas, idTempatTidur]
    );
    const updatedRoom = {
      ...updatedRows[0],
      nama_poli: room.nama_poli,
      jenis_unit: room.jenis_unit,
    };
    await insertBedAudit(connection, {
      idTempatTidur,
      idPoli: room.id_poli,
      dataLama: getBedSnapshot(room),
      dataBaru: getBedSnapshot(updatedRoom),
      dilakukanOleh: petugas,
    });
    const previousBor = Number(room.total_kapasitas) > 0
      ? (Number(room.terisi) / Number(room.total_kapasitas)) * 100
      : 0;
    const nextBor = Number(room.total_kapasitas) > 0
      ? (terisi / Number(room.total_kapasitas)) * 100
      : 0;
    if (previousBor <= 85 && nextBor > 85) {
      const message = `BOR ${room.kelas_ruang} ${nextBor.toFixed(1)}% (${terisi}/${room.total_kapasitas})|Melebihi batas aman 85%.`;
      await insertCriticalNotification(connection, {
        id_poli: room.id_poli,
        kategori: 'bor',
        pesan: message,
      });
      notification = {
        title: `BOR ${room.kelas_ruang} kritis`,
        body: message.replace('|', ' '),
        url: '/tempat-tidur',
      };
    }
    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error memperbarui keterisian tempat tidur:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui data tempat tidur.' });
  } finally {
    if (connection) connection.release();
  }

  const push = notification ? await sendPushSafely(notification) : null;
  return res.json({
    message: 'Data tempat tidur berhasil diperbarui.',
    item: {
      id_tt: room.id_tt,
      terisi,
      total_kapasitas: Number(room.total_kapasitas),
      bor_persen: Number(room.total_kapasitas) > 0
        ? Number(((terisi / Number(room.total_kapasitas)) * 100).toFixed(1))
        : 0,
    },
    ...(notification ? { push } : {}),
  });
});

function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getVisitSnapshot(record = {}) {
  return {
    id_kunjungan: Number(record.id_kunjungan),
    id_poli: Number(record.id_poli),
    nama_poli: record.nama_poli || null,
    jenis_unit: record.jenis_unit || null,
    tanggal: record.tanggal ? String(record.tanggal).slice(0, 10) : null,
    jumlah_pasien: Number(record.jumlah_pasien) || 0,
    rata_rata_tunggu_menit: record.rata_rata_tunggu_menit === null
      || record.rata_rata_tunggu_menit === undefined
      ? null
      : Number(record.rata_rata_tunggu_menit),
    jumlah_staf_jaga: Number(record.jumlah_staf_jaga) || 0,
  };
}

async function insertVisitAudit(connection, {
  idKunjungan,
  idPoli,
  aksi,
  dataLama,
  dataBaru,
  dilakukanOleh,
}) {
  await connection.execute(
    `INSERT INTO kunjungan_harian_audit
       (id_kunjungan, id_poli, aksi, data_lama, data_baru, dilakukan_oleh, dilakukan_pada)
     VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, CURRENT_TIMESTAMP)`,
    [
      idKunjungan,
      idPoli,
      aksi,
      dataLama ? JSON.stringify(dataLama) : null,
      dataBaru ? JSON.stringify(dataBaru) : null,
      dilakukanOleh,
    ]
  );
}

function parseVisitInput(body) {
  const idPoli = Number(body?.id_poli);
  const jumlahPasien = Number(body?.jumlah_pasien);
  const jumlahStaf = Number(body?.jumlah_staf_jaga);
  const waitValue = body?.rata_rata_tunggu_menit;
  const waitMinutes = waitValue === '' || waitValue === null || waitValue === undefined
    ? null
    : Number(waitValue);

  if (!Number.isInteger(idPoli) || idPoli <= 0) {
    return { error: 'Pilih poli atau unit yang valid.' };
  }
  if (!isValidDateString(body?.tanggal)) {
    return { error: 'Tanggal harus menggunakan format YYYY-MM-DD yang valid.' };
  }
  if (!Number.isInteger(jumlahPasien) || jumlahPasien < 0) {
    return { error: 'Jumlah pasien harus berupa bilangan bulat >= 0.' };
  }
  if (!Number.isInteger(jumlahStaf) || jumlahStaf < 0) {
    return { error: 'Jumlah staf harus berupa bilangan bulat >= 0.' };
  }
  if (
    waitMinutes !== null
    && (!Number.isFinite(waitMinutes) || waitMinutes < 0 || waitMinutes > 1440)
  ) {
    return { error: 'Waktu tunggu harus berada di antara 0 dan 1440 menit.' };
  }

  return {
    value: {
      id_poli: idPoli,
      tanggal: body.tanggal,
      jumlah_pasien: jumlahPasien,
      jumlah_staf_jaga: jumlahStaf,
      rata_rata_tunggu_menit: waitMinutes,
    },
  };
}

async function saveVisit(req, res, isUpdate) {
  const visitId = isUpdate ? Number(req.params.id) : null;
  if (isUpdate && (!Number.isInteger(visitId) || visitId <= 0)) {
    return res.status(400).json({ message: 'ID kunjungan tidak valid.' });
  }
  const parsed = parseVisitInput(req.body);
  if (parsed.error) return res.status(400).json({ message: parsed.error });

  let connection;
  let notification = null;
  let savedVisit;
  let oldVisit = null;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    let previousWait = null;
    if (isUpdate) {
      const [oldRows] = await connection.execute(
        `SELECT k.id_kunjungan, k.id_poli, k.tanggal, k.jumlah_pasien,
                k.rata_rata_tunggu_menit, k.jumlah_staf_jaga,
                u.nama_poli, u.jenis_unit
         FROM kunjungan_harian k
         INNER JOIN unit_poli u ON u.id_poli = k.id_poli
         WHERE k.id_kunjungan = ? FOR UPDATE`,
        [visitId]
      );
      if (oldRows.length === 0) {
        await connection.rollback();
        return res.status(404).json({ message: 'Data kunjungan tidak ditemukan.' });
      }
      oldVisit = oldRows[0];
      previousWait = oldRows[0].rata_rata_tunggu_menit === null
        ? null
        : Number(oldRows[0].rata_rata_tunggu_menit);
    }

    const [unitRows] = await connection.execute(
      'SELECT id_poli, nama_poli, jenis_unit FROM unit_poli WHERE id_poli = ?',
      [parsed.value.id_poli]
    );
    if (unitRows.length === 0) {
      await connection.rollback();
      return res.status(400).json({ message: 'Poli atau unit tidak ditemukan.' });
    }

    const unit = unitRows[0];
    const waitMinutes = unit.jenis_unit === 'igd'
      ? parsed.value.rata_rata_tunggu_menit
      : null;
    const values = [
      parsed.value.id_poli,
      parsed.value.tanggal,
      parsed.value.jumlah_pasien,
      waitMinutes,
      parsed.value.jumlah_staf_jaga,
    ];

    const petugas = resolvePetugas(req);
    if (isUpdate) {
      const [updatedRows] = await connection.execute(
        `UPDATE kunjungan_harian
         SET id_poli = ?, tanggal = ?, jumlah_pasien = ?,
              rata_rata_tunggu_menit = ?, jumlah_staf_jaga = ?,
             updated_by = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id_kunjungan = ?
         RETURNING id_kunjungan, id_poli, tanggal, jumlah_pasien,
                   rata_rata_tunggu_menit, jumlah_staf_jaga,
                   created_by, created_at, updated_by, updated_at`,
        [...values, petugas, visitId]
      );
      savedVisit = updatedRows[0];
    } else {
      const [rows] = await connection.execute(
        `INSERT INTO kunjungan_harian
           (id_poli, tanggal, jumlah_pasien, rata_rata_tunggu_menit, jumlah_staf_jaga, created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
         RETURNING id_kunjungan, id_poli, tanggal, jumlah_pasien,
                   rata_rata_tunggu_menit, jumlah_staf_jaga,
                   created_by, created_at, updated_by, updated_at`,
        [...values, petugas, petugas]
      );
      savedVisit = rows[0];
    }

    const auditSnapshot = getVisitSnapshot({
      ...savedVisit,
      nama_poli: unit.nama_poli,
      jenis_unit: unit.jenis_unit,
    });
    await insertVisitAudit(connection, {
      idKunjungan: savedVisit.id_kunjungan,
      idPoli: auditSnapshot.id_poli,
      aksi: isUpdate ? 'ubah' : 'tambah',
      dataLama: isUpdate ? getVisitSnapshot(oldVisit) : null,
      dataBaru: auditSnapshot,
      dilakukanOleh: petugas,
    });

    const crossedWaitThreshold =
      waitMinutes !== null
      && waitMinutes > 5
      && (!isUpdate || previousWait === null || previousWait <= 5);
    if (crossedWaitThreshold) {
      const message = `Waktu tunggu ${unit.nama_poli} ${waitMinutes.toFixed(1)} menit|Melebihi batas aman 5 menit.`;
      await insertCriticalNotification(connection, {
        id_poli: unit.id_poli,
        kategori: 'igd',
        pesan: message,
      });
      notification = {
        title: 'Waktu tunggu IGD kritis',
        body: message.replace('|', ' '),
        url: '/pelayanan',
      };
    }

    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error menyimpan kunjungan harian:', err.message);
    return res.status(500).json({ message: 'Gagal menyimpan data kunjungan harian.' });
  } finally {
    if (connection) connection.release();
  }

  const push = notification ? await sendPushSafely(notification) : null;
  return res.status(isUpdate ? 200 : 201).json({
    message: isUpdate ? 'Data kunjungan berhasil diperbarui.' : 'Data kunjungan berhasil ditambahkan.',
    item: savedVisit,
    ...(notification ? { push } : {}),
  });
}

router.post('/pelayanan', authorizeRoles('pelayanan_igd', 'admin_it'), (req, res) => saveVisit(req, res, false));
router.put('/pelayanan/:id', authorizeRoles('pelayanan_igd', 'admin_it'), (req, res) => saveVisit(req, res, true));

// Farmasi: dapat dilihat oleh manajemen dan pelayanan_igd (read-only), farmasi/admin_it (edit)
router.get('/farmasi', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const [items] = await db.query(
      `SELECT id_item, nama_item, kategori, satuan, jumlah, stock_threshold,
              created_at, created_by, updated_at, updated_by
       FROM logistik_obat
       ORDER BY nama_item ASC`
    );

    return res.json({
      canEdit: req.user.role === 'farmasi' || req.user.role === 'admin_it',
      items,
    });
  } catch (err) {
    console.error('Error memuat data farmasi:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat data farmasi.',
    });
  }
});

async function applyStockQuantity(connection, item, quantity, petugas = 'Unknown') {
  const previous = Number(item.jumlah);
  const threshold = Number(item.stock_threshold);
  await connection.execute(
    'UPDATE logistik_obat SET jumlah = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id_item = ?',
    [quantity, petugas, item.id_item]
  );

  const difference = quantity - previous;
  if (difference !== 0) {
    await connection.execute(
      `INSERT INTO transaksi_logistik (id_item, tanggal, jenis, jumlah, created_by, updated_by, created_at, updated_at)
        VALUES (?, CURRENT_DATE, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [item.id_item, difference > 0 ? 'masuk' : 'keluar', Math.abs(difference), petugas, petugas]
    );
  }

  if (previous > threshold && quantity <= threshold) {
    const message = `Stok ${item.nama_item} ${quantity}/${threshold} ${item.satuan}|Di bawah buffer stock.`;
    await insertCriticalNotification(connection, {
      id_poli: null,
      kategori: 'stok',
      pesan: message,
    });
    return {
      title: 'Stok kritis',
      body: message.replace('|', ' '),
      url: '/farmasi',
    };
  }
  return null;
}

// Update stok obat: hanya farmasi dan admin_it
router.put('/farmasi/:id', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const idItem = Number(req.params.id);
  const jumlah = Number(req.body?.jumlah);
  if (!Number.isInteger(idItem) || idItem <= 0) {
    return res.status(400).json({ message: 'ID item tidak valid.' });
  }
  if (!Number.isInteger(jumlah) || jumlah < 0) {
    return res.status(400).json({ message: 'Jumlah stok harus berupa bilangan bulat >= 0.' });
  }

  let connection;
  let item;
  let notification = null;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT id_item, nama_item, satuan, jumlah, stock_threshold FROM logistik_obat WHERE id_item = ? FOR UPDATE',
      [idItem]
    );
    item = rows[0];
    if (!item) {
      await connection.rollback();
      return res.status(404).json({ message: 'Item logistik tidak ditemukan.' });
    }
    notification = await applyStockQuantity(connection, item, jumlah, resolvePetugas(req));
    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error memperbarui stok farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui stok farmasi.' });
  } finally {
    if (connection) connection.release();
  }

  const push = notification ? await sendPushSafely(notification) : null;
  return res.json({
    message: 'Stok berhasil diperbarui.',
    id_item: idItem,
    jumlah,
    ...(notification ? { push } : {}),
  });
});

router.post('/farmasi/:id/stock-in', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const idItem = Number(req.params.id);
  const jumlahMasuk = Number(req.body?.jumlah);
  if (!Number.isInteger(idItem) || idItem <= 0) {
    return res.status(400).json({ message: 'ID item tidak valid.' });
  }
  if (!Number.isInteger(jumlahMasuk) || jumlahMasuk <= 0) {
    return res.status(400).json({ message: 'Jumlah stok masuk harus berupa bilangan bulat > 0.' });
  }

  let connection;
  let item;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      'SELECT id_item, nama_item, satuan, jumlah, stock_threshold FROM logistik_obat WHERE id_item = ? FOR UPDATE',
      [idItem]
    );
    item = rows[0];
    if (!item) {
      await connection.rollback();
      return res.status(404).json({ message: 'Item logistik tidak ditemukan.' });
    }

    const nextQuantity = Number(item.jumlah) + jumlahMasuk;
    if (nextQuantity > 2147483647) {
      await connection.rollback();
      return res.status(400).json({ message: 'Jumlah stok melebihi kapasitas kolom database.' });
    }
    await applyStockQuantity(connection, item, nextQuantity, resolvePetugas(req));
    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error menambah stok farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal menambah stok farmasi.' });
  } finally {
    if (connection) connection.release();
  }

  return res.json({
    message: 'Stok masuk berhasil dicatat.',
    id_item: idItem,
    jumlah: Number(item.jumlah) + jumlahMasuk,
  });
});

router.post('/farmasi/import', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const rows = req.body?.items;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) {
    return res.status(400).json({ message: 'File stok harus memuat antara 1 dan 500 baris data.' });
  }

  const items = rows.map((row) => ({
    id_item: Number(row?.id_item),
    nama_item: String(row?.nama_item || '').trim(),
    kategori: String(row?.kategori || '').trim().toLowerCase(),
    satuan: String(row?.satuan || '').trim(),
    jumlah: Number(row?.jumlah),
    stock_threshold: Number(row?.stock_threshold),
  }));
  if (items.some((item) => !Number.isInteger(item.id_item) || item.id_item <= 0)) {
    return res.status(400).json({ message: 'Setiap baris file harus memiliki Kode Item yang valid.' });
  }
  if (items.some((item) => !item.nama_item || item.nama_item.length > 150)) {
    return res.status(400).json({ message: 'Nama Obat / Alat wajib diisi dan maksimal 150 karakter.' });
  }
  if (items.some((item) => !['obat', 'alkes'].includes(item.kategori))) {
    return res.status(400).json({ message: 'Jenis setiap baris harus berupa obat atau alkes.' });
  }
  if (items.some((item) => !item.satuan || item.satuan.length > 30)) {
    return res.status(400).json({ message: 'Satuan wajib diisi dan maksimal 30 karakter.' });
  }
  if (items.some((item) => (
    !Number.isInteger(item.jumlah)
    || item.jumlah < 0
    || item.jumlah > 2147483647
    || !Number.isInteger(item.stock_threshold)
    || item.stock_threshold < 0
    || item.stock_threshold > 2147483647
  ))) {
    return res.status(400).json({ message: 'Jumlah Stok dan Batas Stok Minimum harus bilangan bulat >= 0.' });
  }
  const uniqueIds = new Set(items.map((item) => item.id_item));
  if (uniqueIds.size !== items.length) {
    return res.status(400).json({ message: 'File stok tidak boleh memuat Kode Item duplikat.' });
  }

  let connection;
  const notifications = [];
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    const ids = [...uniqueIds].sort((a, b) => a - b);
    const [existingItems] = await connection.execute(
      `SELECT id_item, nama_item, satuan, jumlah, stock_threshold
       FROM logistik_obat
       WHERE id_item IN (${ids.map(() => '?').join(', ')})
       ORDER BY id_item
       FOR UPDATE`,
      ids
    );
    if (existingItems.length !== ids.length) {
      await connection.rollback();
      return res.status(404).json({ message: 'Satu atau lebih Kode Item tidak ditemukan di data Farmasi.' });
    }
    const byId = new Map(existingItems.map((item) => [Number(item.id_item), item]));
    for (const importedItem of items) {
      const existingItem = byId.get(importedItem.id_item);
      const petugas = resolvePetugas(req);
      const previousQuantity = Number(existingItem.jumlah);
      await connection.execute(
        `UPDATE logistik_obat
         SET nama_item = ?, kategori = ?, satuan = ?, jumlah = ?,
             stock_threshold = ?, updated_by = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id_item = ?`,
        [
          importedItem.nama_item,
          importedItem.kategori,
          importedItem.satuan,
          importedItem.jumlah,
          importedItem.stock_threshold,
          petugas,
          importedItem.id_item,
        ]
      );

      const difference = importedItem.jumlah - previousQuantity;
      if (difference !== 0) {
        await connection.execute(
          `INSERT INTO transaksi_logistik
             (id_item, tanggal, jenis, jumlah, keterangan, created_by, updated_by, created_at, updated_at)
           VALUES (?, CURRENT_DATE, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
          [
            importedItem.id_item,
            difference > 0 ? 'masuk' : 'keluar',
            Math.abs(difference),
            'Penyesuaian dari file stok',
            petugas,
            petugas,
          ]
        );
      }

      const notification = previousQuantity > importedItem.stock_threshold
        && importedItem.jumlah <= importedItem.stock_threshold
        ? {
          title: 'Stok kritis',
          body: `Stok ${importedItem.nama_item} ${importedItem.jumlah}/${importedItem.stock_threshold} ${importedItem.satuan} di bawah batas minimum.`,
          url: '/farmasi',
        }
        : null;
      if (notification) {
        await insertCriticalNotification(connection, {
          id_poli: null,
          kategori: 'stok',
          pesan: `${notification.body}|`,
        });
        notifications.push(notification);
      }
    }
    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error mengimpor file stok:', err.message);
    return res.status(500).json({ message: 'Gagal menyimpan data dari file stok.' });
  } finally {
    if (connection) connection.release();
  }

  const pushResults = await Promise.all(notifications.map((notification) => sendPushSafely(notification)));
  return res.json({
    message: `${items.length} data stok berhasil diperbarui.`,
    updated: items.length,
    criticalAlerts: notifications.length,
    pushSent: pushResults.reduce((sum, result) => sum + result.sent, 0),
    pushWarnings: pushResults.map((result) => result.warning).filter(Boolean),
  });
});

module.exports = router;
