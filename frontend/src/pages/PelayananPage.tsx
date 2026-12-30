import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FilePlus2, Pencil, RefreshCw, Search, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import ImportModal from '../components/ImportModal';
import PaginationControls from '../components/PaginationControls';
import UnitFilterControl, { getUnitPoliIds } from '../components/UnitFilterControl';
import useAutoRefresh from '../hooks/useAutoRefresh';
import useModalAccessibility from '../hooks/useModalAccessibility';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import { useNotifications } from '../context/NotificationContext';

const PAGE_SIZE = 20;
const PELAYANAN_BUTTON_OUTLINE = 'inline-flex h-[34px] items-center gap-1.5 rounded-[7px] border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-gray-900 hover:border-gray-300 hover:bg-[#f9faf7] disabled:cursor-not-allowed disabled:opacity-60';
const PELAYANAN_BUTTON_PRIMARY = 'inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#4d6b2a] px-4 text-sm font-semibold text-white transition hover:bg-[#3f5922] disabled:cursor-not-allowed disabled:opacity-70';
const PELAYANAN_STATUS_BASE = 'inline-flex w-fit max-w-full items-center rounded-full border px-2 py-1 text-[10px] font-bold leading-tight';
const PELAYANAN_TABLE_WRAP = 'w-full max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]';
const PELAYANAN_TABLE = 'w-full min-w-[1040px] border-collapse text-[13.5px] [&_th]:border-b [&_th]:border-[#e6eadd] [&_th]:bg-[#f9faf7] [&_th]:px-3 [&_th]:py-[11px] [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-gray-500 [&_td]:border-b [&_td]:border-[#e6eadd] [&_td]:px-3 [&_td]:py-[11px] [&_td]:text-left [&_tbody_tr:last-child_td]:border-b-0';

function getTodayDate() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function summarizeUnits(items) {
  const units = new Map();
  items.forEach((item) => {
    const key = String(item.id_poli ?? item.nama_poli);
    const summary = units.get(key) || {
      id: key,
      nama: item.nama_poli,
      pasien: 0,
      target: 0,
      staf: 0,
      tungguWeighted: 0,
      pasienDenganWaktuTunggu: 0,
      latestRecord: null,
    };

    if (isRecordNewer(item, summary.latestRecord)) {
      summary.latestRecord = item;
    }
    const pasien = Number(item.jumlah_pasien) || 0;
    const target = Number(item.target_pasien_harian) || 0;
    summary.pasien += pasien;
    summary.target += target;
    summary.staf += Number(item.jumlah_staf_jaga) || 0;
    if (item.rata_rata_tunggu_menit !== null && item.rata_rata_tunggu_menit !== undefined) {
      summary.tungguWeighted += Number(item.rata_rata_tunggu_menit) * pasien;
      summary.pasienDenganWaktuTunggu += pasien;
    }

    units.set(key, summary);
  });

  return Array.from(units.values()).map((unit) => ({
    ...unit,
    rasio: unit.staf > 0 ? unit.pasien / unit.staf : null,
    waktuTunggu:
      unit.pasienDenganWaktuTunggu > 0
        ? unit.tungguWeighted / unit.pasienDenganWaktuTunggu
        : null,
  }));
}

function isRecordNewer(candidate, current) {
  if (!candidate) return false;
  if (!current) return true;

  const candidateDate = String(candidate.tanggal || '');
  const currentDate = String(current.tanggal || '');
  if (candidateDate !== currentDate) {
    return candidateDate > currentDate;
  }

  return Number(candidate.id_kunjungan || 0) > Number(current.id_kunjungan || 0);
}

function formatAuditTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function wasVisitEdited(record) {
  if (!record?.created_at || !record?.updated_at) return false;
  const createdAt = new Date(record.created_at).getTime();
  const updatedAt = new Date(record.updated_at).getTime();
  return Number.isFinite(createdAt) && Number.isFinite(updatedAt) && updatedAt !== createdAt;
}

function escapeCsvValue(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

function formatAuditSnapshot(snapshot) {
  if (!snapshot) return 'Belum ada data sebelumnya';
  const wait = snapshot.rata_rata_tunggu_menit === null
    || snapshot.rata_rata_tunggu_menit === undefined
    ? '—'
    : `${snapshot.rata_rata_tunggu_menit} mnt`;
  return [
    `Tanggal: ${snapshot.tanggal || '—'}`,
    `Pasien: ${snapshot.jumlah_pasien ?? '—'}`,
    `Staf: ${snapshot.jumlah_staf_jaga ?? '—'}`,
    `Tunggu: ${wait}`,
  ].join(' · ');
}

function getAuditEditRecord(audit) {
  const snapshot = audit?.data_baru;
  if (!snapshot) return null;
  return {
    ...snapshot,
    id_kunjungan: audit.id_kunjungan,
    id_poli: Number(snapshot.id_poli || audit.id_poli),
    tanggal: String(snapshot.tanggal || '').slice(0, 10),
  };
}

function getRatioStatus(ratio) {
  if (!Number.isFinite(ratio)) {
    return {
      key: 'neutral',
      label: 'Belum ada staf',
      className: 'border-slate-200 bg-[#f9faf7] text-gray-500',
    };
  }
  if (ratio >= 20) {
    return {
      key: 'kritis',
      label: 'Kritis · ≥ 20 pasien/staf',
      className: 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]',
    };
  }
  if (ratio >= 15) {
    return {
      key: 'waspada',
      label: 'Waspada · ≥ 15 pasien/staf',
      className: 'border-[#efd69a] bg-[#fff8e8] text-[#996b19]',
    };
  }
  return {
    key: 'aman',
    label: 'Aman · < 15 pasien/staf',
    className: 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]',
  };
}

