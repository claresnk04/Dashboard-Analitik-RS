import type { DischargeStatus, DischargeTarget } from '../types';

export type OverallDischargeStatus = 'PENDING' | 'READY' | 'BLOCKED' | 'DISCHARGED';

export const STATUS_LABELS: Record<DischargeStatus | string, string> = {
  PENDING: 'Menunggu',
  READY: 'Siap',
  BLOCKED: 'Terhambat',
  NA: 'Tidak Perlu',
};

export const OVERALL_STATUS_LABELS: Record<OverallDischargeStatus, string> = {
  PENDING: 'Menunggu',
  BLOCKED: 'Terhambat',
  READY: 'Siap Pulang',
  DISCHARGED: 'Sudah Pulang',
};

export function getOverallStatus(
  row: Pick<DischargeTarget, 'status_farmasi' | 'status_admin_bpjs' | 'actual_discharge_at'>
): OverallDischargeStatus {
  if (row.actual_discharge_at) {
    return 'DISCHARGED';
  }
  if (row.status_farmasi === 'BLOCKED' || row.status_admin_bpjs === 'BLOCKED') {
    return 'BLOCKED';
  }
  if (row.status_farmasi === 'READY' && row.status_admin_bpjs === 'READY') {
    return 'READY';
  }
  return 'PENDING';
}

export function getOverallStatusLabel(
  row: Pick<DischargeTarget, 'status_farmasi' | 'status_admin_bpjs' | 'actual_discharge_at'>
): string {
  return OVERALL_STATUS_LABELS[getOverallStatus(row)];
}

export function needsLabCheck(
  row: Pick<DischargeTarget, 'status_farmasi' | 'status_admin_bpjs' | 'status_lab_penunjang' | 'actual_discharge_at'>
): boolean {
  return getOverallStatus(row) === 'READY'
    && (row.status_lab_penunjang || 'PENDING') === 'PENDING';
}

export const BARRIER_LABELS: Record<string, string> = {
  CLINICAL_PENDING: 'Menunggu Dokter / Klinis',
  PHARMACY_MEDS: 'Obat / Farmasi',
  INSURANCE_AUTH: 'Admin / BPJS',
  LAB_PENDING: 'Menunggu Hasil Lab / Penunjang',
  TRANSPORT: 'Transportasi',
  TRANSPORT_PRIVATE: 'Transportasi Pribadi',
  TRANSPORT_AMBULANCE: 'Ambulans',
  FACILITY_BED_PENDING: 'Kesiapan Ruang / Tempat Tidur',
  PATIENT_NONCOMPLIANCE: 'Keluarga / Pasien',
  STAFF_COORDINATION: 'Koordinasi Petugas',
  OTHER: 'Lainnya',
};

export const DISCHARGE_FIELD_LABELS: Record<string, string> = {
  status_admin_bpjs: 'Status Admin/BPJS',
  status_farmasi: 'Status Farmasi',
  status_lab_penunjang: 'Status Lab/Penunjang',
  status_transportasi: 'Status Transportasi',
  doctor_visit_at: 'Visite Dokter',
  discharge_order_at: 'Instruksi Pulang',
  actual_discharge_at: 'Jam Keluar Aktual',
};

export const ROLE_DISPLAY_LABELS: Record<string, string> = {
  admin_it: 'Admin IT',
  pelayanan_igd: 'Perawat / Pelayanan',
  farmasi: 'Farmasi',
  kasir: 'Kasir',
  manajemen: 'Manajemen',
};

export const HIDDEN_BARRIER_CATEGORIES = new Set([
  'TRANSPORT',
  'TRANSPORT_PRIVATE',
  'TRANSPORT_AMBULANCE',
]);

export function isHiddenBarrierCategory(category?: string | null): boolean {
  if (!category) return false;
  return HIDDEN_BARRIER_CATEGORIES.has(category);
}

export function getStatusLabel(status?: string | null): string {
  if (!status) return STATUS_LABELS.PENDING;
  return STATUS_LABELS[status] || status;
}

export function getBarrierLabel(category?: string | null): string {
  if (!category) return BARRIER_LABELS.OTHER;
  return BARRIER_LABELS[category] || category;
}

export function getDischargeFieldLabel(field: string): string {
  return DISCHARGE_FIELD_LABELS[field] || field;
}

export function getRoleDisplayLabel(role?: string | null): string {
  if (!role) return '';
  return ROLE_DISPLAY_LABELS[role] || role;
}
