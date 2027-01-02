import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  HANDOVER_READ_ROLES,
  HANDOVER_WRITE_ROLES,
  MAX_HANDOVER_NOTE_LENGTH,
  validateHandoverNoteInput,
} from '../src/services/handover';

const ROOT = path.resolve(__dirname, '..');
const FRONTEND_SRC = path.resolve(ROOT, '..', 'frontend', 'src');

test('validasi catatan operan shift menolak input tidak valid dan menormalisasi input valid', () => {
  assert.ok('error' in validateHandoverNoteInput(undefined, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: '' }, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: '   ' }, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: 123 }, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: 'x'.repeat(MAX_HANDOVER_NOTE_LENGTH + 1) }, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: 'Valid', priority: 'HIGH' }, 'Petugas A'));
  assert.ok('error' in validateHandoverNoteInput({ note: 'Valid', shift: 'Subuh' }, 'Petugas A'));

  const valid = validateHandoverNoteInput(
    {
      note: '  Stok obat injeksi menipis; EP-2026-001 tunggu DPJP  ',
      priority: 'urgent',
      petugas: { nama: 'Budi', shift: 'Sore' },
    },
    'Fallback'
  );
  assert.ok('value' in valid);
  if ('value' in valid) {
    assert.deepEqual(valid.value, {
      note: 'Stok obat injeksi menipis; EP-2026-001 tunggu DPJP',
      priority: 'URGENT',
      shift: 'Sore',
      authorName: 'Budi',
    });
  }

  const defaults = validateHandoverNoteInput(
    { note: 'Operan rutin shift pagi.' },
    'Sari'
  );
  assert.ok('value' in defaults);
  if ('value' in defaults) {
    assert.equal(defaults.value.priority, 'NORMAL');
    assert.equal(defaults.value.shift, 'Pagi');
    assert.equal(defaults.value.authorName, 'Sari');
  }
});

test('endpoint handover-notes dilindungi RBAC dan CSRF serta memiliki migration 022', () => {
  assert.deepEqual([...HANDOVER_WRITE_ROLES], ['pelayanan_igd', 'farmasi', 'admin_it']);
  assert.ok(HANDOVER_READ_ROLES.includes('manajemen'));
  assert.ok(HANDOVER_READ_ROLES.includes('dokter'));

  const serverSource = fs.readFileSync(path.join(ROOT, 'src', 'server.ts'), 'utf8');
  const csrfIndex = serverSource.indexOf("app.use('/api', requireCsrfToken);");
  const handoverMountIndex = serverSource.indexOf("app.use('/api/handover-notes', handoverRoutes);");
  assert.ok(csrfIndex !== -1 && handoverMountIndex > csrfIndex);

  const routeSource = fs.readFileSync(path.join(ROOT, 'src', 'routes', 'handover.ts'), 'utf8');
  assert.match(routeSource, /router\.get\([\s\S]*?authorizeRoles\(\.\.\.HANDOVER_READ_ROLES\)/);
  assert.match(routeSource, /router\.post\([\s\S]*?authorizeRoles\(\.\.\.HANDOVER_WRITE_ROLES\)/);
  assert.match(routeSource, /router\.patch\([\s\S]*?authorizeRoles\(\.\.\.HANDOVER_WRITE_ROLES\)/);

  const migration = fs.readFileSync(
    path.join(ROOT, '..', 'docs', 'database', 'migrations', '022_add_shift_handover_notes.sql'),
    'utf8'
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.shift_handover_notes/);
  assert.match(migration, /'pelayanan_igd', 'farmasi', 'admin_it'/);
  assert.match(migration, /'NORMAL', 'URGENT'/);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON public\.shift_handover_notes TO dashboard_app/);
});

test('DischargeTracker menampilkan konfirmasi aksi penting, mode kartu tablet, dan tombol cepat Dokter', () => {
  const source = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'DischargeTracker.tsx'), 'utf8');
  assert.match(source, /KONFIRMASI PASIEN KELUAR/);
  assert.match(source, /tempat tidur terisi akan berkurang 1/i);
  assert.match(source, /KONFIRMASI STATUS TERHAMBAT/);
  assert.match(source, /value === 'BLOCKED'/);
  assert.match(source, /className="hidden xl:block print:block"/);
  assert.match(source, /className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:hidden print:hidden"/);
  assert.match(source, /aria-label="Catat hasil visite dokter"/);
});

test('AppShell menyediakan tombol dan modal catatan operan shift', () => {
  const appShell = fs.readFileSync(path.join(FRONTEND_SRC, 'components', 'AppShell.tsx'), 'utf8');
  const modal = fs.readFileSync(path.join(FRONTEND_SRC, 'components', 'ShiftHandoverModal.tsx'), 'utf8');
  assert.match(appShell, /<ShiftHandoverModal/);
  assert.match(appShell, /title="Catatan Operan Shift"/);
  assert.match(modal, /Catatan Operan Shift/);
  assert.match(modal, /Mendesak/);
  assert.match(modal, /Tandai Selesai/);
});

export {};

test('helper label menyediakan tooltip status dan alasan blocker yang ramah', async () => {
  const { pathToFileURL } = await import('node:url');
  const labels = await import(
    pathToFileURL(path.join(FRONTEND_SRC, 'utils', 'dischargeLabels.ts')).href
  );
  assert.match(labels.getStatusTooltip('READY'), /Siap \(READY\)/);
  assert.match(labels.getStatusTooltip('BLOCKED'), /Terhambat \(BLOCKED\)/);
  assert.match(labels.getStatusTooltip('PENDING'), /Menunggu \(PENDING\)/);
  assert.match(
    labels.getOverallStatusTooltip({
      status_farmasi: 'READY',
      status_admin_bpjs: 'READY',
      actual_discharge_at: null,
    }),
    /Siap Pulang \(READY\)/
  );
  assert.deepEqual(
    labels.getDischargeBlockerReasons({
      status_farmasi: 'PENDING',
      status_admin_bpjs: 'BLOCKED',
      actual_discharge_at: null,
    }),
    [
      'Status Farmasi belum Siap (READY)',
      'Status Admin/BPJS sedang Terhambat (BLOCKED)',
    ]
  );
  assert.deepEqual(
    labels.getDischargeBlockerReasons({
      status_farmasi: 'READY',
      status_admin_bpjs: 'READY',
      actual_discharge_at: null,
    }),
    []
  );
});

test('DischargeTracker, Beranda, dan Tempat Tidur memiliki tooltip, filter terpandu, dan alasan tombol nonaktif', () => {
  const discharge = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'DischargeTracker.tsx'), 'utf8');
  const beranda = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'BerandaPage.tsx'), 'utf8');
  const bed = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'TempatTidurPage.tsx'), 'utf8');
  const farmasi = fs.readFileSync(path.join(FRONTEND_SRC, 'pages', 'FarmasiPage.tsx'), 'utf8');

  assert.match(discharge, /Perlu Saya Tindak/);
  assert.match(discharge, /getDischargeBlockerReasons/);
  assert.match(discharge, /getOverallStatusTooltip/);
  assert.match(discharge, /getStatusTooltip/);
  assert.match(discharge, /CHECKLIST_OWNER_LABELS/);
  assert.match(discharge, /disabledReason/);
  assert.match(discharge, /text-\[15px\] font-bold text-\[#2f4518\]/);
  assert.match(beranda, /Bed Occupancy Rate/);
  assert.match(bed, /Bed Occupancy Rate/);
  assert.match(farmasi, /batas minimum/);
});
