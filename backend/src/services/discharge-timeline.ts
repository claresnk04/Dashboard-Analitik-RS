export type DischargeOverallStatus = 'PENDING' | 'BLOCKED' | 'READY' | 'DISCHARGED';
export type DischargeTimelineSource = 'MANUAL' | 'FOTO' | 'DOKUMEN';

export type DischargeTimelineEvent = {
  type:
    | 'doctor_visit'
    | 'discharge_order'
    | 'pharmacy_ready'
    | 'admin_ready'
    | 'lab_ready'
    | 'barrier_resolved'
    | 'actual_discharge'
    | 'bed_released';
  label: string;
  at: string;
  source?: DischargeTimelineSource;
  category?: string;
  note?: string;
};

const BARRIER_EVENT_LABELS: Record<string, string> = {
  CLINICAL_PENDING: 'Menunggu Dokter / Klinis',
  PHARMACY_MEDS: 'Obat / Farmasi',
  INSURANCE_AUTH: 'Admin / BPJS',
  LAB_PENDING: 'Menunggu Hasil Lab / Penunjang',
  FACILITY_BED_PENDING: 'Kesiapan Ruang / Tempat Tidur',
  PATIENT_NONCOMPLIANCE: 'Keluarga / Pasien',
  STAFF_COORDINATION: 'Koordinasi Petugas',
  OTHER: 'Lainnya',
};

type TimestampValue = Date | string | null | undefined;

type TimelineTarget = {
  episode_code: string;
  id_tt?: number | null;
  status_admin_bpjs: string;
  status_farmasi: string;
  actual_discharge_at: TimestampValue;
  doctor_visit_at: TimestampValue;
  doctor_visit_source?: DischargeTimelineSource | null;
  discharge_order_at: TimestampValue;
  discharge_order_source?: DischargeTimelineSource | null;
  admin_ready_at: TimestampValue;
};

type StatusChange = {
  changed_at: TimestampValue;
  old_status_farmasi?: string | null;
  new_status_farmasi?: string | null;
  old_status_lab_penunjang?: string | null;
  new_status_lab_penunjang?: string | null;
};

type ResolvedBarrierChange = {
  category: string;
  resolution_note?: string | null;
  resolved_at: TimestampValue;
};

function toIsoTimestamp(value: TimestampValue): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function getOverallStatus(target: TimelineTarget): DischargeOverallStatus {
  if (target.actual_discharge_at) return 'DISCHARGED';
  if (target.status_admin_bpjs === 'BLOCKED' || target.status_farmasi === 'BLOCKED') {
    return 'BLOCKED';
  }
  if (target.status_admin_bpjs === 'READY' && target.status_farmasi === 'READY') {
    return 'READY';
  }
  return 'PENDING';
}

export function buildDischargeTimeline(
  target: TimelineTarget,
  statusChanges: StatusChange[],
  resolvedBarriers: ResolvedBarrierChange[] = []
): {
  episode_code: string;
  overall_status: DischargeOverallStatus;
  events: DischargeTimelineEvent[];
} {
  const events: DischargeTimelineEvent[] = [];
  const addEvent = (
    type: DischargeTimelineEvent['type'],
    label: string,
    value: TimestampValue,
    source?: DischargeTimelineSource | null
  ) => {
    const at = toIsoTimestamp(value);
    if (at) events.push({ type, label, at, ...(source ? { source } : {}) });
  };

  addEvent(
    'doctor_visit',
    'Visite Dokter',
    target.doctor_visit_at,
    target.doctor_visit_source
  );
  addEvent(
    'discharge_order',
    'Instruksi Pulang',
    target.discharge_order_at,
    target.discharge_order_source
  );
  addEvent('admin_ready', 'Admin/BPJS selesai', target.admin_ready_at);
  addEvent('actual_discharge', 'Pasien dikonfirmasi keluar', target.actual_discharge_at);
  if (target.id_tt !== null && target.id_tt !== undefined) {
    addEvent(
      'bed_released',
      'Pasien dikonfirmasi keluar & tempat tidur dibebaskan',
      target.actual_discharge_at
    );
  }

  statusChanges.forEach((change) => {
    if (
      change.new_status_farmasi === 'READY'
      && change.old_status_farmasi !== 'READY'
    ) {
      addEvent('pharmacy_ready', 'Farmasi siap', change.changed_at);
    }
    if (
      change.new_status_lab_penunjang === 'READY'
      && change.old_status_lab_penunjang !== 'READY'
    ) {
      addEvent('lab_ready', 'Lab/Penunjang siap', change.changed_at);
    }
  });

  resolvedBarriers.forEach((barrier) => {
    const at = toIsoTimestamp(barrier.resolved_at);
    if (!at) return;
    const categoryLabel = BARRIER_EVENT_LABELS[barrier.category] || barrier.category;
    const note = typeof barrier.resolution_note === 'string' && barrier.resolution_note.trim()
      ? barrier.resolution_note.trim()
      : undefined;
    events.push({
      type: 'barrier_resolved',
      label: `Hambatan diselesaikan: ${categoryLabel}`,
      at,
      category: barrier.category,
      ...(note ? { note } : {}),
    });
  });

  events.sort((left, right) => left.at.localeCompare(right.at));

  return {
    episode_code: target.episode_code,
    overall_status: getOverallStatus(target),
    events,
  };
}
