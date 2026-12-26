-- =========================================================
-- Migration 006: Trigger Audit Database
-- Mencatat perubahan langsung dari aplikasi maupun SQL.
-- =========================================================

CREATE OR REPLACE FUNCTION audit_actor()
RETURNS VARCHAR(100)
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    configured_actor TEXT;
BEGIN
    configured_actor := current_setting('app.audit_user', TRUE);
    RETURN LEFT(COALESCE(NULLIF(configured_actor, ''), CURRENT_USER), 100);
END;
$$;

CREATE OR REPLACE FUNCTION audit_kunjungan_harian_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO kunjungan_harian_audit
            (id_kunjungan, id_poli, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_kunjungan, NEW.id_poli, 'tambah', NULL, TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        INSERT INTO kunjungan_harian_audit
            (id_kunjungan, id_poli, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_kunjungan, NEW.id_poli, 'ubah', TO_JSONB(OLD), TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION audit_tempat_tidur_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        INSERT INTO tempat_tidur_audit
            (id_tt, id_poli, aksi, data_lama, data_baru, dilakukan_oleh)
        VALUES
            (NEW.id_tt, NEW.id_poli, 'ubah', TO_JSONB(OLD), TO_JSONB(NEW), audit_actor());
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_kunjungan_harian_audit ON kunjungan_harian;
CREATE TRIGGER trg_kunjungan_harian_audit
AFTER INSERT OR UPDATE ON kunjungan_harian
FOR EACH ROW
EXECUTE FUNCTION audit_kunjungan_harian_changes();

DROP TRIGGER IF EXISTS trg_tempat_tidur_audit ON tempat_tidur;
CREATE TRIGGER trg_tempat_tidur_audit
AFTER UPDATE ON tempat_tidur
FOR EACH ROW
EXECUTE FUNCTION audit_tempat_tidur_changes();
