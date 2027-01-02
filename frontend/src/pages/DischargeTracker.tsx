import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Clock3,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FileType,
  Image as ImageIcon,
  PenLine,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  ChartData,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar, Chart } from 'react-chartjs-2';
import AppShell from '../components/AppShell';
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import ImportModal from '../components/ImportModal';
import NotificationPermissionBanner from '../components/NotificationPermissionBanner';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import useAutoRefresh from '../hooks/useAutoRefresh';
import useModalAccessibility from '../hooks/useModalAccessibility';
import {
  CHECKLIST_OWNER_LABELS,
  getBarrierLabel,
  getDischargeBlockerReasons,
  getOverallStatus,
  getOverallStatusLabel,
  getOverallStatusTooltip,
  getStatusLabel,
  getStatusTooltip,
  isHiddenBarrierCategory,
  needsLabCheck,
} from '../utils/dischargeLabels';
import {
  DISCHARGE_IMPORT_COLUMNS,
  downloadDischargeImportTemplate,
  parseDischargeImportFile,
} from '../utils/dischargeImport';
import type { DischargeImportRow } from '../utils/dischargeImport';
import type { ExportDischargeFormat } from '../utils/exportDischargeFiles';
import { shouldShowNotificationPrompt } from '../utils/notifications';
import type {
  DischargeBarrier,
  DischargeDetail,
  DischargeParetoItem,
  DischargeSummary,
  DischargeTarget,
  DischargeTimeline,
  DischargeWindow,
} from '../types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);

const STATUS_OPTIONS = ['PENDING', 'READY', 'BLOCKED', 'NA'];
const CHECKLIST_FIELDS = [
  { key: 'status_admin_bpjs', label: 'Admin/BPJS' },
  { key: 'status_farmasi', label: 'Farmasi' },
  { key: 'status_lab_penunjang', label: 'Lab/Penunjang' },
] as const;
const MILESTONE_FIELDS = [
  { key: 'doctor_visit_at', label: 'Visite Dokter' },
  { key: 'discharge_order_at', label: 'Instruksi Pulang' },
  { key: 'actual_discharge_at', label: 'Jam Keluar Aktual' },
] as const;
type DoctorVisitTab = 'foto' | 'dokumen' | 'manual';
type DoctorVisitModalData = {
  targetId: string;
  episodeCode: string;
  targetDate: string;
  doctorVisitAt: string;
  dischargeOrderAt: string;
  doctorVisitNote: string;
  confirmed: boolean;
  tab: DoctorVisitTab;
  file: File | null;
  uploadMessage: string;
};
const DOCTOR_VISIT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;

function getDoctorVisitFileError(file: File, tab: DoctorVisitTab): string {
  if (file.size === 0) return 'File kosong tidak dapat diunggah.';
  if (file.size > DOCTOR_VISIT_UPLOAD_MAX_BYTES) return 'Ukuran file maksimal 10 MB.';
  const supportedTypes = tab === 'foto'
    ? ['image/jpeg', 'image/png']
    : ['application/pdf'];
  return supportedTypes.includes(file.type)
    ? ''
    : tab === 'foto'
      ? 'Pilih file foto JPG atau PNG.'
      : 'Pilih dokumen PDF.';
}

const BARRIER_CATEGORIES = [
  { value: 'CLINICAL_PENDING', label: getBarrierLabel('CLINICAL_PENDING') },
  { value: 'LAB_PENDING', label: getBarrierLabel('LAB_PENDING') },
  { value: 'PHARMACY_MEDS', label: getBarrierLabel('PHARMACY_MEDS') },
  { value: 'INSURANCE_AUTH', label: getBarrierLabel('INSURANCE_AUTH') },
  { value: 'FACILITY_BED_PENDING', label: getBarrierLabel('FACILITY_BED_PENDING') },
  { value: 'PATIENT_NONCOMPLIANCE', label: getBarrierLabel('PATIENT_NONCOMPLIANCE') },
  { value: 'STAFF_COORDINATION', label: getBarrierLabel('STAFF_COORDINATION') },
  { value: 'OTHER', label: getBarrierLabel('OTHER') },
];
const STATUS_CLASS = {
  READY: 'inline-flex items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap',
  PENDING: 'inline-flex items-center justify-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 whitespace-nowrap',
  BLOCKED: 'inline-flex items-center justify-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 whitespace-nowrap',
  NA: 'inline-flex items-center justify-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 whitespace-nowrap',
};
const PRIMARY_BTN_CLASS = 'inline-flex items-center justify-center gap-1.5 bg-[#4b5c2a] text-white hover:bg-[#3e4d23] px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-60 disabled:cursor-not-allowed';
const OUTLINE_BTN_CLASS = 'inline-flex items-center justify-center gap-1.5 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 !px-4 !py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-60 disabled:cursor-not-allowed';
const OUTLINE_BTN_SM_CLASS = 'inline-flex items-center justify-center gap-1 border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 !px-3.5 !py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-60 disabled:cursor-not-allowed';
const CARD_CLASS = 'bg-white rounded-2xl border border-slate-200 p-5 shadow-sm';
const ROLE_CONFIG = {
  admin_it: {
    label: 'Admin IT',
    canEdit: true,
    canCreateTarget: true,
    editableFields: [
      ...CHECKLIST_FIELDS.map((field) => field.key),
      ...MILESTONE_FIELDS.map((field) => field.key),
    ],
    barrierCategories: BARRIER_CATEGORIES,
    helper: 'Akses penuh daftar periksa kesiapan dan seluruh kategori hambatan.',
  },
  pelayanan_igd: {
    label: 'Perawat / Pelayanan',
    canEdit: true,
    canCreateTarget: true,
    editableFields: [
      'status_lab_penunjang',
      'doctor_visit_at',
      'discharge_order_at',
      'actual_discharge_at',
    ],
    barrierCategories: BARRIER_CATEGORIES.filter(
      (item) => !['PHARMACY_MEDS', 'INSURANCE_AUTH'].includes(item.value)
    ),
    helper: 'Mencatat sesuai instruksi dokter, mengelola lab/penunjang, target pulang, dan hambatan selain obat & admin/BPJS.',
  },
  dokter: {
    label: 'Dokter',
    canEdit: true,
    canCreateTarget: false,
    editableFields: [],
    barrierCategories: BARRIER_CATEGORIES.filter((item) => item.value === 'CLINICAL_PENDING'),
    helper: 'Dapat mengisi waktu visite/instruksi pulang dan melaporkan hambatan klinis.',
  },
  farmasi: {
    label: 'Farmasi',
    canEdit: true,
    canCreateTarget: false,
    editableFields: ['status_farmasi'],
    barrierCategories: BARRIER_CATEGORIES.filter((item) => item.value === 'PHARMACY_MEDS'),
    helper: 'Hanya dapat memperbarui status Farmasi dan melaporkan hambatan obat.',
  },
  kasir: {
    label: 'Kasir',
    canEdit: true,
    canCreateTarget: false,
    editableFields: ['status_admin_bpjs'],
    barrierCategories: BARRIER_CATEGORIES.filter((item) => item.value === 'INSURANCE_AUTH'),
    helper: 'Hanya dapat memperbarui status Admin/BPJS dan melaporkan hambatan administrasi/asuransi.',
  },
  manajemen: {
    label: 'Manajemen',
    canEdit: false,
    canCreateTarget: false,
    editableFields: [],
    barrierCategories: [],
    helper: 'Mode hanya lihat untuk memantau ringkasan, grafik, dan detail pasien.',
  },
};
const MOCK_TARGETS: DischargeTarget[] = [
  {
    id_target: 1,
    episode_code: 'EP-2026-001',
    id_poli: 1,
    nama_poli: 'Penyakit Dalam',
    status_admin_bpjs: 'READY',
    status_farmasi: 'PENDING',
    status_lab_penunjang: 'READY',
    status_transportasi: 'NA',
    actual_discharge_at: null,
    barriers: [{
      id_barrier: 1,
      category: 'PHARMACY_MEDS',
      catatan: 'Menunggu racikan obat pulang',
      status: 'ACTIVE',
      reported_at: new Date().toISOString(),
    }],
  },
  {
    id_target: 2,
    episode_code: 'EP-2026-002',
    id_poli: 2,
    nama_poli: 'Bedah Umum',
    status_admin_bpjs: 'BLOCKED',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'NA',
    actual_discharge_at: null,
    barriers: [{
      id_barrier: 2,
      category: 'INSURANCE_AUTH',
      catatan: 'Verifikasi SEP belum selesai',
      status: 'ACTIVE',
      reported_at: new Date().toISOString(),
    }],
  },
  {
    id_target: 3,
    episode_code: 'EP-2026-003',
    id_poli: 3,
    nama_poli: 'Anak',
    status_admin_bpjs: 'READY',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'NA',
    actual_discharge_at: null,
    barriers: [],
  },
];
const MOCK_WINDOWS = [
  { discharge_window: 'PAGI (< 12:00)', total_pasien: 14, avg_turnaround_minutes: 95 },
  { discharge_window: 'SIANG_SORE (12:00-17:59)', total_pasien: 22, avg_turnaround_minutes: 140 },
  { discharge_window: 'MALAM (>= 18:00)', total_pasien: 6, avg_turnaround_minutes: 210 },
];
const MOCK_PARETO = [
  { category: 'PHARMACY_MEDS', count: 12, percentage: 48, cumulative_percentage: 48 },
  { category: 'INSURANCE_AUTH', count: 9, percentage: 36, cumulative_percentage: 84 },
  { category: 'CLINICAL_PENDING', count: 4, percentage: 16, cumulative_percentage: 100 },
];

function getJakartaDate(offsetDays = 0) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const [year, month, day] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + offsetDays)).toISOString().slice(0, 10);
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatTimelineTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
}

function toDateTimeLocal(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date).replace(' ', 'T');
}

function toTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  return formatTimelineTime(value);
}

function toJakartaTimestamp(value) {
  if (!value) return null;
  const parsed = new Date(`${value}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function toTargetDateTimestamp(value: string | null | undefined, targetDate: string): string | null {
  if (!value) return null;
  return toJakartaTimestamp(`${targetDate}T${value}`);
}

function getDischargeMilestoneError(
  doctorVisitAt: string | null | undefined,
  dischargeOrderAt: string | null | undefined
): string {
  const parse = (value: string | null | undefined) => {
    if (!value) return null;
    return Date.parse(/[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}:00+07:00`);
  };
  const visit = parse(doctorVisitAt);
  const order = parse(dischargeOrderAt);

  if (Number.isNaN(visit)) return 'Waktu visite tidak valid.';
  if (Number.isNaN(order)) return 'Waktu instruksi pulang tidak valid.';
  if (visit !== null && visit > Date.now()) {
    return 'Waktu visite tidak boleh berada di masa depan.';
  }
  if (order !== null && order > Date.now()) {
    return 'Waktu instruksi pulang tidak boleh berada di masa depan.';
  }
  if (visit !== null && order !== null && order < visit) {
    return 'Instruksi pulang tidak boleh lebih awal dari visite.';
  }
  return '';
}

function getInitialsStatus(value) {
  return STATUS_CLASS[value] || STATUS_CLASS.PENDING;
}

function formatAdminReadyLabel(row: Pick<DischargeTarget, 'status_admin_bpjs' | 'admin_ready_at'>): string {
  if (row.status_admin_bpjs !== 'READY') return 'Belum diverifikasi';
  const time = row.admin_ready_at ? formatTimelineTime(row.admin_ready_at) : '';
  return time === '—' ? 'Selesai —' : `Selesai ${time}`;
}

function getActiveVisibleBarriers(barriers: DischargeBarrier[] = []): DischargeBarrier[] {
  return barriers.filter((barrier) => barrier.status === 'ACTIVE' && !isHiddenBarrierCategory(barrier.category));
}

function getReadinessMeta(row) {
  const status = getOverallStatus(row);
  const completed = [row.status_farmasi, row.status_admin_bpjs].filter((value) => value === 'READY').length;
  const total = 2;

  if (status === 'DISCHARGED') {
    return {
      status,
      label: getOverallStatusLabel(row),
      className: 'inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700 whitespace-nowrap',
      icon: CheckCircle2,
      completed: total,
      total,
    };
  }
  if (status === 'BLOCKED') {
    return {
      status,
      label: getOverallStatusLabel(row),
      className: 'inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 whitespace-nowrap',
      icon: CircleAlert,
      completed,
      total,
    };
  }
  if (status === 'READY') {
    return {
      status,
      label: getOverallStatusLabel(row),
      className: 'inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap',
      icon: CheckCircle2,
      completed: total,
      total,
    };
  }
  return {
    status,
    label: getOverallStatusLabel(row),
    className: 'inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 whitespace-nowrap',
    icon: Clock3,
    completed,
    total,
  };
}

