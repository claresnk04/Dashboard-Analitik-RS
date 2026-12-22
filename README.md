# Dashboard-Analitik-RS
Dashboard analitik rumah sakit berbasis PWA untuk monitoring KPI (KARS/Kemenkes), BOR (SIRS), IGD, farmasi, dan prediksi AI.

# Dashboard Analitik Rumah Sakit (PWA)

Proyek magang IT untuk membangun **Dashboard Analitik Rumah Sakit berbasis web responsif (PWA)** yang memudahkan manajemen memantau indikator operasional secara *real-time* tanpa menggunakan data identitas pasien (patuh UU PDP).

## Fitur Utama
* **Beranda (Executive Summary):** Statistik pengunjung (harian, tahunan, rata-rata), profil/alamat RS, grafik tren pasien, dan panel notifikasi kritis.
* **Pelayanan & IGD:** Jumlah pasien masuk, rata-rata waktu tunggu IGD (standar Kemenkes ≤ 5 menit), produktivitas poli, dan evaluasi performa tim.
* **Tempat Tidur (Selaras SIRS):** Monitoring BOR (60–85%) per kelas/ruangan dengan format yang diselaraskan dengan RS Online Kemenkes (`sirs.kemkes.go.id`).
* **Farmasi & Logistik:** Monitoring stok obat & alkes, batas aman (*buffer stock*), tren penggunaan bulanan, dan efisiensi distribusi internal.
* **Notifikasi Otomatis:** Peringatan otomatis saat indikator kritis melewati ambang batas.
* **Prediksi AI *(Stretch Goal)*:** Estimasi lonjakan pasien dan kebutuhan obat berbasis data historis.

## Dokumentasi Perancangan (SDLC)
* **Perencanaan:** [Planning & Timeline](docs/planning/planning.md) | [Stakeholder & User Mapping](docs/planning/stakeholder-mapping.md)
* **Desain UI/UX:** [Figma & Panduan Desain](docs/design/figma-link.md)
* **Database:** [Skema SQL (8 Tabel)](docs/database/schema.sql) | [ERD (DBML)](docs/database/erd.dbml) | [ERD (Draw.io)](docs/database/erd.drawio)
* **Diagram Sistem:** [Rancangan Draw.io](docs/diagrams/Rancangan.drawio) | [System Flow](docs/diagrams/system-flow.mmd) | [DFD Level 0](docs/diagrams/dfd-level-0.mmd) | [DFD Level 1](docs/diagrams/dfd-level-1.mmd)

## Progres Proyek
- [x] Planning & Kebutuhan Data
- [x] Stakeholder & User Mapping
- [x] Perancangan ERD, System Flow, & DFD
- [ ] Desain UI/UX (Figma)
- [ ] Implementasi Frontend Dashboard (PWA)
- [ ] Implementasi Database & Backend API
- [ ] Testing (UAT) & Dokumentasi Akhir