-- =========================================================
-- Migration 004: Riwayat Perubahan Tempat Tidur
-- Jalankan setelah migration audit trail.
-- =========================================================

CREATE TABLE IF NOT EXISTS tempat_tidur_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_tt INTEGER NOT NULL REFERENCES tempat_tidur(id_tt) ON DELETE CASCADE,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('ubah')),
    data_lama JSONB NOT NULL,
    data_baru JSONB NOT NULL,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tempat_tidur_audit_waktu
    ON tempat_tidur_audit (dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_tempat_tidur_audit_ruang_waktu
    ON tempat_tidur_audit (id_tt, dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_tempat_tidur_audit_unit_waktu
    ON tempat_tidur_audit (id_poli, dilakukan_pada DESC);
