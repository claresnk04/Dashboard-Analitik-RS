-- 012_add_kasir_role.sql
-- Tambah role kasir pada constraint users_role_check (PostgreSQL)

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'admin_it'));
