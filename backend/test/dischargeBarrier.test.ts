import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_RESOLUTION_NOTE_LENGTH,
  canResolveDischargeBarrier,
  resolveDischargeBarrier,
  validateResolutionNote,
  type DischargeBarrierRow,
} from '../src/services/discharge-barrier';
import {
  getDischargeInputSourceUpdates,
  validateDischargeInputSource,
} from '../src/services/discharge-input-source';
import { getDischargeEditableFields } from '../src/services/discharge-permissions';

const ROUTE_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../src/routes/dischargeRoutes.ts'),
  'utf8'
);
const DISCHARGE_UI_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/src/pages/DischargeTracker.tsx'),
  'utf8'
);

function createBarrierExecutor(
  initialBarrier: DischargeBarrierRow | null,
  options: { updateReturnsEmpty?: boolean; latestBarrier?: DischargeBarrierRow | null } = {}
) {
  let barrier = initialBarrier ? { ...initialBarrier } : null;
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  let updateCalls = 0;

  const executor = {
    async query(sql: string, params: unknown[] = []): Promise<[DischargeBarrierRow[], unknown]> {
      queries.push({ sql, params });
      if (sql.includes('FROM public.discharge_barriers')) {
        if (updateCalls > 0 && 'latestBarrier' in options) {
          return [options.latestBarrier ? [{ ...options.latestBarrier }] : [], {}];
        }
        return [barrier ? [{ ...barrier }] : [], {}];
      }
      if (sql.includes('UPDATE public.discharge_barriers')) {
        updateCalls += 1;
        if (options.updateReturnsEmpty) {
          return [[], {}];
        }
        barrier = {
          ...barrier!,
          status: 'RESOLVED',
          resolved_at: '2027-01-02T03:00:00.000Z',
          resolved_by: params[1] as number | null,
          resolution_note: params[2] as string,
        };
        return [[{ ...barrier }], {}];
      }
      return [[], {}];
    },
  };

  return {
    executor,
    queries,
    getBarrier: () => barrier,
    getUpdateCalls: () => updateCalls,
  };
}

test('resolusi barrier dibatasi berdasarkan unit dan kategori', () => {
  assert.equal(canResolveDischargeBarrier('farmasi', 'PHARMACY_MEDS'), true);
  assert.equal(canResolveDischargeBarrier('farmasi', 'INSURANCE_AUTH'), false);
  assert.equal(canResolveDischargeBarrier('kasir', 'INSURANCE_AUTH'), true);
  assert.equal(canResolveDischargeBarrier('kasir', 'PHARMACY_MEDS'), false);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'CLINICAL_PENDING'), true);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'LAB_PENDING'), true);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'PHARMACY_MEDS'), false);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'INSURANCE_AUTH'), false);
  assert.equal(canResolveDischargeBarrier('dokter', 'CLINICAL_PENDING'), true);
  assert.equal(canResolveDischargeBarrier('dokter', 'LAB_PENDING'), false);
  assert.equal(canResolveDischargeBarrier('dokter', 'PHARMACY_MEDS'), false);
  assert.equal(canResolveDischargeBarrier('manajemen', 'CLINICAL_PENDING'), false);
  assert.equal(canResolveDischargeBarrier('admin_it', 'PHARMACY_MEDS'), true);
});

test('validasi catatan penyelesaian menolak kosong, non-string, dan melebihi batas panjang', () => {
  assert.equal(validateResolutionNote(undefined).ok, false);
  assert.equal(validateResolutionNote(null).ok, false);
  assert.equal(validateResolutionNote(123).ok, false);
  assert.equal(validateResolutionNote({}).ok, false);
  assert.equal(validateResolutionNote('').ok, false);
  assert.equal(validateResolutionNote('   \n\t  ').ok, false);
  assert.equal(validateResolutionNote('a'.repeat(MAX_RESOLUTION_NOTE_LENGTH + 1)).ok, false);

  const exactMax = validateResolutionNote('b'.repeat(MAX_RESOLUTION_NOTE_LENGTH));
  assert.equal(exactMax.ok, true);

  const trimmed = validateResolutionNote('  Obat pengganti sudah diterima perawat  ');
  assert.deepEqual(trimmed, {
    ok: true,
    value: 'Obat pengganti sudah diterima perawat',
  });
});

