import assert from 'node:assert/strict';
import test from 'node:test';
import { canResolveDischargeBarrier } from '../src/services/discharge-barrier';
import {
  getDischargeInputSourceUpdates,
  validateDischargeInputSource,
} from '../src/services/discharge-input-source';
import { getDischargeEditableFields } from '../src/services/discharge-permissions';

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
