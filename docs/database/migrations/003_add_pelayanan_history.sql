-- =========================================================
-- Migration 003: Riwayat Perubahan Pelayanan
-- Jalankan setelah migration audit trail.
-- =========================================================

CREATE TABLE IF NOT EXISTS kunjungan_harian_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_kunjungan INTEGER NOT NULL REFERENCES kunjungan_harian(id_kunjungan) ON DELETE CASCADE,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah')),
    data_lama JSONB,
    data_baru JSONB NOT NULL,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_kunjungan_audit_waktu
    ON kunjungan_harian_audit (dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_kunjungan_audit_unit_waktu
    ON kunjungan_harian_audit (id_poli, dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_kunjungan_audit_kunjungan
    ON kunjungan_harian_audit (id_kunjungan, dilakukan_pada DESC);
