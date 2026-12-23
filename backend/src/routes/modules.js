const express = require('express');
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

// Semua endpoint modul wajib autentikasi JWT
router.use(authenticateToken);

// Beranda: dapat diakses manajemen (read-only) dan admin_it (mode edit)
router.get('/beranda', authorizeRoles('manajemen', 'admin_it'), async (req, res) => {
  try {
    const [[kunjunganRow]] = await db.query(
      'SELECT COALESCE(SUM(jumlah_pasien), 0) AS total_pasien FROM kunjungan_harian'
    );
    const [[borRow]] = await db.query(
      'SELECT COALESCE(SUM(terisi), 0) AS terisi, COALESCE(SUM(total_kapasitas), 0) AS kapasitas FROM tempat_tidur'
    );
    const [[notifRow]] = await db.query(
      'SELECT COUNT(*) AS alert_aktif FROM notifikasi_kritis WHERE status_baca = FALSE'
    );

    const borPersen = borRow.kapasitas > 0
      ? Number(((borRow.terisi / borRow.kapasitas) * 100).toFixed(1))
      : 0;

    return res.json({
      canEdit: req.user.role === 'admin_it',
      ringkasan: {
        total_pasien: Number(kunjunganRow.total_pasien),
        bor_persen: borPersen,
        alert_aktif: Number(notifRow.alert_aktif),
      },
    });
  } catch (err) {
    console.error('Error memuat data beranda:', err.message);
    return res.status(500).json({
      message: 'Gagal memuat data beranda.',
    });
  }
});

// Farmasi: dapat dilihat oleh manajemen (read-only), farmasi (edit), admin_it (edit)
router.get('/farmasi', authorizeRoles('manajemen', 'farmasi', 'admin_it'), async (req, res) => {
  try {
    const [items] = await db.query(
      'SELECT id_item, nama_item, kategori, satuan, jumlah, stock_threshold, updated_at FROM logistik_obat ORDER BY nama_item ASC'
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

// Update stok obat: hanya farmasi dan admin_it
router.put('/farmasi/:id', authorizeRoles('farmasi', 'admin_it'), async (req, res) => {
  try {
    const idItem = Number(req.params.id);
    const jumlah = Number(req.body?.jumlah);

    if (!Number.isInteger(idItem) || idItem <= 0) {
      return res.status(400).json({ message: 'ID item tidak valid.' });
    }
    if (!Number.isFinite(jumlah) || jumlah < 0) {
      return res.status(400).json({ message: 'Jumlah stok harus berupa angka >= 0.' });
    }

    const [result] = await db.execute(
      'UPDATE logistik_obat SET jumlah = ?, updated_at = CURRENT_TIMESTAMP WHERE id_item = ?',
      [Math.floor(jumlah), idItem]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Item logistik tidak ditemukan.' });
    }

    return res.json({
      message: 'Stok berhasil diperbarui.',
      id_item: idItem,
      jumlah: Math.floor(jumlah),
    });
  } catch (err) {
    console.error('Error memperbarui stok farmasi:', err.message);
    return res.status(500).json({
      message: 'Gagal memperbarui stok farmasi.',
    });
  }
});

module.exports = router;
