-- =========================================================
-- Migration 008: Audit Farmasi tidak bergantung pada row sumber
-- ID sumber tetap disimpan sebagai referensi historis setelah DELETE.
-- =========================================================

ALTER TABLE logistik_obat_audit
    DROP CONSTRAINT IF EXISTS logistik_obat_audit_id_item_fkey;

ALTER TABLE transaksi_logistik_audit
    DROP CONSTRAINT IF EXISTS transaksi_logistik_audit_id_transaksi_fkey;
