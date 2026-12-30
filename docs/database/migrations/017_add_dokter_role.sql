-- 017_add_dokter_role.sql
-- Tambahkan role dokter tanpa mengubah role pelayanan_igd.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'admin_it', 'dokter'));
