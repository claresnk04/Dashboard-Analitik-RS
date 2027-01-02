export type ApiErrorPayload = {
  code?: string;
  message?: string;
  error?: string;
};

export type ApiSuccess<T> = {
  data: T;
  message?: string;
};

export type InventoryItem = {
  id_item: number;
  nama_item: string;
  kategori: 'obat' | 'alkes' | string;
  satuan: string;
  jumlah: number;
  stock_threshold: number;
  created_by?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
};

export type InventoryTransaction = {
  id_transaksi: number;
  id_item: number;
  nama_item: string;
  satuan: string;
  tanggal: string;
  jumlah: number;
  keterangan?: string | null;
  created_at: string;
  created_by?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
};

export type FarmasiAuditRow = {
  id_audit: number;
  sumber: string;
  id_item: number;
  nama_item?: string | null;
  aksi: string;
  dilakukan_oleh?: string | null;
  dilakukan_pada: string;
  data_lama?: unknown;
  data_baru?: unknown;
};

export type DischargeStatus = 'PENDING' | 'READY' | 'BLOCKED' | 'NA';

export type DischargeBarrier = {
  id_barrier: number | string;
  category: string;
  catatan?: string | null;
  reported_at?: string | null;
  status?: 'ACTIVE' | 'RESOLVED';
  resolved_at?: string | null;
  resolved_by?: number | null;
  resolution_note?: string | null;
};

export type DischargeTarget = {
  id_target: number;
  episode_code: string;
  id_poli: number | null;
  id_tt?: number | null;
  nama_poli: string | null;
  status_admin_bpjs: DischargeStatus;
  status_farmasi: DischargeStatus;
  status_lab_penunjang: DischargeStatus;
  status_transportasi: DischargeStatus;
  admin_ready_at?: string | null;
  target_date?: string | null;
  doctor_visit_at?: string | null;
  doctor_visit_source?: 'MANUAL' | 'FOTO' | 'DOKUMEN' | null;
  discharge_order_at?: string | null;
  discharge_order_source?: 'MANUAL' | 'FOTO' | 'DOKUMEN' | null;
  doctor_visit_note?: string | null;
  actual_discharge_at?: string | null;
  created_at?: string | null;
  barriers: DischargeBarrier[];
};

export type DischargeAudit = {
  id_audit: number | string;
  action: string;
  changed_at: string;
  changed_by_role?: string | null;
  old_data?: Record<string, unknown> | null;
  new_data?: Record<string, unknown> | null;
};

export type DischargeDetail = {
  target: DischargeTarget;
  barriers: DischargeBarrier[];
  audit: DischargeAudit[];
  barrier_audit?: DischargeAudit[];
};

export type DischargeOverallStatus = 'PENDING' | 'BLOCKED' | 'READY' | 'DISCHARGED';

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
  source?: 'MANUAL' | 'FOTO' | 'DOKUMEN';
  category?: string;
  note?: string;
};

export type DischargeTimeline = {
  episode_code: string;
  overall_status: DischargeOverallStatus;
  events: DischargeTimelineEvent[];
};

export type DischargeWindow = {
  discharge_window: string;
  total_pasien: number;
  avg_turnaround_minutes: number;
};

export type DischargeParetoItem = {
  category: string;
  count: number;
  percentage: number;
  cumulative_percentage: number;
};

export type DischargeSummary = {
  total_targets: number;
  total_discharged: number;
  median_turnaround_minutes: number;
};

export type DashboardDischargeStatus = 'PENDING' | 'BLOCKED' | 'READY' | 'DISCHARGED';

export type DashboardSummary = {
  period: 'daily' | 'weekly' | 'monthly';
  kpis: {
    total_kunjungan: number;
    bor_rs: number;
    tt_tersedia: number;
    waktu_tunggu_igd: number;
    pasien_siap_pulang: number;
    stok_kritis: number;
  };
  visit_trend: Array<{ label: string; total_kunjungan: number }>;
  bed_usage: Array<{
    unit: 'IGD' | 'ICU' | 'Rawat Inap';
    kapasitas: number;
    terisi: number;
    tersedia: number;
  }>;
  discharge_summary: Record<DashboardDischargeStatus, number>;
  pharmacy_summary: {
    total_jenis_item: number;
    total_stok: number;
    stok_kritis: number;
    stok_waspada: number;
    lowest_items: Array<{
      nama_item: string;
      kategori: string;
      satuan: string;
      jumlah: number;
      stock_threshold: number;
      threshold_ratio: number | null;
    }>;
  };
  unit_summary: Array<{
    unit: string;
    kunjungan: number;
    bor: number;
    waktu_tunggu: number;
    status: 'Aman' | 'Waspada' | 'Kritis';
  }>;
  alerts: Array<{
    type: string;
    title: string;
    detail: string;
    priority: 'critical' | 'warning';
    route: string;
  }>;
};

export type ShiftHandoverNote = {
  id_note: number;
  role: string;
  shift: 'Pagi' | 'Sore' | 'Malam' | string;
  author_name: string;
  priority: 'NORMAL' | 'URGENT';
  note: string;
  created_by?: number | null;
  created_at: string;
  resolved_at?: string | null;
  resolved_by?: number | null;
};
