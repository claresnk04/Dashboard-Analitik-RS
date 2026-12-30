-- ==========================================
-- Schema Database: Dashboard Analitik RS
-- PostgreSQL
-- ==========================================

CREATE TABLE schema_migrations (
    version VARCHAR(20) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    checksum CHAR(64) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    execution_time_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE users (
    id_user INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL CHECK (role IN ('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE user_sessions (
    session_id UUID PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id_user) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL,
    last_activity TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE push_subscriptions (
    id_subscription BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_user INTEGER NOT NULL REFERENCES users(id_user) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    endpoint_hash CHAR(64) NOT NULL UNIQUE,
    p256dh VARCHAR(255) NOT NULL,
    auth VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE unit_poli (
    id_poli INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama_poli VARCHAR(100) NOT NULL,
    jenis_unit VARCHAR(30) NOT NULL CHECK (jenis_unit IN ('rawat_jalan', 'igd', 'rawat_inap')),
    target_pasien_harian INTEGER NOT NULL DEFAULT 0 CHECK (target_pasien_harian >= 0)
);

CREATE TABLE kunjungan_harian (
    id_kunjungan INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    tanggal DATE NOT NULL,
    jumlah_pasien INTEGER NOT NULL DEFAULT 0 CHECK (jumlah_pasien >= 0),
    rata_rata_tunggu_menit NUMERIC(5,2) CHECK (
        rata_rata_tunggu_menit IS NULL OR rata_rata_tunggu_menit >= 0
    ),
    jumlah_staf_jaga INTEGER NOT NULL DEFAULT 0 CHECK (jumlah_staf_jaga >= 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(100)
);

CREATE TABLE kunjungan_harian_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_kunjungan INTEGER NOT NULL REFERENCES kunjungan_harian(id_kunjungan) ON DELETE CASCADE,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah')),
    data_lama JSONB,
    data_baru JSONB NOT NULL,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tempat_tidur (
    id_tt INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    kelas_ruang VARCHAR(30) NOT NULL,
    total_kapasitas INTEGER NOT NULL DEFAULT 0 CHECK (total_kapasitas >= 0),
    terisi INTEGER NOT NULL DEFAULT 0 CHECK (terisi >= 0 AND terisi <= total_kapasitas),
    tanggal_update DATE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(100)
);

CREATE TABLE tempat_tidur_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_tt INTEGER NOT NULL REFERENCES tempat_tidur(id_tt) ON DELETE CASCADE,
    id_poli INTEGER NOT NULL REFERENCES unit_poli(id_poli),
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('ubah')),
    data_lama JSONB NOT NULL,
    data_baru JSONB NOT NULL,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE logistik_obat (
    id_item INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nama_item VARCHAR(150) NOT NULL,
    kategori VARCHAR(20) NOT NULL CHECK (kategori IN ('obat', 'alkes')),
    satuan VARCHAR(30) NOT NULL,
    jumlah INTEGER NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
    stock_threshold INTEGER NOT NULL DEFAULT 0 CHECK (stock_threshold >= 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(100)
);

CREATE TABLE logistik_obat_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_item INTEGER,
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah', 'hapus')),
    data_lama JSONB,
    data_baru JSONB,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transaksi_logistik (
    id_transaksi INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_item INTEGER NOT NULL REFERENCES logistik_obat(id_item),
    id_poli INTEGER REFERENCES unit_poli(id_poli),
    tanggal DATE NOT NULL,
    jenis VARCHAR(15) NOT NULL CHECK (jenis IN ('masuk', 'keluar')),
    jumlah INTEGER NOT NULL DEFAULT 0 CHECK (jumlah > 0),
    keterangan TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(100),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by VARCHAR(100)
);

CREATE TABLE transaksi_logistik_audit (
    id_audit BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_transaksi INTEGER,
    id_item INTEGER,
    aksi VARCHAR(20) NOT NULL CHECK (aksi IN ('tambah', 'ubah', 'hapus')),
    data_lama JSONB,
    data_baru JSONB,
    dilakukan_oleh VARCHAR(100),
    dilakukan_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE notifikasi_kritis (
    id_notif INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id_poli INTEGER REFERENCES unit_poli(id_poli) ON DELETE SET NULL,
    kategori VARCHAR(20) NOT NULL CHECK (kategori IN ('stok', 'bor', 'igd')),
    pesan TEXT NOT NULL,
    level VARCHAR(15) NOT NULL CHECK (level IN ('waspada', 'kritis')),
    status_baca BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE hasil_prediksi (
    id_prediksi INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    jenis VARCHAR(30) NOT NULL CHECK (jenis IN ('lonjakan_pasien', 'kebutuhan_obat')),
    id_referensi INTEGER NOT NULL,
    tanggal_prediksi DATE NOT NULL,
    nilai_estimasi NUMERIC(10,2) NOT NULL CHECK (nilai_estimasi >= 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_kunjungan_tanggal ON kunjungan_harian (tanggal);
CREATE INDEX idx_user_sessions_user ON user_sessions (user_id);
CREATE INDEX idx_user_sessions_active ON user_sessions (user_id, revoked_at, expires_at);
CREATE INDEX idx_user_sessions_last_activity ON user_sessions (last_activity);
CREATE INDEX idx_kunjungan_audit_waktu ON kunjungan_harian_audit (dilakukan_pada DESC);
CREATE INDEX idx_kunjungan_audit_unit_waktu ON kunjungan_harian_audit (id_poli, dilakukan_pada DESC);
CREATE INDEX idx_kunjungan_audit_kunjungan ON kunjungan_harian_audit (id_kunjungan, dilakukan_pada DESC);
CREATE INDEX idx_tempat_tidur_poli ON tempat_tidur (id_poli);
CREATE INDEX idx_tempat_tidur_audit_waktu ON tempat_tidur_audit (dilakukan_pada DESC);
CREATE INDEX idx_tempat_tidur_audit_ruang_waktu ON tempat_tidur_audit (id_tt, dilakukan_pada DESC);
CREATE INDEX idx_tempat_tidur_audit_unit_waktu ON tempat_tidur_audit (id_poli, dilakukan_pada DESC);
CREATE INDEX idx_transaksi_item_tanggal ON transaksi_logistik (id_item, tanggal);
CREATE INDEX idx_logistik_obat_audit_waktu ON logistik_obat_audit (dilakukan_pada DESC);
CREATE INDEX idx_logistik_obat_audit_item ON logistik_obat_audit (id_item, dilakukan_pada DESC);
CREATE INDEX idx_transaksi_logistik_audit_waktu ON transaksi_logistik_audit (dilakukan_pada DESC);
CREATE INDEX idx_transaksi_logistik_audit_item ON transaksi_logistik_audit (id_item, dilakukan_pada DESC);
CREATE INDEX idx_notifikasi_status_level ON notifikasi_kritis (status_baca, level, created_at DESC);

-- Trigger audit juga mencatat perubahan yang dilakukan langsung melalui SQL.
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

SELECT id_user, email, role FROM public.users;

-- Ganti 'dashboard_migrator' dengan nilai MIGRATION_DB_USER di .env kamu
GRANT dashboard_audit_owner TO dashboard_migrator;

ALTER USER dashboard_app WITH PASSWORD 'claresnk04';

SELECT email, role
FROM users
WHERE role = 'kasir';

ALTER TABLE public.discharge_targets
ADD COLUMN IF NOT EXISTS admin_ready_at TIMESTAMPTZ NULL;

GRANT SELECT ON public.unit_poli TO dashboard_app;

GRANT SELECT, INSERT, UPDATE ON public.tempat_tidur TO dashboard_app;
