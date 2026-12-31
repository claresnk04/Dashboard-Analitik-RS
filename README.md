# Dashboard Analitik RS

Dashboard analitik rumah sakit berbasis web responsif/PWA untuk membantu manajemen dan unit operasional memantau indikator pelayanan, tempat tidur, farmasi, serta kesiapan pengembangan analitik discharge.

Project ini dirancang untuk menampilkan data agregat dan kode episode pseudonim tanpa menampilkan nama pasien atau nomor rekam medis pada dashboard. Kode episode tetap diperlakukan sebagai data sensitif dan aksesnya dibatasi berdasarkan role.

Frontend menggunakan TypeScript, React, Vite, Tailwind CSS, dan Chart.js. Backend menggunakan TypeScript, Node.js, Express, dan PostgreSQL.

## Modul Saat Ini

- **Executive Summary**
  - Ringkasan kunjungan.
  - BOR dan utilisasi tempat tidur.
  - Waktu tunggu IGD.
  - Tren pelayanan dan notifikasi kritis.
- **Pelayanan & IGD**
  - Jumlah pasien masuk.
  - Waktu tunggu IGD.
  - Produktivitas unit/poli.
  - Riwayat perubahan data.
- **Tempat Tidur**
  - Kapasitas, keterisian, dan tempat tidur tersedia.
  - Rekap berdasarkan kelas/ruangan.
  - Riwayat perubahan tempat tidur.
- **Farmasi & Logistik**
  - Master obat dan alkes.
  - Stok dan ambang batas stok.
  - Transaksi masuk/keluar.
  - Export dan audit trail Farmasi.
- **Notifikasi**
  - Peringatan stok kritis, BOR, dan indikator IGD.

## Security dan Database

- JWT melalui cookie HttpOnly.
- Proteksi CSRF.
- RBAC untuk `manajemen`, `farmasi`, `pelayanan_igd`, dan `admin_it`.
- Login rate limit dan idle timeout.
- Session revocation serta cleanup session PostgreSQL.
- Security headers, CSP, CORS, dan HSTS production.
- Backend menggunakan role database dengan privilege minimal:
  - `dashboard_app`: runtime aplikasi.
  - `dashboard_migrator`: migration dan seed.
  - `dashboard_backup`: backup database.
  - `dashboard_audit_owner`: pemilik tabel/function audit.
- Audit trail append-only untuk Pelayanan, Tempat Tidur, dan Farmasi.
- Audit tidak dapat diubah atau dihapus langsung oleh `dashboard_app`.
- Migration database tersedia dari `001` sampai `009`.
- Endpoint `/api/health` memeriksa koneksi PostgreSQL dan mengembalikan `503` jika database tidak tersedia.

## Pengembangan Berikutnya: Discharge Analytics

Roadmap ini diadaptasi dari konsep PROPEL Discharge, real-time dashboard framework, dan praktik healthcare data analytics. Implementasinya disesuaikan dengan kondisi nyata project: PostgreSQL, Node.js, RBAC, prinsip privacy by design, serta tidak menggunakan target jam pulang yang kaku.

### 1. Discharge Readiness & Barrier Tracker — Prioritas Utama

Rencana Migration `010` dan API backend untuk mencatat kesiapan episode pasien pulang menggunakan `episode_code` pseudonim.

Checklist yang direncanakan:

- Administrasi/BPJS.
- Obat pulang.
- Lab/penunjang.
- Transportasi.

Timestamp yang direncanakan:

- `doctor_visit_at`.
- `discharge_order_at`.
- `actual_discharge_at`.

Waktu visite dan instruksi pulang divalidasi agar tidak berada di masa depan dan
instruksi pulang tidak lebih awal dari visite. Aturan ini diperiksa di frontend
dan backend; perubahan milestone backend dikunci dalam transaksi agar validasi
tetap konsisten pada pembaruan bersamaan.

