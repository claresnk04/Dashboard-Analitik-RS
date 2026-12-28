# Integration Test HTTP

Integration test autentikasi menggunakan database PostgreSQL dan membuat user sementara yang akan dihapus setelah test selesai.

Jangan menjalankan test ini terhadap database production.

## Menjalankan

PowerShell:

```powershell
$env:RUN_INTEGRATION_TESTS = "true"
$env:TEST_DB_NAME = "dashboard_analitik_rs_test"
npm run test:integration
```

`TEST_DB_NAME` wajib diisi dan namanya harus mengandung `test`. Ini adalah guard agar test tidak berjalan pada database aplikasi biasa.

Jika host, port, user, atau password database test berbeda, gunakan:

```powershell
$env:TEST_DB_HOST = "127.0.0.1"
$env:TEST_DB_PORT = "5432"
$env:TEST_DB_USER = "postgres"
$env:TEST_DB_PASSWORD = "password-test"
```

Test dilewati jika `RUN_INTEGRATION_TESTS` bukan `true` atau `NODE_ENV=production`.

Test mencakup:

- login dan cookie HttpOnly;
- `/api/auth/me`;
- request tanpa cookie;
- CSRF token kosong atau salah;
- logout dengan CSRF valid;
- session `revoked_at`;
- token lama menghasilkan `SESSION_REVOKED`;
- idle timeout menghasilkan `IDLE_TIMEOUT`.
- session cleanup mempertahankan sesi aktif dan sesi dalam masa retensi audit.
