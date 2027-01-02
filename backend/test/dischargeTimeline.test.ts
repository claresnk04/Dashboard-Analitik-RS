import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDischargeTimeline } from '../src/services/discharge-timeline';

test('membangun lini masa operasional secara kronologis tanpa data selain kode episode dan status', () => {
  const timeline = buildDischargeTimeline(
    {
      episode_code: 'EP-2026-001',
      status_admin_bpjs: 'READY',
      status_farmasi: 'READY',
      actual_discharge_at: '2026-12-30T05:00:00.000Z',
      doctor_visit_at: '2026-12-30T02:00:00.000Z',
      doctor_visit_source: 'MANUAL',
      discharge_order_at: '2026-12-30T02:30:00.000Z',
      discharge_order_source: 'DOKUMEN',
      admin_ready_at: '2026-12-30T03:20:00.000Z',
    },
    [
      {
        changed_at: '2026-12-30T03:10:00.000Z',
        old_status_farmasi: 'PENDING',
        new_status_farmasi: 'READY',
      },
      {
        changed_at: '2026-12-30T03:15:00.000Z',
        old_status_lab_penunjang: 'BLOCKED',
        new_status_lab_penunjang: 'READY',
      },
      {
        changed_at: '2026-12-30T03:25:00.000Z',
        old_status_farmasi: 'READY',
        new_status_farmasi: 'READY',
      },
    ]
  );

  assert.equal(timeline.overall_status, 'DISCHARGED');
  assert.deepEqual(timeline.events.map(({ label, at }) => [label, at]), [
    ['Visite Dokter', '2026-12-30T02:00:00.000Z'],
    ['Instruksi Pulang', '2026-12-30T02:30:00.000Z'],
    ['Farmasi siap', '2026-12-30T03:10:00.000Z'],
    ['Lab/Penunjang siap', '2026-12-30T03:15:00.000Z'],
    ['Admin/BPJS selesai', '2026-12-30T03:20:00.000Z'],
    ['Pasien dikonfirmasi keluar', '2026-12-30T05:00:00.000Z'],
  ]);
  assert.deepEqual(Object.keys(timeline).sort(), ['episode_code', 'events', 'overall_status']);
  assert.equal(timeline.events[0].source, 'MANUAL');
  assert.equal(timeline.events[1].source, 'DOKUMEN');
});

test('menghitung status keseluruhan sesuai prioritas status pulang, terhambat, siap, dan menunggu', () => {
  const baseTarget = {
    episode_code: 'EP-2026-002',
    actual_discharge_at: null,
    doctor_visit_at: null,
    discharge_order_at: null,
    admin_ready_at: null,
  };
  const emptyHistory = [];

  assert.equal(
    buildDischargeTimeline({ ...baseTarget, status_admin_bpjs: 'READY', status_farmasi: 'READY' }, emptyHistory).overall_status,
    'READY'
  );
  assert.equal(
    buildDischargeTimeline({ ...baseTarget, status_admin_bpjs: 'BLOCKED', status_farmasi: 'READY' }, emptyHistory).overall_status,
    'BLOCKED'
  );
  assert.equal(
    buildDischargeTimeline({ ...baseTarget, status_admin_bpjs: 'PENDING', status_farmasi: 'PENDING' }, emptyHistory).overall_status,
    'PENDING'
  );
});

test('timeline mencatat pembebasan tempat tidur tanpa menambahkan identitas pasien', () => {
  const timeline = buildDischargeTimeline(
    {
      episode_code: 'EP-2026-003',
      id_tt: 12,
      status_admin_bpjs: 'READY',
      status_farmasi: 'READY',
      actual_discharge_at: '2026-12-30T06:10:00.000Z',
      doctor_visit_at: null,
      discharge_order_at: null,
      admin_ready_at: null,
    },
    []
  );

  assert.deepEqual(timeline.events.map(({ type, label }) => [type, label]), [
    ['actual_discharge', 'Pasien dikonfirmasi keluar'],
    ['bed_released', 'Pasien dikonfirmasi keluar & tempat tidur dibebaskan'],
  ]);
  assert.deepEqual(Object.keys(timeline).sort(), ['episode_code', 'events', 'overall_status']);
});

test('timeline mencatat penyelesaian hambatan secara kronologis beserta catatan resolusi', () => {
  const timeline = buildDischargeTimeline(
    {
      episode_code: 'EP-2027-001',
      status_admin_bpjs: 'READY',
      status_farmasi: 'READY',
      actual_discharge_at: null,
      doctor_visit_at: '2027-01-02T01:00:00.000Z',
      discharge_order_at: '2027-01-02T01:30:00.000Z',
      admin_ready_at: '2027-01-02T03:00:00.000Z',
    },
    [],
    [
      {
        category: 'PHARMACY_MEDS',
        resolution_note: '  Obat pengganti sudah diterima perawat  ',
        resolved_at: '2027-01-02T02:00:00.000Z',
      },
      {
        category: 'LAB_PENDING',
        resolution_note: '   ',
        resolved_at: '2027-01-02T02:30:00.000Z',
      },
    ]
  );

  assert.deepEqual(
    timeline.events.map(({ type, at }) => [type, at]),
    [
      ['doctor_visit', '2027-01-02T01:00:00.000Z'],
      ['discharge_order', '2027-01-02T01:30:00.000Z'],
      ['barrier_resolved', '2027-01-02T02:00:00.000Z'],
      ['barrier_resolved', '2027-01-02T02:30:00.000Z'],
      ['admin_ready', '2027-01-02T03:00:00.000Z'],
    ]
  );
  assert.equal(timeline.events[2].label, 'Hambatan diselesaikan: Obat / Farmasi');
  assert.equal(timeline.events[2].category, 'PHARMACY_MEDS');
  assert.equal(timeline.events[2].note, 'Obat pengganti sudah diterima perawat');
  assert.equal(timeline.events[3].note, undefined);
});
