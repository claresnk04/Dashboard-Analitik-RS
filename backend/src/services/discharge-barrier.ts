export const MAX_RESOLUTION_NOTE_LENGTH = 500;

export type DischargeBarrierRow = {
  id_barrier: number;
  category: string;
  catatan?: string | null;
  status: string;
  resolved_at: Date | string | null;
  resolved_by?: number | null;
  resolution_note?: string | null;
};

type QueryResult = [DischargeBarrierRow[], unknown];

export type BarrierQueryExecutor = {
  query: (sql: string, params?: unknown[]) => Promise<QueryResult>;
};

export type ResolveBarrierResult =
  | { kind: 'invalid_note'; error: string }
  | { kind: 'not_found' }
  | { kind: 'forbidden'; error: string }
  | { kind: 'conflict'; error: string }
  | { kind: 'resolved'; barrier: DischargeBarrierRow; alreadyResolved: boolean };

export function canResolveDischargeBarrier(role: string, category: string): boolean {
  if (role === 'admin_it') return true;
  if (role === 'farmasi') return category === 'PHARMACY_MEDS';
  if (role === 'kasir') return category === 'INSURANCE_AUTH';
  if (role === 'dokter') return category === 'CLINICAL_PENDING';
  if (role === 'pelayanan_igd') {
    return category !== 'PHARMACY_MEDS' && category !== 'INSURANCE_AUTH';
  }
  return false;
}

export function validateResolutionNote(
  value: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: 'Catatan penyelesaian wajib diisi.' };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Catatan penyelesaian wajib diisi.' };
  }
  if (trimmed.length > MAX_RESOLUTION_NOTE_LENGTH) {
    return {
      ok: false,
      error: `Catatan penyelesaian maksimal ${MAX_RESOLUTION_NOTE_LENGTH} karakter.`,
    };
  }
  return { ok: true, value: trimmed };
}

export async function resolveDischargeBarrier(
  executor: BarrierQueryExecutor,
  barrierId: number,
  userRole: string,
  userId: number | null,
  rawResolutionNote: unknown
): Promise<ResolveBarrierResult> {
  const [barrierRows] = await executor.query(
    `SELECT id_barrier, category, catatan, status, resolved_at, resolved_by, resolution_note
     FROM public.discharge_barriers
     WHERE id_barrier = $1`,
    [barrierId]
  );
  if (barrierRows.length === 0) {
    return { kind: 'not_found' };
  }

  const barrier = barrierRows[0];
  if (!canResolveDischargeBarrier(userRole, barrier.category)) {
    return {
      kind: 'forbidden',
      error: `Role '${userRole}' tidak diizinkan menyelesaikan hambatan kategori ${barrier.category}.`,
    };
  }

  const noteValidation = validateResolutionNote(rawResolutionNote);
  if ('error' in noteValidation) {
    return { kind: 'invalid_note', error: noteValidation.error };
  }

  if (barrier.status === 'RESOLVED') {
    return { kind: 'resolved', barrier, alreadyResolved: true };
  }

  const [updatedRows] = await executor.query(
    `UPDATE public.discharge_barriers
     SET status = 'RESOLVED',
         resolved_at = NOW(),
         resolved_by = $2,
         resolution_note = $3
     WHERE id_barrier = $1 AND status = 'ACTIVE'
     RETURNING id_barrier, category, catatan, status, resolved_at, resolved_by, resolution_note`,
    [barrierId, userId, noteValidation.value]
  );
  if (updatedRows.length > 0) {
    return { kind: 'resolved', barrier: updatedRows[0], alreadyResolved: false };
  }

  const [latestRows] = await executor.query(
    `SELECT id_barrier, category, catatan, status, resolved_at, resolved_by, resolution_note
     FROM public.discharge_barriers
     WHERE id_barrier = $1`,
    [barrierId]
  );
  if (latestRows.length === 0) {
    return { kind: 'not_found' };
  }
  if (latestRows[0].status === 'RESOLVED') {
    return { kind: 'resolved', barrier: latestRows[0], alreadyResolved: true };
  }
  return { kind: 'conflict', error: 'Status hambatan tidak dapat diselesaikan.' };
}
