const express = require('express');
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { sendCriticalPushNotification } = require('../services/push-notifications');

const router = express.Router();
const TRANSACTION_PAGE_SIZE_DEFAULT = 20;
const TRANSACTION_PAGE_SIZE_MAX = 100;
const TRANSACTION_SELECT = `
       SELECT t.id_transaksi, t.id_item, l.nama_item, l.satuan,
              t.tanggal, t.jenis, t.jumlah, t.keterangan,
              t.created_at, t.created_by, t.updated_at, t.updated_by
       FROM transaksi_logistik t
       INNER JOIN logistik_obat l ON l.id_item = t.id_item`;

function parseTransactionPagination(query = {}) {
  const rawPage = query.page === undefined ? 1 : Number(query.page);
  const rawPageSize = query.page_size === undefined
    ? TRANSACTION_PAGE_SIZE_DEFAULT
    : Number(query.page_size);

  if (
    !Number.isInteger(rawPage)
    || rawPage < 1
    || !Number.isInteger(rawPageSize)
    || rawPageSize < 1
    || rawPageSize > TRANSACTION_PAGE_SIZE_MAX
  ) {
    return null;
  }

  return {
    page: rawPage,
    pageSize: rawPageSize,
    offset: (rawPage - 1) * rawPageSize,
  };
}

function getTransactionFilter(query = {}) {
  const whereClauses = ["t.jenis = 'masuk'"];
  const params = [];

  if (query.id_item !== undefined && query.id_item !== '') {
    const idItem = Number(query.id_item);
    if (!Number.isInteger(idItem) || idItem <= 0) {
      return { error: 'Filter id_item tidak valid.' };
    }
    params.push(idItem);
    whereClauses.push(`t.id_item = $${params.length}`);
  }

  return {
    whereSql: `WHERE ${whereClauses.join(' AND ')}`,
    params,
  };
}

function resolvePetugas(req) {
  const raw = typeof req.body?.petugas === 'string' ? req.body.petugas.trim() : '';
  if (raw) return raw.slice(0, 100);
  if (req.user?.nama) return `${req.user.nama}`.slice(0, 100);
  return 'Unknown';
}

async function sendPushSafely(payload) {
  try {
    return await sendCriticalPushNotification(payload);
  } catch (err) {
    console.error('Gagal mengirim notifikasi Web Push:', err.message);
    return { sent: 0, failed: 1, warning: 'Web Push gagal dikirim.' };
  }
}

async function setAuditActor(connection, actor) {
  await connection.execute(
    `SELECT set_config('app.audit_user', ?, TRUE)`,
    [actor || 'database']
  );
}

router.use(authenticateToken);

