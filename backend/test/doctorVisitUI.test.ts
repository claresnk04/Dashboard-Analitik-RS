import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getDischargeInputSourceUpdates } from '../src/services/discharge-input-source';
import { getDischargeEditableFields } from '../src/services/discharge-permissions';

const ROUTE_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../src/routes/dischargeRoutes.ts'),
  'utf8'
);
const DOCTOR_UI_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/src/pages/DischargeTracker.tsx'),
  'utf8'
);

test('role Dokter melihat tombol dan modal khusus hasil visite', () => {
  assert.match(
    DOCTOR_UI_SOURCE,
    /userRole === 'dokter' && \(\s*<Button[\s\S]*?Catat Hasil Visite/
  );
  assert.match(
    DOCTOR_UI_SOURCE,
    /userRole === 'dokter' && doctorVisitModal && \([\s\S]*?role="dialog"[\s\S]*?aria-labelledby="doctor-visit-title"/
  );
});

test('tabel Dokter menampilkan waktu ringkas, bukan input datetime-local', () => {
  const doctorCellStart = DOCTOR_UI_SOURCE.indexOf(') : userRole === \'dokter\' ? (');
  const doctorCellEnd = DOCTOR_UI_SOURCE.indexOf(') : canEditField(field.key) ? (', doctorCellStart);

  assert.notEqual(doctorCellStart, -1);
  assert.notEqual(doctorCellEnd, -1);
  const doctorCell = DOCTOR_UI_SOURCE.slice(doctorCellStart, doctorCellEnd);
  assert.match(doctorCell, /formatTimelineTime\(row\[field\.key\]\)/);
  assert.doesNotMatch(doctorCell, /datetime-local|<input/);
});

test('input manual mengirim kedua timestamp, catatan, dan source MANUAL', () => {
  const handlerStart = DOCTOR_UI_SOURCE.indexOf('const saveDoctorVisit = async');
  const handlerEnd = DOCTOR_UI_SOURCE.indexOf('const uploadDoctorVisitAttachment = async', handlerStart);
  const manualHandler = DOCTOR_UI_SOURCE.slice(handlerStart, handlerEnd);

  assert.match(manualHandler, /doctor_visit_at:\s*doctorVisitAt/);
  assert.match(manualHandler, /discharge_order_at:\s*dischargeOrderAt/);
  assert.match(manualHandler, /doctor_visit_note:\s*doctorVisitModal\.doctorVisitNote\.trim\(\)/);
  assert.match(manualHandler, /\{\s*\.\.\.payload,\s*input_source:\s*'MANUAL'\s*\}/);
});

test('Dokter tidak dapat mengubah status Farmasi, Admin/BPJS, atau Lab', () => {
  assert.match(DOCTOR_UI_SOURCE, /dokter:\s*\{[\s\S]*?editableFields:\s*\[\]/);
  assert.deepEqual(getDischargeEditableFields('dokter'), [
    'doctor_visit_at',
    'discharge_order_at',
    'doctor_visit_note',
  ]);
  for (const field of ['status_farmasi', 'status_admin_bpjs', 'status_lab_penunjang']) {
    assert.equal(getDischargeEditableFields('dokter').includes(field), false);
  }
});

test('Foto/Dokumen tidak mengirim file saat backend belum tersedia', () => {
  const handlerStart = DOCTOR_UI_SOURCE.indexOf('const uploadDoctorVisitAttachment = async');
  const handlerEnd = DOCTOR_UI_SOURCE.indexOf('const canEditField =', handlerStart);
  const uploadHandler = DOCTOR_UI_SOURCE.slice(handlerStart, handlerEnd);
  const unavailableGuard = uploadHandler.indexOf('if (usingMock)');
  const formDataCreation = uploadHandler.indexOf('new FormData()');
  const request = uploadHandler.indexOf('apiClient.post(');

  assert.notEqual(unavailableGuard, -1);
  assert.ok(unavailableGuard < formDataCreation);
  assert.ok(formDataCreation < request);
  assert.match(
    DOCTOR_UI_SOURCE,
    /disabled=\{saving \|\| usingMock \|\| !doctorVisitModal\.targetId \|\| !doctorVisitModal\.file\}/
  );
});

test('backend menyimpan source MANUAL untuk timestamp yang dikirim Dokter', () => {
  const updates = getDischargeInputSourceUpdates('dokter', {
    doctor_visit_at: '2026-12-31T03:00:00.000Z',
    discharge_order_at: '2026-12-31T03:30:00.000Z',
    input_source: 'MANUAL',
  });

  assert.deepEqual(updates, {
    doctor_visit_source: 'MANUAL',
    discharge_order_source: 'MANUAL',
  });
  assert.match(ROUTE_SOURCE, /getDischargeInputSourceUpdates\(userRole, req\.body \|\| \{\}\)/);
  assert.match(
    ROUTE_SOURCE,
    /Object\.entries\(sourceUpdates\)\.forEach\(\(\[field, source\]\) => \{[\s\S]*?values\.push\(source\)/
  );
});