Input Dokter menyediakan pencatatan manual serta upload sementara satu file JPG/PNG/PDF
maksimal 10 MB. Upload hanya untuk role Dokter, divalidasi backend, diproses di memori
request, lalu dibuang tanpa disimpan ke disk atau database. OCR/LLM, preview ekstraksi,
dan konfirmasi hasil ekstraksi belum tersedia.
Frontend mengirim `input_source` (`MANUAL`, `FOTO`, atau `DOKUMEN`); backend memvalidasi
sumber manual berdasarkan role dan sumber file terhadap tipe MIME sebelum menerimanya.

Metrik waktu akan menggunakan pola alami, bukan target wajib jam 11:00:

- Sebelum 12:00.
- 12:00–17:59.
- 18:00 atau setelahnya.
- Median turnaround time dari order pulang sampai pasien keluar.

Kategori barrier yang direncanakan:

- Administrasi/asuransi.
- Lab atau tindakan penunjang.
- Obat pulang (`PHARMACY_MEDS`).
- Transportasi/penjemputan.
- Keputusan klinis.
- Lainnya.

Endpoint yang direncanakan:

| Endpoint | Role |
|---|---|
| `GET /api/discharge/targets` | Manajemen, Pelayanan, Farmasi, Admin IT |
| `GET /api/discharge/targets/:id/timeline` | Manajemen, Pelayanan, Farmasi, Kasir, Admin IT |
| `POST /api/discharge/targets` | Pelayanan, Admin IT |
| `PATCH /api/discharge/targets/:id/checklist` | Pelayanan, Farmasi, Admin IT |
| `POST /api/discharge/targets/:id/barriers` | Pelayanan, Farmasi, Admin IT |
| `PATCH /api/discharge/barriers/:barrierId/resolve` | Farmasi, Kasir, Pelayanan, Admin IT (sesuai kategori hambatan) |
| `GET /api/discharge/kpi` | Manajemen, Pelayanan, Admin IT |
| `GET /api/discharge/barriers/pareto` | Manajemen, Pelayanan, Farmasi, Admin IT |

Aturan penting:

- Farmasi hanya dapat mengubah `status_farmasi`.
- Farmasi hanya dapat melaporkan barrier `PHARMACY_MEDS`.
- Perubahan dicatat dengan `created_by`, `updated_by`, dan audit trail.
- Field yang dapat diubah akan di-whitelist berdasarkan role di backend.
- `episode_code` tidak boleh berisi nama atau nomor rekam medis.
- Timestamp disimpan secara konsisten dan ditampilkan dalam zona waktu `Asia/Jakarta`.

### 2. Dashboard Profiling Tiga Level

- **Level Manajemen:** tren agregat, utilisasi tempat tidur, median turnaround time, dan distribusi jam pulang.
- **Level Unit:** daftar episode yang siap pulang, checklist yang masih `PENDING`/`BLOCKED`, serta outlier operasional.
- **Level Episode:** timeline visite, order pulang, perubahan checklist, barrier, dan pasien keluar.

### 3. Privacy by Design dan Last Update

- Tidak menampilkan nama pasien atau nomor rekam medis.
- Menggunakan kode episode pseudonim dengan pembatasan akses role.
- Menampilkan `Last Update` dengan zona waktu `Asia/Jakarta`.
- Audit trail tetap bersifat append-only dan read-only bagi runtime backend.
- Export memvalidasi key, label, header, dan ringkasan terhadap blocklist data pribadi/nominal.
- Export riwayat tidak menyertakan snapshot audit `data_lama`/`data_baru` mentah.

### 4. Standar Kualitas BI

- Filter periode `from`/`to`.
- Filter unit/poli.
- Filter jendela waktu pulang.
- Pareto barrier dengan frekuensi dan persentase kumulatif.
- Export CSV, PDF, DOCX, dan XLSX untuk target discharge dan rekap barrier.

### 5. Hourly Level-Load dan Balancing Metrics

Tahap lanjutan:

- Distribusi jam pasien IGD masuk ke rawat inap.
- Perbandingan waktu kosong tempat tidur dan pola kedatangan.
- Readmission rate 30 hari.
- Skor kepuasan pasien setelah discharge.

