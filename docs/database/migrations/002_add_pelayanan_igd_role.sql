-- =========================================================
-- Migration 002: Tambah Role pelayanan_igd (PostgreSQL)
-- Jalankan dengan Alt + X di DBeaver pada database dashboard_analitik_rs
-- =========================================================

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'));
