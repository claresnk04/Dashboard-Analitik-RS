-- LEGACY: migration MySQL lama. Tidak dijalankan oleh runner PostgreSQL.
ALTER TABLE notifikasi_kritis
    ADD COLUMN id_poli INT NULL,
    ADD CONSTRAINT fk_notifikasi_kritis_unit
        FOREIGN KEY (id_poli) REFERENCES unit_poli(id_poli) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS push_subscriptions (
    id_subscription BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    id_user INT NOT NULL,
    endpoint TEXT NOT NULL,
    endpoint_hash CHAR(64) NOT NULL UNIQUE,
    p256dh VARCHAR(255) NOT NULL,
    auth VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_user) REFERENCES users(id_user) ON DELETE CASCADE
);