test('resolveDischargeBarrier menyimpan catatan resolusi dan aktor untuk role yang berwenang', async () => {
  const fake = createBarrierExecutor({
    id_barrier: 42,
    category: 'PHARMACY_MEDS',
    catatan: 'Obat stok kosong di depo',
    status: 'ACTIVE',
    resolved_at: null,
    resolved_by: null,
    resolution_note: null,
  });

  const result = await resolveDischargeBarrier(
    fake.executor,
    42,
    'farmasi',
    7,
    '  Obat pengganti sudah diterima perawat  '
  );

  assert.equal(result.kind, 'resolved');
  if (result.kind === 'resolved') {
    assert.equal(result.alreadyResolved, false);
    assert.equal(result.barrier.status, 'RESOLVED');
    assert.equal(result.barrier.resolved_by, 7);
    assert.equal(result.barrier.resolution_note, 'Obat pengganti sudah diterima perawat');
    assert.ok(result.barrier.resolved_at);
  }
  assert.equal(fake.getUpdateCalls(), 1);
  const updateQuery = fake.queries.find((q) => q.sql.includes('UPDATE public.discharge_barriers'));
  assert.ok(updateQuery);
  assert.match(updateQuery.sql, /resolution_note = \$3/);
  assert.match(updateQuery.sql, /resolved_by = \$2/);
  assert.match(updateQuery.sql, /status = 'ACTIVE'/);
  assert.deepEqual(updateQuery.params, [42, 7, 'Obat pengganti sudah diterima perawat']);
});

test('resolveDischargeBarrier menolak catatan tidak valid tanpa menjalankan UPDATE', async () => {
  const fake = createBarrierExecutor({
    id_barrier: 43,
    category: 'INSURANCE_AUTH',
    status: 'ACTIVE',
    resolved_at: null,
  });

  for (const invalidNote of [undefined, '', '   ', 'x'.repeat(MAX_RESOLUTION_NOTE_LENGTH + 1)]) {
    const result = await resolveDischargeBarrier(fake.executor, 43, 'kasir', 9, invalidNote);
    assert.equal(result.kind, 'invalid_note');
  }
  assert.equal(fake.getUpdateCalls(), 0);
});

test('resolveDischargeBarrier menegakkan RBAC sebelum validasi catatan dan UPDATE', async () => {
  const cases: Array<[string, string]> = [
    ['farmasi', 'INSURANCE_AUTH'],
    ['kasir', 'PHARMACY_MEDS'],
    ['dokter', 'LAB_PENDING'],
    ['pelayanan_igd', 'PHARMACY_MEDS'],
    ['pelayanan_igd', 'INSURANCE_AUTH'],
    ['manajemen', 'CLINICAL_PENDING'],
  ];

  for (const [role, category] of cases) {
    const fake = createBarrierExecutor({
      id_barrier: 50,
      category,
      status: 'ACTIVE',
      resolved_at: null,
    });
    const result = await resolveDischargeBarrier(fake.executor, 50, role, 1, '');
    assert.equal(result.kind, 'forbidden', `${role} seharusnya ditolak untuk ${category}`);
    assert.equal(fake.getUpdateCalls(), 0);
  }
});

test('resolveDischargeBarrier mengembalikan not_found jika hambatan tidak ada', async () => {
  const fake = createBarrierExecutor(null);
  const result = await resolveDischargeBarrier(
    fake.executor,
    999,
    'admin_it',
    1,
    'Sudah diselesaikan'
  );
  assert.deepEqual(result, { kind: 'not_found' });
  assert.equal(fake.getUpdateCalls(), 0);
});

test('resolveDischargeBarrier bersifat idempoten tanpa menimpa catatan resolusi awal', async () => {
  const fake = createBarrierExecutor({
    id_barrier: 60,
    category: 'CLINICAL_PENDING',
    catatan: 'Menunggu DPJP',
    status: 'RESOLVED',
    resolved_at: '2027-01-02T01:00:00.000Z',
    resolved_by: 3,
    resolution_note: 'DPJP sudah visite dan menandatangani resume',
  });

  const result = await resolveDischargeBarrier(
    fake.executor,
    60,
    'dokter',
    5,
    'Percobaan ulang'
  );

  assert.equal(result.kind, 'resolved');
  if (result.kind === 'resolved') {
    assert.equal(result.alreadyResolved, true);
    assert.equal(result.barrier.resolution_note, 'DPJP sudah visite dan menandatangani resume');
    assert.equal(result.barrier.resolved_by, 3);
  }
  assert.equal(fake.getUpdateCalls(), 0);
});

