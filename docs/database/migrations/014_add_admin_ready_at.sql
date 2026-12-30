-- 014_add_admin_ready_at.sql
-- Tambah kolom admin_ready_at pada public.discharge_targets untuk mencatat waktu
-- saat status_admin_bpjs dikonfirmasi READY oleh Kasir/Admin (diisi otomatis oleh backend).

ALTER TABLE public.discharge_targets
  ADD COLUMN IF NOT EXISTS admin_ready_at TIMESTAMPTZ;