Metrik lanjutan hanya akan ditampilkan jika sumber data dan definisinya sudah tersedia. Sistem tidak akan membuat angka estimasi yang tidak didukung data.

## Status Proyek

### Sudah Selesai

- [x] Perencanaan dan stakeholder mapping.
- [x] Desain UI/UX dan implementasi frontend PWA.
- [x] Modul Executive Summary.
- [x] Modul Pelayanan & IGD.
- [x] Modul Tempat Tidur.
- [x] Modul Farmasi & Logistik.
- [x] Authentication, RBAC, CSRF, session security, dan login rate limit.
- [x] Security headers, CORS, CSP, HSTS production, dan validasi `TRUST_PROXY`.
- [x] Migration database `001`–`009`.
- [x] Role database terpisah untuk aplikasi, migration, backup, dan audit owner.
- [x] Audit trail append-only untuk data utama.
- [x] Backup dan restore database manual berhasil diuji.
- [x] Health endpoint dengan pemeriksaan koneksi PostgreSQL.
- [x] Backend test: 76 passed, 0 failed, 3 skipped secara default.

### Sedang Direncanakan

- [ ] Migration `010` untuk Discharge Readiness & Barrier Tracker.
- [ ] API Discharge Tracker dan validasi RBAC per field.
- [ ] Frontend checklist kesiapan pulang.
- [ ] KPI turnaround time dan Pareto barrier.
- [ ] Dashboard profiling tiga level.
- [ ] Export laporan Discharge.
- [ ] Backup production terjadwal dan offsite.
- [ ] Retensi backup dan restore drill berkala.
- [ ] WAL/PITR jika kebutuhan pemulihan sudah meningkat.
- [ ] Monitoring backend, PostgreSQL, disk, backup, dan error 5xx.
- [ ] Deployment production dengan HTTPS dan reverse proxy.
- [ ] Frontend automated test dan lint.
- [ ] CI/CD dan deployment automation.

## Dokumentasi

- **Planning:** [Planning & Timeline](docs/planning/planning.md) | [Stakeholder & User Mapping](docs/planning/stakeholder-mapping.md)
- **UI/UX:** [Figma & Panduan Desain](docs/design/figma-link.md)
- **Database:** [Schema SQL](docs/database/schema.sql) | [ERD DBML](docs/database/erd.dbml) | [ERD Draw.io](docs/database/erd.drawio)
- **Migrations:** [Database Migrations](docs/database/migrations/)
- **Diagram Sistem:** [Rancangan Draw.io](docs/diagrams/Rancangan.drawio) | [System Flow](docs/diagrams/system-flow.mmd) | [DFD Level 0](docs/diagrams/dfd-level-0.mmd) | [DFD Level 1](docs/diagrams/dfd-level-1.mmd)

## Menjalankan Project

### Backend

```bash
cd backend
npm install
npm run typecheck
npm run build
npm run migrate
npm start
```

Untuk mode pengembangan backend, gunakan `npm run dev`.

### Test Backend

```bash
cd backend
npm run typecheck
npm test
```

Integration test membutuhkan database khusus yang namanya mengandung `test`:

```powershell
$env:RUN_INTEGRATION_TESTS = "true"
$env:TEST_DB_NAME = "dashboard_analitik_rs_test"
npm run test:integration
```

### Frontend

```bash
cd frontend
npm install
npm run typecheck
npm run build
npm run dev
```

## Catatan Production

Sebelum deployment production, pastikan:

- `NODE_ENV=production`.
- `AUTH_COOKIE_SECURE=true`.
- `CORS_ORIGIN` hanya berisi domain frontend production.
- `TRUST_PROXY` sesuai konfigurasi reverse proxy.
- Backend menggunakan `dashboard_app`, bukan `postgres`.
- PostgreSQL tidak terbuka ke internet publik.
- HTTPS aktif melalui reverse proxy.
- Backup production dan uji restore sudah tersedia.
