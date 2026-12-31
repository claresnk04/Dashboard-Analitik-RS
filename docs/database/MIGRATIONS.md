# Database Migrations

Database utama proyek ini menggunakan PostgreSQL. Migration executable berada di:

```text
docs/database/migrations/
```

Runner hanya membaca file langsung dengan pola:

```text
NNN_nama_migration.sql
```

Migration legacy MySQL berada di `docs/database/legacy-migrations/` dan tidak dijalankan oleh runner.

## Perintah

Dari folder `backend`:

```bash
npm run migrate:status
npm run migrate
```

Runner akan:

- mengurutkan migration berdasarkan nomor;
- memakai PostgreSQL advisory lock;
- menjalankan migration dalam satu transaction;
- menyimpan checksum di `schema_migrations`;
- melewati migration yang sudah berhasil;
- menghentikan proses jika checksum migration lama berubah.

Jangan mengubah file migration yang sudah tercatat. Buat file baru dengan nomor berikutnya.

Migration `019_add_discharge_input_sources.sql` menambahkan sumber input terpisah untuk waktu visite
dan instruksi pulang. Sumber `MANUAL`, `FOTO`, atau `DOKUMEN` disimpan pada data target sehingga
trigger audit discharge turut merekam perubahan sumber. Nilai lama tetap `NULL` (belum diketahui);
jalur Dokter saat ini mengisi `MANUAL`, sedangkan sumber foto/dokumen baru boleh diisi setelah alur
ekstraksi dan konfirmasi Dokter tersedia.

## Baseline database lama

Jika database sudah dibangun sebelumnya melalui eksekusi manual, buat baseline satu kali:

```bash
npm run migrate:baseline
```

Baseline hanya berhasil jika tabel utama, tabel audit, tabel session, dan trigger audit sudah tersedia. Baseline tidak menjalankan SQL; baseline hanya mencatat enam migration yang sudah ada sebagai `APPLIED`.

Untuk database baru, jangan gunakan baseline. Gunakan:

```bash
npm run migrate
```
