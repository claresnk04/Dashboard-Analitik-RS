import { getDashboardDischargeStatus } from './dashboard-summary';

export type DischargeTargetRow = Record<string, unknown> & {
  id_tt: number | null;
  status_farmasi: string;
  status_admin_bpjs: string;
  actual_discharge_at: string | Date | null;
};

type TransactionConnection = {
  beginTransaction(): Promise<unknown>;
  query(
    sql: string,
    params?: unknown[]
  ): Promise<[Record<string, unknown>[], unknown]>;
  commit(): Promise<unknown>;
  rollback(): Promise<unknown>;
};

type DischargeConfirmationResult =
  | { kind: 'not_found' }
  | { kind: 'conflict' }
  | { kind: 'not_ready' }
  | {
    kind: 'updated';
    target: DischargeTargetRow;
    bedReleased: boolean;
    alreadyConfirmed: boolean;
  };

export async function updateDischargeConfirmation(
  connection: TransactionConnection,
  targetId: number,
  actorId: number,
  actorName: string,
  isConfirmed: boolean
): Promise<DischargeConfirmationResult> {
  await connection.beginTransaction();
  try {
    const [targetRows] = await connection.query(
      `SELECT *
       FROM public.discharge_targets
       WHERE id_target = ?
       FOR UPDATE`,
      [targetId]
    );
    const target = targetRows[0] as DischargeTargetRow | undefined;
    if (!target) {
      await connection.rollback();
      return { kind: 'not_found' };
    }

    const alreadyConfirmed = Boolean(target.actual_discharge_at);
    if (alreadyConfirmed && isConfirmed) {
      await connection.commit();
      return { kind: 'updated', target, bedReleased: false, alreadyConfirmed: true };
    }
    if (alreadyConfirmed && !isConfirmed && target.id_tt !== null) {
      await connection.rollback();
      return { kind: 'conflict' };
    }
    if (isConfirmed && getDashboardDischargeStatus(target) !== 'READY') {
      await connection.rollback();
      return { kind: 'not_ready' };
    }

    const [updatedTargets] = await connection.query(
      `UPDATE public.discharge_targets
       SET actual_discharge_at = ${isConfirmed ? 'NOW()' : 'NULL'},
           updated_by = ?,
           updated_at = NOW()
       WHERE id_target = ?
       RETURNING *`,
      [actorId, targetId]
    );
    const updatedTarget = updatedTargets[0] as DischargeTargetRow | undefined;
    if (!updatedTarget) {
      throw new Error('Target discharge tidak ditemukan saat konfirmasi.');
    }

    const bedReleased = isConfirmed && target.id_tt !== null;
    if (bedReleased) {
      await connection.query(
        `SELECT set_config('app.audit_user', ?, TRUE)`,
        [actorName]
      );
      const [updatedBeds] = await connection.query(
        `UPDATE public.tempat_tidur
         SET terisi = GREATEST(terisi - 1, 0),
             tanggal_update = CURRENT_DATE,
             updated_by = ?,
             updated_at = NOW()
         WHERE id_tt = ?
         RETURNING id_tt`,
        [actorName, target.id_tt]
      );
      if (updatedBeds.length === 0) {
        throw new Error(`Tempat tidur ${target.id_tt} tidak ditemukan saat konfirmasi.`);
      }
    }

    await connection.commit();
    return {
      kind: 'updated',
      target: updatedTarget,
      bedReleased,
      alreadyConfirmed: false,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  }
}
