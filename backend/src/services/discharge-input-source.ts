export const DISCHARGE_INPUT_SOURCES = ['MANUAL', 'FOTO', 'DOKUMEN'] as const;

export type DischargeInputSource = typeof DISCHARGE_INPUT_SOURCES[number];
export type DischargeSourceField = 'doctor_visit_source' | 'discharge_order_source';

const SOURCE_FIELD_BY_TIMESTAMP = {
  doctor_visit_at: 'doctor_visit_source',
  discharge_order_at: 'discharge_order_source',
} as const;

export function validateDischargeInputSource(
  role: string,
  payload: Record<string, unknown>
): { status: number; error: string } | null {
  const hasSource = Object.prototype.hasOwnProperty.call(payload, 'input_source');
  const updatesMilestone = Object.keys(SOURCE_FIELD_BY_TIMESTAMP)
    .some((field) => Object.prototype.hasOwnProperty.call(payload, field));

  if (!hasSource) {
    return role === 'dokter' && updatesMilestone
      ? { status: 400, error: 'input_source wajib dikirim dengan nilai MANUAL untuk input manual Dokter.' }
      : null;
  }
  if (role !== 'dokter') {
    return { status: 403, error: 'Role ini tidak diizinkan mengirim input_source.' };
  }
  if (payload.input_source !== 'MANUAL') {
    return { status: 400, error: 'Input manual Dokter harus mengirim input_source MANUAL.' };
  }
  return null;
}

export function getDischargeInputSourceUpdates(
  role: string,
  payload: Record<string, unknown>
): Partial<Record<DischargeSourceField, DischargeInputSource | null>> {
  const updates: Partial<Record<DischargeSourceField, DischargeInputSource | null>> = {};

  Object.entries(SOURCE_FIELD_BY_TIMESTAMP).forEach(([timestampField, sourceField]) => {
    if (!Object.prototype.hasOwnProperty.call(payload, timestampField)) return;
    updates[sourceField] = payload[timestampField] && role === 'dokter'
      ? 'MANUAL'
      : null;
  });

  return updates;
}
