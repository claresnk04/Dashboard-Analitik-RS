# Perencanaan Proyek: Dashboard Analitik Rumah Sakit (PWA)

## 1. Tujuan & Ruang Lingkup
Membangun dashboard analitik rumah sakit berbasis web responsif (**Progressive Web App / PWA**) agar manajemen dapat memantau indikator operasional secara *real-time* di desktop maupun mobile. Seluruh data yang diolah murni **angka agregat tanpa identitas pasien** (patuh UU PDP).

### 4 Modul Utama
1. **Beranda (Executive Summary):** Statistik pengunjung (harian, total 1 tahun berjalan, rata-rata), profil/alamat RS, grafik tren pasien, dan panel notifikasi kritis.
2. **Pelayanan & IGD:** Jumlah pasien masuk, rata-rata waktu tunggu IGD (standar Kemenkes ≤ 5 menit), produktivitas tiap poli, dan evaluasi performa tim.
3. **Tempat Tidur (Selaras SIRS):** Tingkat keterisian tempat tidur (BOR ideal 60–85%) per kelas/ruangan (VVIP, Kelas 1–3, ICU, IGD) dengan format selaras RS Online Kemenkes (`sirs.kemkes.go.id`).
4. **Farmasi & Logistik:** Stok obat & alkes, status Kritis saat stok <= *stock threshold* dan Waspada saat stok berada di atas *stock threshold* hingga 1,5 kali *stock threshold*, tren penggunaan bulanan, dan efisiensi distribusi internal.

### Fitur Unggulan & Tambahan
* Grafik interaktif dengan filter waktu dan poli/unit.
* Standarisasi KPI sesuai KARS & Kemenkes dengan indikator warna (hijau aman, kuning waspada, merah kritis).
* Notifikasi otomatis saat indikator kritis melewati ambang batas.
* **Bonus (Stretch Goal):** Prediksi berbasis AI (*time-series*) untuk estimasi lonjakan pasien dan kebutuhan obat.

## 2. Kebutuhan Akses Data (dari RS)
* **Opsi 1 (Ideal):** API *read-only* (JSON) dari SIMRS.
* **Opsi 2 (Alternatif):** Akses database *read-only* (*staging/replica*).
* **Opsi 3 (Realistis):** Dataset historis Excel/CSV (3–12 bulan terakhir, anonim).
