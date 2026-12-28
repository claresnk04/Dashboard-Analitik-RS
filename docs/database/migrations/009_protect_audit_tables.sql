-- 1. Buat role khusus pemilik audit (NOLOGIN)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dashboard_audit_owner') THEN
    CREATE ROLE dashboard_audit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- 2. Ubah function trigger audit menjadi SECURITY DEFINER.
-- Jika function sudah dimiliki dashboard_audit_owner dan sudah SECURITY DEFINER
-- (misalnya pernah dijalankan sebagian), bagian tersebut dilewati agar migration
-- tetap dapat dilanjutkan oleh dashboard_migrator.
DO $$
DECLARE
  item RECORD;
  function_owner TEXT;
  is_security_definer BOOLEAN;
BEGIN
  FOR item IN
    SELECT function_name
    FROM (
      VALUES
        ('audit_kunjungan_harian_changes'),
        ('audit_tempat_tidur_changes'),
        ('audit_logistik_obat_changes'),
        ('audit_transaksi_logistik_changes')
    ) AS functions(function_name)
  LOOP
    SELECT
      pg_get_userbyid(p.proowner),
      p.prosecdef
    INTO function_owner, is_security_definer
    FROM pg_proc p
    INNER JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = item.function_name
      AND pg_get_function_identity_arguments(p.oid) = '';

    IF function_owner IS NULL THEN
      RAISE EXCEPTION 'Function public.%() tidak ditemukan.', item.function_name;
    ELSIF function_owner = current_user THEN
      EXECUTE format(
        'ALTER FUNCTION public.%I() SECURITY DEFINER SET search_path = public, pg_temp',
        item.function_name
      );
      EXECUTE format(
        'ALTER FUNCTION public.%I() OWNER TO dashboard_audit_owner',
        item.function_name
      );
    ELSIF function_owner = 'dashboard_audit_owner' AND is_security_definer THEN
      NULL;
    ELSE
      RAISE EXCEPTION
        'Function public.%() dimiliki oleh % dan belum siap diproteksi. Jalankan migration ini sebagai owner atau superuser.',
        item.function_name, function_owner;
    END IF;
  END LOOP;
END $$;

-- 3. Cabut akses langsung ke audit dari backend dan PUBLIC.
-- Trigger tetap dapat menulis karena function di atas berjalan sebagai owner audit.
REVOKE ALL ON public.kunjungan_harian_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.tempat_tidur_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.logistik_obat_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.transaksi_logistik_audit FROM dashboard_app, PUBLIC;

GRANT SELECT ON public.kunjungan_harian_audit TO dashboard_app;
GRANT SELECT ON public.tempat_tidur_audit TO dashboard_app;
GRANT SELECT ON public.logistik_obat_audit TO dashboard_app;
GRANT SELECT ON public.transaksi_logistik_audit TO dashboard_app;

-- Backend tidak perlu mengakses sequence audit secara langsung.
REVOKE ALL ON SEQUENCE
  public.kunjungan_harian_audit_id_audit_seq,
  public.tempat_tidur_audit_id_audit_seq,
  public.logistik_obat_audit_id_audit_seq,
  public.transaksi_logistik_audit_id_audit_seq
FROM dashboard_app, PUBLIC;

-- 4. Pindahkan ownership tabel dan sequence audit setelah privilege diatur.
DO $$
DECLARE
  item RECORD;
  object_owner TEXT;
BEGIN
  FOR item IN
    SELECT table_name
    FROM (
      VALUES
        ('kunjungan_harian_audit'),
        ('tempat_tidur_audit'),
        ('logistik_obat_audit'),
        ('transaksi_logistik_audit')
    ) AS tables(table_name)
  LOOP
    SELECT pg_get_userbyid(c.relowner)
    INTO object_owner
    FROM pg_class c
    INNER JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = item.table_name;

    IF object_owner = current_user THEN
      EXECUTE format('ALTER TABLE public.%I OWNER TO dashboard_audit_owner', item.table_name);
    ELSIF object_owner <> 'dashboard_audit_owner' THEN
      RAISE EXCEPTION
        'Tabel public.% dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
        item.table_name, object_owner, current_user;
    END IF;
  END LOOP;

  FOR item IN
    SELECT sequence_name
    FROM (
      VALUES
        ('kunjungan_harian_audit_id_audit_seq'),
        ('tempat_tidur_audit_id_audit_seq'),
        ('logistik_obat_audit_id_audit_seq'),
        ('transaksi_logistik_audit_id_audit_seq')
    ) AS sequences(sequence_name)
  LOOP
    SELECT pg_get_userbyid(c.relowner)
    INTO object_owner
    FROM pg_class c
    INNER JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = item.sequence_name;

    IF object_owner = current_user THEN
      EXECUTE format('ALTER SEQUENCE public.%I OWNER TO dashboard_audit_owner', item.sequence_name);
    ELSIF object_owner <> 'dashboard_audit_owner' THEN
      RAISE EXCEPTION
        'Sequence public.% dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
        item.sequence_name, object_owner, current_user;
    END IF;
  END LOOP;
END $$;
