-- 1. Buat role khusus pemilik audit (NOLOGIN)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dashboard_audit_owner') THEN
    CREATE ROLE dashboard_audit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- 2. Ubah owner semua tabel audit ke dashboard_audit_owner
ALTER TABLE public.kunjungan_harian_audit OWNER TO dashboard_audit_owner;
ALTER TABLE public.tempat_tidur_audit OWNER TO dashboard_audit_owner;
ALTER TABLE public.logistik_obat_audit OWNER TO dashboard_audit_owner;
ALTER TABLE public.transaksi_logistik_audit OWNER TO dashboard_audit_owner;

-- 3. Ubah function trigger audit menjadi SECURITY DEFINER + kunci search_path
-- (Sesuaikan nama function persis dengan yang ada di database kamu)
ALTER FUNCTION public.audit_kunjungan_harian_changes()
  OWNER TO dashboard_audit_owner;
ALTER FUNCTION public.audit_kunjungan_harian_changes()
  SECURITY DEFINER SET search_path = public, pg_temp;

ALTER FUNCTION public.audit_tempat_tidur_changes()
  OWNER TO dashboard_audit_owner;
ALTER FUNCTION public.audit_tempat_tidur_changes()
  SECURITY DEFINER SET search_path = public, pg_temp;

ALTER FUNCTION public.audit_logistik_obat_changes()
  OWNER TO dashboard_audit_owner;
ALTER FUNCTION public.audit_logistik_obat_changes()
  SECURITY DEFINER SET search_path = public, pg_temp;

ALTER FUNCTION public.audit_transaksi_logistik_changes()
  OWNER TO dashboard_audit_owner;
ALTER FUNCTION public.audit_transaksi_logistik_changes()
  SECURITY DEFINER SET search_path = public, pg_temp;

-- 4. Cabut semua akses mutasi dari dashboard_app dan PUBLIC
REVOKE ALL ON public.kunjungan_harian_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.tempat_tidur_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.logistik_obat_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.transaksi_logistik_audit FROM dashboard_app, PUBLIC;

-- 5. Berikan akses baca (SELECT) saja ke backend
GRANT SELECT ON public.kunjungan_harian_audit TO dashboard_app;
GRANT SELECT ON public.tempat_tidur_audit TO dashboard_app;
GRANT SELECT ON public.logistik_obat_audit TO dashboard_app;
GRANT SELECT ON public.transaksi_logistik_audit TO dashboard_app;

-- Role, OWNER, dan SECURITY DEFINER sudah dijalankan sekali oleh superuser (postgres)

-- Cabut semua akses mutasi dari dashboard_app dan PUBLIC
REVOKE ALL ON public.kunjungan_harian_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.tempat_tidur_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.logistik_obat_audit FROM dashboard_app, PUBLIC;
REVOKE ALL ON public.transaksi_logistik_audit FROM dashboard_app, PUBLIC;

-- Berikan akses baca (SELECT) saja ke backend
GRANT SELECT ON public.kunjungan_harian_audit TO dashboard_app;
GRANT SELECT ON public.tempat_tidur_audit TO dashboard_app;
GRANT SELECT ON public.logistik_obat_audit TO dashboard_app;
GRANT SELECT ON public.transaksi_logistik_audit TO dashboard_app;