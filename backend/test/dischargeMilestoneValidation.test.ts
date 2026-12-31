import assert from 'node:assert/strict';
import test from 'node:test';
import { validateDischargeMilestones } from '../src/services/discharge-milestone-validation';

const NOW = Date.parse('2026-12-31T04:00:00.000Z');
const VISIT = '2026-12-31T03:00:00.000Z';
const ORDER = '2026-12-31T03:30:00.000Z';

test('instruksi pulang harus sama atau lebih baru dari waktu visite', () => {
  assert.equal(
    validateDischargeMilestones({ doctor_visit_at: VISIT, discharge_order_at: ORDER }, {}, NOW),
    null
  );
  assert.equal(
    validateDischargeMilestones(
      { doctor_visit_at: VISIT, discharge_order_at: VISIT },
      {},
      NOW
    ),
    null
  );
  assert.equal(
    validateDischargeMilestones(
      { doctor_visit_at: VISIT, discharge_order_at: '2026-12-31T02:59:59.000Z' },
      {},
      NOW
    ),
    'Instruksi pulang tidak boleh lebih awal dari visite.'
  );
});

test('waktu visite dan instruksi pulang tidak boleh berada di masa depan', () => {
  assert.equal(
    validateDischargeMilestones(
      { doctor_visit_at: '2026-12-31T04:00:00.001Z' },
      {},
      NOW
    ),
    'Waktu visite tidak boleh berada di masa depan.'
  );
  assert.equal(
    validateDischargeMilestones(
      { discharge_order_at: '2026-12-31T04:00:00.001Z' },
      {},
      NOW
    ),
    'Waktu instruksi pulang tidak boleh berada di masa depan.'
  );
});

test('pembaruan sebagian divalidasi terhadap waktu milestone yang sudah tersimpan', () => {
  assert.equal(
    validateDischargeMilestones(
      { doctor_visit_at: '2026-12-31T03:45:00.000Z' },
      { discharge_order_at: ORDER },
      NOW
    ),
    'Instruksi pulang tidak boleh lebih awal dari visite.'
  );
  assert.equal(
    validateDischargeMilestones(
      { discharge_order_at: null },
      { doctor_visit_at: VISIT },
      NOW
    ),
    null
  );
});

test('tanggal milestone yang tidak valid ditolak', () => {
  assert.equal(
    validateDischargeMilestones({ doctor_visit_at: 'bukan-timestamp' }, {}, NOW),
    'Waktu visite tidak valid.'
  );
});