// Riwayat transaksi pembelian / masuk untuk fitur update buy
router.get('/transaksi', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const pagination = parseTransactionPagination(req.query);
    if (!pagination) {
      return res.status(400).json({
        message: `Parameter pagination tidak valid. page_size maksimal ${TRANSACTION_PAGE_SIZE_MAX}.`,
      });
    }

    const filter = getTransactionFilter(req.query);
    if (filter.error) {
      return res.status(400).json({ message: filter.error });
    }

    const [countRows] = await db.query(
      `SELECT COUNT(*)::int AS total
       FROM transaksi_logistik t
       ${filter.whereSql}`,
      filter.params
    );
    const total = Number(countRows[0]?.total || 0);
    const dataParams = [
      ...filter.params,
      pagination.pageSize,
      pagination.offset,
    ];

    const [rows] = await db.query(
      `${TRANSACTION_SELECT}
       ${filter.whereSql}
       ORDER BY t.created_at DESC, t.id_transaksi DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    return res.json({
      items: rows,
      page: pagination.page,
      page_size: pagination.pageSize,
      total,
      total_pages: Math.ceil(total / pagination.pageSize),
    });
  } catch (err) {
    console.error('Error memuat transaksi logistik:', err.message);
    return res.status(500).json({ message: 'Gagal memuat riwayat transaksi pembelian.' });
  }
});

// Export selalu mengambil seluruh riwayat sesuai filter, tanpa LIMIT halaman.
router.get('/transaksi/export', authorizeRoles('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'), async (req, res) => {
  try {
    const filter = getTransactionFilter(req.query);
    if (filter.error) {
      return res.status(400).json({ message: filter.error });
    }

    const [rows] = await db.query(
      `${TRANSACTION_SELECT}
       ${filter.whereSql}
       ORDER BY t.created_at DESC, t.id_transaksi DESC`,
      filter.params
    );

    return res.json({
      items: rows,
      total: rows.length,
    });
  } catch (err) {
    console.error('Error export transaksi logistik:', err.message);
    return res.status(500).json({ message: 'Gagal menyiapkan export riwayat transaksi.' });
  }
});

// 1. CREATE ADD (Tambah master / stok obat baru)
router.post('/add', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const namaItem = String(req.body?.nama_item ?? req.body?.nama_obat ?? '').trim();
  const kategori = String(req.body?.kategori || '').trim().toLowerCase();
  const satuan = String(req.body?.satuan || '').trim();
  const jumlah = Number(req.body?.jumlah ?? 0);
  const stockThreshold = Number(req.body?.stock_threshold ?? 0);
  const petugas = resolvePetugas(req);

  if (!namaItem || namaItem.length > 150) {
    return res.status(400).json({ message: 'Nama item wajib diisi (maksimal 150 karakter).' });
  }
  if (!['obat', 'alkes'].includes(kategori)) {
    return res.status(400).json({ message: 'Kategori harus berupa obat atau alkes.' });
  }
  if (!satuan || satuan.length > 30) {
    return res.status(400).json({ message: 'Satuan wajib diisi (maksimal 30 karakter).' });
  }
  if (!Number.isInteger(jumlah) || jumlah < 0) {
    return res.status(400).json({ message: 'Jumlah stok awal harus bilangan bulat >= 0.' });
  }
  if (!Number.isInteger(stockThreshold) || stockThreshold < 0) {
    return res.status(400).json({ message: 'Batas stok minimum harus bilangan bulat >= 0.' });
  }

  let connection;
  let created;
  let notification = null;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    await setAuditActor(connection, petugas);

    const [rows] = await connection.execute(
      `INSERT INTO logistik_obat
         (nama_item, kategori, satuan, jumlah, stock_threshold, created_by, updated_by, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id_item, nama_item, kategori, satuan, jumlah, stock_threshold,
                 created_at, created_by, updated_at, updated_by`,
      [namaItem, kategori, satuan, jumlah, stockThreshold, petugas]
    );
    created = rows[0];

    if (jumlah > 0) {
      await connection.execute(
        `INSERT INTO transaksi_logistik
           (id_item, tanggal, jenis, jumlah, keterangan, created_by, updated_by, created_at, updated_at)
         VALUES ($1, CURRENT_DATE, 'masuk', $2, $3, $4, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [created.id_item, jumlah, 'Stok awal item baru', petugas]
      );
    }

    if (jumlah <= stockThreshold && stockThreshold > 0) {
      const message = `Stok ${namaItem} ${jumlah}/${stockThreshold} ${satuan}|Di bawah batas stok minimum.`;
      await connection.execute(
        `INSERT INTO notifikasi_kritis (id_poli, kategori, pesan, level, status_baca)
         VALUES (NULL, 'stok', $1, 'kritis', FALSE)`,
        [message]
      );
      notification = {
        title: 'Stok kritis',
        body: message.replace('|', ' '),
        url: '/farmasi',
      };
    }

    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error CREATE ADD farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal menambahkan item obat/alkes.' });
  } finally {
    if (connection) connection.release();
  }

  const push = notification ? await sendPushSafely(notification) : null;
  return res.status(201).json({
    message: 'Data berhasil ditambahkan.',
    data: created,
    ...(notification ? { push } : {}),
  });
});