function getUnitStatus(unit) {
  if (unit.waktuTunggu !== null && unit.waktuTunggu > 5) {
    return {
      key: 'kritis',
      label: 'Kritis · waktu tunggu > 5 mnt',
      className: 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]',
    };
  }
  return getRatioStatus(unit.rasio);
}

function WaitingTimeChart({ items }) {
  const pointsByDate = new Map();
  items
    .filter((item) => item.jenis_unit === 'igd' && item.rata_rata_tunggu_menit !== null)
    .forEach((item) => {
      const date = String(item.tanggal).slice(0, 10);
      const current = pointsByDate.get(date) || { weighted: 0, patients: 0 };
      const patients = Number(item.jumlah_pasien) || 0;
      current.weighted += Number(item.rata_rata_tunggu_menit) * patients;
      current.patients += patients;
      pointsByDate.set(date, current);
    });

  const values = Array.from(pointsByDate.entries())
    .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
    .map(([date, value]) => ({
      label: new Date(`${date}T00:00:00`).toLocaleDateString('id-ID', {
        day: '2-digit',
        month: 'short',
      }),
      value: value.patients > 0 ? value.weighted / value.patients : 0,
    }));

  if (values.length === 0) {
    return <div className="px-3.5 py-9 text-center text-[12.5px] text-gray-500">Belum ada data waktu tunggu IGD pada periode ini.</div>;
  }

  const width = 640;
  const height = 220;
  const padX = 44;
  const padTop = 22;
  const padBottom = 34;
  const chartHeight = height - padTop - padBottom;
  const maxValue = Math.max(6, ...values.map((item) => item.value));
  const points = values.map((item, index) => {
    const x = values.length === 1 ? width / 2 : padX + (index / (values.length - 1)) * (width - padX * 2);
    const y = padTop + chartHeight - (item.value / maxValue) * chartHeight;
    return { ...item, x, y };
  });
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const standardY = padTop + chartHeight - (5 / maxValue) * chartHeight;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-[9.5px] text-[#6b7460]">
        <span className="inline-flex items-center gap-[5px] whitespace-nowrap"><i className="inline-block h-2 w-2 rounded-full bg-[var(--chart-brand)]" />Waktu tunggu</span>
        <span className="inline-flex items-center gap-[5px] whitespace-nowrap"><i className="inline-block h-0 w-[14px] border-t-2 border-dashed border-[var(--color-warning)]" />Standar ≤ 5 mnt</span>
      </div>
      <svg
        className="block h-auto w-full overflow-visible"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Tren waktu tunggu IGD berdasarkan tanggal"
      >
        {[0, 2.5, 5].map((value) => {
          const y = padTop + chartHeight - (value / maxValue) * chartHeight;
          return (
            <g key={value}>
               <line x1={padX} x2={width - padX} y1={y} y2={y} stroke="var(--chart-grid)" />
              <text x={padX - 10} y={y + 4} textAnchor="end" fill="var(--text-secondary)" fontFamily="var(--font-sans)" fontSize="10">
                {value}
              </text>
            </g>
          );
        })}
        <line
          x1={padX}
          x2={width - padX}
          y1={standardY}
          y2={standardY}
           stroke="var(--color-warning)"
          strokeDasharray="6 5"
          strokeWidth="2"
        />
           <path d={line} fill="none" stroke="var(--chart-brand)" strokeWidth="3" strokeLinejoin="round" />
        {points.map((point) => (
          <g key={point.label}>
             <circle cx={point.x} cy={point.y} r="4.5" fill="var(--chart-brand)" stroke="var(--bg-card)" strokeWidth="2" />
            <text x={point.x} y={height - 10} textAnchor="middle" fill="var(--text-secondary)" fontFamily="var(--font-sans)" fontSize="10">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
      <p className="mb-0 mt-0.5 text-[9.5px] text-[#89917e]">Data tersedia per hari; pencatatan per shift belum tersedia.</p>
    </>
  );
}

export default function PelayananPage() {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const {
    period,
    setPeriod,
    unitFilter,
    setUnitFilter,
    setFilterOpen,
    units,
    unitsLoading,
    unitsError,
  } = useDashboard();
  const canEdit = user?.role === 'admin_it' || user?.role === 'pelayanan_igd';

  const [items, setItems] = useState([]);
  const [itemsTotal, setItemsTotal] = useState(0);
  const [itemsPage, setItemsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [historyItems, setHistoryItems] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyExporting, setHistoryExporting] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [showVisitModal, setShowVisitModal] = useState(false);
  const [savingVisit, setSavingVisit] = useState(false);
  const [unitSearch, setUnitSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [visitForm, setVisitForm] = useState({
    id_poli: '',
    tanggal: getTodayDate(),
    jumlah_pasien: '',
    rata_rata_tunggu_menit: '',
    jumlah_staf_jaga: '',
  });
  const [showBulkImport, setShowBulkImport] = useState(false);
  const visitModalRef = useModalAccessibility({
    open: canEdit && showVisitModal,
    onClose: () => {
      if (!savingVisit) setShowVisitModal(false);
    },
    closeDisabled: savingVisit,
  });

  const loadPelayanan = useCallback(async (page = 1) => {
    if (unitsLoading) return;
    const idPoli = getUnitPoliIds(units, unitFilter);
    if (!idPoli) {
      setItems([]);
      setItemsTotal(0);
      setError(unitsError || 'Unit yang dipilih belum tersedia di database.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(unitsError);
    try {
      const { data } = await apiClient.get('/pelayanan', {
        params: {
          periode: period,
          id_poli: idPoli,
          page,
          page_size: PAGE_SIZE,
        },
      });
      const nextItems = Array.isArray(data?.items) ? data.items : [];
      setItems(nextItems);
      setItemsTotal(Number.isInteger(data?.total) ? data.total : nextItems.length);
      setItemsPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat data pelayanan & IGD.'
      );
    } finally {
      setLoading(false);
    }
  }, [period, unitFilter, units, unitsError, unitsLoading]);

  useEffect(() => {
    loadPelayanan();
  }, [loadPelayanan]);

  const loadHistory = useCallback(async (page = 1) => {
    if (unitsLoading) return;
    const idPoli = getUnitPoliIds(units, unitFilter);
    if (!idPoli) {
      setHistoryItems([]);
      setHistoryTotal(0);
      setHistoryError(unitsError || 'Unit yang dipilih belum tersedia di database.');
      setHistoryLoading(false);
      return;
    }

    setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await apiClient.get('/pelayanan/riwayat', {
        params: {
          periode: period,
          id_poli: idPoli,
          page,
          page_size: PAGE_SIZE,
        },
      });
      const nextHistoryItems = Array.isArray(data?.items) ? data.items : [];
      setHistoryItems(nextHistoryItems);
      setHistoryTotal(Number.isInteger(data?.total) ? data.total : nextHistoryItems.length);
      setHistoryPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      setHistoryError(
        !err.response
          ? 'Gagal terhubung ke server.'
          : err.response.data?.message || 'Gagal memuat riwayat perubahan pelayanan.'
      );
    } finally {
      setHistoryLoading(false);
    }
  }, [period, unitFilter, units, unitsError, unitsLoading]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useAutoRefresh(async () => {
    await Promise.all([
      loadPelayanan(itemsPage),
      loadHistory(historyPage),
      refreshNotifications(),
    ]);
  });

  const filteredItems = items;
  const itemsPageCount = Math.max(1, Math.ceil(itemsTotal / PAGE_SIZE));
  const historyPageCount = Math.max(1, Math.ceil(historyTotal / PAGE_SIZE));
  const pagedHistoryItems = historyItems;
  const unitSummaries = useMemo(() => summarizeUnits(filteredItems), [filteredItems]);
  const totalPatients = filteredItems.reduce(
    (sum, item) => sum + (Number(item.jumlah_pasien) || 0),
    0
  );
  const igdPatients = filteredItems
    .filter((item) => item.jenis_unit === 'igd')
    .reduce((sum, item) => sum + (Number(item.jumlah_pasien) || 0), 0);
  const poliPatients = totalPatients - igdPatients;
  const waitItems = filteredItems.filter(
    (item) => item.jenis_unit === 'igd' && item.rata_rata_tunggu_menit !== null
  );
  const weightedWait = waitItems.reduce(
    (sum, item) => sum + Number(item.rata_rata_tunggu_menit) * (Number(item.jumlah_pasien) || 0),
    0
  );
  const waitPatients = waitItems.reduce(
    (sum, item) => sum + (Number(item.jumlah_pasien) || 0),
    0
  );
  const averageWait = waitPatients > 0 ? weightedWait / waitPatients : null;
  const normalizedSearch = unitSearch.trim().toLocaleLowerCase('id-ID');
  const visibleUnitSummaries = useMemo(
    () => unitSummaries.filter((unit) => {
      const matchesSearch =
        !normalizedSearch || unit.nama.toLocaleLowerCase('id-ID').includes(normalizedSearch);
      const status = getUnitStatus(unit);
      const matchesStatus = statusFilter === 'semua' || status.key === statusFilter;
      return matchesSearch && matchesStatus;
    }),
    [normalizedSearch, statusFilter, unitSummaries]
  );
  const chartMax = Math.max(
    1,
    ...unitSummaries.flatMap((unit) => [unit.pasien, unit.target])
  );
  const previewPatients = Number(visitForm.jumlah_pasien);
  const previewStaff = Number(visitForm.jumlah_staf_jaga);
  const previewRatio =
    visitForm.jumlah_pasien !== ''
    && visitForm.jumlah_staf_jaga !== ''
    && Number.isFinite(previewPatients)
    && Number.isFinite(previewStaff)
    && previewStaff > 0
      ? previewPatients / previewStaff
      : null;
  const previewStatus = getRatioStatus(previewRatio);

  const unitFilterContent = (
    <div className="mt-3.5 border-t border-[#edf0e9] pt-3">
      <div className="mb-2 text-[11px] font-bold text-[#4b5541]">Poli / Unit</div>
      <UnitFilterControl
        units={units}
        value={unitFilter}
        onChange={(value) => {
          setUnitFilter(value);
          setFilterOpen(false);
        }}
      />
    </div>
  );

  const openNewVisit = () => {
    setEditingRecord(null);
    setVisitForm({
      id_poli: units[0] ? String(units[0].id_poli) : '',
      tanggal: getTodayDate(),
      jumlah_pasien: '',
      rata_rata_tunggu_menit: '',
      jumlah_staf_jaga: '',
    });
    setError('');
    setShowVisitModal(true);
  };

  const openEditVisit = (record) => {
    if (!record) return;
    setEditingRecord(record);
    setVisitForm({
      id_poli: String(record.id_poli),
      tanggal: String(record.tanggal).slice(0, 10),
      jumlah_pasien: String(record.jumlah_pasien),
      rata_rata_tunggu_menit:
        record.rata_rata_tunggu_menit === null ? '' : String(record.rata_rata_tunggu_menit),
      jumlah_staf_jaga: String(record.jumlah_staf_jaga || 0),
    });
    setError('');
    setShowVisitModal(true);
  };

  const submitVisit = async (event) => {
    event.preventDefault();
    const payload = {
      ...visitForm,
      id_poli: Number(visitForm.id_poli),
      jumlah_pasien: Number(visitForm.jumlah_pasien),
      jumlah_staf_jaga: Number(visitForm.jumlah_staf_jaga),
      rata_rata_tunggu_menit:
        visitForm.rata_rata_tunggu_menit === ''
          ? null
          : Number(visitForm.rata_rata_tunggu_menit),
    };
    setSavingVisit(true);
    setError('');
    try {
      if (editingRecord) {
        await apiClient.put(`/pelayanan/${editingRecord.id_kunjungan}`, payload);
      } else {
        await apiClient.post('/pelayanan', payload);
      }
      setShowVisitModal(false);
      await Promise.all([loadPelayanan(), loadHistory(), refreshNotifications()]);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menyimpan data kunjungan.'
      );
    } finally {
      setSavingVisit(false);
    }
  };

  const exportPelayananCsv = async () => {
    if (itemsTotal === 0) {
      setError('Belum ada data pelayanan yang dapat diunduh.');
      return;
    }

    try {
      const idPoli = getUnitPoliIds(units, unitFilter);
      const { data } = await apiClient.get('/pelayanan/export', {
        params: {
          periode: period,
          id_poli: idPoli,
        },
      });
      const exportItems = Array.isArray(data?.items) ? data.items : [];
      if (exportItems.length === 0) {
        setError('Belum ada data pelayanan yang dapat diunduh.');
        return;
      }

      const headers = [
        'id_kunjungan',
        'tanggal',
        'id_poli',
        'nama_poli',
        'jenis_unit',
        'jumlah_pasien',
        'jumlah_staf_jaga',
        'rata_rata_tunggu_menit',
        'created_by',
        'created_at',
        'updated_by',
        'updated_at',
      ];
      const csvContent = [
        headers.join(','),
        ...exportItems.map((item) => headers.map((header) => item[header]).map(escapeCsvValue).join(',')),
      ].join('\r\n');
      const blob = new Blob([`\uFEFF${csvContent}`], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateLabel = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `data-pelayanan-${dateLabel}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setError('');
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server saat menyiapkan file ekspor.'
          : err.response.data?.message || 'Gagal mengunduh data pelayanan.'
      );
    }
  };

  const exportHistoryCsv = async () => {
    if (historyTotal === 0) {
      setHistoryError('Belum ada riwayat perubahan yang dapat diunduh.');
      return;
    }

    setHistoryExporting(true);
    setHistoryError('');
    try {
      const idPoli = getUnitPoliIds(units, unitFilter);
      const { data } = await apiClient.get('/pelayanan/riwayat/export', {
        params: {
          periode: period,
          id_poli: idPoli,
        },
      });
      const exportItems = Array.isArray(data?.items) ? data.items : [];
      if (exportItems.length === 0) {
        setHistoryError('Belum ada riwayat perubahan yang dapat diunduh.');
        return;
      }

      const headers = [
        'id_audit',
        'id_kunjungan',
        'aksi',
        'id_poli',
        'nama_poli',
        'jenis_unit',
        'dilakukan_oleh',
        'dilakukan_pada',
        'data_lama',
        'data_baru',
      ];
      const csvContent = [
        headers.join(','),
        ...exportItems.map((item) => headers.map((header) => {
          const value = header === 'data_lama' || header === 'data_baru'
            ? (item[header] ? JSON.stringify(item[header]) : '')
            : item[header];
          return escapeCsvValue(value);
        }).join(',')),
      ].join('\r\n');
      const blob = new Blob([`\uFEFF${csvContent}`], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateLabel = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `riwayat-pelayanan-${dateLabel}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setHistoryError('');
    } catch (err) {
      if (err.response?.status === 401) return;
      setHistoryError(
        !err.response
          ? 'Gagal terhubung ke server saat menyiapkan file ekspor.'
          : err.response.data?.message || 'Gagal mengunduh riwayat pelayanan.'
      );
    } finally {
      setHistoryExporting(false);
    }
  };

  const confirmBulkImport = async (rows) => {
    for (const row of rows) {
      const payload = {
        id_poli: Number(row.id_poli),
        tanggal: String(row.tanggal || ''),
        jumlah_pasien: Number(row.jumlah_pasien),
        jumlah_staf_jaga: Number(row.jumlah_staf_jaga),
        rata_rata_tunggu_menit: row.rata_rata_tunggu_menit === '' || row.rata_rata_tunggu_menit === undefined
          ? null
          : Number(row.rata_rata_tunggu_menit),
      };
      if (!Number.isInteger(payload.id_poli) || payload.id_poli <= 0 || !payload.tanggal
        || !Number.isInteger(payload.jumlah_pasien) || payload.jumlah_pasien < 0
        || !Number.isInteger(payload.jumlah_staf_jaga) || payload.jumlah_staf_jaga < 0
        || (payload.rata_rata_tunggu_menit !== null
          && (!Number.isFinite(payload.rata_rata_tunggu_menit) || payload.rata_rata_tunggu_menit < 0))) {
        throw new Error('Kolom id_poli, tanggal, jumlah_pasien, jumlah_staf_jaga, dan waktu tunggu harus valid.');
      }
      await apiClient.post('/pelayanan', payload);
    }
    setError('');
    await Promise.all([loadPelayanan(), loadHistory(), refreshNotifications()]);
  };

  const selectedUnit = units.find((unit) => String(unit.id_poli) === visitForm.id_poli);

  return (
    <AppShell canEdit={canEdit} unitFilterContent={unitFilterContent}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 max-[480px]:mb-4 max-[480px]:gap-3">
        <div>
          <h2 className="mb-1 text-[22px] font-bold text-gray-900 max-[768px]:text-xl max-[480px]:text-lg">Pelayanan dan IGD</h2>
          <p className="m-0 text-[13.5px] text-gray-500 max-[480px]:text-[12.5px]">
            Pantau kunjungan, waktu tunggu IGD, dan performa unit.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className={PELAYANAN_BUTTON_OUTLINE} variant="outline" onClick={() => loadPelayanan()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Muat Ulang</span>
          </Button>
          <ExportMenu
            title="Data Pelayanan dan IGD"
            fileNamePrefix="laporan-pelayanan-igd"
            rows={filteredItems}
            columns={[
              { key: 'tanggal', label: 'Tanggal' },
              { key: 'id_poli', label: 'ID Poli' },
              { key: 'nama_poli', label: 'Poli/Unit' },
              { key: 'jenis_unit', label: 'Jenis Unit' },
              { key: 'jumlah_pasien', label: 'Jumlah Pasien Agregat' },
              { key: 'jumlah_staf_jaga', label: 'Staf Jaga' },
              { key: 'rata_rata_tunggu_menit', label: 'Rata-rata Tunggu (menit)' },
            ]}
            summary={{ Periode: period, 'Tanpa data identitas': 'Ya' }}
          />
          {canEdit && (
            <Button type="button" className={PELAYANAN_BUTTON_OUTLINE} variant="outline" onClick={() => setShowBulkImport(true)}>
              <FilePlus2 size={14} />
              <span>Impor Data</span>
            </Button>
          )}
          {canEdit && (
            <Button
              type="button"
              className={PELAYANAN_BUTTON_PRIMARY}
              variant="primary"
              onClick={openNewVisit}
              disabled={units.length === 0 || unitsLoading}
            >
              <FilePlus2 size={14} />
              <span>+ Input Harian</span>
            </Button>
          )}
        </div>
      </div>

      <div className="-mt-1 mb-4 flex w-fit max-w-full items-center gap-[3px] overflow-x-auto rounded-[10px] border border-[#dfe5d6] bg-[#f6f8f2] p-1" role="tablist" aria-label="Periode pelayanan">
        {DASHBOARD_PERIODS.map((option) => (
          <Button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={period === option.value}
            className={`min-h-[34px] whitespace-nowrap rounded-[7px] border-0 bg-transparent px-3 text-[11px] font-semibold text-[#68715f] hover:bg-[#eef3e6] hover:text-[#355017] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
              period === option.value ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : ''
            }`}
            variant="outline"
            size="sm"
            isActive={period === option.value}
            onClick={() => setPeriod(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>

      {error && (
        <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <section className="hidden flex-wrap items-center justify-between gap-2 min-[1024px]:flex" aria-label="Filter unit pelayanan">
        <UnitFilterControl
          units={units}
          value={unitFilter}
          onChange={setUnitFilter}
        />
      </section>

      <section className="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3 min-[1024px]:gap-3.5" aria-label="Ringkasan pelayanan">
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Statistik Pasien Masuk</span>
          <div className="my-0.5 grid grid-cols-2 gap-2.5 max-[420px]:gap-1.5">
            <span className="flex min-w-0 flex-col gap-px">
              <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">{loading ? '—' : igdPatients.toLocaleString('id-ID')}</strong>
              <small className="text-[10px] font-semibold text-[#77806b]">IGD</small>
            </span>
            <span className="flex min-w-0 flex-col gap-px border-l border-slate-200 pl-4 max-[420px]:pl-2.5">
              <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">{loading ? '—' : poliPatients.toLocaleString('id-ID')}</strong>
              <small className="text-[10px] font-semibold text-[#77806b]">Poli</small>
            </span>
          </div>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">
            Total {loading ? '—' : totalPatients.toLocaleString('id-ID')} pasien pada periode ini
          </span>
        </article>
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Rata-rata Waktu Tunggu IGD</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading || averageWait === null ? '—' : `${averageWait.toFixed(1)} mnt`}
          </strong>
          <span
            className={`${PELAYANAN_STATUS_BASE} ${
              averageWait === null
                ? 'border-slate-200 bg-[#f9faf7] text-gray-500'
                : averageWait <= 5
                  ? 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]'
                  : 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]'
            }`}
          >
            {averageWait === null ? 'Belum ada data' : averageWait <= 5 ? 'Aman · ≤ 5 mnt' : 'Kritis · > 5 mnt'}
          </span>
        </article>
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Unit Aktif</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : unitSummaries.length}
          </strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Jumlah poli/unit pada filter periode ini</span>
        </article>
      </section>

      <section className="grid min-w-0 grid-cols-1 gap-4 min-[720px]:grid-cols-2" aria-label="Grafik pelayanan">
        <article className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">IGD</span>
              <h2 className="m-0 text-sm font-bold text-gray-900">Waktu Tunggu IGD</h2>
            </div>
            <span className="text-[10px] font-semibold text-[#7a8371]">Menit</span>
          </div>
          <WaitingTimeChart items={filteredItems} />
        </article>

        <article className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">RAWAT JALAN</span>
              <h2 className="m-0 text-sm font-bold text-gray-900">Produktivitas Poli vs Target</h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[9.5px] text-[#6b7460]">
              <span className="inline-flex items-center gap-[5px] whitespace-nowrap"><i className="inline-block h-2 w-2 rounded-full bg-[var(--chart-brand)]" />Aktual</span>
              <span className="inline-flex items-center gap-[5px] whitespace-nowrap"><i className="inline-block h-2 w-2 rounded-full bg-[var(--color-neutral)]" />Target</span>
            </div>
          </div>
          {unitSummaries.length === 0 ? (
            <div className="px-3.5 py-9 text-center text-[12.5px] text-gray-500">Belum ada data pada unit dan periode ini.</div>
          ) : (
            <div className="flex flex-col gap-3.5 py-2">
              {unitSummaries.map((unit) => (
                <div className="grid grid-cols-[minmax(76px,120px)_minmax(0,1fr)_64px] items-center gap-2.5" key={unit.id}>
                  <span className="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] font-semibold text-[#59624e]" title={unit.nama}>{unit.nama}</span>
                  <div className="flex min-w-0 flex-col gap-1">
                    <span
                      className="block h-2 min-w-[2px] rounded-full bg-[var(--chart-brand)]"
                      style={{ width: `${(unit.pasien / chartMax) * 100}%` }}
                    />
                    <span
                      className="block h-2 min-w-[2px] rounded-full bg-[var(--color-neutral)]"
                      style={{ width: `${(unit.target / chartMax) * 100}%` }}
                    />
                  </div>
                  <span className="whitespace-nowrap text-right font-mono text-[9px] text-[#59624e]">{unit.pasien}/{unit.target || '—'}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">EVALUASI OPERASIONAL</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">Evaluasi Performa Tim &amp; Unit Poli</h2>
          </div>
          <span className="text-[10px] font-semibold text-[#7a8371]">
            {visibleUnitSummaries.length} unit · {itemsTotal} catatan
          </span>
        </div>
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <label className="flex min-h-9 min-w-0 flex-1 basis-[250px] items-center gap-2 rounded-[9px] border border-slate-200 bg-white px-[11px] text-[#78816f] focus-within:border-[#4d6b2a] focus-within:ring-[3px] focus-within:ring-[#4d6b2a]/10">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={unitSearch}
              onChange={(event) => setUnitSearch(event.target.value)}
              className="w-full min-w-0 border-0 bg-transparent text-xs text-gray-900 outline-none placeholder:text-[#969e8c] focus:ring-0"
              placeholder="Cari poli atau unit..."
              aria-label="Cari poli atau unit"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status performa">
            {[
              { value: 'semua', label: 'Semua' },
              { value: 'kritis', label: 'Kritis' },
              { value: 'waspada', label: 'Waspada' },
              { value: 'aman', label: 'Aman' },
            ].map((option) => (
              <Button
                key={option.value}
                type="button"
                className={`min-h-8 rounded-full border border-[#dfe5d6] bg-white px-2.5 text-[10.5px] font-semibold text-[#67705f] hover:border-[#b9c9a7] hover:bg-[#f5f8f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
                  statusFilter === option.value ? 'border-[#45651e] bg-[#45651e] text-white hover:bg-[#45651e] hover:text-white' : ''
                }`}
                variant="outline"
                size="sm"
                isActive={statusFilter === option.value}
                onClick={() => setStatusFilter(option.value)}
                aria-pressed={statusFilter === option.value}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
        <div className={PELAYANAN_TABLE_WRAP}>
          <table className={PELAYANAN_TABLE}>
            <thead>
              <tr>
                <th>Nama Poli / Unit</th>
                <th>Pasien Masuk</th>
                <th>Jumlah Staf Jaga</th>
                <th>Rasio Beban Kerja</th>
                <th>Status KPI</th>
                <th>Dibuat oleh</th>
                <th>Diubah oleh</th>
                {canEdit && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={canEdit ? 8 : 7} className="px-3.5 py-7 text-center text-[#737c68]">Memuat data pelayanan...</td></tr>
              ) : visibleUnitSummaries.length === 0 ? (
                <tr><td colSpan={canEdit ? 8 : 7} className="px-3.5 py-7 text-center text-[#737c68]">Belum ada data yang cocok dengan filter ini.</td></tr>
              ) : (
                visibleUnitSummaries.map((unit) => {
                  const status = getUnitStatus(unit);
                  return (
                    <tr key={unit.id}>
                      <td className="font-semibold text-[#293320]">{unit.nama}</td>
                      <td>{unit.pasien.toLocaleString('id-ID')}</td>
                      <td>{unit.staf.toLocaleString('id-ID')}</td>
                      <td>{unit.rasio === null ? '—' : `${unit.rasio.toFixed(1)} pasien/staf`}</td>
                      <td><span className={`${PELAYANAN_STATUS_BASE} ${status.className}`}>{status.label}</span></td>
                      <td className="text-xs leading-[1.3] text-gray-900">
                        <span>{unit.latestRecord?.created_by || '—'}</span>
                        <small className="block text-[10.5px] text-gray-500">{formatAuditTime(unit.latestRecord?.created_at) || 'Waktu: —'}</small>
                      </td>
                      <td className="text-xs leading-[1.3] text-gray-900">
                        <span>
                          {wasVisitEdited(unit.latestRecord)
                            ? (unit.latestRecord.updated_by || '—')
                            : 'Belum pernah diedit'}
                        </span>
                        <small className="block text-[10.5px] text-gray-500">
                          {wasVisitEdited(unit.latestRecord)
                            ? formatAuditTime(unit.latestRecord.updated_at)
                            : 'Waktu: —'}
                        </small>
                      </td>
                      {canEdit && (
                        <td>
                          <Button
                            type="button"
                            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                            variant="outline"
                            size="icon"
                            onClick={() => openEditVisit(unit.latestRecord)}
                            disabled={!unit.latestRecord}
                            aria-label={`Edit kunjungan ${unit.nama}`}
                            title="Edit kunjungan terbaru"
                          >
                            <Pencil size={14} />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          page={itemsPage}
          pageCount={itemsPageCount}
          pageSize={PAGE_SIZE}
          total={itemsTotal}
          onPageChange={loadPelayanan}
        />
      </section>

      <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">RIWAYAT PERUBAHAN</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">Riwayat Perubahan Pelayanan</h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <span className="text-[10px] font-semibold text-[#7a8371]">{historyTotal} perubahan</span>
            <Button
              type="button"
              className={PELAYANAN_BUTTON_OUTLINE}
              variant="outline"
              onClick={exportHistoryCsv}
              disabled={historyLoading || historyExporting || historyTotal === 0}
              title={historyTotal === 0 ? 'Belum ada riwayat perubahan untuk diunduh.' : 'Unduh seluruh riwayat perubahan'}
            >
              <Download size={14} />
              <span>{historyExporting ? 'Menyiapkan...' : 'Unduh Riwayat'}</span>
            </Button>
          </div>
        </div>
        {historyError && (
          <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
            <AlertCircle size={16} />
            <span>{historyError}</span>
          </div>
        )}
        <div className={PELAYANAN_TABLE_WRAP}>
          <table className={`${PELAYANAN_TABLE} min-w-[1180px]`}>
            <thead>
              <tr>
                <th>Waktu Perubahan</th>
                <th>Aksi</th>
                <th>Poli / Unit</th>
                <th>Dilakukan oleh</th>
                <th>Data Sebelum</th>
                <th>Data Sesudah</th>
                {canEdit && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {historyLoading ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">Memuat riwayat perubahan...</td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">
                    Belum ada riwayat perubahan pada periode ini.
                  </td>
                </tr>
              ) : (
                pagedHistoryItems.map((audit) => (
                  <tr key={audit.id_audit}>
                    <td>{formatAuditTime(audit.dilakukan_pada) || '—'}</td>
                    <td>
                      <span className={`${PELAYANAN_STATUS_BASE} ${
                        audit.aksi === 'tambah'
                          ? 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]'
                          : 'border-slate-200 bg-[#f9faf7] text-gray-500'
                      }`}>
                        {audit.aksi === 'tambah' ? 'Tambah' : 'Edit'}
                      </span>
                    </td>
                    <td className="font-semibold text-[#293320]">{audit.nama_poli || '—'}</td>
                    <td>{audit.dilakukan_oleh || '—'}</td>
                    <td className="max-w-[250px] text-[11px] leading-[1.45] text-gray-500">
                      {formatAuditSnapshot(audit.data_lama)}
                    </td>
                    <td className="max-w-[250px] text-[11px] leading-[1.45] text-gray-500">
                      {formatAuditSnapshot(audit.data_baru)}
                    </td>
                    {canEdit && (
                      <td>
                        <Button
                          type="button"
                          className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                          variant="outline"
                          size="icon"
                          onClick={() => openEditVisit(getAuditEditRecord(audit))}
                          disabled={!getAuditEditRecord(audit)}
                          aria-label={`Edit catatan riwayat ${audit.id_audit}`}
                          title="Edit catatan ini"
                        >
                          <Pencil size={14} />
                        </Button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationControls
          page={historyPage}
          pageCount={historyPageCount}
          pageSize={PAGE_SIZE}
          total={historyTotal}
          onPageChange={loadHistory}
        />
        <p className="mb-0 mt-3 text-[10.5px] leading-[1.45] text-[#78816f]">
          Riwayat mulai tercatat setelah fitur audit diaktifkan. Data sebelum itu tidak dapat dipulihkan.
        </p>
      </section>

      <ImportModal
        open={showBulkImport && canEdit}
        title="Impor Data Pelayanan/IGD"
        templateColumns={['id_poli', 'tanggal', 'jumlah_pasien', 'rata_rata_tunggu_menit', 'jumlah_staf_jaga']}
        requiredColumns={['id_poli', 'tanggal', 'jumlah_pasien', 'jumlah_staf_jaga']}
        sampleRow={{
          id_poli: 1,
          tanggal: getTodayDate(),
          jumlah_pasien: 10,
          rata_rata_tunggu_menit: 30,
          jumlah_staf_jaga: 2,
        }}
        onClose={() => setShowBulkImport(false)}
        onConfirmImport={confirmBulkImport}
      />

      {canEdit && showVisitModal && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-900/40 p-3 sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingVisit) setShowVisitModal(false);
          }}
        >
          <section
            ref={visitModalRef}
            className="max-h-[min(90dvh,760px)] w-full max-w-[420px] min-w-0 overflow-y-auto rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_18px_50px_rgba(24,31,18,0.2)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="visit-entry-title"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">DATA PELAYANAN</span>
                <h2 id="visit-entry-title" className="m-0 text-lg font-bold text-[#293320]">
                  {editingRecord ? 'Edit Kunjungan Harian' : 'Input Kunjungan Harian'}
                </h2>
              </div>
              <Button
                type="button"
                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[#c5ccb8] bg-white text-gray-600 hover:bg-[#f9faf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-50"
                variant="secondary"
                size="icon"
                onClick={() => setShowVisitModal(false)}
                disabled={savingVisit}
                aria-label="Tutup form kunjungan"
              >
                <X size={17} />
              </Button>
            </div>
            {error && (
              <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form className="flex flex-col" onSubmit={submitVisit}>
              <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="visit-unit">Poli / Unit</label>
              <select
                id="visit-unit"
                className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                value={visitForm.id_poli}
                onChange={(event) => setVisitForm((current) => ({ ...current, id_poli: event.target.value }))}
                required
                disabled={savingVisit}
              >
                <option value="">Pilih unit</option>
                {units.map((unit) => (
                  <option key={unit.id_poli} value={unit.id_poli}>{unit.nama_poli}</option>
                ))}
              </select>

              <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="visit-date">Tanggal</label>
              <input
                id="visit-date"
                type="date"
                className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                value={visitForm.tanggal}
                onChange={(event) => setVisitForm((current) => ({ ...current, tanggal: event.target.value }))}
                required
                disabled={savingVisit}
              />

              <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="visit-patients">Jumlah pasien</label>
              <input
                id="visit-patients"
                type="number"
                min="0"
                step="1"
                className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                value={visitForm.jumlah_pasien}
                onChange={(event) => setVisitForm((current) => ({ ...current, jumlah_pasien: event.target.value }))}
                required
                disabled={savingVisit}
              />

              {selectedUnit?.jenis_unit === 'igd' && (
                <>
                  <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="visit-wait">Rata-rata Tunggu IGD (menit)</label>
                  <input
                    id="visit-wait"
                    type="number"
                    min="0"
                    max="1440"
                    step="0.1"
                    className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                    value={visitForm.rata_rata_tunggu_menit}
                    onChange={(event) => setVisitForm((current) => ({
                      ...current,
                      rata_rata_tunggu_menit: event.target.value,
                    }))}
                    disabled={savingVisit}
                  />
                </>
              )}

              <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="visit-staff">Jumlah Staf Jaga</label>
              <input
                id="visit-staff"
                type="number"
                min="0"
                step="1"
                className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                value={visitForm.jumlah_staf_jaga}
                onChange={(event) => setVisitForm((current) => ({ ...current, jumlah_staf_jaga: event.target.value }))}
                required
                disabled={savingVisit}
              />

              <div className="mb-4 mt-0.5 rounded-[10px] border border-[#dce5cd] bg-[#f7f9f4] px-3 py-[11px]" role="status" aria-live="polite">
                <div className="flex items-center justify-between gap-2.5 text-[11px] font-semibold text-[#58614d]">
                  <span>Preview Rasio Beban Kerja</span>
                  <strong className="text-right text-[13px] text-[#293320]">
                    {previewRatio === null ? '—' : `${previewRatio.toFixed(1)} pasien/staf`}
                  </strong>
                </div>
                <span className={`mt-2 ${PELAYANAN_STATUS_BASE} ${previewStatus.className}`}>
                  {previewRatio === null
                    ? 'Isi pasien & staf untuk melihat status'
                    : previewStatus.label}
                </span>
                <p className="mb-0 mt-[7px] text-[10.5px] leading-[1.4] text-[#78816f]">
                  {previewRatio === null
                    ? 'Rasio dihitung dari jumlah pasien dibagi jumlah staf jaga.'
                    : 'Aman di bawah 15, waspada mulai 15, dan kritis mulai 20 pasien per staf.'}
                </p>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  className={PELAYANAN_BUTTON_OUTLINE}
                  variant="outline"
                  onClick={() => setShowVisitModal(false)}
                  disabled={savingVisit}
                >
                  Batal
                </Button>
                <Button type="submit" className={PELAYANAN_BUTTON_PRIMARY} variant="primary" disabled={savingVisit}>
                  {savingVisit ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
