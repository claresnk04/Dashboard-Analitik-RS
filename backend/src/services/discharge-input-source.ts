export const DISCHARGE_INPUT_SOURCES = ['MANUAL', 'FOTO', 'DOKUMEN'] as const;

export type DischargeInputSource = typeof DISCHARGE_INPUT_SOURCES[number];
export type DischargeSourceField = 'doctor_visit_source' | 'discharge_order_source';

const SOURCE_FIELD_BY_TIMESTAMP = {
  doctor_visit_at: 'doctor_visit_source',
  discharge_order_at: 'discharge_order_source',
} as const;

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
