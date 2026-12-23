-- ==========================================
-- Schema Database: Dashboard Analitik RS
-- ==========================================

CREATE TABLE users (
    id_user INT AUTO_INCREMENT PRIMARY KEY,
    nama VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(30) NOT NULL, -- 'manajemen', 'farmasi', 'admin_it'
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE push_subscriptions (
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

CREATE TABLE unit_poli (
    id_poli INT AUTO_INCREMENT PRIMARY KEY,
    nama_poli VARCHAR(100) NOT NULL,
    jenis_unit VARCHAR(30) NOT NULL, -- 'rawat_jalan', 'igd', 'rawat_inap'
    target_pasien_harian INT DEFAULT 0
);

CREATE TABLE kunjungan_harian (
    id_kunjungan INT AUTO_INCREMENT PRIMARY KEY,
    id_poli INT NOT NULL,
    tanggal DATE NOT NULL,
    jumlah_pasien INT NOT NULL DEFAULT 0,
    rata_rata_tunggu_menit DECIMAL(5,2), -- Khusus IGD (standar Kemenkes <= 5 menit)
    jumlah_staf_jaga INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_poli) REFERENCES unit_poli(id_poli)
);

CREATE TABLE tempat_tidur (
    id_tt INT AUTO_INCREMENT PRIMARY KEY,
    id_poli INT NOT NULL,
    kelas_ruang VARCHAR(30) NOT NULL, -- 'VVIP', 'Kelas 1', 'Kelas 2', 'Kelas 3', 'ICU', 'IGD'
    total_kapasitas INT NOT NULL DEFAULT 0,
    terisi INT NOT NULL DEFAULT 0,
    tanggal_update DATE NOT NULL,
    FOREIGN KEY (id_poli) REFERENCES unit_poli(id_poli)
);

CREATE TABLE logistik_obat (
    id_item INT AUTO_INCREMENT PRIMARY KEY,
    nama_item VARCHAR(150) NOT NULL,
    kategori VARCHAR(20) NOT NULL, -- 'obat', 'alkes'
    satuan VARCHAR(30) NOT NULL, -- 'box', 'strip', 'pcs', 'botol'
    jumlah INT NOT NULL DEFAULT 0,
    stock_threshold INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transaksi_logistik (
    id_transaksi INT AUTO_INCREMENT PRIMARY KEY,
    id_item INT NOT NULL,
    id_poli INT NULL, -- Boleh NULL jika barang masuk dari supplier
    tanggal DATE NOT NULL,
    jenis VARCHAR(15) NOT NULL, -- 'masuk', 'keluar'
    jumlah INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_item) REFERENCES logistik_obat(id_item),
    FOREIGN KEY (id_poli) REFERENCES unit_poli(id_poli)
);

CREATE TABLE notifikasi_kritis (
    id_notif INT AUTO_INCREMENT PRIMARY KEY,
    id_poli INT NULL,
    kategori VARCHAR(20) NOT NULL, -- 'stok', 'bor', 'igd'
    pesan TEXT NOT NULL,
    level VARCHAR(15) NOT NULL, -- 'waspada', 'kritis'
    status_baca BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_poli) REFERENCES unit_poli(id_poli) ON DELETE SET NULL
);

CREATE TABLE hasil_prediksi (
    id_prediksi INT AUTO_INCREMENT PRIMARY KEY,
    jenis VARCHAR(30) NOT NULL, -- 'lonjakan_pasien', 'kebutuhan_obat'
    id_referensi INT NOT NULL, -- Merujuk ke id_poli atau id_item sesuai jenis
    tanggal_prediksi DATE NOT NULL,
    nilai_estimasi DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
