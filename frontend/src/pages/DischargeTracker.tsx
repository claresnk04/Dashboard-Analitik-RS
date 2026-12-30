import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Clock3,
  Download,
  Eye,
  Plus,
  Printer,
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
import NotificationPermissionBanner from '../components/NotificationPermissionBanner';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import useModalAccessibility from '../hooks/useModalAccessibility';
import { shouldShowNotificationPrompt } from '../utils/notifications';
import type {
  DischargeAudit,
  DischargeDetail,
  DischargeParetoItem,
  DischargeSummary,
  DischargeTarget,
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
  { key: 'status_transportasi', label: 'Transportasi' },
] as const;
const MILESTONE_FIELDS = [
  { key: 'doctor_visit_at', label: 'Visite dokter' },
  { key: 'discharge_order_at', label: 'Order pulang' },
  { key: 'actual_discharge_at', label: 'Jam keluar' },
] as const;
const BARRIER_CATEGORIES = [
  { value: 'CLINICAL_PENDING', label: 'Menunggu Klinis' },
  { value: 'PHARMACY_MEDS', label: 'Obat/Farmasi' },
  { value: 'INSURANCE_AUTH', label: 'Otorisasi BPJS/Asuransi' },
  { value: 'TRANSPORT_PRIVATE', label: 'Transportasi Pribadi' },
  { value: 'TRANSPORT_AMBULANCE', label: 'Ambulans' },
  { value: 'FACILITY_BED_PENDING', label: 'Kesiapan Ruang/Bed' },
  { value: 'PATIENT_NONCOMPLIANCE', label: 'Keluarga/Pasien' },
  { value: 'STAFF_COORDINATION', label: 'Koordinasi Staf' },
  { value: 'OTHER', label: 'Lainnya' },
];
const STATUS_CLASS = {
  READY: 'discharge-status discharge-status--ready',
  PENDING: 'discharge-status discharge-status--pending',
  BLOCKED: 'discharge-status discharge-status--blocked',
  NA: 'discharge-status discharge-status--na',
};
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
    helper: 'Akses penuh checklist dan seluruh kategori hambatan.',
  },
  pelayanan_igd: {
    label: 'Pelayanan IGD',
    canEdit: true,
    canCreateTarget: true,
    editableFields: [
      'status_lab_penunjang',
      'status_transportasi',
      'doctor_visit_at',
      'discharge_order_at',
      'actual_discharge_at',
    ],
    barrierCategories: BARRIER_CATEGORIES.filter(
      (item) => !['PHARMACY_MEDS', 'INSURANCE_AUTH'].includes(item.value)
    ),
    helper: 'Mengelola milestone klinis/operasional dan hambatan non-farmasi/non-kasir.',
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
    helper: 'Hanya dapat memperbarui status Admin/BPJS dan melaporkan hambatan otorisasi.',
  },
  manajemen: {
    label: 'Manajemen',
    canEdit: false,
    canCreateTarget: false,
    editableFields: [],
    barrierCategories: [],
    helper: 'Mode read-only untuk memantau KPI, grafik, dan detail episode.',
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
    status_transportasi: 'PENDING',
    actual_discharge_at: null,
    barriers: [{ id_barrier: 1, category: 'PHARMACY_MEDS', catatan: 'Menunggu racikan obat pulang' }],
  },
  {
    id_target: 2,
    episode_code: 'EP-2026-002',
    id_poli: 2,
    nama_poli: 'Bedah Umum',
    status_admin_bpjs: 'BLOCKED',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'READY',
    actual_discharge_at: null,
    barriers: [{ id_barrier: 2, category: 'INSURANCE_AUTH', catatan: 'Verifikasi SEP belum selesai' }],
  },
  {
    id_target: 3,
    episode_code: 'EP-2026-003',
    id_poli: 3,
    nama_poli: 'Anak',
    status_admin_bpjs: 'READY',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'READY',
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
  { category: 'PHARMACY_MEDS', count: 12, percentage: 40, cumulative_percentage: 40 },
  { category: 'INSURANCE_AUTH', count: 9, percentage: 30, cumulative_percentage: 70 },
  { category: 'TRANSPORT_AMBULANCE', count: 5, percentage: 16.7, cumulative_percentage: 86.7 },
  { category: 'CLINICAL_PENDING', count: 4, percentage: 13.3, cumulative_percentage: 100 },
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

function toJakartaTimestamp(value) {
  if (!value) return null;
  const parsed = new Date(`${value}:00+07:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function getBarrierLabel(category) {
  return BARRIER_CATEGORIES.find((item) => item.value === category)?.label || category || 'Lainnya';
}

function getInitialsStatus(value) {
  return STATUS_CLASS[value] || STATUS_CLASS.PENDING;
}

function getReadinessMeta(row) {
  const statuses = CHECKLIST_FIELDS.map((field) => row[field.key] || 'PENDING');
  const completed = statuses.filter((status) => status === 'READY' || status === 'NA').length;
  const hasBlocked = statuses.includes('BLOCKED');

  if (hasBlocked) {
    return {
      label: 'Terhambat',
      className: 'discharge-readiness discharge-readiness--blocked',
      icon: CircleAlert,
      completed,
      total: statuses.length,
    };
  }
  if (completed === statuses.length) {
    return {
      label: 'Siap pulang',
      className: 'discharge-readiness discharge-readiness--ready',
      icon: CheckCircle2,
      completed,
      total: statuses.length,
    };
  }
  return {
    label: 'Menunggu',
    className: 'discharge-readiness discharge-readiness--pending',
    icon: Clock3,
    completed,
    total: statuses.length,
  };
}

function escapeCsvValue(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function getAuditDescription(item: DischargeAudit) {
  if (item.action === 'INSERT') return 'Episode discharge dibuat';
  if (item.action === 'DELETE') return 'Episode discharge dihapus';
  const oldData = item.old_data || {};
  const newData = item.new_data || {};
  const changedFields = [
    'status_admin_bpjs',
    'status_farmasi',
    'status_lab_penunjang',
    'status_transportasi',
    'doctor_visit_at',
    'discharge_order_at',
    'actual_discharge_at',
  ].filter((field) => oldData[field] !== newData[field]);
  return changedFields.length
    ? `Perubahan: ${changedFields.join(', ')}`
    : 'Perubahan data episode';
}

export default function DischargeTracker({ useMockFallback = true }: { useMockFallback?: boolean }) {
  const { user } = useAuth();
  const userRole = user?.role || 'manajemen';
  const roleConfig = ROLE_CONFIG[userRole] || ROLE_CONFIG.manajemen;
  const canEdit = roleConfig.canEdit;
  const [targetDate, setTargetDate] = useState(getJakartaDate(1));
  const [unitFilter, setUnitFilter] = useState('');
  const [windowFilter, setWindowFilter] = useState('');
  const [unitOptions, setUnitOptions] = useState<{ id_poli: number; nama_poli: string }[]>([]);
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
  const [exportingPdf, setExportingPdf] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [createModal, setCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    episode_code: '',
    id_poli: '',
    doctor_visit_at: '',
  });
  const [barrierModal, setBarrierModal] = useState<{ targetId: number; episodeCode: string } | null>(null);
  const [detailModal, setDetailModal] = useState<DischargeDetail | null>(null);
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
    open: Boolean(detailModal),
    onClose: () => {
      if (!detailLoading) setDetailModal(null);
    },
    closeDisabled: detailLoading,
  });
  const createModalRef = useModalAccessibility({
    open: createModal,
    onClose: () => {
      if (!saving) setCreateModal(false);
    },
    closeDisabled: saving,
  });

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
      setPareto(Array.isArray(paretoResponse.data?.data) ? paretoResponse.data.data : []);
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
        setNotice('API Discharge belum tersedia. Tampilan menggunakan data mock sementara.');
      } else {
        setError(err.response?.data?.message || 'Gagal memuat data Discharge Tracker.');
      }
    } finally {
      setLoading(false);
    }
  }, [applyMockData, targetDate, unitFilter, useMockFallback, windowFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canEditField = (field) => {
    return canEdit && roleConfig.editableFields.includes(field);
  };

  const handleStatusChange = async (idTarget, field, value) => {
    if (!canEditField(field)) return;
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
      setNotice(usingMock ? 'Perubahan disimpan di mode mock.' : 'Status checklist berhasil diperbarui.');
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal memperbarui checklist.');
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
    setCreateForm({ episode_code: '', id_poli: unitFilter || '', doctor_visit_at: '' });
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

    setSaving(true);
    setError('');
    try {
      const payload = {
        episode_code: episodeCode,
        target_date: targetDate,
        id_poli: createForm.id_poli ? Number(createForm.id_poli) : null,
        doctor_visit_at: toJakartaTimestamp(createForm.doctor_visit_at),
      };
      let createdTarget: DischargeTarget = {
        id_target: Date.now(),
        ...payload,
        nama_poli: unitOptions.find((item) => String(item.id_poli) === createForm.id_poli)?.nama_poli || null,
        status_admin_bpjs: 'PENDING',
        status_farmasi: 'PENDING',
        status_lab_penunjang: 'PENDING',
        status_transportasi: 'PENDING',
        barriers: [],
      };
      if (!usingMock) {
        const { data } = await apiClient.post('/discharge/targets', payload);
        createdTarget = { ...createdTarget, ...(data?.data || {}) };
      }
      setTargets((current) => [createdTarget, ...current]);
      setLastUpdated(new Date().toISOString());
      setNotice(usingMock ? 'Target ditambahkan di mode mock.' : 'Target pulang berhasil dibuat.');
      setCreateModal(false);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal membuat target pulang.');
    } finally {
      setSaving(false);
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
      let createdBarrier = {
        id_barrier: Date.now(),
        ...payload,
        reported_at: new Date().toISOString(),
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
      setNotice(usingMock ? 'Hambatan ditambahkan di mode mock.' : 'Hambatan berhasil dilaporkan.');
      setBarrierModal(null);
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Gagal melaporkan hambatan.');
    } finally {
      setSaving(false);
    }
  };

  const openDetail = async (row) => {
    setDetailError('');
    setDetailModal({ target: row, barriers: row.barriers || [], audit: [] });
    if (usingMock) {
      setDetailModal({
        target: row,
        barriers: row.barriers || [],
        audit: [
          {
            id_audit: `mock-${row.id_target}`,
            action: 'INSERT',
            changed_at: row.created_at || new Date().toISOString(),
            changed_by_role: 'pelayanan_igd',
          },
        ],
      });
      return;
    }

    setDetailLoading(true);
    try {
      const { data } = await apiClient.get(`/discharge/targets/${row.id_target}`);
      setDetailModal(data?.data || { target: row, barriers: row.barriers || [], audit: [] });
    } catch (err) {
      setDetailError(err.response?.data?.message || err.response?.data?.error || 'Gagal memuat detail episode.');
    } finally {
      setDetailLoading(false);
    }
  };

  const exportCsv = () => {
    const header = [
      'episode_code',
      'nama_poli',
      'status_admin_bpjs',
      'status_farmasi',
      'status_lab_penunjang',
      'status_transportasi',
      'barriers',
      'doctor_visit_at',
      'discharge_order_at',
      'actual_discharge_at',
    ];
    const lines = targets.map((row) => [
      row.episode_code,
      row.nama_poli,
      row.status_admin_bpjs,
      row.status_farmasi,
      row.status_lab_penunjang,
      row.status_transportasi,
      (row.barriers || []).map((barrier) => getBarrierLabel(barrier.category)).join(' | '),
      row.doctor_visit_at,
      row.discharge_order_at,
      row.actual_discharge_at,
    ].map(escapeCsvValue).join(','));
    const csv = `\uFEFF${[header.join(','), ...lines].join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `discharge-targets-${targetDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`CSV berhasil dibuat (${targets.length} episode).`);
  };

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

  const availableCategories = roleConfig.barrierCategories;
  const readinessSummary = useMemo(() => targets.reduce((summaryValue, row) => {
    const readiness = getReadinessMeta(row);
    if (readiness.label === 'Siap pulang') summaryValue.ready += 1;
    if (readiness.label === 'Terhambat') summaryValue.blocked += 1;
    if (readiness.label === 'Menunggu') summaryValue.pending += 1;
    return summaryValue;
  }, { ready: 0, blocked: 0, pending: 0 }), [targets]);
  const detailTimeline = useMemo(() => {
    if (!detailModal?.target) return [];
    const target = detailModal.target;
    const events: {
      key: string;
      label: string;
      timestamp: string | null | undefined;
      type: 'event' | 'audit' | 'pending';
      meta?: string;
      badge?: string;
    }[] = [
      {
        key: 'doctor',
        label: 'Visite dokter',
        timestamp: target.doctor_visit_at,
        type: target.doctor_visit_at ? 'event' : 'pending',
        badge: target.doctor_visit_at ? undefined : 'Belum tercatat',
      },
      {
        key: 'order',
        label: 'Order pulang diterbitkan',
        timestamp: target.discharge_order_at,
        type: target.discharge_order_at ? 'event' : 'pending',
        badge: target.discharge_order_at ? undefined : 'Belum tercatat',
      },
      ...(detailModal.audit || []).map((item) => ({
        key: `audit-${item.id_audit}`,
        label: getAuditDescription(item),
        timestamp: item.changed_at,
        type: 'audit' as const,
        meta: item.changed_by_role ? `Role: ${item.changed_by_role}` : '',
      })),
      {
        key: 'actual',
        label: 'Aktual jam keluar',
        timestamp: target.actual_discharge_at,
        type: target.actual_discharge_at ? 'event' : 'pending',
        badge: target.actual_discharge_at ? undefined : 'Belum keluar',
      },
    ];
    const recorded = events
      .filter((item) => item.timestamp)
      .sort((left, right) => new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime());
    const pending = events.filter((item) => !item.timestamp);
    return [...recorded, ...pending];
  }, [detailModal]);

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
  const handleExportPdf = async () => {
    setExportingPdf(true);
    setError('');
    try {
      const { exportDischargePdf } = await import('../utils/exportDischargePdf');
      const fileName = exportDischargePdf({
        targetDate,
        lastUpdated,
        unitLabel: activeUnitLabel,
        windowLabel: activeWindowLabel,
        summary,
        readinessSummary,
        targets,
        pareto,
        getBarrierLabel,
      });
      setNotice(`PDF berhasil diunduh: ${fileName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat file PDF di browser.');
    } finally {
      setExportingPdf(false);
    }
  };
  const detailReadiness = detailModal?.target ? getReadinessMeta(detailModal.target) : null;
  const printedAtLabel = formatDateTime(new Date().toISOString());

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="discharge-page">
        <header className="discharge-print-header hidden print:block" aria-hidden="true">
          <h1>Laporan Discharge Readiness &amp; Barrier Tracker</h1>
          <p>
            Target tanggal: <strong>{targetDate}</strong> · Unit: <strong>{activeUnitLabel}</strong> · Jendela: <strong>{activeWindowLabel}</strong>
          </p>
          <p>
            Dicetak: <strong>{printedAtLabel} WIB</strong> · Last update: <strong>{formatDateTime(lastUpdated)} WIB</strong> · Total: <strong>{targets.length} episode</strong> · Non-PII
          </p>
        </header>

        <div className="page-header discharge-page-header print:hidden">
          <div>
            <span className="section-eyebrow">PELAYANAN OPERASIONAL</span>
            <h2 className="page-title">Discharge Readiness &amp; Barrier Tracker</h2>
            <p className="page-subtitle">
              Pantau kesiapan episode pulang menggunakan kode pseudonim tanpa data identitas pasien.
            </p>
          </div>
          <div className="discharge-header-actions print:hidden">
            <label className="discharge-date-control">
              <span>Target tanggal</span>
              <input
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
              />
            </label>
            {roleConfig.canCreateTarget && (
              <button type="button" className="btn-primary discharge-create-button" onClick={openCreateModal}>
                <Plus size={14} />
                Target baru
              </button>
            )}
            <button type="button" className="btn-outline" onClick={loadData} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              Muat ulang
            </button>
            <button type="button" className="btn-outline" onClick={exportCsv} disabled={loading || targets.length === 0}>
              <Download size={14} />
              Export CSV
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={handleExportPdf}
              disabled={loading || exportingPdf || targets.length === 0}
            >
              <Printer size={14} />
              {exportingPdf ? 'Membuat PDF...' : 'Ekspor PDF'}
            </button>
          </div>
        </div>

        <div className="discharge-meta-row print:hidden">
          <span>
            Last update: <strong>{formatDateTime(lastUpdated)}</strong> WIB
          </span>
          <div className="discharge-meta-actions">
            <span className="discharge-role-badge">{roleConfig.label}</span>
            <span className={`discharge-mode-badge${usingMock ? ' is-mock' : ''}`}>
              {usingMock ? 'Mode Mock' : 'Data API'}
            </span>
          </div>
        </div>
        <div className={`discharge-role-helper print:hidden${!canEdit ? ' is-read-only' : ''}`} role="note">
          <Eye size={14} />
          <span>{roleConfig.helper}</span>
        </div>

        <section className="discharge-filter-bar print:hidden" aria-label="Filter discharge">
          <label>
            <span>Unit/Poli</span>
            <select value={unitFilter} onChange={(event) => setUnitFilter(event.target.value)}>
              <option value="">Semua unit</option>
              {unitOptions.map((unit) => (
                <option key={unit.id_poli} value={unit.id_poli}>{unit.nama_poli}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Jendela waktu pulang</span>
            <select value={windowFilter} onChange={(event) => setWindowFilter(event.target.value)}>
              <option value="">Semua waktu</option>
              <option value="PAGI">Pagi · &lt; 12:00</option>
              <option value="SIANG_SORE">Siang–sore · 12:00–17:59</option>
              <option value="MALAM">Malam · ≥ 18:00</option>
            </select>
          </label>
          {(unitFilter || windowFilter) && (
            <button
              type="button"
              className="btn-outline discharge-filter-reset"
              onClick={() => {
                setUnitFilter('');
                setWindowFilter('');
              }}
            >
              Reset filter
            </button>
          )}
        </section>

        {showNotifPrompt && (
          <div className="print:hidden">
            <NotificationPermissionBanner onClose={() => setShowNotifPrompt(false)} />
          </div>
        )}

        {error && (
          <div className="alert-box alert-box--danger" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="alert-box discharge-alert--notice" role="status">
            <ClipboardCheck size={16} />
            <span>{notice}</span>
          </div>
        )}

        <section className="kpi-grid discharge-kpi-grid print:break-inside-avoid" aria-label="Ringkasan discharge">
          <article className="kpi-card">
            <span className="kpi-label">Target Pulang</span>
            <strong className="kpi-value">{loading ? '—' : Number(summary?.total_targets ?? targets.length).toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Episode pada tanggal terpilih</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Siap Pulang</span>
            <strong className="kpi-value discharge-kpi-value--success">{loading ? '—' : readinessSummary.ready.toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Semua checklist selesai</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Terhambat</span>
            <strong className="kpi-value discharge-kpi-value--danger">{loading ? '—' : readinessSummary.blocked.toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Perlu intervensi segera</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Menunggu</span>
            <strong className="kpi-value discharge-kpi-value--warning">{loading ? '—' : readinessSummary.pending.toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Checklist belum lengkap</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Sudah Keluar</span>
            <strong className="kpi-value">{loading ? '—' : Number(summary?.total_discharged ?? 0).toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Memiliki waktu aktual keluar</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Median Turnaround</span>
            <strong className="kpi-value">
              {loading || summary?.median_turnaround_minutes === null || summary?.median_turnaround_minutes === undefined
                ? '—'
                : `${Number(summary.median_turnaround_minutes).toLocaleString('id-ID')} mnt`}
            </strong>
            <span className="kpi-helper">Order pulang sampai keluar</span>
          </article>
        </section>

        <section className="discharge-chart-grid print:break-inside-avoid" aria-label="Analitik discharge">
          <article className="pwa-section-card discharge-chart-card print:break-inside-avoid">
            <div className="pwa-section-header">
              <div>
                <span className="section-eyebrow">TIME BUCKET</span>
                <h2 className="pwa-section-title">Jendela Waktu Pulang</h2>
              </div>
            </div>
            {windows.length === 0 ? (
              <div className="chart-empty">Belum ada data waktu pulang.</div>
            ) : (
              <div className="discharge-chart-frame">
                <Bar
                  data={windowChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: { y: { beginAtZero: true, ticks: { precision: 0 } } },
                  }}
                />
              </div>
            )}
          </article>
          <article className="pwa-section-card discharge-chart-card print:break-inside-avoid">
            <div className="pwa-section-header">
              <div>
                <span className="section-eyebrow">PARETO</span>
                <h2 className="pwa-section-title">Hambatan Pemulangan</h2>
              </div>
            </div>
            {pareto.length === 0 ? (
              <div className="chart-empty">Belum ada data hambatan.</div>
            ) : (
              <div className="discharge-chart-frame">
                <Chart
                  type="bar"
                  data={paretoChartData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    scales: {
                      y: { beginAtZero: true, ticks: { precision: 0 } },
                      y1: { beginAtZero: true, max: 100, position: 'right', grid: { drawOnChartArea: false } },
                    },
                  }}
                />
              </div>
            )}
          </article>
        </section>

        <section className="pwa-section-card discharge-table-card">
          <div className="pwa-section-header discharge-table-header">
            <div>
              <span className="section-eyebrow">CHECKLIST</span>
              <h2 className="pwa-section-title">Kesiapan Pulang</h2>
            </div>
            <span className="table-count">
              {targets.length} episode · {roleConfig.label}
            </span>
          </div>
          <div className="discharge-readiness-legend" aria-label="Legenda status kesiapan">
            <span><i className="discharge-legend-dot discharge-legend-dot--ready" /> Siap pulang</span>
            <span><i className="discharge-legend-dot discharge-legend-dot--pending" /> Menunggu</span>
            <span><i className="discharge-legend-dot discharge-legend-dot--blocked" /> Terhambat</span>
          </div>
          <div className="discharge-desktop-table">
          <div className="table-wrap">
            <table className="data-table discharge-table">
              <thead>
                <tr>
                  <th>Kode Episode</th>
                  <th>Unit/Poli</th>
                  <th>Kesiapan</th>
                  {CHECKLIST_FIELDS.map((field) => <th key={field.key}>{field.label}</th>)}
                  {MILESTONE_FIELDS.map((field) => <th key={field.key}>{field.label}</th>)}
                  <th>Hambatan</th>
                  <th className="print:hidden">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={12} className="table-state">Memuat data discharge...</td></tr>
                ) : targets.length === 0 ? (
                  <tr><td colSpan={12} className="table-state">Belum ada target pulang pada tanggal ini.</td></tr>
                ) : (
                  targets.map((row) => (
                    <tr key={row.id_target}>
                      <td className="table-primary-cell discharge-episode-code">
                        <button
                          type="button"
                          className="discharge-episode-button"
                          onClick={() => openDetail(row)}
                          aria-label={`Buka detail episode ${row.episode_code}`}
                        >
                          {row.episode_code}
                        </button>
                      </td>
                      <td>{row.nama_poli || '—'}</td>
                      <td>
                        <span className={getReadinessMeta(row).className}>
                          {getReadinessMeta(row).label}
                        </span>
                      </td>
                      {CHECKLIST_FIELDS.map((field) => (
                        <td key={field.key}>
                          {canEditField(field.key) ? (
                            <select
                              className={getInitialsStatus(row[field.key])}
                              value={row[field.key] || 'PENDING'}
                              disabled={saving}
                              onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                            >
                              {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
                            </select>
                          ) : (
                            <span className={getInitialsStatus(row[field.key])}>{row[field.key] || 'PENDING'}</span>
                          )}
                        </td>
                      ))}
                      {MILESTONE_FIELDS.map((field) => (
                        <td key={field.key}>
                          {canEditField(field.key) ? (
                            <input
                              type="datetime-local"
                              className="discharge-datetime-input"
                              value={toDateTimeLocal(row[field.key])}
                              disabled={saving}
                              aria-label={`${field.label} ${row.episode_code}`}
                              onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                            />
                          ) : (
                            <span className="discharge-readonly-time">
                              {formatDateTime(row[field.key])}
                            </span>
                          )}
                        </td>
                      ))}
                      <td>
                        {row.barriers?.length ? (
                          <span className="discharge-barrier-summary">
                            {row.barriers.length} · {getBarrierLabel(row.barriers[0].category)}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="print:hidden">
                        <div className="discharge-row-actions">
                        <button type="button" className="btn-outline btn-small" onClick={() => openDetail(row)}>
                          <Eye size={13} />
                          Detail
                        </button>
                        {roleConfig.barrierCategories.length > 0 && (
                          <button type="button" className="btn-outline btn-small" onClick={() => openBarrierModal(row)}>
                            <Plus size={13} />
                            Barrier
                          </button>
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
          <div className="discharge-mobile-list print:hidden">
            {loading ? (
              <div className="discharge-mobile-state">Memuat data discharge...</div>
            ) : targets.length === 0 ? (
              <div className="discharge-mobile-state">Belum ada target pulang pada tanggal ini.</div>
            ) : (
              targets.map((row) => {
                const readiness = getReadinessMeta(row);
                const ReadinessIcon = readiness.icon;
                return (
                  <article className="discharge-episode-card" key={`mobile-${row.id_target}`}>
                    <div className="discharge-episode-card-header">
                      <div>
                        <button
                          type="button"
                          className="discharge-episode-button"
                          onClick={() => openDetail(row)}
                          aria-label={`Buka detail episode ${row.episode_code}`}
                        >
                          {row.episode_code}
                        </button>
                        <span className="discharge-episode-unit">{row.nama_poli || 'Unit belum ditentukan'}</span>
                      </div>
                      <span className={readiness.className}>
                        <ReadinessIcon size={13} />
                        {readiness.label}
                      </span>
                    </div>
                    <div className="discharge-progress-row">
                      <div className="discharge-progress-track">
                        <span
                          className={`discharge-progress-fill discharge-progress-fill--${readiness.label === 'Terhambat' ? 'blocked' : readiness.label === 'Siap pulang' ? 'ready' : 'pending'}`}
                          style={{ width: `${(readiness.completed / readiness.total) * 100}%` }}
                        />
                      </div>
                      <span>{readiness.completed}/{readiness.total} checklist</span>
                    </div>
                    <div className="discharge-mobile-status-grid">
                      {CHECKLIST_FIELDS.map((field) => (
                        <div key={field.key} className="discharge-mobile-status">
                          <span>{field.label}</span>
                          {canEditField(field.key) ? (
                            <select
                              className={getInitialsStatus(row[field.key])}
                              value={row[field.key] || 'PENDING'}
                              disabled={saving}
                              onChange={(event) => handleStatusChange(row.id_target, field.key, event.target.value)}
                              aria-label={`${field.label} ${row.episode_code}`}
                            >
                              {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status}</option>)}
                            </select>
                          ) : (
                            <strong className={getInitialsStatus(row[field.key])}>{row[field.key] || 'PENDING'}</strong>
                          )}
                        </div>
                      ))}
                    </div>
                    <div className="discharge-mobile-barrier">
                      <span>Hambatan</span>
                      <strong>
                        {row.barriers?.length
                          ? `${row.barriers.length} · ${getBarrierLabel(row.barriers[0].category)}`
                          : 'Tidak ada hambatan'}
                      </strong>
                    </div>
                    <div className="discharge-mobile-actions">
                      <button type="button" className="btn-outline btn-small" onClick={() => openDetail(row)}>
                        <Eye size={13} />
                        Detail
                      </button>
                      {roleConfig.barrierCategories.length > 0 && (
                        <button type="button" className="btn-outline btn-small" onClick={() => openBarrierModal(row)}>
                          <Plus size={13} />
                          Lapor barrier
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>

        {createModal && (
          <div className="modal-backdrop print:hidden" role="presentation">
            <div
              className="modal-card discharge-barrier-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-create-title"
              ref={createModalRef}
            >
              <div className="modal-card-header">
                <div>
                  <span className="section-eyebrow">TARGET BARU</span>
                  <h2 id="discharge-create-title">Buat target pulang</h2>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setCreateModal(false)}
                  disabled={saving}
                  aria-label="Tutup modal target baru"
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={submitCreateTarget}>
                <div className="form-group">
                  <label htmlFor="discharge-episode-code">Kode episode</label>
                  <input
                    id="discharge-episode-code"
                    className="discharge-form-input"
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
                  <small className="form-hint">Gunakan kode pseudonim; jangan masukkan nama atau No. RM.</small>
                </div>
                <div className="form-group">
                  <label htmlFor="discharge-target-unit">Unit/Poli</label>
                  <select
                    id="discharge-target-unit"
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
                <div className="form-group">
                  <label htmlFor="discharge-doctor-visit">Jam visite dokter (opsional)</label>
                  <input
                    id="discharge-doctor-visit"
                    className="discharge-form-input"
                    type="datetime-local"
                    value={createForm.doctor_visit_at}
                    onChange={(event) => setCreateForm((current) => ({
                      ...current,
                      doctor_visit_at: event.target.value,
                    }))}
                    disabled={saving}
                  />
                </div>
                <div className="modal-card-actions">
                  <button type="button" className="btn-outline" onClick={() => setCreateModal(false)} disabled={saving}>
                    Batal
                  </button>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Menyimpan...' : 'Simpan target'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {barrierModal && (
          <div className="modal-backdrop print:hidden" role="presentation">
            <div
              className="modal-card discharge-barrier-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-barrier-title"
              ref={modalRef}
            >
              <div className="modal-card-header">
                <div>
                  <span className="section-eyebrow">LAPOR HAMBATAN</span>
                  <h2 id="discharge-barrier-title">Episode {barrierModal.episodeCode}</h2>
                </div>
                <button type="button" className="icon-button" onClick={() => setBarrierModal(null)} disabled={saving} aria-label="Tutup modal">
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={submitBarrier}>
                <div className="form-group">
                  <label htmlFor="barrier-category">Kategori</label>
                  <select
                    id="barrier-category"
                    value={barrierCategory}
                    onChange={(event) => setBarrierCategory(event.target.value)}
                    disabled={saving || availableCategories.length <= 1}
                  >
                    {availableCategories.map((category) => (
                      <option key={category.value} value={category.value}>{category.label}</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="barrier-note">Catatan singkat</label>
                  <textarea
                    id="barrier-note"
                    rows={4}
                    maxLength={500}
                    value={barrierNote}
                    onChange={(event) => setBarrierNote(event.target.value)}
                    placeholder="Tanpa nama pasien, NIK, atau nomor rekam medis."
                  />
                </div>
                <div className="modal-card-actions">
                  <button type="button" className="btn-outline" onClick={() => setBarrierModal(null)} disabled={saving}>Batal</button>
                  <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Menyimpan...' : 'Simpan Hambatan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {detailModal && (
          <div
            className="modal-backdrop print:hidden"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget && !detailLoading) {
                setDetailModal(null);
              }
            }}
          >
            <div
              className="modal-card discharge-detail-modal max-h-[85vh] overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-labelledby="discharge-detail-title"
              ref={detailModalRef}
            >
              <div className="modal-card-header">
                <div>
                  <span className="section-eyebrow">DETAIL EPISODE</span>
                  <div className="discharge-detail-title-row">
                    <h2 id="discharge-detail-title">{detailModal.target?.episode_code}</h2>
                    {detailReadiness && (
                      <span className={detailReadiness.className}>
                        {detailReadiness.label}
                      </span>
                    )}
                  </div>
                  <p className="discharge-detail-subtitle">
                    {detailModal.target?.nama_poli || 'Unit belum ditentukan'} · target {targetDate}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setDetailModal(null)}
                  disabled={detailLoading}
                  aria-label="Tutup detail episode"
                >
                  <X size={18} />
                </button>
              </div>

              {detailError && (
                <div className="alert-box alert-box--danger" role="alert">
                  <AlertCircle size={16} />
                  <span>{detailError}</span>
                </div>
              )}
              {detailLoading ? (
                <div className="table-state">Memuat lini masa episode...</div>
              ) : (
                <>
                  <div className="discharge-detail-status-grid">
                    {CHECKLIST_FIELDS.map((field) => (
                      <div key={field.key} className="discharge-detail-status">
                        <span>{field.label}</span>
                        <strong className={getInitialsStatus(detailModal.target?.[field.key])}>
                          {detailModal.target?.[field.key] || 'PENDING'}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <div className="discharge-timeline-section">
                    <h3>Lini Masa</h3>
                    {detailTimeline.length === 0 ? (
                      <div className="chart-empty">Belum ada timestamp atau audit untuk episode ini.</div>
                    ) : (
                      <ol className="discharge-timeline">
                        {detailTimeline.map((item) => (
                          <li key={item.key} className={`discharge-timeline-item discharge-timeline-item--${item.type}`}>
                            <span className="discharge-timeline-dot" aria-hidden="true" />
                            <div>
                              <div className="discharge-timeline-label-row">
                                <strong>{item.label}</strong>
                                {item.badge && (
                                  <span className="discharge-timeline-badge">{item.badge}</span>
                                )}
                              </div>
                              <span>
                                {item.timestamp ? `${formatDateTime(item.timestamp)} WIB` : 'Menunggu pencatatan'}
                              </span>
                              {item.meta && <small>{item.meta}</small>}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>

                  <div className="discharge-detail-barriers">
                    <h3>Hambatan</h3>
                    {(detailModal.barriers || []).length === 0 ? (
                      <p className="feature-hint">Belum ada hambatan yang dilaporkan.</p>
                    ) : (
                      <ul>
                        {detailModal.barriers.map((barrier) => (
                          <li key={barrier.id_barrier}>
                            <div className="discharge-barrier-meta">
                              <strong>{getBarrierLabel(barrier.category)}</strong>
                              <code className="discharge-barrier-code">{barrier.category}</code>
                            </div>
                            <span>{barrier.catatan || 'Tanpa catatan'}</span>
                            <div className="discharge-barrier-right">
                              <span className="discharge-barrier-status">Aktif</span>
                              <small>{formatDateTime(barrier.reported_at)} WIB</small>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="modal-card-actions discharge-detail-footer">
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => setDetailModal(null)}
                      disabled={detailLoading}
                    >
                      Tutup
                    </button>
                    {roleConfig.barrierCategories.length > 0 && detailModal.target && (
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          const targetRow = detailModal.target;
                          setDetailModal(null);
                          openBarrierModal(targetRow);
                        }}
                      >
                        <Plus size={14} />
                        Lapor Hambatan
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