export default function DischargeTracker({ useMockFallback = true }: { useMockFallback?: boolean }) {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const userRole = user?.role || 'manajemen';
  const roleConfig = ROLE_CONFIG[userRole] || ROLE_CONFIG.manajemen;
  const canEdit = roleConfig.canEdit;
  const canResolveBarrier = (barrier: DischargeBarrier): boolean => {
    if (barrier.status === 'RESOLVED') return false;
    if (userRole === 'admin_it') return true;
    if (userRole === 'farmasi') return barrier.category === 'PHARMACY_MEDS';
    if (userRole === 'kasir') return barrier.category === 'INSURANCE_AUTH';
    if (userRole === 'dokter') return barrier.category === 'CLINICAL_PENDING';
    if (userRole === 'pelayanan_igd') {
      return !['PHARMACY_MEDS', 'INSURANCE_AUTH'].includes(barrier.category);
    }
    return false;
  };
  const [targetDate, setTargetDate] = useState(getJakartaDate(1));
  const [unitFilter, setUnitFilter] = useState('');
  const [windowFilter, setWindowFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [actionNeededOnly, setActionNeededOnly] = useState(false);
  const [unitOptions, setUnitOptions] = useState<{ id_poli: number; nama_poli: string }[]>([]);
  const [bedOptions, setBedOptions] = useState<Array<{
    id_tt: number;
    id_poli: number;
    nama_poli: string;
    kelas_ruang: string;
    terisi: number;
    total_kapasitas: number;
  }>>([]);
  const [targets, setTargets] = useState<DischargeTarget[]>([]);
  const [windows, setWindows] = useState<DischargeWindow[]>([]);
  const [pareto, setPareto] = useState<DischargeParetoItem[]>([]);
  const [summary, setSummary] = useState<DischargeSummary | null>(null);
  const [lastUpdated, setLastUpdated] = useState('');
  const [usingMock, setUsingMock] = useState(false);
  const [showNotifPrompt, setShowNotifPrompt] = useState(() => (
    ['farmasi', 'kasir'].includes(userRole) && shouldShowNotificationPrompt(userRole)
  ));

  useEffect(() => {
    setShowNotifPrompt(
      ['farmasi', 'kasir'].includes(userRole) && shouldShowNotificationPrompt(userRole)
    );
  }, [userRole]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportDischargeFormat | null>(null);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [importModal, setImportModal] = useState(false);
  const [importRows, setImportRows] = useState<DischargeImportRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createModal, setCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    episode_code: '',
    id_poli: '',
    id_tt: '',
    doctor_visit_at: '',
    discharge_order_at: '',
  });
  const [barrierModal, setBarrierModal] = useState<{ targetId: number; episodeCode: string } | null>(null);
  const [resolveModal, setResolveModal] = useState<{
    barrier: DischargeBarrier;
    targetId: number;
    episodeCode: string;
  } | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolveError, setResolveError] = useState('');
  const [confirmAction, setConfirmAction] = useState<
    | {
      kind: 'discharge';
      row: DischargeTarget;
      title: string;
      message: string;
      confirmLabel: string;
      tone: 'primary';
    }
    | {
      kind: 'blocked';
      idTarget: number;
      field: string;
      title: string;
      message: string;
      confirmLabel: string;
      tone: 'danger';
    }
    | null
  >(null);
  const [doctorVisitModal, setDoctorVisitModal] = useState<DoctorVisitModalData | null>(null);
  const [doctorVisitUploadError, setDoctorVisitUploadError] = useState('');
  const doctorVisitFileInputRef = useRef<HTMLInputElement | null>(null);
  const doctorVisitCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [doctorVisitPreviewUrl, setDoctorVisitPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    const file = doctorVisitModal?.tab === 'foto' ? doctorVisitModal.file : null;
    if (!file || !['image/jpeg', 'image/png'].includes(file.type)) {
      setDoctorVisitPreviewUrl(null);
      return undefined;
    }
    const objectUrl = URL.createObjectURL(file);
    setDoctorVisitPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [doctorVisitModal?.tab, doctorVisitModal?.file]);
  const [detailModal, setDetailModal] = useState<DischargeDetail | null>(null);
  const [timeline, setTimeline] = useState<DischargeTimeline | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [barrierCategory, setBarrierCategory] = useState(
    roleConfig.barrierCategories[0]?.value || ''
  );
  const [barrierNote, setBarrierNote] = useState('');

  const modalRef = useModalAccessibility({
    open: Boolean(barrierModal),
    onClose: () => {
      if (!saving) setBarrierModal(null);
    },
    closeDisabled: saving,
  });
  const detailModalRef = useModalAccessibility({
    open: Boolean(detailModal) && !resolveModal && !confirmAction,
    onClose: () => {
      if (!detailLoading) setDetailModal(null);
    },
    closeDisabled: detailLoading,
  });
  const confirmModalRef = useModalAccessibility({
    open: Boolean(confirmAction),
    onClose: () => {
      if (!saving) setConfirmAction(null);
    },
    closeDisabled: saving,
  });
  const resolveModalRef = useModalAccessibility({
    open: Boolean(resolveModal),
    onClose: () => {
      if (!saving) {
        setResolveModal(null);
        setResolutionNote('');
        setResolveError('');
      }
    },
    closeDisabled: saving,
  });
  const createModalRef = useModalAccessibility({
    open: createModal,
    onClose: () => {
      if (!saving) setCreateModal(false);
    },
    closeDisabled: saving,
  });
  const doctorVisitModalRef = useModalAccessibility({
    open: Boolean(doctorVisitModal),
    onClose: () => {
      if (!saving) setDoctorVisitModal(null);
    },
    closeDisabled: saving,
  });
  const importDialogRef = useModalAccessibility({
    open: importModal,
    onClose: () => {
      if (!importing) setImportModal(false);
    },
    closeDisabled: importing,
  });

  useEffect(() => {
    if (!createModal || !roleConfig.canCreateTarget || usingMock) {
      setBedOptions([]);
      return undefined;
    }

    let active = true;
    apiClient.get('/tempat-tidur', { params: { page_size: 100 } })
      .then(({ data }) => {
        if (!active) return;
        const items = Array.isArray(data?.items) ? data.items : [];
        setBedOptions(items
          .filter((item) => Number(item.terisi) > 0)
          .map((item) => ({
            id_tt: Number(item.id_tt),
            id_poli: Number(item.id_poli),
            nama_poli: String(item.nama_poli || ''),
            kelas_ruang: String(item.kelas_ruang || ''),
            terisi: Number(item.terisi),
            total_kapasitas: Number(item.total_kapasitas),
          })));
      })
      .catch((err) => {
        if (!active || err.response?.status === 401) return;
        setError(
          !err.response
            ? 'Gagal terhubung ke server saat memuat tempat tidur.'
            : err.response.data?.message || 'Gagal memuat pilihan tempat tidur.'
        );
      });

    return () => {
      active = false;
    };
  }, [createModal, roleConfig.canCreateTarget, usingMock]);

  const applyMockData = useCallback(() => {
    setTargets(MOCK_TARGETS);
    setUnitOptions([
      { id_poli: 1, nama_poli: 'Penyakit Dalam' },
      { id_poli: 2, nama_poli: 'Bedah Umum' },
      { id_poli: 3, nama_poli: 'Anak' },
    ]);
    setWindows(MOCK_WINDOWS);
    setPareto(MOCK_PARETO);
    setSummary({
      total_targets: MOCK_TARGETS.length,
      total_discharged: MOCK_TARGETS.filter((item) => item.actual_discharge_at).length,
      median_turnaround_minutes: 132,
    });
    setLastUpdated(new Date().toISOString());
    setUsingMock(true);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const filterParams = {
        date: targetDate,
        id_poli: unitFilter || undefined,
        discharge_window: windowFilter || undefined,
      };
      const kpiParams = {
        from: targetDate,
        to: targetDate,
        id_poli: unitFilter || undefined,
        discharge_window: windowFilter || undefined,
      };
      const [targetResponse, kpiResponse, paretoResponse] = await Promise.all([
        apiClient.get('/discharge/targets', { params: filterParams }),
        apiClient.get('/discharge/kpi', { params: kpiParams }),
        apiClient.get('/discharge/barriers/pareto', { params: kpiParams }),
      ]);
      const nextTargets = Array.isArray(targetResponse.data?.data) ? targetResponse.data.data : [];
      setTargets(nextTargets);
      setUnitOptions((current) => {
        const merged = new Map(current.map((item) => [String(item.id_poli), item]));
        nextTargets.forEach((item) => {
          if (item.id_poli && item.nama_poli) {
            merged.set(String(item.id_poli), { id_poli: item.id_poli, nama_poli: item.nama_poli });
          }
        });
        return Array.from(merged.values()).sort((a, b) => a.nama_poli.localeCompare(b.nama_poli));
      });
      setWindows(Array.isArray(kpiResponse.data?.windows) ? kpiResponse.data.windows : []);
      const rawPareto = Array.isArray(paretoResponse.data?.data) ? paretoResponse.data.data : [];
      setPareto(rawPareto.filter((item) => !isHiddenBarrierCategory(item?.category)));
      setSummary(kpiResponse.data?.summary || null);
      setLastUpdated(
        targetResponse.data?.last_updated
          || kpiResponse.data?.last_updated
          || new Date().toISOString()
      );
      setUsingMock(false);
    } catch (err) {
      if (useMockFallback) {
        applyMockData();
        setNotice('Data server belum tersedia. Tampilan sementara memakai data contoh.');
      } else {
        setError(err.response?.data?.message || 'Gagal memuat data Pelacakan Pasien Pulang.');
      }
    } finally {
      setLoading(false);
    }
  }, [applyMockData, targetDate, unitFilter, useMockFallback, windowFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useAutoRefresh(async () => {
    await loadData();
    await refreshNotifications();
  });

  const openDoctorVisitModal = (row?: DischargeTarget) => {
    if (userRole !== 'dokter') return;
    setError('');
    setDoctorVisitUploadError('');
    setDoctorVisitModal({
      targetId: row?.id_target ? String(row.id_target) : '',
      episodeCode: row?.episode_code || '',
      targetDate: row?.target_date || targetDate,
      doctorVisitAt: toTimeInput(row?.doctor_visit_at),
      dischargeOrderAt: toTimeInput(row?.discharge_order_at),
      doctorVisitNote: row?.doctor_visit_note || '',
      confirmed: false,
      tab: 'manual',
      file: null,
      uploadMessage: '',
    });
  };

  const selectDoctorVisitTarget = (targetId: string) => {
    const target = targets.find((item) => String(item.id_target) === targetId);
    setDoctorVisitModal((current) => current && {
      ...current,
      targetId: target ? String(target.id_target) : '',
      episodeCode: target?.episode_code || '',
      targetDate: target?.target_date || targetDate,
      doctorVisitAt: toTimeInput(target?.doctor_visit_at),
      dischargeOrderAt: toTimeInput(target?.discharge_order_at),
      doctorVisitNote: target?.doctor_visit_note || '',
      confirmed: false,
      file: null,
      uploadMessage: '',
    });
    setDoctorVisitUploadError('');
    if (doctorVisitFileInputRef.current) doctorVisitFileInputRef.current.value = '';
    if (doctorVisitCameraInputRef.current) doctorVisitCameraInputRef.current.value = '';
  };

  const handleDoctorVisitFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file || !doctorVisitModal) return;
    const fileError = getDoctorVisitFileError(file, doctorVisitModal.tab);
    if (fileError) {
      setDoctorVisitUploadError(fileError);
      setDoctorVisitModal((current) => current && ({
        ...current,
        file: null,
        uploadMessage: '',
      }));
      if (doctorVisitFileInputRef.current) doctorVisitFileInputRef.current.value = '';
      if (doctorVisitCameraInputRef.current) doctorVisitCameraInputRef.current.value = '';
      return;
    }
    setDoctorVisitUploadError('');
    setDoctorVisitModal((current) => current && {
      ...current,
      file,
      uploadMessage: '',
    });
  };

  const saveDoctorVisit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!doctorVisitModal || userRole !== 'dokter' || !doctorVisitModal.targetId) {
      setDoctorVisitUploadError('Pilih episode terlebih dahulu.');
      return;
    }
    if (!doctorVisitModal.doctorVisitAt && !doctorVisitModal.dischargeOrderAt) {
      setDoctorVisitUploadError('Isi minimal jam visite atau instruksi pulang.');
      return;
    }
    const doctorVisitAt = toTargetDateTimestamp(
      doctorVisitModal.doctorVisitAt,
      doctorVisitModal.targetDate
    );
    const dischargeOrderAt = toTargetDateTimestamp(
      doctorVisitModal.dischargeOrderAt,
      doctorVisitModal.targetDate
    );
    if (getDischargeMilestoneError(doctorVisitAt, dischargeOrderAt)) {
      return;
    }
    if (!doctorVisitModal.confirmed) {
      setDoctorVisitUploadError('Konfirmasi bahwa waktu sudah diperiksa sebelum menyimpan.');
      return;
    }

    const targetId = Number(doctorVisitModal.targetId);
    const payload = {
      doctor_visit_at: doctorVisitAt,
      discharge_order_at: dischargeOrderAt,
      doctor_visit_note: doctorVisitModal.doctorVisitNote.trim() || null,
    };
    setSaving(true);
    setError('');
    setDoctorVisitUploadError('');
    try {
      let updatedTarget: Partial<DischargeTarget> = {
        ...payload,
        doctor_visit_source: payload.doctor_visit_at ? 'MANUAL' : null,
        discharge_order_source: payload.discharge_order_at ? 'MANUAL' : null,
      };
      if (!usingMock) {
        const { data } = await apiClient.patch(
          `/discharge/targets/${targetId}/checklist`,
          { ...payload, input_source: 'MANUAL' }
        );
        updatedTarget = data?.data || updatedTarget;
      }
      setTargets((current) => current.map((row) => (
        row.id_target === targetId
          ? { ...row, ...updatedTarget, updated_at: new Date().toISOString() }
          : row
      )));
      setDetailModal((current) => (
        current && current.target?.id_target === targetId
          ? { ...current, target: { ...current.target, ...updatedTarget } }
          : current
      ));
      setLastUpdated(new Date().toISOString());
      setNotice(
        usingMock
          ? 'Hasil visite disimpan sementara (data contoh).'
          : `Hasil visite episode ${doctorVisitModal.episodeCode} berhasil disimpan.`
      );
      setDoctorVisitModal(null);
      await refreshNotifications();
    } catch (err) {
      setDoctorVisitUploadError(
        err.response?.data?.message
        || err.response?.data?.error
        || 'Gagal menyimpan hasil visite.'
      );
    } finally {
      setSaving(false);
    }
  };

  const uploadDoctorVisitAttachment = async () => {
    if (!doctorVisitModal || userRole !== 'dokter') return;
    if (!doctorVisitModal.targetId || !doctorVisitModal.file) {
      setDoctorVisitUploadError('Pilih episode dan file terlebih dahulu.');
      return;
    }
    if (usingMock) {
      setDoctorVisitUploadError('Upload memerlukan koneksi backend aktif; data contoh tidak dapat digunakan.');
      return;
    }
    const fileError = getDoctorVisitFileError(doctorVisitModal.file, doctorVisitModal.tab);
    if (fileError) {
      setDoctorVisitUploadError(fileError);
      return;
    }

    setSaving(true);
    setDoctorVisitUploadError('');
    const formData = new FormData();
    formData.append('file', doctorVisitModal.file);
    formData.append('input_source', doctorVisitModal.tab === 'foto' ? 'FOTO' : 'DOKUMEN');
    try {
      const { data } = await apiClient.post(
        `/discharge/targets/${doctorVisitModal.targetId}/doctor-visit-attachment`,
        formData,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          timeout: 60_000,
        }
      );
      setDoctorVisitModal((current) => current && {
        ...current,
        file: null,
        uploadMessage: data?.message || 'File lolos validasi dan tidak disimpan.',
      });
      if (doctorVisitFileInputRef.current) doctorVisitFileInputRef.current.value = '';
      if (doctorVisitCameraInputRef.current) doctorVisitCameraInputRef.current.value = '';
    } catch (err) {
      setDoctorVisitUploadError(
        err.response?.data?.message
        || err.response?.data?.error
        || 'Gagal mengunggah file.'
      );
    } finally {
      setSaving(false);
    }
  };

  const canEditField = (field) => {
    return canEdit && roleConfig.editableFields.includes(field);
  };

  const canConfirmDischarge = ['pelayanan_igd', 'admin_it'].includes(userRole);
  const doctorVisitTimeError = doctorVisitModal?.tab === 'manual'
    ? getDischargeMilestoneError(
      toTargetDateTimestamp(doctorVisitModal.doctorVisitAt, doctorVisitModal.targetDate),
      toTargetDateTimestamp(doctorVisitModal.dischargeOrderAt, doctorVisitModal.targetDate)
    )
    : '';
  const createMilestoneError = createModal
    ? getDischargeMilestoneError(createForm.doctor_visit_at, createForm.discharge_order_at)
    : '';

  const requestConfirmDischarge = (row: DischargeTarget) => {
    if (!canConfirmDischarge || getOverallStatus(row) !== 'READY') return;
    const bedMessage = row.id_tt
      ? ' Jumlah tempat tidur terisi akan berkurang 1 dan tidak dapat dibatalkan.'
      : ' Status episode akan diubah menjadi Sudah Pulang.';
    setConfirmAction({
      kind: 'discharge',
      row,
      title: `Konfirmasi pasien ${row.episode_code} keluar?`,
      message: `Yakin konfirmasi pasien ${row.episode_code} keluar?${bedMessage}`,
      confirmLabel: 'Ya, Konfirmasi Keluar',
      tone: 'primary',
    });
  };

  const handleConfirmDischarge = async (row: DischargeTarget) => {
    if (!canConfirmDischarge || getOverallStatus(row) !== 'READY') return;
    let confirmedAt = new Date().toISOString();
    let bedReleased = false;
    let alreadyConfirmed = false;
    setSaving(true);
    setError('');
    try {
      if (!usingMock) {
        const { data } = await apiClient.patch(`/discharge/targets/${row.id_target}/checklist`, {
          actual_discharge_at: confirmedAt,
        });
        confirmedAt = data?.data?.actual_discharge_at || confirmedAt;
        bedReleased = Boolean(data?.bed_released);
        alreadyConfirmed = Boolean(data?.already_confirmed);
      }
      setTargets((current) => current.map((item) => (
        item.id_target === row.id_target
          ? { ...item, actual_discharge_at: confirmedAt, updated_at: confirmedAt }
          : item
      )));
      setSummary((current) => (
        current && !alreadyConfirmed
          ? { ...current, total_discharged: Number(current.total_discharged || 0) + 1 }
          : current
      ));
      setDetailModal((current) => (
        current && current.target?.id_target === row.id_target
          ? { ...current, target: { ...current.target, actual_discharge_at: confirmedAt } }
          : current
      ));
      setLastUpdated(confirmedAt);
      setNotice(
        usingMock
          ? `Pasien ${row.episode_code} dikonfirmasi sudah pulang (data contoh).`
          : bedReleased
            ? `Pasien ${row.episode_code} dikonfirmasi keluar dan tempat tidur dibebaskan.`
            : `Pasien ${row.episode_code} dikonfirmasi sudah pulang.`
      );
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal mengonfirmasi pasien keluar.');
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction || saving) return;
    const action = confirmAction;
    setConfirmAction(null);
    if (action.kind === 'discharge') {
      await handleConfirmDischarge(action.row);
    } else if (action.kind === 'blocked') {
      await executeStatusChange(action.idTarget, action.field, 'BLOCKED');
    }
  };

  const handleStatusChange = async (idTarget, field, value) => {
    if (!canEditField(field)) return;
    if (field.startsWith('status_') && value === 'BLOCKED') {
      const currentRow = targets.find((row) => row.id_target === idTarget);
      if (currentRow && currentRow[field] !== 'BLOCKED') {
        const fieldLabel = CHECKLIST_FIELDS.find((item) => item.key === field)?.label || field;
        setConfirmAction({
          kind: 'blocked',
          idTarget,
          field,
          title: `Ubah ${fieldLabel} ke Terhambat?`,
          message: `Yakin mengubah status ${fieldLabel} pasien ${currentRow.episode_code} menjadi Terhambat (BLOCKED)? Pastikan hambatan segera dikoordinasikan.`,
          confirmLabel: 'Ya, Tandai Terhambat',
          tone: 'danger',
        });
        return;
      }
    }
    await executeStatusChange(idTarget, field, value);
  };

  const executeStatusChange = async (idTarget, field, value) => {
    if (!canEditField(field)) return;
    if (field === 'doctor_visit_at' || field === 'discharge_order_at') {
      const target = targets.find((row) => row.id_target === idTarget);
      const timeError = getDischargeMilestoneError(
        field === 'doctor_visit_at' ? value : toDateTimeLocal(target?.doctor_visit_at),
        field === 'discharge_order_at' ? value : toDateTimeLocal(target?.discharge_order_at)
      );
      if (timeError) {
        setError(timeError);
        return;
      }
    }
    const nextValue = field.endsWith('_at') ? toJakartaTimestamp(value) : value;
    setSaving(true);
    setError('');
    try {
      if (!usingMock) {
        await apiClient.patch(`/discharge/targets/${idTarget}/checklist`, { [field]: nextValue });
      }
      setTargets((current) => current.map((row) => (
        row.id_target === idTarget
          ? { ...row, [field]: nextValue, updated_at: new Date().toISOString() }
          : row
      )));
      setLastUpdated(new Date().toISOString());
      setNotice(usingMock ? 'Perubahan disimpan sementara (data contoh).' : 'Status kesiapan berhasil diperbarui.');
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal memperbarui status kesiapan.');
    } finally {
      setSaving(false);
    }
  };

  const openBarrierModal = (row) => {
    if (!roleConfig.barrierCategories.length) return;
    setBarrierCategory(roleConfig.barrierCategories[0].value);
    setBarrierNote('');
    setBarrierModal({ targetId: row.id_target, episodeCode: row.episode_code });
  };

  const openCreateModal = () => {
    if (!roleConfig.canCreateTarget) return;
    setError('');
    setCreateForm({
      episode_code: '',
      id_poli: unitFilter || '',
      id_tt: '',
      doctor_visit_at: '',
      discharge_order_at: '',
    });
    setCreateModal(true);
  };

  const submitCreateTarget = async (event) => {
    event.preventDefault();
    if (!roleConfig.canCreateTarget) return;
    const episodeCode = createForm.episode_code.trim();
    if (!episodeCode) {
      setError('Kode episode wajib diisi.');
      return;
    }
    const milestoneError = getDischargeMilestoneError(
      createForm.doctor_visit_at,
      createForm.discharge_order_at
    );
    if (milestoneError) {
      setError(milestoneError);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const doctorVisitAt = toJakartaTimestamp(createForm.doctor_visit_at);
      const dischargeOrderAt = toJakartaTimestamp(createForm.discharge_order_at);
      const payload = {
        episode_code: episodeCode,
        target_date: targetDate,
        id_poli: createForm.id_poli ? Number(createForm.id_poli) : null,
        id_tt: createForm.id_tt ? Number(createForm.id_tt) : null,
        doctor_visit_at: doctorVisitAt,
      };
      let createdTarget: DischargeTarget = {
        id_target: Date.now(),
        ...payload,
        discharge_order_at: dischargeOrderAt,
        nama_poli: unitOptions.find((item) => String(item.id_poli) === createForm.id_poli)?.nama_poli || null,
        status_admin_bpjs: 'PENDING',
        status_farmasi: 'PENDING',
        status_lab_penunjang: 'PENDING',
        status_transportasi: 'NA',
        barriers: [],
      };
      if (!usingMock) {
        const { data } = await apiClient.post('/discharge/targets', payload);
        createdTarget = { ...createdTarget, ...(data?.data || {}) };
        if (dischargeOrderAt && createdTarget.id_target) {
          const patchRes = await apiClient.patch(
            `/discharge/targets/${createdTarget.id_target}/checklist`,
            { discharge_order_at: dischargeOrderAt }
          );
          createdTarget = { ...createdTarget, ...(patchRes.data?.data || { discharge_order_at: dischargeOrderAt }) };
        }
      }
      setTargets((current) => [createdTarget, ...current]);
      setLastUpdated(new Date().toISOString());
      setNotice(usingMock ? 'Target ditambahkan sementara (data contoh).' : 'Target pulang berhasil dibuat.');
      setCreateModal(false);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal membuat target pulang.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadImportTemplate = async () => {
    setDownloadingTemplate(true);
    setError('');
    try {
      await downloadDischargeImportTemplate(targetDate);
      setNotice('Template Excel berhasil diunduh.');
    } catch {
      setError('Gagal membuat template Excel. Coba lagi.');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const openImportModal = () => {
    setImportRows([]);
    setImportFileName('');
    setImportError('');
    setImportModal(true);
  };

  const handleImportFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setImportRows([]);
    setImportFileName('');
    setImportError('');
    if (!file) return;

    try {
      const rows = await parseDischargeImportFile(file);
      setImportRows(rows);
      setImportFileName(file.name);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'File tidak dapat diproses.');
    }
  };

  const confirmImport = async (rowsOverride?: DischargeImportRow[]) => {
    const rowsToImport = rowsOverride || importRows;
    if (!rowsToImport.length) {
      setImportError('Pilih file yang berisi minimal satu baris data valid.');
      return;
    }
    if (!roleConfig.canCreateTarget) {
      setImportError('Role Anda tidak memiliki izin backend untuk membuat target discharge.');
      return;
    }
    if (usingMock) {
      setImportError('Impor memerlukan koneksi backend aktif; data contoh tidak dapat digunakan.');
      return;
    }
    if (
      userRole === 'pelayanan_igd'
      && rowsToImport.some((row) => row.status_admin_bpjs !== 'PENDING' || row.status_farmasi !== 'PENDING')
    ) {
      setImportError('Role Pelayanan/IGD hanya dapat mengimpor status Admin/BPJS dan Farmasi bernilai PENDING.');
      return;
    }
    const invalidMilestoneRow = rowsToImport.findIndex((row) => (
      getDischargeMilestoneError(row.doctor_visit_at, row.discharge_order_at)
    ));
    if (invalidMilestoneRow >= 0) {
      const message = getDischargeMilestoneError(
        rowsToImport[invalidMilestoneRow].doctor_visit_at,
        rowsToImport[invalidMilestoneRow].discharge_order_at
      );
      setImportError(`Baris ${invalidMilestoneRow + 2}: ${message}`);
      return;
    }

    setImporting(true);
    setImportError('');
    const failures: string[] = [];
    let importedCount = 0;
    try {
      for (let index = 0; index < rowsToImport.length; index += 1) {
        const row = rowsToImport[index];
        let createdTargetId: number | null = null;
        try {
          const createResponse = await apiClient.post('/discharge/targets', {
            episode_code: row.episode_code,
            target_date: row.target_date,
            id_poli: row.id_poli,
            doctor_visit_at: row.doctor_visit_at,
          });
          createdTargetId = createResponse.data?.data?.id_target;
          if (!createdTargetId) throw new Error('Target dibuat tanpa ID yang valid.');

          const checklistPayload = userRole === 'admin_it'
            ? {
              status_admin_bpjs: row.status_admin_bpjs,
              status_farmasi: row.status_farmasi,
              status_lab_penunjang: row.status_lab_penunjang,
              discharge_order_at: row.discharge_order_at,
            }
            : {
              status_lab_penunjang: row.status_lab_penunjang,
              discharge_order_at: row.discharge_order_at,
            };
          await apiClient.patch(
            `/discharge/targets/${createdTargetId}/checklist`,
            checklistPayload
          );
          importedCount += 1;
        } catch (err) {
          const message = err.response?.data?.message
            || err.response?.data?.error
            || (err instanceof Error ? err.message : 'Kesalahan tidak diketahui.');
          const partialNote = createdTargetId
            ? ' (target sudah dibuat, tetapi pembaruan checklist gagal)'
            : '';
          failures.push(`Baris ${index + 2}${partialNote}: ${message}`);
        }
      }

      await loadData();
      if (failures.length) {
        setError(`Impor selesai sebagian: ${importedCount} berhasil, ${failures.length} gagal. ${failures.slice(0, 3).join(' ')}`);
      } else {
        setNotice(`${importedCount} target berhasil diimpor.`);
      }
      setImportModal(false);
      setImportRows([]);
      setImportFileName('');
    } finally {
      setImporting(false);
    }
  };

  const submitBarrier = async (event) => {
    event.preventDefault();
    if (!barrierModal) return;
    if (!roleConfig.barrierCategories.some((item) => item.value === barrierCategory)) {
      setError('Role Anda tidak memiliki akses untuk kategori hambatan tersebut.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = { category: barrierCategory, catatan: barrierNote.trim() || null };
      let createdBarrier: DischargeBarrier = {
        id_barrier: Date.now(),
        ...payload,
        reported_at: new Date().toISOString(),
        status: 'ACTIVE' as const,
        resolved_at: null,
        resolved_by: null,
        resolution_note: null,
      };
      if (!usingMock) {
        const { data } = await apiClient.post(
          `/discharge/targets/${barrierModal.targetId}/barriers`,
          payload
        );
        createdBarrier = data?.data || createdBarrier;
      }
      setTargets((current) => current.map((row) => (
        row.id_target === barrierModal.targetId
          ? { ...row, barriers: [createdBarrier, ...(row.barriers || [])] }
          : row
      )));
      setLastUpdated(new Date().toISOString());
      setNotice(usingMock ? 'Hambatan ditambahkan sementara (data contoh).' : 'Hambatan berhasil dilaporkan.');
      setBarrierModal(null);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal melaporkan hambatan.');
    } finally {
      setSaving(false);
    }
  };

  const openResolveModal = (barrier: DischargeBarrier) => {
    if (!canResolveBarrier(barrier) || !detailModal?.target) return;
    setResolveError('');
    setResolutionNote('');
    setResolveModal({
      barrier,
      targetId: detailModal.target.id_target,
      episodeCode: detailModal.target.episode_code,
    });
  };

  const closeResolveModal = () => {
    if (saving) return;
    setResolveModal(null);
    setResolutionNote('');
    setResolveError('');
  };

  const submitResolveBarrier = async (event) => {
    event.preventDefault();
    if (!resolveModal || !canResolveBarrier(resolveModal.barrier)) return;
    const { barrier, targetId } = resolveModal;
    const trimmedNote = resolutionNote.trim();
    if (!trimmedNote) {
      setResolveError('Catatan penyelesaian wajib diisi.');
      return;
    }
    if (trimmedNote.length > 500) {
      setResolveError('Catatan penyelesaian maksimal 500 karakter.');
      return;
    }

    setSaving(true);
    setResolveError('');
    setError('');
    try {
      let resolvedBarrier: DischargeBarrier = {
        ...barrier,
        status: 'RESOLVED',
        resolved_at: new Date().toISOString(),
        resolution_note: trimmedNote,
      };
      if (!usingMock) {
        const { data } = await apiClient.patch<{ data: DischargeBarrier }>(
          `/discharge/barriers/${barrier.id_barrier}/resolve`,
          { resolution_note: trimmedNote }
        );
        resolvedBarrier = data?.data;
        if (resolvedBarrier?.status !== 'RESOLVED' || !resolvedBarrier.resolved_at) {
          throw new Error('Respons penyelesaian hambatan tidak valid.');
        }
      }

      setDetailModal((current) => current && ({
        ...current,
        barriers: current.barriers.map((item) => (
          item.id_barrier === barrier.id_barrier ? { ...item, ...resolvedBarrier } : item
        )),
      }));
      setTargets((current) => current.map((row) => (
        row.id_target === targetId
          ? {
            ...row,
            barriers: (row.barriers || []).map((item) => (
              item.id_barrier === barrier.id_barrier ? { ...item, ...resolvedBarrier } : item
            )),
          }
          : row
      )));
      if (!usingMock) {
        apiClient
          .get<{ data: DischargeTimeline }>(`/discharge/targets/${targetId}/timeline`)
          .then(({ data }) => {
            if (data?.data && Array.isArray(data.data.events)) {
              setTimeline(data.data);
            }
          })
          .catch(() => {});
      } else {
        setTimeline((current) => current && ({
          ...current,
          events: [
            ...current.events,
            {
              type: 'barrier_resolved' as const,
              label: `Hambatan diselesaikan: ${getBarrierLabel(barrier.category)}`,
              at: resolvedBarrier.resolved_at || new Date().toISOString(),
              category: barrier.category,
              note: resolvedBarrier.resolution_note || trimmedNote,
            },
          ].sort((left, right) => left.at.localeCompare(right.at)),
        }));
      }
      setLastUpdated(new Date().toISOString());
      setNotice('Hambatan berhasil ditandai selesai.');
      setResolveModal(null);
      setResolutionNote('');
      setResolveError('');
    } catch (err) {
      setResolveError(err.response?.data?.message || err.response?.data?.error || 'Gagal menyelesaikan hambatan.');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (row) => {
    setDetailError('');
    setTimeline(null);
    const visibleBarriers = (row.barriers || []).filter((barrier) => !isHiddenBarrierCategory(barrier.category));
    setDetailModal({ target: row, barriers: visibleBarriers, audit: [] });
    if (usingMock) return;

    setDetailLoading(true);
    try {
      const [detailResponse, timelineResponse] = await Promise.all([
        apiClient.get(`/discharge/targets/${row.id_target}`),
        apiClient.get<{ data: DischargeTimeline }>(`/discharge/targets/${row.id_target}/timeline`),
      ]);
      const payload = detailResponse.data?.data || { target: row, barriers: row.barriers || [], audit: [] };
      setDetailModal({
        ...payload,
        barriers: (payload.barriers || []).filter((barrier) => !isHiddenBarrierCategory(barrier.category)),
      });
      const timelineData = timelineResponse.data?.data;
      if (!timelineData || timelineData.episode_code !== row.episode_code || !Array.isArray(timelineData.events)) {
        throw new Error('Respons lini masa episode tidak valid.');
      }
      setTimeline(timelineData);
    } catch (err) {
      setDetailError(err.response?.data?.message || err.response?.data?.error || 'Gagal memuat detail episode.');
    } finally {
      setDetailLoading(false);
    }
  };

  useEffect(() => {
    if (!exportMenuOpen) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !exportMenuRef.current?.contains(event.target)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [exportMenuOpen]);

  const windowChartData = useMemo<ChartData<'bar', number[], string>>(() => ({
    labels: windows.map((item) => item.discharge_window),
    datasets: [{
      label: 'Jumlah episode',
      data: windows.map((item) => Number(item.total_pasien || 0)),
      backgroundColor: ['#5b8c5a', '#4e79a7', '#c58a2b'],
      borderRadius: 6,
      maxBarThickness: 54,
    }],
  }), [windows]);

  const paretoChartData = useMemo<ChartData<'bar' | 'line', number[], string>>(() => ({
    labels: pareto.map((item) => getBarrierLabel(item.category)),
    datasets: [
      {
        type: 'bar',
        label: 'Frekuensi hambatan',
        data: pareto.map((item) => Number(item.count || 0)),
        backgroundColor: '#c7683d',
        borderRadius: 5,
        yAxisID: 'y',
      },
      {
        type: 'line',
        label: 'Kumulatif (%)',
        data: pareto.map((item) => Number(item.cumulative_percentage || 0)),
        borderColor: '#3f4b3b',
        backgroundColor: '#3f4b3b',
        pointRadius: 3,
        tension: 0.25,
        yAxisID: 'y1',
      },
    ],
  }), [pareto]);

  const needsActionForRole = useCallback((row: DischargeTarget): boolean => {
    if (row.actual_discharge_at) return false;
    const activeBarriers = getActiveVisibleBarriers(row.barriers || []);
    const overallStatus = getOverallStatus(row);
    if (userRole === 'dokter') {
      return !row.doctor_visit_at
        || !row.discharge_order_at
        || activeBarriers.some((barrier) => barrier.category === 'CLINICAL_PENDING');
    }
    if (userRole === 'farmasi') {
      return (row.status_farmasi !== 'READY' && row.status_farmasi !== 'NA')
        || activeBarriers.some((barrier) => barrier.category === 'PHARMACY_MEDS');
    }
    if (userRole === 'kasir') {
      return (row.status_admin_bpjs !== 'READY' && row.status_admin_bpjs !== 'NA')
        || activeBarriers.some((barrier) => barrier.category === 'INSURANCE_AUTH');
    }
    if (userRole === 'pelayanan_igd') {
      return ['PENDING', 'BLOCKED'].includes(row.status_lab_penunjang || 'PENDING')
        || overallStatus === 'READY'
        || activeBarriers.some((barrier) => !['PHARMACY_MEDS', 'INSURANCE_AUTH'].includes(barrier.category));
    }
    if (userRole === 'admin_it') {
      return overallStatus === 'BLOCKED'
        || overallStatus === 'PENDING'
        || overallStatus === 'READY'
        || activeBarriers.length > 0;
    }
    return overallStatus === 'BLOCKED' || activeBarriers.length > 0;
  }, [userRole]);

  const actionNeededCount = useMemo(
    () => targets.filter((row) => needsActionForRole(row)).length,
    [targets, needsActionForRole]
  );

  const availableCategories = roleConfig.barrierCategories;
  const displayedTargets = useMemo(() => (
    targets.filter((row) => {
      if (statusFilter && getOverallStatus(row) !== statusFilter) return false;
      if (actionNeededOnly && !needsActionForRole(row)) return false;
      return true;
    })
  ), [actionNeededOnly, needsActionForRole, statusFilter, targets]);

  const readinessSummary = useMemo(() => targets.reduce((summaryValue, row) => {
    const status = getOverallStatus(row);
    if (status === 'DISCHARGED') summaryValue.discharged += 1;
    if (status === 'READY') summaryValue.ready += 1;
    if (status === 'BLOCKED') summaryValue.blocked += 1;
    if (status === 'PENDING') summaryValue.pending += 1;
    return summaryValue;
  }, { ready: 0, blocked: 0, pending: 0, discharged: 0 }), [targets]);
  const activeUnitLabel = unitFilter
    ? unitOptions.find((unit) => String(unit.id_poli) === String(unitFilter))?.nama_poli || `Unit #${unitFilter}`
    : 'Semua unit';
  const activeWindowLabel = windowFilter === 'PAGI'
    ? 'Pagi (< 12:00)'
    : windowFilter === 'SIANG_SORE'
      ? 'Siang–sore (12:00–17:59)'
        : windowFilter === 'MALAM'
        ? 'Malam (≥ 18:00)'
        : 'Semua waktu';
  const dischargeExportRows = useMemo(() => displayedTargets.map((row) => ({
    episode_code: row.episode_code,
    unit: row.nama_poli || '—',
    status_keseluruhan: getOverallStatusLabel(row),
    status_farmasi: getStatusLabel(row.status_farmasi),
    status_admin_bpjs: getStatusLabel(row.status_admin_bpjs),
    status_lab_penunjang: getStatusLabel(row.status_lab_penunjang),
    admin_ready_at: row.admin_ready_at || '—',
    actual_discharge_at: row.actual_discharge_at || '—',
    hambatan_aktif: (row.barriers || []).filter((barrier) => barrier.status === 'ACTIVE' && !isHiddenBarrierCategory(barrier.category)).length,
  })), [displayedTargets]);
  const confirmBulkImport = async (rows: DischargeImportRow[]) => {
    await confirmImport(rows);
    setShowBulkImport(false);
  };
  const handleExportFile = async (format: ExportDischargeFormat) => {
    setExportMenuOpen(false);
    setExportingFormat(format);
    setError('');
    try {
      const payload = {
        targetDate,
        lastUpdated,
        unitLabel: activeUnitLabel,
        windowLabel: activeWindowLabel,
        summary,
        readinessSummary,
        targets: displayedTargets,
        pareto,
        getBarrierLabel,
      };
      let fileName = '';
      if (format === 'pdf') {
        const { exportDischargePdf } = await import('../utils/exportDischargePdf');
        fileName = exportDischargePdf(payload);
      } else if (format === 'docx') {
        const { exportDischargeDocx } = await import('../utils/exportDischargeFiles');
        fileName = await exportDischargeDocx(payload);
      } else if (format === 'xlsx') {
        const { exportDischargeXlsx } = await import('../utils/exportDischargeFiles');
        fileName = await exportDischargeXlsx(payload);
      } else {
        const { exportDischargeCsv } = await import('../utils/exportDischargeFiles');
        fileName = exportDischargeCsv(payload);
      }
      setNotice(`File berhasil diunduh: ${fileName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat file unduhan di browser.');
    } finally {
      setExportingFormat(null);
    }
  };
  const detailReadiness = detailModal?.target ? getReadinessMeta(detailModal.target) : null;
  const printedAtLabel = formatDateTime(new Date().toISOString());

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="flex flex-col gap-3.5 min-w-0">
        <header className="hidden print:block mb-3.5 pb-2.5 border-b-2 border-slate-900" aria-hidden="true">
           <h1 className="m-0 mb-1 text-2xl font-bold text-slate-900">Laporan Pelacakan Pasien Pulang</h1>
          <p className="m-0.5 text-xs text-slate-600">
            Tanggal rencana pulang: <strong>{targetDate}</strong> · Unit: <strong>{activeUnitLabel}</strong> · Waktu pulang: <strong>{activeWindowLabel}</strong>
          </p>
          <p className="m-0.5 text-xs text-slate-600">
            Dicetak: <strong>{printedAtLabel} WIB</strong> · Diperbarui: <strong>{formatDateTime(lastUpdated)} WIB</strong> · Total: <strong>{targets.length} pasien</strong> · Tanpa data identitas pasien
          </p>
        </header>

        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div className="min-w-0">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">PELAYANAN OPERASIONAL</span>
            <h1 className="mt-0.5 text-2xl font-bold text-slate-900">Pelacakan Pasien Pulang</h1>
            <p className="mt-1 text-xs text-slate-500">
              Pantau kesiapan pasien pulang menggunakan kode samaran tanpa nama atau nomor rekam medis.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2 print:hidden">
            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 flex-1 sm:flex-initial">
              <span>Target tanggal</span>
              <input
                type="date"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
              />
            </label>
            {roleConfig.canCreateTarget && (
              <Button type="button" className={PRIMARY_BTN_CLASS} variant="primary" onClick={openCreateModal}>
                <Plus size={14} />
                Target baru
              </Button>
            )}
            {userRole === 'dokter' && (
              <Button
                type="button"
                className={`${PRIMARY_BTN_CLASS} w-full sm:w-auto`}
                variant="primary"
                onClick={() => openDoctorVisitModal()}
              >
                <PenLine size={14} />
                Catat Hasil Visite
              </Button>
            )}
            <Button
              type="button"
              className={OUTLINE_BTN_CLASS}
              variant="outline"
              onClick={handleDownloadImportTemplate}
              disabled={downloadingTemplate}
            >
              <Download size={14} />
              {downloadingTemplate ? 'Menyiapkan template...' : 'Unduh Template'}
            </Button>
            {['pelayanan_igd', 'admin_it'].includes(userRole) && (
              <Button type="button" className={OUTLINE_BTN_CLASS} variant="outline" onClick={() => setShowBulkImport(true)}>
                <FileSpreadsheet size={14} />
                Impor Data
              </Button>
            )}
            <Button type="button" className={OUTLINE_BTN_CLASS} variant="outline" onClick={loadData} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              Muat ulang
            </Button>
            <ExportMenu
              title="Pelacakan Pasien Pulang"
              fileNamePrefix="laporan-pasien-pulang"
              rows={dischargeExportRows}
              disabled={loading}
              columns={[
                { key: 'episode_code', label: 'Kode Episode' },
                { key: 'unit', label: 'Unit' },
                { key: 'status_keseluruhan', label: 'Status Keseluruhan' },
                { key: 'status_farmasi', label: 'Farmasi' },
                { key: 'status_admin_bpjs', label: 'Admin/BPJS' },
                { key: 'status_lab_penunjang', label: 'Lab/Penunjang' },
                { key: 'admin_ready_at', label: 'Admin/BPJS Selesai' },
                { key: 'actual_discharge_at', label: 'Jam Keluar Aktual' },
                { key: 'hambatan_aktif', label: 'Hambatan Aktif' },
              ]}
              summary={{
                'Tanggal rencana pulang': targetDate,
                Unit: activeUnitLabel,
                'Tanpa data identitas': 'Ya',
              }}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 print:hidden">
          <span>
            Diperbarui: <strong className="text-slate-800">{formatDateTime(lastUpdated)}</strong> WIB
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {roleConfig.label}
            </span>
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              usingMock
                ? 'border-amber-200 bg-amber-50 text-amber-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}>
              {usingMock ? 'Data Contoh' : 'Data Langsung'}
            </span>
          </div>
        </div>
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs print:hidden ${
            !canEdit
              ? 'border-slate-200 bg-slate-50 text-slate-600'
              : 'border-[#4b5c2a]/20 bg-[#eef3e6] text-[#3f5922]'
          }`}
          role="note"
        >
          <Eye size={14} className="shrink-0" />
          <span>{roleConfig.helper}</span>
        </div>

        <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm print:hidden" aria-label="Filter discharge">
          <label className="flex min-w-[160px] flex-1 sm:flex-initial flex-col gap-1 text-xs font-semibold text-slate-600">
            <span>Unit/Poli</span>
            <select
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
              value={unitFilter}
              onChange={(event) => setUnitFilter(event.target.value)}
            >
              <option value="">Semua unit</option>
              {unitOptions.map((unit) => (
                <option key={unit.id_poli} value={unit.id_poli}>{unit.nama_poli}</option>
              ))}
            </select>
          </label>
          <label className="flex min-w-[180px] flex-1 sm:flex-initial flex-col gap-1 text-xs font-semibold text-slate-600">
            <span>Jendela waktu pulang</span>
            <select
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
              value={windowFilter}
              onChange={(event) => setWindowFilter(event.target.value)}
            >
              <option value="">Semua waktu</option>
              <option value="PAGI">Pagi · &lt; 12:00</option>
              <option value="SIANG_SORE">Siang–sore · 12:00–17:59</option>
              <option value="MALAM">Malam · ≥ 18:00</option>
            </select>
          </label>
          <label className="flex min-w-[180px] flex-1 sm:flex-initial flex-col gap-1 text-xs font-semibold text-slate-600">
            <span>Status Pulang</span>
            <select
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">Semua status</option>
              <option value="PENDING">Menunggu</option>
              <option value="BLOCKED">Terhambat</option>
              <option value="READY">Siap Pulang</option>
              <option value="DISCHARGED">Sudah Pulang</option>
            </select>
          </label>
          <Button
            type="button"
            variant={actionNeededOnly ? 'primary' : 'outline'}
            size="sm"
            aria-pressed={actionNeededOnly}
            onClick={() => setActionNeededOnly((current) => !current)}
            title="Tampilkan hanya episode yang membutuhkan tindakan sesuai peran Anda."
            className={actionNeededOnly
              ? 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#4b5c2a] px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#3e4d23]'
              : 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[#4b5c2a]/30 bg-[#eef3e6] px-3.5 text-xs font-semibold text-[#3f5922] whitespace-nowrap transition-colors hover:bg-[#e3ebd5]'}
          >
            <span>Perlu Saya Tindak</span>
            <span className={`inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
              actionNeededOnly ? 'bg-white/20 text-white' : 'bg-[#4b5c2a] text-white'
            }`}>
              {actionNeededCount}
            </span>
          </Button>
          {(unitFilter || windowFilter || statusFilter || actionNeededOnly) && (
            <Button
              type="button"
              className={OUTLINE_BTN_CLASS}
              variant="secondary"
              size="sm"
              onClick={() => {
                setUnitFilter('');
                setWindowFilter('');
                setStatusFilter('');
                setActionNeededOnly(false);
              }}
            >
              Reset filter
            </Button>
          )}
        </section>

        {showNotifPrompt && (
          <div className="print:hidden">
            <NotificationPermissionBanner onClose={() => setShowNotifPrompt(false)} />
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700" role="status">
            <ClipboardCheck size={16} className="shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <section className="grid grid-cols-1 gap-3 min-[421px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 print:grid-cols-6 print:break-inside-avoid" aria-label="Ringkasan discharge">
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Target Pulang</span>
            <strong className="text-4xl font-bold text-slate-900">{loading ? '—' : Number(summary?.total_targets ?? targets.length).toLocaleString('id-ID')}</strong>
            <span className="text-xs text-slate-500">Episode pada tanggal terpilih</span>
          </article>
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Siap Pulang</span>
            <strong className="text-4xl font-bold text-emerald-700">{loading ? '—' : readinessSummary.ready.toLocaleString('id-ID')}</strong>
            <span className="text-xs text-slate-500">Farmasi &amp; Kasir siap</span>
          </article>
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Terhambat</span>
            <strong className="text-4xl font-bold text-rose-700">{loading ? '—' : readinessSummary.blocked.toLocaleString('id-ID')}</strong>
            <span className="text-xs text-slate-500">Perlu tindak lanjut segera</span>
          </article>
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Menunggu</span>
            <strong className="text-4xl font-bold text-amber-700">{loading ? '—' : readinessSummary.pending.toLocaleString('id-ID')}</strong>
            <span className="text-xs text-slate-500">Farmasi atau Kasir belum siap</span>
          </article>
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah Pulang</span>
            <strong className="text-4xl font-bold text-sky-700">{loading ? '—' : readinessSummary.discharged.toLocaleString('id-ID')}</strong>
            <span className="text-xs text-slate-500">Sudah dikonfirmasi keluar</span>
          </article>
          <article className={`${CARD_CLASS} flex flex-col gap-1 p-4 print:shadow-none print:break-inside-avoid`}>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rata-rata Durasi</span>
            <strong className="text-4xl font-bold text-slate-900">
              {loading || summary?.median_turnaround_minutes === null || summary?.median_turnaround_minutes === undefined
                ? '—'
                : `${Number(summary.median_turnaround_minutes).toLocaleString('id-ID')} mnt`}
            </strong>
            <span className="text-xs text-slate-500">Instruksi pulang sampai keluar</span>
          </article>
        </section>

        <section className="grid grid-cols-1 gap-3.5 md:grid-cols-2 print:grid-cols-2 print:break-inside-avoid" aria-label="Analitik discharge">
          <article className={`${CARD_CLASS} print:shadow-none print:break-inside-avoid`}>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">WAKTU PULANG</span>
                <h2 className="text-xl font-bold text-slate-900">Jendela Waktu Pulang</h2>
              </div>
            </div>
            {windows.length === 0 ? (
              <div className="flex h-[250px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">Belum ada data waktu pulang.</div>
            ) : (
              <div className="relative h-[250px] w-full">
                <Bar
                  data={windowChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { display: false },
                      tooltip: {
                        titleFont: { size: 13, weight: 600 },
                        bodyFont: { size: 13 },
                      },
                    },
                    scales: {
                      x: {
                        ticks: { color: '#475569', font: { size: 13, weight: 600 }, padding: 8 },
                        grid: { display: false },
                      },
                      y: {
                        beginAtZero: true,
                        ticks: { precision: 0, color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
                        grid: { color: '#e2e8f0' },
                      },
                    },
                  }}
                />
              </div>
            )}
          </article>
          <article className={`${CARD_CLASS} print:shadow-none print:break-inside-avoid`}>
            <div className="mb-3 flex items-center justify-between">
              <div>
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">ANALISIS HAMBATAN</span>
                <h2 className="text-xl font-bold text-slate-900">Hambatan Terbanyak</h2>
              </div>
            </div>
            {pareto.length === 0 ? (
              <div className="flex h-[250px] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">Belum ada data hambatan.</div>
            ) : (
              <div className="relative h-[250px] w-full">
                <Chart
                  type="bar"
                  data={paretoChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                      legend: {
                        position: 'bottom',
                        labels: { color: '#334155', font: { size: 13, weight: 600 }, padding: 16 },
                      },
                      tooltip: {
                        titleFont: { size: 13, weight: 600 },
                        bodyFont: { size: 13 },
                      },
                    },
                    scales: {
                      x: {
                        ticks: {
                          color: '#475569',
                          font: { size: 12, weight: 600 },
                          maxRotation: 25,
                          minRotation: 0,
                        },
                        grid: { display: false },
                      },
                      y: {
                        beginAtZero: true,
                        ticks: { precision: 0, color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
                        grid: { color: '#e2e8f0' },
                      },
                      y1: {
                        beginAtZero: true,
                        max: 100,
                        position: 'right',
                        ticks: { color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
                        grid: { drawOnChartArea: false },
                      },
                    },
                  }}
                />
              </div>
            )}
          </article>
        </section>

        <section className={`${CARD_CLASS} print:shadow-none print:break-inside-avoid`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">DAFTAR PASIEN</span>
              <h2 className="text-xl font-bold text-slate-900">Kesiapan Pulang</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              {displayedTargets.length} pasien · {roleConfig.label}
            </span>
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-3 overflow-x-auto whitespace-nowrap text-xs text-slate-600" aria-label="Legenda status kesiapan">
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" /> Menunggu</span>
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500" /> Terhambat</span>
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" /> Siap Pulang</span>
            <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-full bg-sky-500" /> Sudah Pulang</span>
          </div>
          <div className="hidden xl:block print:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-left text-sm print:min-w-0 print:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-3 py-2.5">Kode Pasien</th>
                    <th className="px-3 py-2.5">Unit/Poli</th>
                    <th className="px-3 py-2.5">Kesiapan</th>
                    {CHECKLIST_FIELDS.map((field) => <th key={field.key} className="px-3 py-2.5">{field.label}</th>)}
                    {MILESTONE_FIELDS.map((field) => <th key={field.key} className="px-3 py-2.5">{field.label}</th>)}
                    <th className="px-3 py-2.5">Hambatan</th>
                    <th className="px-3 py-2.5 print:hidden">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500">Memuat data pasien pulang...</td></tr>
                  ) : displayedTargets.length === 0 ? (
                    <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500">Belum ada pasien yang sesuai filter pada tanggal ini.</td></tr>
                  ) : (
                    displayedTargets.map((row) => (
                      <tr key={row.id_target} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2.5 font-semibold">
                          <Button
                            type="button"
                            className="border-0 bg-transparent p-0 font-mono text-[15px] font-bold text-[#2f4518] underline-offset-2 hover:underline"
                            variant="outline"
                            size="sm"
                            onClick={() => openDetail(row)}
                            aria-label={`Buka detail episode ${row.episode_code}`}
                          >
                            {row.episode_code}
                          </Button>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{row.nama_poli || '—'}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col items-start gap-1">
                            <span className={getReadinessMeta(row).className} title={getOverallStatusTooltip(row)}>
                              {getReadinessMeta(row).label}
                            </span>
                            {needsLabCheck(row) && (
                              <span className="whitespace-nowrap text-xs font-medium text-amber-700">
                                Cek hasil lab
                              </span>
                            )}
                          </div>
                        </td>
                        {CHECKLIST_FIELDS.map((field) => (
                          <td key={field.key} className="px-3 py-2.5">
                            <div className="flex flex-col items-start gap-1">
                              {canEditField(field.key) ? (
                                <select
                                  className={`${getInitialsStatus(row[field.key])} cursor-pointer outline-none focus:ring-2 focus:ring-[#4b5c2a]/20`}
                                  value={row[field.key] || 'PENDING'}
                                  title={getStatusTooltip(row[field.key] || 'PENDING')}
                                  disabled={saving}
                                  onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                                >
                                  {STATUS_OPTIONS.map((status) => (
                                    <option key={status} value={status}>{getStatusLabel(status)}</option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  className={getInitialsStatus(row[field.key])}
                                  title={`${getStatusTooltip(row[field.key] || 'PENDING')} Diubah oleh ${CHECKLIST_OWNER_LABELS[field.key] || 'unit terkait'}.`}
                                >
                                  {getStatusLabel(row[field.key] || 'PENDING')}
                                </span>
                              )}
                              {field.key === 'status_admin_bpjs' && (
                                <small className={`whitespace-nowrap text-xs ${
                                  row.status_admin_bpjs === 'READY' ? 'text-emerald-700' : 'text-slate-500'
                                }`}>
                                  {formatAdminReadyLabel(row)}
                                </small>
                              )}
                            </div>
                          </td>
                        ))}
                        {MILESTONE_FIELDS.map((field) => (
                          <td key={field.key} className="px-3 py-2.5">
                            {field.key === 'actual_discharge_at' ? (
                              row.actual_discharge_at ? (
                                <span className="whitespace-nowrap text-xs font-medium text-sky-700">
                                  {formatDateTime(row.actual_discharge_at)}
                                </span>
                              ) : canConfirmDischarge && getOverallStatus(row) === 'READY' ? (
                                <Button
                                  type="button"
                                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#4b5c2a] px-2.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#3e4d23] disabled:opacity-60 disabled:cursor-not-allowed"
                                  variant="primary"
                                  size="sm"
                                  disabled={saving}
                                  onClick={() => requestConfirmDischarge(row)}
                                >
                                  <CheckCircle2 size={13} />
                                  Konfirmasi Pasien Keluar
                                </Button>
                              ) : (
                                <span
                                  className="whitespace-nowrap text-xs text-slate-500"
                                  title={getDischargeBlockerReasons(row).join(' · ') || 'Menunggu konfirmasi keluar.'}
                                >
                                  {getDischargeBlockerReasons(row).length > 0 ? 'Belum siap keluar' : 'Belum keluar'}
                                </span>
                              )
                            ) : userRole === 'dokter' ? (
                              <span className={`whitespace-nowrap text-xs ${
                                row[field.key] ? 'font-semibold text-slate-700' : 'text-slate-400'
                              }`}>
                                {row[field.key] ? formatTimelineTime(row[field.key]) : 'Belum diisi'}
                              </span>
                            ) : canEditField(field.key) ? (
                              <input
                                type="datetime-local"
                                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                                value={toDateTimeLocal(row[field.key])}
                                disabled={saving}
                                aria-label={`${field.label} ${row.episode_code}`}
                                onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                              />
                            ) : (
                              <span className="whitespace-nowrap text-xs text-slate-600">
                                {formatDateTime(row[field.key])}
                              </span>
                            )}
                          </td>
                        ))}
                        <td className="px-3 py-2.5">
                          {(() => {
                             const visibleBarriers = getActiveVisibleBarriers(row.barriers || []);
                            return visibleBarriers.length ? (
                              <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 whitespace-nowrap">
                                {visibleBarriers.length} · {getBarrierLabel(visibleBarriers[0].category)}
                              </span>
                            ) : <span className="text-slate-400">—</span>;
                          })()}
                        </td>
                        <td className="px-3 py-2.5 print:hidden">
                          <div className="flex items-center gap-1.5">
                            {userRole === 'dokter' && (
                              <Button
                                type="button"
                                className={OUTLINE_BTN_SM_CLASS}
                                variant="outline"
                                size="sm"
                                onClick={() => openDoctorVisitModal(row)}
                              >
                                <PenLine size={13} />
                                Catat Visite
                              </Button>
                            )}
                            <Button type="button" className={OUTLINE_BTN_SM_CLASS} variant="outline" size="sm" onClick={() => openDetail(row)}>
                              <Eye size={13} />
                              Detail
                            </Button>
                            {roleConfig.barrierCategories.length > 0 && (
                              <Button type="button" className={OUTLINE_BTN_SM_CLASS} variant="outline" size="sm" onClick={() => openBarrierModal(row)}>
                                <Plus size={13} />
                                Hambatan
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:hidden print:hidden">
            {loading ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">Memuat data pasien pulang...</div>
            ) : displayedTargets.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">Belum ada pasien yang sesuai filter pada tanggal ini.</div>
            ) : (
              displayedTargets.map((row) => {
                const readiness = getReadinessMeta(row);
                const ReadinessIcon = readiness.icon;
                const progressColor = readiness.status === 'DISCHARGED'
                  ? 'bg-sky-500'
                  : readiness.status === 'BLOCKED'
                    ? 'bg-rose-500'
                    : readiness.status === 'READY'
                      ? 'bg-emerald-500'
                      : 'bg-amber-500';
                return (
                  <article className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3" key={`mobile-${row.id_target}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <Button
                          type="button"
                          className="self-start border-0 bg-transparent p-0 font-mono text-[15px] font-bold text-[#2f4518] underline-offset-2 hover:underline"
                          variant="outline"
                          size="sm"
                          onClick={() => openDetail(row)}
                          aria-label={`Buka detail episode ${row.episode_code}`}
                        >
                          {row.episode_code}
                        </Button>
                        <span className="text-xs text-slate-500">{row.nama_poli || 'Unit belum ditentukan'}</span>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span className={readiness.className} title={getOverallStatusTooltip(row)}>
                          <ReadinessIcon size={13} />
                          {readiness.label}
                        </span>
                        {needsLabCheck(row) && (
                          <span className="whitespace-nowrap text-xs font-medium text-amber-700">
                            Cek hasil lab
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                        <span
                          className={`block h-full rounded-full transition-all ${progressColor}`}
                          style={{ width: `${(readiness.completed / readiness.total) * 100}%` }}
                        />
                      </div>
                      <span className="whitespace-nowrap">{readiness.completed}/{readiness.total} selesai</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {CHECKLIST_FIELDS.map((field) => (
                        <div key={field.key} className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{field.label}</span>
                          {canEditField(field.key) ? (
                            <select
                              className={`${getInitialsStatus(row[field.key])} w-full cursor-pointer outline-none`}
                              value={row[field.key] || 'PENDING'}
                              disabled={saving}
                              onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                              aria-label={`${field.label} ${row.episode_code}`}
                            >
                              {STATUS_OPTIONS.map((status) => (
                                <option key={status} value={status}>{getStatusLabel(status)}</option>
                              ))}
                            </select>
                          ) : (
                            <strong
                              className={`${getInitialsStatus(row[field.key])} self-start`}
                              title={`${getStatusTooltip(row[field.key] || 'PENDING')} Diubah oleh ${CHECKLIST_OWNER_LABELS[field.key] || 'unit terkait'}.`}
                            >
                              {getStatusLabel(row[field.key] || 'PENDING')}
                            </strong>
                          )}
                          {field.key === 'status_admin_bpjs' && (
                            <small className={`text-xs ${
                              row.status_admin_bpjs === 'READY' ? 'text-emerald-700' : 'text-slate-500'
                            }`}>
                              {formatAdminReadyLabel(row)}
                            </small>
                          )}
                        </div>
                      ))}
                    </div>
                    {userRole === 'dokter' && (
                      <div className="grid grid-cols-2 gap-2">
                        {MILESTONE_FIELDS.slice(0, 2).map((field) => (
                          <div key={field.key} className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{field.label}</span>
                            <strong className={`text-xs ${
                              row[field.key] ? 'text-slate-700' : 'text-slate-400'
                            }`}>
                              {row[field.key] ? formatTimelineTime(row[field.key]) : 'Belum diisi'}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                      <span className="font-semibold text-slate-500">Hambatan</span>
                      <strong className="text-right text-slate-800">
                        {(() => {
                           const visibleBarriers = getActiveVisibleBarriers(row.barriers || []);
                          return visibleBarriers.length
                            ? `${visibleBarriers.length} · ${getBarrierLabel(visibleBarriers[0].category)}`
                            : 'Tidak ada hambatan';
                        })()}
                      </strong>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {userRole === 'dokter' && (
                        <Button
                          type="button"
                          className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#4b5c2a] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#3e4d23] disabled:opacity-60"
                          variant="primary"
                          size="sm"
                          onClick={() => openDoctorVisitModal(row)}
                        >
                          <Plus size={14} />
                          Catat Hasil Visite
                        </Button>
                      )}
                      {canConfirmDischarge && getOverallStatus(row) === 'READY' && (
                        <Button
                          type="button"
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#4b5c2a] px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#3e4d23] disabled:opacity-60 disabled:cursor-not-allowed"
                          variant="primary"
                          size="sm"
                          disabled={saving}
                          onClick={() => requestConfirmDischarge(row)}
                        >
                          <CheckCircle2 size={14} />
                          Konfirmasi Pasien Keluar
                        </Button>
                      )}
                      <Button type="button" className={`${OUTLINE_BTN_SM_CLASS} flex-1`} variant="outline" size="sm" onClick={() => openDetail(row)}>
                        <Eye size={13} />
                        Detail
                      </Button>
                      {roleConfig.barrierCategories.length > 0 && (
                        <Button type="button" className={`${OUTLINE_BTN_SM_CLASS} flex-1`} variant="outline" size="sm" onClick={() => openBarrierModal(row)}>
                          <Plus size={13} />
                          Lapor Hambatan
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {userRole === 'dokter' && doctorVisitModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !saving) setDoctorVisitModal(null);
            }}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="doctor-visit-title"
              ref={doctorVisitModalRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">DOKTER</span>
                  <h2 id="doctor-visit-title" className="mt-0.5 text-lg font-bold text-slate-900">
                    Catat Hasil Visite
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Pilih episode, lalu isi minimal salah satu jam (Visite atau Instruksi Pulang) tanpa nama pasien/No. RM/NIK.
                  </p>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setDoctorVisitModal(null)}
                  disabled={saving}
                  aria-label="Tutup modal hasil visite"
                >
                  <X size={18} />
                </Button>
              </div>

              <form onSubmit={saveDoctorVisit} className="space-y-4">
                <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                  Episode
                  <select
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={doctorVisitModal.targetId}
                    onChange={(event) => selectDoctorVisitTarget(event.target.value)}
                    disabled={saving}
                    required
                  >
                    <option value="">Pilih kode episode</option>
                    {targets.map((target) => (
                      <option key={target.id_target} value={target.id_target}>
                        {target.episode_code} · {target.nama_poli || 'Unit belum ditentukan'}
                      </option>
                    ))}
                  </select>
                </label>

                <div
                  className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1"
                  role="tablist"
                  aria-label="Sumber hasil visite"
                >
                  {([
                    { key: 'manual' as const, label: 'Input Manual', icon: PenLine },
                    { key: 'foto' as const, label: 'Foto Lampiran', icon: Camera },
                    { key: 'dokumen' as const, label: 'Dokumen', icon: FileText },
                  ]).map(({ key, label, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={doctorVisitModal.tab === key}
                      className={`inline-flex min-h-10 items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                        doctorVisitModal.tab === key
                          ? 'bg-white text-[#3f5922] shadow-sm'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                      onClick={() => {
                        setDoctorVisitModal((current) => current && ({
                          ...current,
                          tab: key,
                          confirmed: false,
                          file: null,
                          uploadMessage: '',
                        }));
                        setDoctorVisitUploadError('');
                        if (doctorVisitFileInputRef.current) doctorVisitFileInputRef.current.value = '';
                        if (doctorVisitCameraInputRef.current) doctorVisitCameraInputRef.current.value = '';
                      }}
                      disabled={saving}
                    >
                      <Icon size={14} />
                      {label}
                    </button>
                  ))}
                </div>

                {doctorVisitModal.tab === 'manual' ? (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                        Jam Visite Dokter
                          <input
                            type="time"
                            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                            value={doctorVisitModal.doctorVisitAt}
                          onChange={(event) => {
                            setDoctorVisitUploadError('');
                            setDoctorVisitModal((current) => current && ({
                              ...current,
                              doctorVisitAt: event.target.value,
                              confirmed: false,
                            }));
                          }}
                          disabled={saving}
                        />
                        <span className="text-xs font-normal text-slate-500">Kosongkan jika belum dicatat.</span>
                      </label>
                      <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                        Instruksi Pulang
                          <input
                            type="time"
                            className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                            value={doctorVisitModal.dischargeOrderAt}
                          onChange={(event) => {
                            setDoctorVisitUploadError('');
                            setDoctorVisitModal((current) => current && ({
                              ...current,
                              dischargeOrderAt: event.target.value,
                              confirmed: false,
                            }));
                          }}
                          disabled={saving}
                        />
                        <span className="text-xs font-normal text-slate-500">Kosongkan jika belum dicatat.</span>
                      </label>
                    </div>
                    <label className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                      Catatan / Hasil Visite
                      <textarea
                        className="min-h-24 resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                        value={doctorVisitModal.doctorVisitNote}
                        maxLength={2000}
                        placeholder="Ringkasan klinis atau instruksi pulang singkat, tanpa nama/No. RM/NIK."
                        onChange={(event) => {
                          setDoctorVisitUploadError('');
                          setDoctorVisitModal((current) => current && ({
                            ...current,
                            doctorVisitNote: event.target.value,
                            confirmed: false,
                          }));
                        }}
                        disabled={saving}
                      />
                      <span className="text-xs font-normal text-slate-500">
                        Maksimal 2.000 karakter. Jangan masukkan data identitas pasien.
                      </span>
                    </label>
                    {doctorVisitTimeError && (
                      <p className="m-0 text-xs font-medium text-rose-700" role="alert">
                        {doctorVisitTimeError}
                      </p>
                    )}
                    <label className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#4b5c2a]"
                        checked={doctorVisitModal.confirmed}
                        onChange={(event) => setDoctorVisitModal((current) => current && ({
                          ...current,
                          confirmed: event.target.checked,
                        }))}
                        disabled={saving}
                        required
                      />
                      <span>
                        Saya sudah memeriksa dan mengonfirmasi waktu visite/instruksi pulang.
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {doctorVisitModal.tab === 'foto' ? (
                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-slate-700">
                          Sumber foto (JPG/PNG, maks. 10 MB)
                        </span>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <label className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#4b5c2a] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#3e4d23] ${
                            saving ? 'cursor-not-allowed opacity-60' : ''
                          }`}>
                            <Camera size={15} aria-hidden="true" />
                            <span>Ambil Foto (Kamera)</span>
                            <input
                              ref={doctorVisitCameraInputRef}
                              type="file"
                              accept="image/jpeg,image/png"
                              capture="environment"
                              className="sr-only"
                              onChange={handleDoctorVisitFileChange}
                              disabled={saving}
                            />
                          </label>
                          <label className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 ${
                            saving ? 'cursor-not-allowed opacity-60' : ''
                          }`}>
                            <ImageIcon size={15} aria-hidden="true" />
                            <span>Pilih File / Galeri</span>
                            <input
                              ref={doctorVisitFileInputRef}
                              type="file"
                              accept="image/jpeg,image/png"
                              className="sr-only"
                              onChange={handleDoctorVisitFileChange}
                              disabled={saving}
                            />
                          </label>
                        </div>
                      </div>
                    ) : (
                      <label className="flex flex-col gap-2 text-xs font-semibold text-slate-700">
                        Pilih dokumen (PDF)
                        <input
                          ref={doctorVisitFileInputRef}
                          type="file"
                          accept="application/pdf"
                          className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700"
                          onChange={handleDoctorVisitFileChange}
                          disabled={saving}
                        />
                      </label>
                    )}
                    {doctorVisitModal.file && (
                      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
                        {doctorVisitModal.tab === 'foto' && doctorVisitPreviewUrl && (
                          <img
                            src={doctorVisitPreviewUrl}
                            alt="Pratinjau foto lampiran visite"
                            className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 bg-slate-50 object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="block truncate font-medium text-slate-800">{doctorVisitModal.file.name}</span>
                          <span className="block text-slate-500">
                            {(doctorVisitModal.file.size / (1024 * 1024)).toFixed(2)} MB
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDoctorVisitModal((current) => current && ({
                              ...current,
                              file: null,
                              uploadMessage: '',
                            }));
                            setDoctorVisitUploadError('');
                            if (doctorVisitFileInputRef.current) doctorVisitFileInputRef.current.value = '';
                            if (doctorVisitCameraInputRef.current) doctorVisitCameraInputRef.current.value = '';
                          }}
                          disabled={saving}
                          aria-label="Hapus file terpilih"
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}
                    {doctorVisitUploadError && (
                      <p className="m-0 text-xs font-medium text-rose-700" role="alert">
                        {doctorVisitUploadError}
                      </p>
                    )}
                    {doctorVisitModal.uploadMessage && (
                      <p className="m-0 text-xs text-emerald-700" role="status">
                        {doctorVisitModal.uploadMessage}
                      </p>
                    )}
                    <p className="m-0 text-xs leading-relaxed text-slate-500">
                      Maksimal 10 MB. File diperiksa di backend dalam memori dan langsung dibuang; belum ada OCR,
                      ekstraksi, atau penyimpanan dokumen.
                    </p>
                    {usingMock && (
                      <p className="m-0 text-xs text-amber-700" role="note">
                        Upload memerlukan koneksi backend aktif; data contoh tidak dapat digunakan.
                      </p>
                    )}
                  </div>
                )}

                {doctorVisitModal.tab === 'manual' && doctorVisitUploadError && (
                  <p className="m-0 text-xs font-medium text-rose-700" role="alert">
                    {doctorVisitUploadError}
                  </p>
                )}

                {(() => {
                  let disabledReason = '';
                  if (!saving) {
                    if (doctorVisitModal.tab === 'manual') {
                      if (!doctorVisitModal.targetId) disabledReason = 'Pilih episode terlebih dahulu untuk menyimpan.';
                      else if (!doctorVisitModal.doctorVisitAt && !doctorVisitModal.dischargeOrderAt) disabledReason = 'Isi minimal Jam Visite Dokter atau Instruksi Pulang.';
                      else if (doctorVisitTimeError) disabledReason = doctorVisitTimeError;
                      else if (!doctorVisitModal.confirmed) disabledReason = 'Centang kotak konfirmasi waktu sebelum menyimpan.';
                    } else if (usingMock) {
                      disabledReason = 'Unggah foto/dokumen memerlukan koneksi server aktif.';
                    } else if (!doctorVisitModal.targetId) {
                      disabledReason = 'Pilih episode terlebih dahulu sebelum mengunggah.';
                    } else if (!doctorVisitModal.file) {
                      disabledReason = doctorVisitModal.tab === 'foto'
                        ? 'Ambil atau pilih foto JPG/PNG terlebih dahulu.'
                        : 'Pilih file PDF terlebih dahulu.';
                    }
                  }
                  return disabledReason ? (
                    <p className="m-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600" role="note">
                      {disabledReason}
                    </p>
                  ) : null;
                })()}

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
                  <Button
                    type="button"
                    className={OUTLINE_BTN_CLASS}
                    variant="secondary"
                    onClick={() => setDoctorVisitModal(null)}
                    disabled={saving}
                  >
                    Batal
                  </Button>
                  {doctorVisitModal.tab === 'manual' ? (
                    <Button
                      type="submit"
                      className={PRIMARY_BTN_CLASS}
                      variant="primary"
                      disabled={
                        saving
                        || !doctorVisitModal.targetId
                        || (!doctorVisitModal.doctorVisitAt && !doctorVisitModal.dischargeOrderAt)
                        || !doctorVisitModal.confirmed
                        || Boolean(doctorVisitTimeError)
                      }
                    >
                      {saving ? 'Menyimpan...' : 'Simpan Hasil Visite'}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className={PRIMARY_BTN_CLASS}
                      variant="primary"
                      onClick={uploadDoctorVisitAttachment}
                      disabled={saving || usingMock || !doctorVisitModal.targetId || !doctorVisitModal.file}
                    >
                      {saving ? 'Mengunggah...' : 'Unggah Sementara'}
                    </Button>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}

        {createModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto print:hidden" role="presentation">
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-create-title"
              ref={createModalRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">TARGET BARU</span>
                  <h2 id="discharge-create-title" className="text-lg font-bold text-slate-900">Buat target pulang</h2>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setCreateModal(false)}
                  disabled={saving}
                  aria-label="Tutup modal target baru"
                >
                  <X size={18} />
                </Button>
              </div>
              <form onSubmit={submitCreateTarget} className="space-y-3.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="discharge-episode-code" className="text-xs font-semibold text-slate-700">Kode pasien (samaran)</label>
                  <input
                    id="discharge-episode-code"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={createForm.episode_code}
                    maxLength={64}
                    placeholder="Contoh: EP-2026-004"
                    onChange={(event) => setCreateForm((current) => ({
                      ...current,
                      episode_code: event.target.value,
                    }))}
                    disabled={saving}
                    required
                  />
                  <small className="text-xs text-slate-500">Gunakan kode samaran; jangan masukkan nama atau nomor rekam medis.</small>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="discharge-target-unit" className="text-xs font-semibold text-slate-700">Unit/Poli</label>
                  <select
                    id="discharge-target-unit"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={createForm.id_poli}
                    onChange={(event) => setCreateForm((current) => ({
                      ...current,
                      id_poli: event.target.value,
                    }))}
                    disabled={saving}
                  >
                    <option value="">Pilih unit (opsional)</option>
                    {unitOptions.map((unit) => (
                      <option key={unit.id_poli} value={unit.id_poli}>{unit.nama_poli}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="discharge-target-bed" className="text-xs font-semibold text-slate-700">
                    Tempat Tidur / Ruangan (opsional)
                  </label>
                  <select
                    id="discharge-target-bed"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={createForm.id_tt}
                    onChange={(event) => {
                      const idTt = event.target.value;
                      const bed = bedOptions.find((item) => String(item.id_tt) === idTt);
                      setCreateForm((current) => ({
                        ...current,
                        id_tt: idTt,
                        ...(bed ? { id_poli: String(bed.id_poli) } : {}),
                      }));
                    }}
                    disabled={saving}
                  >
                    <option value="">Tidak dikaitkan dengan tempat tidur</option>
                    {bedOptions.map((bed) => (
                      <option key={bed.id_tt} value={bed.id_tt}>
                        {bed.nama_poli} · {bed.kelas_ruang} ({bed.terisi}/{bed.total_kapasitas} terisi)
                      </option>
                    ))}
                    {!bedOptions.length && !usingMock && (
                      <option value="" disabled>Tidak ada tempat tidur yang sedang terisi</option>
                    )}
                  </select>
                  <small className="text-xs text-slate-500">
                    Saat pasien dikonfirmasi keluar, keterisian ruangan ini akan dikurangi otomatis.
                  </small>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="discharge-doctor-visit" className="text-xs font-semibold text-slate-700">Jam Visite (opsional)</label>
                  <input
                    id="discharge-doctor-visit"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    type="datetime-local"
                    value={createForm.doctor_visit_at}
                    onChange={(event) => setCreateForm((current) => ({
                      ...current,
                      doctor_visit_at: event.target.value,
                    }))}
                    disabled={saving}
                  />
                  <small className="text-xs text-slate-500">Diisi oleh perawat sesuai instruksi dokter.</small>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="discharge-order-time" className="text-xs font-semibold text-slate-700">Instruksi Pulang (opsional)</label>
                  <input
                    id="discharge-order-time"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    type="datetime-local"
                    value={createForm.discharge_order_at}
                    onChange={(event) => setCreateForm((current) => ({
                      ...current,
                      discharge_order_at: event.target.value,
                    }))}
                    disabled={saving}
                  />
                  <small className="text-xs text-slate-500">Diisi berdasarkan instruksi dokter.</small>
                </div>
                {createMilestoneError && (
                  <p className="m-0 text-xs font-medium text-rose-700" role="alert">
                    {createMilestoneError}
                  </p>
                )}
                {error && (
                  <p className="m-0 text-xs font-medium text-rose-700" role="alert">
                    {error}
                  </p>
                )}
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" className={OUTLINE_BTN_CLASS} variant="secondary" onClick={() => setCreateModal(false)} disabled={saving}>
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    className={PRIMARY_BTN_CLASS}
                    variant="primary"
                    disabled={saving || Boolean(createMilestoneError)}
                  >
                    {saving ? 'Menyimpan...' : 'Simpan target'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ImportModal
          open={showBulkImport && ['pelayanan_igd', 'admin_it'].includes(userRole)}
          title="Impor Target Pelacakan Pasien Pulang"
          templateColumns={[...DISCHARGE_IMPORT_COLUMNS]}
          requiredColumns={[...DISCHARGE_IMPORT_COLUMNS]}
          sampleRow={{
            episode_code: 'EP-CONTOH-001',
            target_date: targetDate,
            id_poli: '',
            doctor_visit_at: '',
            discharge_order_at: '',
            status_admin_bpjs: 'PENDING',
            status_farmasi: 'PENDING',
            status_lab_penunjang: 'PENDING',
          }}
          onClose={() => setShowBulkImport(false)}
          onConfirmImport={confirmBulkImport}
        />

        {importModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !importing) setImportModal(false);
            }}
          >
            <div
              className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-import-title"
              ref={importDialogRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">IMPOR DATA</span>
                  <h2 id="discharge-import-title" className="text-lg font-bold text-slate-900">Impor target discharge</h2>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setImportModal(false)}
                  disabled={importing}
                  aria-label="Tutup modal impor"
                >
                  <X size={18} />
                </Button>
              </div>

              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Gunakan kode episode samaran. Jangan sertakan nama pasien, No. RM, NIK, atau nominal. Kolom wajib:{' '}
                <span className="font-mono">{DISCHARGE_IMPORT_COLUMNS.join(', ')}</span>.
              </div>

              <label className="mb-4 flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                Pilih file Excel atau CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportFileChange}
                  disabled={importing}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-normal text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700"
                />
              </label>

              {importFileName && (
                <p className="mb-3 text-xs text-slate-600">
                  File: <strong>{importFileName}</strong> · {importRows.length} baris siap ditinjau
                </p>
              )}

              {!roleConfig.canCreateTarget && (
                <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800" role="note">
                  Role {roleConfig.label} tidak memiliki izin backend untuk membuat target. File dapat dipratinjau, tetapi konfirmasi impor tidak tersedia.
                </p>
              )}
              {usingMock && (
                <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800" role="note">
                  Koneksi backend belum aktif. Impor hanya dapat dilakukan saat data langsung tersedia.
                </p>
              )}
              {importError && (
                <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{importError}</span>
                </div>
              )}

              {importRows.length > 0 && (
                <div className="mb-4 overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <tr>
                        {DISCHARGE_IMPORT_COLUMNS.map((column) => (
                          <th key={column} className="whitespace-nowrap px-2.5 py-2">{column}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-700">
                      {importRows.slice(0, 10).map((row, index) => (
                        <tr key={`${row.episode_code}-${row.target_date}-${index}`}>
                          {DISCHARGE_IMPORT_COLUMNS.map((column) => (
                            <td key={column} className="whitespace-nowrap px-2.5 py-2">
                              {row[column] === null ? '—' : String(row[column])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importRows.length > 10 && (
                    <p className="border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      Pratinjau menampilkan 10 dari {importRows.length} baris.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  className={OUTLINE_BTN_CLASS}
                  variant="secondary"
                  onClick={() => setImportModal(false)}
                  disabled={importing}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  className={PRIMARY_BTN_CLASS}
                  variant="primary"
                  onClick={() => confirmImport()}
                  disabled={importing || !importRows.length || !roleConfig.canCreateTarget || usingMock}
                >
                  {importing ? 'Mengimpor...' : `Konfirmasi Impor (${importRows.length})`}
                </Button>
              </div>
            </div>
          </div>
        )}

        {barrierModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto print:hidden" role="presentation">
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-barrier-title"
              ref={modalRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">LAPOR HAMBATAN</span>
                  <h2 id="discharge-barrier-title" className="text-lg font-bold text-slate-900">Pasien {barrierModal.episodeCode}</h2>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setBarrierModal(null)}
                  disabled={saving}
                  aria-label="Tutup modal"
                >
                  <X size={18} />
                </Button>
              </div>
              <form onSubmit={submitBarrier} className="space-y-3.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="barrier-category" className="text-xs font-semibold text-slate-700">Kategori</label>
                  <select
                    id="barrier-category"
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15 disabled:bg-slate-100"
                    value={barrierCategory}
                    onChange={(event) => setBarrierCategory(event.target.value)}
                    disabled={saving || availableCategories.length <= 1}
                  >
                    {availableCategories.map((category) => (
                      <option key={category.value} value={category.value}>{category.label}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="barrier-note" className="text-xs font-semibold text-slate-700">Catatan singkat</label>
                  <textarea
                    id="barrier-note"
                    rows={4}
                    maxLength={500}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={barrierNote}
                    onChange={(event) => setBarrierNote(event.target.value)}
                    placeholder="Tanpa nama pasien, NIK, atau nomor rekam medis."
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button type="button" className={OUTLINE_BTN_CLASS} variant="secondary" onClick={() => setBarrierModal(null)} disabled={saving}>Batal</Button>
                  <Button type="submit" className={PRIMARY_BTN_CLASS} variant="primary" disabled={saving}>
                    {saving ? 'Menyimpan...' : 'Simpan Hambatan'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {detailModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !detailLoading) {
                setDetailModal(null);
              }
            }}
          >
            <div
              className="w-full max-w-[650px] max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-detail-title"
              ref={detailModalRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">DETAIL PASIEN</span>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <h2 id="discharge-detail-title" className="m-0 text-xl font-bold text-slate-900">{detailModal.target?.episode_code}</h2>
                    {detailReadiness && detailModal.target && (
                      <span className={detailReadiness.className} title={getOverallStatusTooltip(detailModal.target)}>
                        {detailReadiness.label}
                      </span>
                    )}
                    {detailModal.target && needsLabCheck(detailModal.target) && (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 whitespace-nowrap">
                        Cek hasil lab
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {detailModal.target?.nama_poli || 'Unit belum ditentukan'} · target {targetDate}
                  </p>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setDetailModal(null)}
                  disabled={detailLoading}
                  aria-label="Tutup detail episode"
                >
                  <X size={18} />
                </Button>
              </div>

              {detailError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{detailError}</span>
                </div>
              )}
              {detailLoading ? (
                <div className="py-8 text-center text-xs text-slate-500">Memuat lini masa episode...</div>
              ) : (
                <>
                  <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {CHECKLIST_FIELDS.map((field) => (
                      <div key={field.key} className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{field.label}</span>
                        <strong className={`${getInitialsStatus(detailModal.target?.[field.key])} self-start`}>
                          {getStatusLabel(detailModal.target?.[field.key] || 'PENDING')}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-slate-200 pt-3.5">
                    <h3 className="mb-2.5 text-base font-semibold text-slate-900">Lini Masa &amp; Riwayat Perubahan</h3>
                    {(() => {
                      const visibleTimelineEvents = (timeline?.events || []).filter(
                        (item) => !(item.category && isHiddenBarrierCategory(item.category))
                      );
                      if (!visibleTimelineEvents.length) {
                        return (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                            Belum ada aktivitas yang tercatat.
                          </div>
                        );
                      }
                      return (
                        <ol className="relative flex flex-col gap-3.5 pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-slate-200">
                          {visibleTimelineEvents.map((item, index) => (
                            <li key={`${item.type}-${item.at}-${index}`} className="relative flex flex-col gap-0.5">
                              <span
                                className="absolute -left-5 top-1 h-2.5 w-2.5 rounded-full border-2 border-emerald-600 bg-emerald-600"
                                aria-hidden="true"
                              />
                              <strong className="text-xs font-semibold text-slate-900">
                                {item.label} — {formatTimelineTime(item.at)}
                              </strong>
                              {item.note && (
                                <span className="break-words text-xs text-slate-600">
                                  Catatan: {item.note}
                                </span>
                              )}
                            </li>
                          ))}
                        </ol>
                      );
                    })()}
                  </div>

                  <div className="mt-4 border-t border-slate-200 pt-3.5">
                    <h3 className="mb-2.5 text-base font-semibold text-slate-900">Hambatan</h3>
                    {(detailModal.barriers || []).length === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada hambatan yang dilaporkan.</p>
                    ) : (
                      <ul className="space-y-2">
                        {detailModal.barriers.map((barrier) => {
                          const isResolved = barrier.status === 'RESOLVED';
                          return (
                            <li
                              key={barrier.id_barrier}
                              className={`grid grid-cols-1 gap-2.5 rounded-xl border px-3 py-2.5 text-xs sm:grid-cols-[minmax(130px,0.75fr)_minmax(0,1.5fr)_auto] sm:items-start ${
                                isResolved
                                  ? 'border-emerald-200 bg-emerald-50/50'
                                  : 'border-rose-200 bg-rose-50'
                              }`}
                            >
                              <div className="flex flex-col gap-0.5">
                                <strong className={isResolved ? 'text-emerald-800' : 'text-rose-700'}>
                                  {getBarrierLabel(barrier.category)}
                                </strong>
                              </div>
                              <div className="space-y-1.5 text-slate-800">
                                <div>
                                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                                    Catatan pelaporan
                                  </span>
                                  <p className="m-0 break-words">{barrier.catatan || 'Tanpa catatan'}</p>
                                </div>
                                {isResolved && (
                                  <div className="rounded-lg border border-emerald-200 bg-white/80 px-2.5 py-1.5">
                                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                                      Catatan penyelesaian
                                    </span>
                                    <p className="m-0 break-words text-slate-800">
                                      {barrier.resolution_note || 'Tidak ada catatan penyelesaian.'}
                                    </p>
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 sm:flex-col sm:items-end">
                                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${
                                  isResolved
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-rose-200 bg-white text-rose-700'
                                }`}>
                                  {isResolved ? 'RESOLVED · Selesai' : 'Aktif'}
                                </span>
                                <small className="whitespace-nowrap text-xs text-slate-500">
                                  Dilaporkan {formatTimelineTime(barrier.reported_at || '')}
                                </small>
                                {isResolved && (
                                  <small className="whitespace-nowrap text-xs font-medium text-emerald-700">
                                    Selesai {formatTimelineTime(barrier.resolved_at || '')}
                                  </small>
                                )}
                                {!isResolved && canResolveBarrier(barrier) && (
                                  <Button
                                    type="button"
                                    className={OUTLINE_BTN_SM_CLASS}
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openResolveModal(barrier)}
                                    disabled={saving}
                                  >
                                    Selesaikan Hambatan
                                  </Button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {canConfirmDischarge
                    && detailModal.target
                    && !detailModal.target.actual_discharge_at
                    && getOverallStatus(detailModal.target) !== 'READY' && (
                    <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900" role="note">
                      <AlertCircle size={15} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                      <span>
                        Belum bisa dikonfirmasi keluar: {getDischargeBlockerReasons(detailModal.target).join(' · ')}.
                      </span>
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3.5">
                    <Button
                      type="button"
                      className={OUTLINE_BTN_CLASS}
                      variant="secondary"
                      onClick={() => setDetailModal(null)}
                      disabled={detailLoading}
                    >
                      Tutup
                    </Button>
                    {canConfirmDischarge
                      && detailModal.target
                      && getOverallStatus(detailModal.target) === 'READY' && (
                      <Button
                        type="button"
                        className={PRIMARY_BTN_CLASS}
                        variant="primary"
                        disabled={saving || detailLoading}
                        onClick={() => requestConfirmDischarge(detailModal.target)}
                      >
                        <CheckCircle2 size={14} />
                        Konfirmasi Pasien Keluar
                      </Button>
                    )}
                    {roleConfig.barrierCategories.length > 0 && detailModal.target && (
                      <Button
                        type="button"
                        className={OUTLINE_BTN_CLASS}
                        variant="outline"
                        onClick={() => {
                          const targetRow = detailModal.target;
                          setDetailModal(null);
                          openBarrierModal(targetRow);
                        }}
                      >
                        <Plus size={14} />
                        Lapor Hambatan
                      </Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {resolveModal && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !saving) {
                closeResolveModal();
              }
            }}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="resolve-barrier-title"
              ref={resolveModalRef}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <span className="block text-xs font-bold uppercase tracking-wider text-emerald-700">SELESAIKAN HAMBATAN</span>
                  <h2 id="resolve-barrier-title" className="text-lg font-bold text-slate-900">
                    Pasien {resolveModal.episodeCode}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {getBarrierLabel(resolveModal.barrier.category)}
                  </p>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={closeResolveModal}
                  disabled={saving}
                  aria-label="Tutup modal selesaikan hambatan"
                >
                  <X size={18} />
                </Button>
              </div>
              <div className="mb-3.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Catatan pelaporan
                </span>
                <p className="m-0 mt-0.5 break-words text-slate-800">
                  {resolveModal.barrier.catatan || 'Tanpa catatan'}
                </p>
              </div>
              {resolveError && (
                <div className="mb-3.5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700" role="alert">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{resolveError}</span>
                </div>
              )}
              <form onSubmit={submitResolveBarrier} className="space-y-3.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="resolution-note" className="text-xs font-semibold text-slate-700">
                    Catatan penyelesaian <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="resolution-note"
                    rows={4}
                    maxLength={500}
                    required
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                    value={resolutionNote}
                    onChange={(event) => {
                      setResolutionNote(event.target.value);
                      if (resolveError) setResolveError('');
                    }}
                    placeholder="Contoh: Obat pengganti sudah diterima perawat. Tanpa nama pasien, NIK, atau nomor rekam medis."
                    disabled={saving}
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>Wajib diisi singkat tanpa PII.</span>
                    <span>{resolutionNote.length}/500</span>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    className={OUTLINE_BTN_CLASS}
                    variant="secondary"
                    onClick={closeResolveModal}
                    disabled={saving}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    className={PRIMARY_BTN_CLASS}
                    variant="primary"
                    disabled={saving || !resolutionNote.trim()}
                  >
                    {saving ? 'Menyimpan...' : 'Selesaikan Hambatan'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

        {confirmAction && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !saving) setConfirmAction(null);
            }}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-confirm-title"
              ref={confirmModalRef}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <span className={`block text-xs font-bold uppercase tracking-wider ${
                    confirmAction.tone === 'danger' ? 'text-rose-700' : 'text-[#4b5c2a]'
                  }`}>
                    {confirmAction.kind === 'discharge'
                      ? 'KONFIRMASI PASIEN KELUAR'
                      : 'KONFIRMASI STATUS TERHAMBAT'}
                  </span>
                  <h2 id="discharge-confirm-title" className="mt-0.5 text-lg font-bold text-slate-900">
                    {confirmAction.title}
                  </h2>
                </div>
                <Button
                  type="button"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                  variant="secondary"
                  size="icon"
                  onClick={() => setConfirmAction(null)}
                  disabled={saving}
                  aria-label="Tutup dialog konfirmasi"
                >
                  <X size={18} />
                </Button>
              </div>
              <p className="m-0 text-sm leading-relaxed text-slate-700">
                {confirmAction.message}
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  className={OUTLINE_BTN_CLASS}
                  variant="secondary"
                  onClick={() => setConfirmAction(null)}
                  disabled={saving}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant={confirmAction.tone === 'danger' ? 'danger' : 'primary'}
                  disabled={saving}
                  onClick={() => void executeConfirmAction()}
                  className={confirmAction.tone === 'danger'
                    ? 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-rose-700 disabled:opacity-60'
                    : PRIMARY_BTN_CLASS}
                >
                  {confirmAction.confirmLabel}
                </Button>
              </div>
            </div>
          </div>
        )}

        {userRole === 'dokter' && (
          <Button
            type="button"
            variant="primary"
            onClick={() => openDoctorVisitModal()}
            aria-label="Catat hasil visite dokter"
            className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-[#4b5c2a] px-4 py-3 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-[#3e4d23] xl:hidden print:hidden"
          >
            <Plus size={16} />
            Catat Hasil Visite
          </Button>
        )}
    </AppShell>
  );
}
