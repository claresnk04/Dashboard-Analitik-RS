import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDashboardDischargeStatus,
  getDashboardUnitStatus,
} from '../src/services/dashboard-summary';

test('discharge status follows actual discharge and readiness precedence', () => {
  assert.equal(getDashboardDischargeStatus({
    status_farmasi: 'BLOCKED',
    status_admin_bpjs: 'READY',
    actual_discharge_at: '2025-01-01T10:00:00Z',
  }), 'DISCHARGED');
  assert.equal(getDashboardDischargeStatus({
    status_farmasi: 'READY',
    status_admin_bpjs: 'BLOCKED',
    actual_discharge_at: null,
  }), 'BLOCKED');
  assert.equal(getDashboardDischargeStatus({
    status_farmasi: 'READY',
    status_admin_bpjs: 'READY',
    actual_discharge_at: null,
  }), 'READY');
  assert.equal(getDashboardDischargeStatus({
    status_farmasi: 'READY',
    status_admin_bpjs: 'PENDING',
    actual_discharge_at: null,
  }), 'PENDING');
});

test('unit status flags high occupancy and waiting time', () => {
  assert.equal(getDashboardUnitStatus({ bor: 86, waktu_tunggu: 2 }), 'Kritis');
  assert.equal(getDashboardUnitStatus({ bor: 75, waktu_tunggu: 2 }), 'Waspada');
  assert.equal(getDashboardUnitStatus({ bor: 40, waktu_tunggu: 6 }), 'Kritis');
  assert.equal(getDashboardUnitStatus({ bor: 40, waktu_tunggu: 2 }), 'Aman');
});
