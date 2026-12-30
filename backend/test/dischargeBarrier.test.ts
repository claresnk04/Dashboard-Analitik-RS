import assert from 'node:assert/strict';
import test from 'node:test';
import { canResolveDischargeBarrier } from '../src/services/discharge-barrier';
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

test('field checklist dokter hanya mengizinkan jam visite dan instruksi pulang', () => {
  assert.deepEqual(getDischargeEditableFields('dokter'), [
    'doctor_visit_at',
    'discharge_order_at',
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

export {};
