import assert from 'node:assert/strict';
import test from 'node:test';
import { canResolveDischargeBarrier } from '../src/services/discharge-barrier';

test('resolusi barrier dibatasi berdasarkan unit dan kategori', () => {
  assert.equal(canResolveDischargeBarrier('farmasi', 'PHARMACY_MEDS'), true);
  assert.equal(canResolveDischargeBarrier('farmasi', 'INSURANCE_AUTH'), false);
  assert.equal(canResolveDischargeBarrier('kasir', 'INSURANCE_AUTH'), true);
  assert.equal(canResolveDischargeBarrier('kasir', 'PHARMACY_MEDS'), false);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'CLINICAL_PENDING'), true);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'LAB_PENDING'), true);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'PHARMACY_MEDS'), false);
  assert.equal(canResolveDischargeBarrier('pelayanan_igd', 'INSURANCE_AUTH'), false);
  assert.equal(canResolveDischargeBarrier('manajemen', 'CLINICAL_PENDING'), false);
  assert.equal(canResolveDischargeBarrier('admin_it', 'PHARMACY_MEDS'), true);
});

export {};
