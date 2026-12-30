-- 011_grant_and_protect_discharge_tables.sql
-- Berikan hak akses tabel/sequence modul Discharge Tracker ke dashboard_app
-- dan proteksi tabel audit discharge_targets_audit mengikuti pola 009_protect_audit_tables.sql.

-- 1. Pastikan role khusus pemilik audit (NOLOGIN) tersedia
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dashboard_audit_owner') THEN
    CREATE ROLE dashboard_audit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- 2. Pastikan function trigger audit berjalan sebagai SECURITY DEFINER
-- dan dimiliki oleh dashboard_audit_owner.
-- Jika function sudah dimiliki dashboard_audit_owner dan sudah SECURITY DEFINER,
-- bagian ini dilewati agar migration tetap aman dijalankan ulang/dilanjutkan.
DO $$
DECLARE
  function_owner TEXT;
  is_security_definer BOOLEAN;
BEGIN
  SELECT
    pg_get_userbyid(p.proowner),
    p.prosecdef
  INTO function_owner, is_security_definer
  FROM pg_proc p
  INNER JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'audit_discharge_targets_changes'
    AND pg_get_function_identity_arguments(p.oid) = '';

  IF function_owner IS NULL THEN
    RAISE EXCEPTION 'Function public.audit_discharge_targets_changes() tidak ditemukan.';
  ELSIF function_owner = current_user THEN
    ALTER FUNCTION public.audit_discharge_targets_changes()
      SECURITY DEFINER SET search_path = public, pg_temp;
    ALTER FUNCTION public.audit_discharge_targets_changes()
      OWNER TO dashboard_audit_owner;
  ELSIF function_owner = 'dashboard_audit_owner' AND is_security_definer THEN
    NULL;
  ELSE
    RAISE EXCEPTION
      'Function public.audit_discharge_targets_changes() dimiliki oleh % dan belum siap diproteksi. Jalankan migration ini sebagai owner atau superuser.',
      function_owner;
  END IF;
END $$;

-- 3. Berikan akses runtime ke tabel dan sequence transaksional Discharge Tracker
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discharge_targets TO dashboard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discharge_barriers TO dashboard_app;

GRANT USAGE, SELECT ON SEQUENCE
  public.discharge_targets_id_target_seq,
  public.discharge_barriers_id_barrier_seq
TO dashboard_app;

-- 4. Cabut akses langsung ke audit dari backend dan PUBLIC.
-- Trigger tetap dapat menulis karena function di atas berjalan sebagai owner audit.
REVOKE ALL ON public.discharge_targets_audit FROM dashboard_app, PUBLIC;
GRANT SELECT ON public.discharge_targets_audit TO dashboard_app;

-- Backend tidak perlu mengakses sequence audit secara langsung.
REVOKE ALL ON SEQUENCE public.discharge_targets_audit_id_audit_seq
FROM dashboard_app, PUBLIC;

-- 5. Pindahkan ownership tabel dan sequence audit setelah privilege diatur.
DO $$
DECLARE
  object_owner TEXT;
BEGIN
  SELECT pg_get_userbyid(c.relowner)
  INTO object_owner
  FROM pg_class c
  INNER JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'discharge_targets_audit';

  IF object_owner = current_user THEN
    ALTER TABLE public.discharge_targets_audit OWNER TO dashboard_audit_owner;
  ELSIF object_owner <> 'dashboard_audit_owner' THEN
    RAISE EXCEPTION
      'Tabel public.discharge_targets_audit dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
      object_owner, current_user;
  END IF;

  SELECT pg_get_userbyid(c.relowner)
  INTO object_owner
  FROM pg_class c
  INNER JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'discharge_targets_audit_id_audit_seq';

  IF object_owner = current_user THEN
    ALTER SEQUENCE public.discharge_targets_audit_id_audit_seq OWNER TO dashboard_audit_owner;
  ELSIF object_owner <> 'dashboard_audit_owner' THEN
    RAISE EXCEPTION
      'Sequence public.discharge_targets_audit_id_audit_seq dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
      object_owner, current_user;
  END IF;
END $$;
