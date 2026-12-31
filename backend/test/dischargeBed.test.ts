import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  updateDischargeConfirmation,
  type DischargeTargetRow,
} from '../src/services/discharge-bed';

const ROUTE_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../src/routes/dischargeRoutes.ts'),
  'utf8'
);
const DISCHARGE_UI_SOURCE = fs.readFileSync(
  path.resolve(__dirname, '../../frontend/src/pages/DischargeTracker.tsx'),
  'utf8'
);

function createConnection(initialTarget: DischargeTargetRow | null, bedExists = true) {
  let target = initialTarget ? { ...initialTarget } : null;
  const queries: string[] = [];
  let commits = 0;
  let rollbacks = 0;
  let targetUpdates = 0;
  let bedUpdates = 0;

  const connection = {
    async beginTransaction() {},
    async query(
      sql: string,
      params: unknown[] = []
    ): Promise<[Record<string, unknown>[], unknown]> {
      queries.push(sql);
      if (sql.includes('FROM public.discharge_targets')) {
        return [target ? [{ ...target }] : [], {}];
      }
      if (sql.includes('UPDATE public.discharge_targets')) {
        targetUpdates += 1;
        target = {
          ...target,
          actual_discharge_at: new Date('2026-12-30T06:00:00.000Z'),
          updated_by: params[0],
        };
        return [[{ ...target }], {}];
      }
      if (sql.includes('UPDATE public.tempat_tidur')) {
        bedUpdates += 1;
        return [
          bedExists
            ? [{ id_tt: target?.id_tt ?? null, actual_discharge_at: null }]
            : [],
          {},
        ];
      }
      return [[], {}];
    },
    async commit() {
      commits += 1;
    },
    async rollback() {
      rollbacks += 1;
    },
  };
  return {
    connection,
    queries,
    target: () => target,
    counts: () => ({ commits, rollbacks, targetUpdates, bedUpdates }),
  };
}

for (const [status, statusFarmasi, statusAdmin] of [
  ['PENDING', 'READY', 'PENDING'],
  ['BLOCKED', 'READY', 'BLOCKED'],
] as const) {
  test(`confirmation rejects ${status} targets without changing target or bed`, async () => {
    const fake = createConnection({
      id_target: 9,
      id_tt: 4,
      status_farmasi: statusFarmasi,
      status_admin_bpjs: statusAdmin,
      actual_discharge_at: null,
    });

    const result = await updateDischargeConfirmation(fake.connection, 9, 4, 'Kasir', true);

    assert.deepEqual(result, { kind: 'not_ready' });
    assert.equal(fake.counts().commits, 0);
    assert.equal(fake.counts().rollbacks, 1);
    assert.equal(fake.counts().targetUpdates, 0);
    assert.equal(fake.counts().bedUpdates, 0);
    assert.equal(fake.target()?.actual_discharge_at, null);
    assert.match(fake.queries[0], /FOR UPDATE/);
  });
}

test('confirmation decrements a linked bed exactly once, including repeat requests', async () => {
  const fake = createConnection({
    id_target: 10,
    id_tt: 5,
    status_farmasi: 'READY',
    status_admin_bpjs: 'READY',
    actual_discharge_at: null,
  });

  const first = await updateDischargeConfirmation(fake.connection, 10, 4, 'Perawat', true);
  const second = await updateDischargeConfirmation(fake.connection, 10, 4, 'Perawat', true);

  assert.equal(first.kind, 'updated');
  if (first.kind === 'updated') {
    assert.equal(first.bedReleased, true);
    assert.equal(first.alreadyConfirmed, false);
  }
  assert.equal(second.kind, 'updated');
  if (second.kind === 'updated') {
    assert.equal(second.bedReleased, false);
    assert.equal(second.alreadyConfirmed, true);
  }
  assert.equal(fake.counts().bedUpdates, 1);
  assert.equal(fake.counts().commits, 2);
  assert.ok(fake.queries.some((sql) => sql.includes('GREATEST(terisi - 1, 0)')));
});

test('bed release failure rolls back the discharge confirmation', async () => {
  const fake = createConnection({
    id_target: 11,
    id_tt: 6,
    status_farmasi: 'READY',
    status_admin_bpjs: 'READY',
    actual_discharge_at: null,
  }, false);

  await assert.rejects(
    updateDischargeConfirmation(fake.connection, 11, 4, 'Perawat', true),
    /Tempat tidur 6 tidak ditemukan/
  );
  assert.equal(fake.counts().commits, 0);
  assert.equal(fake.counts().rollbacks, 1);
});

test('unlinked target confirms without updating bed occupancy', async () => {
  const fake = createConnection({
    id_target: 12,
    id_tt: null,
    status_farmasi: 'READY',
    status_admin_bpjs: 'READY',
    actual_discharge_at: null,
  });

  const result = await updateDischargeConfirmation(fake.connection, 12, 4, 'Perawat', true);

  assert.equal(result.kind, 'updated');
  assert.equal(fake.counts().bedUpdates, 0);
  assert.equal(fake.counts().commits, 1);
});

test('route memetakan status selain READY menjadi HTTP 409', () => {
  assert.match(
    ROUTE_SOURCE,
    /result\.kind === 'not_ready'[\s\S]*?res\.status\(409\)\.json\([\s\S]*?belum berstatus READY/
  );
});

test('konfirmasi hanya tersedia untuk role berwenang dan target READY di semua tampilan', () => {
  assert.match(
    DISCHARGE_UI_SOURCE,
    /canConfirmDischarge && getOverallStatus\(row\) === 'READY' \? \([\s\S]*?Konfirmasi Pasien Keluar/
  );
  assert.match(
    DISCHARGE_UI_SOURCE,
    /canConfirmDischarge && getOverallStatus\(row\) === 'READY' && \([\s\S]*?Konfirmasi Pasien Keluar/
  );
  assert.match(
    DISCHARGE_UI_SOURCE,
    /canConfirmDischarge[\s\S]*?detailModal\.target[\s\S]*?getOverallStatus\(detailModal\.target\) === 'READY'/
  );
  assert.match(
    DISCHARGE_UI_SOURCE,
    /if \(!canConfirmDischarge \|\| getOverallStatus\(row\) !== 'READY'\) return;/
  );
});
