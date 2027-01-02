const ROLE_FIELD_WHITELIST: Record<string, readonly string[]> = {
  farmasi: ['status_farmasi'],
  kasir: ['status_admin_bpjs'],
  pelayanan_igd: [
    'status_lab_penunjang',
    'status_transportasi',
    'doctor_visit_at',
    'discharge_order_at',
    'actual_discharge_at',
  ],
  dokter: [
    'doctor_visit_at',
    'discharge_order_at',
    'doctor_visit_note',
  ],
  admin_it: [
    'status_admin_bpjs',
    'status_farmasi',
    'status_lab_penunjang',
    'status_transportasi',
    'doctor_visit_at',
    'discharge_order_at',
    'actual_discharge_at',
  ],
};

export function getDischargeEditableFields(role: string): readonly string[] {
  return ROLE_FIELD_WHITELIST[role] || [];
}
