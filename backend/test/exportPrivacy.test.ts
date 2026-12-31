import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

const ROOT = path.resolve(__dirname, '..');
const FRONTEND_ROOT = path.resolve(ROOT, '..', 'frontend', 'src');
const exportPrivacyPromise = import(
  pathToFileURL(path.join(FRONTEND_ROOT, 'utils', 'exportPrivacy.ts')).href
);

const PII_CASES = [
  { term: 'Nama Pasien', key: 'nama_pasien' },
  { term: 'No. RM', key: 'no_rm' },
  { term: 'NIK', key: 'nik' },
  { term: 'Alamat', key: 'alamat' },
  { term: 'Nomor Telepon', key: 'nomor_telepon' },
  { term: 'Nominal', key: 'nominal' },
  { term: 'No. SEP', key: 'no_sep' },
];

for (const { term, key } of PII_CASES) {
  test(`export privacy memblokir ${term} pada key dan label kolom`, async () => {
    const { EXPORT_PRIVACY_ERROR, validateExportColumns } = await exportPrivacyPromise;
    assert.equal(
      validateExportColumns([{ key, label: 'Kolom aman' }]),
      EXPORT_PRIVACY_ERROR
    );
    assert.equal(
      validateExportColumns([{ key: 'safe_key', label: term }]),
      EXPORT_PRIVACY_ERROR
    );
  });

  test(`export privacy memblokir ${term} pada header CSV dan summary`, async () => {
    const { EXPORT_PRIVACY_ERROR, validateExportHeaders, validateExportSummary } = await exportPrivacyPromise;
    assert.equal(validateExportHeaders([term]), EXPORT_PRIVACY_ERROR);
    assert.equal(validateExportSummary({ [term]: 'nilai' }), EXPORT_PRIVACY_ERROR);
  });
}

test('nama key dinormalisasi untuk camel case, pemisah, dan diakritik', async () => {
  const { normalizeExportKey, validateExportColumns } = await exportPrivacyPromise;
  assert.equal(normalizeExportKey('No.RM Pasien'), 'no rm pasien');
  assert.equal(normalizeExportKey('N.I.K.'), 'nik');
  assert.equal(normalizeExportKey('No. R.M.'), 'no rm');
  assert.equal(normalizeExportKey('No. S.E.P.'), 'no sep');
  assert.equal(
    validateExportColumns([{ key: 'patientName', label: 'Kolom aman' }]),
    'Ekspor diblokir karena kolom atau ringkasan berpotensi memuat data pribadi atau nominal.'
  );
  assert.equal(
    validateExportColumns([{ key: 'safe', label: 'Alamat Pasien' }]),
    'Ekspor diblokir karena kolom atau ringkasan berpotensi memuat data pribadi atau nominal.'
  );
});

test('semua caller CSV custom memakai utility ekspor bersama', () => {
  const callers = [
    ['pages/PelayananPage.tsx', 2],
    ['pages/FarmasiPage.tsx', 2],
    ['pages/TempatTidurPage.tsx', 1],
    ['utils/exportDischargeFiles.ts', 1],
  ] as const;

  for (const [relativePath, expectedCount] of callers) {
    const source = fs.readFileSync(path.join(FRONTEND_ROOT, relativePath), 'utf8');
    assert.equal(
      [...source.matchAll(/downloadValidatedCsv\(/g)].length,
      expectedCount,
      `${relativePath} harus menggunakan downloadValidatedCsv untuk semua CSV custom.`
    );
    assert.doesNotMatch(source, /URL\.createObjectURL|function escapeCsvValue/);
  }
});

test('ExportMenu memvalidasi key, label, summary, dan mengulang validasi saat download', () => {
  const source = fs.readFileSync(path.join(FRONTEND_ROOT, 'components', 'ExportMenu.tsx'), 'utf8');
  assert.match(source, /validateExportColumns\(columns\)/);
  assert.match(source, /validateExportSummary\(summary\)/);
  assert.match(source, /const currentPrivacyError = validateExportColumns\(columns\) \|\| validateExportSummary\(summary\)/);
  assert.match(source, /createValidatedCsvContent\(/);
  assert.match(source, /role="alert"/);
});

test('header hardcoded seluruh format Discharge melewati validator bersama', () => {
  const files = fs.readFileSync(path.join(FRONTEND_ROOT, 'utils', 'exportDischargeFiles.ts'), 'utf8');
  const pdf = fs.readFileSync(path.join(FRONTEND_ROOT, 'utils', 'exportDischargePdf.ts'), 'utf8');
  assert.match(files, /downloadValidatedCsv\(fileName, headers/);
  assert.match(files, /assertExportHeaders\(patientHeader\)/);
  assert.match(files, /assertExportHeaders\(barrierHeader\)/);
  assert.match(files, /assertExportHeaders\(summaryRows\.map/);
  assert.match(pdf, /\[kpiHeaders, barrierHeaders, patientHeaders\]\.forEach\(assertExportHeaders\)/);
});

function getRouteChunk(source: string, routeMarker: string): string {
  const start = source.indexOf(routeMarker);
  assert.notEqual(start, -1, `Route ${routeMarker} tidak ditemukan.`);
  const nextRoute = source.indexOf('\nrouter.', start + routeMarker.length);
  return source.slice(start, nextRoute < 0 ? source.length : nextRoute);
}

test('endpoint export backend memakai field allowlist dan tidak mengirim audit JSON mentah', () => {
  const modules = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'modules.ts'), 'utf8');
  const farmasi = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'farmasi.ts'), 'utf8');
  const pelayananExport = getRouteChunk(modules, "router.get('/pelayanan/export'");
  const pelayananHistoryExport = getRouteChunk(modules, "router.get('/pelayanan/riwayat/export'");
  const bedList = getRouteChunk(modules, "router.get('/tempat-tidur'");
  const bedHistoryExport = getRouteChunk(modules, "router.get('/tempat-tidur/riwayat/export'");
  const pharmacyList = getRouteChunk(modules, "router.get('/farmasi'");
  const pharmacyTransactionExport = getRouteChunk(farmasi, "router.get('/transaksi/export'");
  const transactionSelect = farmasi.match(/const TRANSACTION_SELECT = `([\s\S]*?)`;/)?.[1];
  assert.ok(transactionSelect);

  for (const route of [
    pelayananExport,
    pelayananHistoryExport,
    bedList,
    bedHistoryExport,
    pharmacyList,
    pharmacyTransactionExport,
  ]) {
    assert.doesNotMatch(route, /SELECT\s+\*/i);
  }
  assert.match(pelayananExport, /SELECT k\.id_kunjungan[\s\S]*k\.jumlah_pasien/);
  assert.match(bedList, /SELECT t\.id_tt[\s\S]*t\.total_kapasitas, t\.terisi/);
  assert.match(pharmacyList, /SELECT id_item, nama_item, kategori, satuan, jumlah, stock_threshold/);
  assert.match(pharmacyTransactionExport, /\$\{TRANSACTION_SELECT\}/);
  assert.match(transactionSelect, /SELECT t\.id_transaksi, t\.id_item, l\.nama_item, l\.satuan/);
  assert.doesNotMatch(transactionSelect, /SELECT\s+\*/i);
  assert.doesNotMatch(pharmacyTransactionExport, /data_lama|data_baru/);
  assert.doesNotMatch(pelayananHistoryExport, /a\.data_lama|a\.data_baru\s*,/);
  assert.doesNotMatch(bedHistoryExport, /a\.data_lama|a\.data_baru\s*,/);
});