test('resolveDischargeBarrier menangani race condition saat sudah diselesaikan request lain', async () => {
  const fake = createBarrierExecutor(
    {
      id_barrier: 70,
      category: 'LAB_PENDING',
      status: 'ACTIVE',
      resolved_at: null,
    },
    {
      updateReturnsEmpty: true,
      latestBarrier: {
        id_barrier: 70,
        category: 'LAB_PENDING',
        status: 'RESOLVED',
        resolved_at: '2027-01-02T02:00:00.000Z',
        resolved_by: 11,
        resolution_note: 'Hasil lab sudah keluar',
      },
    }
  );

  const result = await resolveDischargeBarrier(
    fake.executor,
    70,
    'pelayanan_igd',
    12,
    'Catatan duplikat'
  );

  assert.equal(result.kind, 'resolved');
  if (result.kind === 'resolved') {
    assert.equal(result.alreadyResolved, true);
    assert.equal(result.barrier.resolution_note, 'Hasil lab sudah keluar');
  }
});

test('route resolve memetakan status validasi, RBAC, dan menampilkan data resolusi ke timeline', () => {
  assert.match(ROUTE_SOURCE, /resolveDischargeBarrier\([\s\S]*?req\.body\?\.resolution_note/);
  assert.match(ROUTE_SOURCE, /result\.kind === 'forbidden'[\s\S]*?status\(403\)/);
  assert.match(ROUTE_SOURCE, /result\.kind === 'invalid_note'[\s\S]*?status\(400\)/);
  assert.match(ROUTE_SOURCE, /result\.kind === 'not_found'[\s\S]*?status\(404\)/);
  assert.match(ROUTE_SOURCE, /result\.kind === 'conflict'[\s\S]*?status\(409\)/);
  assert.match(ROUTE_SOURCE, /FROM public\.discharge_barriers_audit a/);
  assert.match(ROUTE_SOURCE, /buildDischargeTimeline\(targetRows\[0\], statusChanges, resolvedBarriers\)/);
  assert.match(DISCHARGE_UI_SOURCE, /SELESAIKAN HAMBATAN/);
  assert.match(DISCHARGE_UI_SOURCE, /Obat pengganti sudah diterima perawat/);
  assert.match(DISCHARGE_UI_SOURCE, /Catatan pelaporan/);
  assert.match(DISCHARGE_UI_SOURCE, /Catatan penyelesaian/);
  assert.match(DISCHARGE_UI_SOURCE, /resolution_note:\s*trimmedNote/);
});

test('field checklist dokter hanya mengizinkan visite, instruksi, dan catatan hasil visite', () => {
  assert.deepEqual(getDischargeEditableFields('dokter'), [
    'doctor_visit_at',
    'discharge_order_at',
    'doctor_visit_note',
  ]);
  assert.deepEqual(getDischargeEditableFields('pelayanan_igd'), [
    'status_lab_penunjang',
    'status_transportasi',
    'doctor_visit_at',
    'discharge_order_at',
    'actual_discharge_at',
  ]);
  assert.deepEqual(getDischargeEditableFields('unknown-role'), []);
});

test('sumber input dikelola backend per timestamp dan perubahan role non-dokter menghapus sumber lama', () => {
  assert.deepEqual(
    getDischargeInputSourceUpdates('dokter', {
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
      discharge_order_at: '2026-12-30T02:30:00.000Z',
      doctor_visit_source: 'FOTO',
    }),
    {
      doctor_visit_source: 'MANUAL',
      discharge_order_source: 'MANUAL',
    }
  );
  assert.deepEqual(
    getDischargeInputSourceUpdates('dokter', { doctor_visit_at: null }),
    { doctor_visit_source: null }
  );
  assert.deepEqual(
    getDischargeInputSourceUpdates('pelayanan_igd', { discharge_order_at: '2026-12-30T02:30:00.000Z' }),
    { discharge_order_source: null }
  );
});

test('request Dokter harus menyatakan MANUAL dan role lain tidak boleh mengirim sumber eksplisit', () => {
  assert.equal(
    validateDischargeInputSource('dokter', {
      input_source: 'MANUAL',
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
    }),
    null
  );
  assert.deepEqual(
    validateDischargeInputSource('dokter', { doctor_visit_at: '2026-12-30T02:00:00.000Z' }),
    {
      status: 400,
      error: 'input_source wajib dikirim dengan nilai MANUAL untuk input manual Dokter.',
    }
  );
  assert.equal(
    validateDischargeInputSource('dokter', {
      input_source: 'FOTO',
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
    })?.status,
    400
  );
  assert.equal(
    validateDischargeInputSource('pelayanan_igd', {
      input_source: 'MANUAL',
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
    })?.status,
    403
  );
  assert.equal(
    validateDischargeInputSource('pelayanan_igd', {
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
    }),
    null
  );
});

export {};
