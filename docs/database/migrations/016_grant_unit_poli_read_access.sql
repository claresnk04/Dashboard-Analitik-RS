-- 016_grant_unit_poli_read_access.sql
-- Backend membutuhkan metadata unit_poli untuk membaca dan memperbarui
-- data Tempat Tidur. Akses dibatasi hanya untuk operasi baca.

GRANT SELECT ON TABLE public.unit_poli TO dashboard_app;