// 2. UPDATE ADD (Ubah / opname stok langsung atau tombol - / +)
router.put('/add/:id', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const idItem = Number(req.params.id);
  const jumlah = Number(req.body?.jumlah);
  const rawThreshold = req.body?.stock_threshold;
  const hasThresholdUpdate = rawThreshold !== undefined && rawThreshold !== null && rawThreshold !== '';
  const stockThreshold = hasThresholdUpdate ? Number(rawThreshold) : null;
  const petugas = resolvePetugas(req);

  if (!Number.isInteger(idItem) || idItem <= 0) {
    return res.status(400).json({ message: 'ID item tidak valid.' });
  }
  if (!Number.isInteger(jumlah) || jumlah < 0) {
    return res.status(400).json({ message: 'Jumlah stok harus berupa bilangan bulat >= 0.' });
  }
  if (hasThresholdUpdate && (!Number.isInteger(stockThreshold) || stockThreshold < 0)) {
    return res.status(400).json({ message: 'Batas stok minimum harus berupa bilangan bulat >= 0.' });
  }

  let connection;
  let updated;
  let notification = null;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    await setAuditActor(connection, petugas);

    const [oldRows] = await connection.execute(
      `SELECT id_item, nama_item, satuan, jumlah, stock_threshold
       FROM logistik_obat
       WHERE id_item = $1
       FOR UPDATE`,
      [idItem]
    );
    const oldItem = oldRows[0];
    if (!oldItem) {
      await connection.rollback();
      return res.status(404).json({ message: 'Item logistik tidak ditemukan.' });
    }

    const [rows] = await connection.execute(
      `UPDATE logistik_obat
       SET jumlah = $1,
           stock_threshold = COALESCE($2, stock_threshold),
           updated_by = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id_item = $4
       RETURNING id_item, nama_item, kategori, satuan, jumlah, stock_threshold,
                 created_at, created_by, updated_at, updated_by`,
      [jumlah, stockThreshold, petugas, idItem]
    );
    updated = rows[0];

    const previousQty = Number(oldItem.jumlah);
    const nextThreshold = Number(updated.stock_threshold);
    const diff = jumlah - previousQty;

    if (diff !== 0) {
      await connection.execute(
        `INSERT INTO transaksi_logistik
           (id_item, tanggal, jenis, jumlah, keterangan, created_by, updated_by, created_at, updated_at)
         VALUES ($1, CURRENT_DATE, $2, $3, $4, $5, $5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          idItem,
          diff > 0 ? 'masuk' : 'keluar',
          Math.abs(diff),
          'Penyesuaian / Opname stok',
          petugas,
        ]
      );
    }

    if (previousQty > nextThreshold && jumlah <= nextThreshold) {
      const message = `Stok ${updated.nama_item} ${jumlah}/${nextThreshold} ${updated.satuan}|Di bawah batas stok minimum.`;
      await connection.execute(
        `INSERT INTO notifikasi_kritis (id_poli, kategori, pesan, level, status_baca)
         VALUES (NULL, 'stok', $1, 'kritis', FALSE)`,
        [message]
      );
      notification = {
        title: 'Stok kritis',
        body: message.replace('|', ' '),
        url: '/farmasi',
      };
    }

    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error UPDATE ADD farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui stok.' });
  } finally {
    if (connection) connection.release();
  }

  const push = notification ? await sendPushSafely(notification) : null;
  return res.json({
    message: 'Stok berhasil diperbarui.',
    data: updated,
    ...(notification ? { push } : {}),
  });
});

// 3. CREATE BUY (Catat transaksi pembelian / restok baru)
router.post('/buy', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const idItem = Number(req.body?.id_item ?? req.body?.id_obat);
  const jumlahBeli = Number(req.body?.jumlah_beli ?? req.body?.jumlah);
  const keterangan = String(req.body?.keterangan || 'Pembelian / Restok').trim().slice(0, 250);
  const petugas = resolvePetugas(req);

  if (!Number.isInteger(idItem) || idItem <= 0) {
    return res.status(400).json({ message: 'Pilih item obat/alkes yang valid.' });
  }
  if (!Number.isInteger(jumlahBeli) || jumlahBeli <= 0) {
    return res.status(400).json({ message: 'Jumlah pembelian harus bilangan bulat > 0.' });
  }

  let connection;
  let trx;
  let itemUpdated;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    await setAuditActor(connection, petugas);

    const [itemRows] = await connection.execute(
      `SELECT id_item, jumlah FROM logistik_obat WHERE id_item = $1 FOR UPDATE`,
      [idItem]
    );
    if (itemRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Item logistik tidak ditemukan.' });
    }

    if (Number(itemRows[0].jumlah) + jumlahBeli > 2147483647) {
      await connection.rollback();
      return res.status(400).json({ message: 'Jumlah stok melebihi kapasitas kolom database.' });
    }

    // Simpan riwayat pembelian (jenis 'masuk' sesuai CHECK constraint schema.sql)
    const [trxRows] = await connection.execute(
      `INSERT INTO transaksi_logistik
         (id_item, tanggal, jenis, jumlah, keterangan, created_by, updated_by, created_at, updated_at)
       VALUES ($1, CURRENT_DATE, 'masuk', $2, $3, $4, $4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       RETURNING id_transaksi, id_item, tanggal, jenis, jumlah, keterangan,
                 created_at, created_by, updated_at, updated_by`,
      [idItem, jumlahBeli, keterangan || 'Pembelian / Restok', petugas]
    );
    trx = trxRows[0];

    // Tambah stok utama
    const [updatedRows] = await connection.execute(
      `UPDATE logistik_obat
       SET jumlah = jumlah + $1,
           updated_by = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id_item = $3
       RETURNING id_item, nama_item, kategori, satuan, jumlah, stock_threshold,
                 created_at, created_by, updated_at, updated_by`,
      [jumlahBeli, petugas, idItem]
    );
    itemUpdated = updatedRows[0];

    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error CREATE BUY farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal mencatat transaksi pembelian.' });
  } finally {
    if (connection) connection.release();
  }

  return res.status(201).json({
    message: 'Transaksi pembelian dicatat.',
    data: trx,
    item: itemUpdated,
  });
});

// 4. UPDATE BUY (Koreksi jumlah pada transaksi pembelian)
router.put('/buy/:id_transaksi', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  const idTransaksi = Number(req.params.id_transaksi);
  const jumlahBaru = Number(req.body?.jumlah_baru ?? req.body?.jumlah);
  const hasKeterangan = req.body?.keterangan !== undefined;
  const keterangan = hasKeterangan ? String(req.body.keterangan || '').trim().slice(0, 250) : null;
  const petugas = resolvePetugas(req);

  if (!Number.isInteger(idTransaksi) || idTransaksi <= 0) {
    return res.status(400).json({ message: 'ID transaksi tidak valid.' });
  }
  if (!Number.isInteger(jumlahBaru) || jumlahBaru <= 0) {
    return res.status(400).json({ message: 'Jumlah baru harus berupa bilangan bulat > 0.' });
  }

  let connection;
  let updatedTrx;
  let updatedItem;
  try {
    connection = await db.getConnection();
    await connection.beginTransaction();
    await setAuditActor(connection, petugas);

    const [oldRows] = await connection.execute(
      `SELECT id_transaksi, id_item, jenis, jumlah
       FROM transaksi_logistik
       WHERE id_transaksi = $1
       FOR UPDATE`,
      [idTransaksi]
    );
    const oldTrx = oldRows[0];
    if (!oldTrx) {
      await connection.rollback();
      return res.status(404).json({ message: 'Transaksi tidak ditemukan.' });
    }
    if (oldTrx.jenis !== 'masuk') {
      await connection.rollback();
      return res.status(400).json({ message: 'Hanya transaksi pembelian/masuk yang dapat dikoreksi.' });
    }

    const selisih = jumlahBaru - Number(oldTrx.jumlah);

    // Pastikan stok utama tidak menjadi negatif saat koreksi turun
    const [stockRows] = await connection.execute(
      `SELECT id_item, jumlah FROM logistik_obat WHERE id_item = $1 FOR UPDATE`,
      [oldTrx.id_item]
    );
    if (!stockRows[0]) {
      await connection.rollback();
      return res.status(404).json({ message: 'Item logistik terkait tidak ditemukan.' });
    }
    const nextStock = Number(stockRows[0].jumlah) + selisih;
    if (nextStock < 0) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Koreksi gagal: stok utama tidak boleh kurang dari 0.',
      });
    }

    const [trxRows] = await connection.execute(
      `UPDATE transaksi_logistik
       SET jumlah = $1,
           keterangan = COALESCE($2, keterangan),
           updated_by = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id_transaksi = $4
       RETURNING id_transaksi, id_item, tanggal, jenis, jumlah, keterangan,
                 created_at, created_by, updated_at, updated_by`,
      [jumlahBaru, keterangan, petugas, idTransaksi]
    );
    updatedTrx = trxRows[0];

    const [itemRows] = await connection.execute(
      `UPDATE logistik_obat
       SET jumlah = jumlah + $1,
           updated_by = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id_item = $3
       RETURNING id_item, nama_item, kategori, satuan, jumlah, stock_threshold,
                 created_at, created_by, updated_at, updated_by`,
      [selisih, petugas, oldTrx.id_item]
    );
    updatedItem = itemRows[0];

    await connection.commit();
  } catch (err) {
    if (connection) await connection.rollback();
    console.error('Error UPDATE BUY farmasi:', err.message);
    return res.status(500).json({ message: 'Gagal memperbarui transaksi pembelian.' });
  } finally {
    if (connection) connection.release();
  }

  return res.json({
    message: 'Transaksi pembelian diperbarui.',
    data: updatedTrx,
    item: updatedItem,
  });
});

module.exports = router;
