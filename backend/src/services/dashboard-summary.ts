export type DashboardDischargeStatus =
  | 'PENDING'
  | 'BLOCKED'
  | 'READY'
  | 'DISCHARGED';

type DischargeStatusRow = {
  status_farmasi: string;
  status_admin_bpjs: string;
  actual_discharge_at: string | Date | null;
};

type DashboardUnitStatusInput = {
  bor: number;
  waktu_tunggu: number | null;
};

export function getDashboardDischargeStatus(
  row: DischargeStatusRow
): DashboardDischargeStatus {
  if (row.actual_discharge_at) return 'DISCHARGED';
  if (row.status_farmasi === 'BLOCKED' || row.status_admin_bpjs === 'BLOCKED') {
    return 'BLOCKED';
  }
  if (row.status_farmasi === 'READY' && row.status_admin_bpjs === 'READY') {
    return 'READY';
  }
  return 'PENDING';
}

export function getDashboardUnitStatus({
  bor,
  waktu_tunggu,
}: DashboardUnitStatusInput): 'Aman' | 'Waspada' | 'Kritis' {
  if (bor > 85 || (waktu_tunggu !== null && waktu_tunggu > 5)) return 'Kritis';
  if (bor >= 75) return 'Waspada';
  return 'Aman';
}
