-- =========================================================
-- Migration 007: Audit Trail Farmasi
-- Mencatat perubahan master stok dan transaksi logistik.
-- =========================================================

CREATE TABLE IF NOT EXISTS logistik_obat_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_item INTEGER REFERENCES logistik_obat(id_item) ON DELETE SET NULL,
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah', 'hapus')),
    data_lama JSONB,
    data_baru JSONB,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transaksi_logistik_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_transaksi INTEGER REFERENCES transaksi_logistik(id_transaksi) ON DELETE SET NULL,
    id_item INTEGER,
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah', 'hapus')),
    data_lama JSONB,
    data_baru JSONB,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_logistik_obat_audit_waktu
    ON logistik_obat_audit (dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_logistik_obat_audit_item
    ON logistik_obat_audit (id_item, dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_transaksi_logistik_audit_waktu
    ON transaksi_logistik_audit (dilakukan_pada DESC);

CREATE INDEX IF NOT EXISTS idx_transaksi_logistik_audit_item
    ON transaksi_logistik_audit (id_item, dilakukan_pada DESC);

CREATE OR REPLACE FUNCTION audit_logistik_obat_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO logistik_obat_audit
            (id_item, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_item, 'tambah', NULL, TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        INSERT INTO logistik_obat_audit
            (id_item, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_item, 'ubah', TO_JSONB(OLD), TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    INSERT INTO logistik_obat_audit
        (id_item, aksi, data_lama, data_baru, dilakukan_oleh)
    VALUES
        (OLD.id_item, 'hapus', TO_JSONB(OLD), NULL, audit_actor());
    RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION audit_transaksi_logistik_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO transaksi_logistik_audit
            (id_transaksi, id_item, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_transaksi, NEW.id_item, 'tambah', NULL, TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        INSERT INTO transaksi_logistik_audit
            (id_transaksi, id_item, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_transaksi, NEW.id_item, 'ubah', TO_JSONB(OLD), TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    INSERT INTO transaksi_logistik_audit
        (id_transaksi, id_item, aksi, data_lama, data_baru, dilakukan_oleh)
    VALUES
        (OLD.id_transaksi, OLD.id_item, 'hapus', TO_JSONB(OLD), NULL, audit_actor());
    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_logistik_obat_audit ON logistik_obat;
CREATE TRIGGER trg_logistik_obat_audit
AFTER INSERT OR UPDATE OR DELETE ON logistik_obat
FOR EACH ROW
EXECUTE FUNCTION audit_logistik_obat_changes();

DROP TRIGGER IF EXISTS trg_transaksi_logistik_audit ON transaksi_logistik;
CREATE TRIGGER trg_transaksi_logistik_audit
AFTER INSERT OR UPDATE OR DELETE ON transaksi_logistik
FOR EACH ROW
EXECUTE FUNCTION audit_transaksi_logistik_changes();
