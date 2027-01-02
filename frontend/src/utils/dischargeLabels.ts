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

export const STATUS_TOOLTIPS: Record<DischargeStatus | string, string> = {
  PENDING: 'Menunggu (PENDING): Unit terkait belum menyelesaikan tahap ini.',
  READY: 'Siap (READY): Tahap ini sudah selesai dan siap ke proses berikutnya.',
  BLOCKED: 'Terhambat (BLOCKED): Ada kendala yang perlu ditindaklanjuti sebelum lanjut.',
  NA: 'Tidak Perlu (NA): Tahap ini tidak diperlukan untuk episode ini.',
};

export const OVERALL_STATUS_TOOLTIPS: Record<OverallDischargeStatus, string> = {
  PENDING: 'Menunggu (PENDING): Belum semua persyaratan pulang selesai.',
  BLOCKED: 'Terhambat (BLOCKED): Ada status Farmasi atau Admin/BPJS yang terhambat.',
  READY: 'Siap Pulang (READY): Farmasi dan Admin/BPJS sudah siap; pasien dapat dikonfirmasi keluar.',
  DISCHARGED: 'Sudah Pulang: Pasien sudah dikonfirmasi keluar.',
};

export const CHECKLIST_OWNER_LABELS: Record<string, string> = {
  status_admin_bpjs: 'Kasir',
  status_farmasi: 'Farmasi',
  status_lab_penunjang: 'Perawat / Pelayanan',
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
  FACILITY_BED_PENDING: 'Kesiapan Ruang / Tempat Tidur',
  PATIENT_NONCOMPLIANCE: 'Keluarga / Pasien',
  STAFF_COORDINATION: 'Koordinasi Petugas',
  OTHER: 'Lainnya',
};

export const DISCHARGE_FIELD_LABELS: Record<string, string> = {
  status_admin_bpjs: 'Status Admin/BPJS',
  status_farmasi: 'Status Farmasi',
  status_lab_penunjang: 'Status Lab/Penunjang',
  doctor_visit_at: 'Visite Dokter',
  discharge_order_at: 'Instruksi Pulang',
  actual_discharge_at: 'Jam Keluar Aktual',
};

export const ROLE_DISPLAY_LABELS: Record<string, string> = {
  admin_it: 'Admin IT',
  pelayanan_igd: 'Perawat / Pelayanan',
  dokter: 'Dokter',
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

export function getStatusTooltip(status?: string | null): string {
  const key = status || 'PENDING';
  return STATUS_TOOLTIPS[key] || getStatusLabel(key);
}

export function getOverallStatusTooltip(
  row: Pick<DischargeTarget, 'status_farmasi' | 'status_admin_bpjs' | 'actual_discharge_at'>
): string {
  return OVERALL_STATUS_TOOLTIPS[getOverallStatus(row)];
}

export function getDischargeBlockerReasons(
  row: Pick<DischargeTarget, 'status_farmasi' | 'status_admin_bpjs' | 'actual_discharge_at'>
): string[] {
  if (row.actual_discharge_at) return [];
  const reasons: string[] = [];
  if (row.status_farmasi === 'BLOCKED') {
    reasons.push('Status Farmasi sedang Terhambat (BLOCKED)');
  } else if (row.status_farmasi !== 'READY') {
    reasons.push('Status Farmasi belum Siap (READY)');
  }
  if (row.status_admin_bpjs === 'BLOCKED') {
    reasons.push('Status Admin/BPJS sedang Terhambat (BLOCKED)');
  } else if (row.status_admin_bpjs !== 'READY') {
    reasons.push('Status Admin/BPJS belum Siap (READY)');
  }
  return reasons;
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
