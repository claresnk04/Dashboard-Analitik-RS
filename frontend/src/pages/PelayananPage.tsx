import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FilePlus2, Pencil, RefreshCw, Search, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import PaginationControls from '../components/PaginationControls';
import UnitFilterControl, { getUnitPoliIds } from '../components/UnitFilterControl';
import useModalAccessibility from '../hooks/useModalAccessibility';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import { useNotifications } from '../context/NotificationContext';

const PAGE_SIZE = 20;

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
      className: 'status-chip--neutral',
    };
  }
  if (ratio >= 20) {
    return {
      key: 'kritis',
      label: 'Kritis · ≥ 20 pasien/staf',
      className: 'status-chip--critical',
    };
  }
  if (ratio >= 15) {
    return {
      key: 'waspada',
      label: 'Waspada · ≥ 15 pasien/staf',
      className: 'status-chip--warning',
    };
  }
  return {
    key: 'aman',
    label: 'Aman · < 15 pasien/staf',
    className: 'status-chip--ok',
  };
}

function getUnitStatus(unit) {
  if (unit.waktuTunggu !== null && unit.waktuTunggu > 5) {
    return {
      key: 'kritis',
      label: 'Kritis · waktu tunggu > 5 mnt',
      className: 'status-chip--critical',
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
    return <div className="chart-empty">Belum ada data waktu tunggu IGD pada periode ini.</div>;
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
      <div className="chart-legend">
        <span><i className="legend-dot legend-dot--wait" />Waktu tunggu</span>
        <span><i className="legend-line legend-line--standard" />Standar ≤ 5 mnt</span>
      </div>
      <svg
        className="service-line-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Tren waktu tunggu IGD berdasarkan tanggal"
      >
        {[0, 2.5, 5].map((value) => {
          const y = padTop + chartHeight - (value / maxValue) * chartHeight;
          return (
            <g key={value}>
               <line x1={padX} x2={width - padX} y1={y} y2={y} stroke="var(--chart-grid)" />
              <text x={padX - 10} y={y + 4} textAnchor="end" className="chart-axis-label">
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
            <text x={point.x} y={height - 10} textAnchor="middle" className="chart-axis-label">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
      <p className="chart-data-note">Data tersedia per hari; pencatatan per shift belum tersedia.</p>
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
    <div className="dashboard-unit-filter-group">
      <div className="dashboard-filter-heading">Poli / Unit</div>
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

  const selectedUnit = units.find((unit) => String(unit.id_poli) === visitForm.id_poli);

  return (
    <AppShell canEdit={canEdit} unitFilterContent={unitFilterContent}>
      <div className="page-header">
        <div>
          <h2 className="page-title">Pelayanan dan IGD</h2>
          <p className="page-subtitle">
            Pantau kunjungan, waktu tunggu IGD, dan performa unit.
          </p>
        </div>
        <div className="page-header-actions">
          <button type="button" className="btn-outline" onClick={() => loadPelayanan()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            className="btn-outline"
            onClick={exportPelayananCsv}
            disabled={loading || itemsTotal === 0}
            title={itemsTotal === 0 ? 'Belum ada data pelayanan untuk diunduh.' : 'Unduh seluruh data pelayanan'}
          >
            <Download size={14} />
            <span>Unduh Data Pelayanan</span>
          </button>
          {canEdit && (
            <button
              type="button"
              className="btn-primary"
              onClick={openNewVisit}
              disabled={units.length === 0 || unitsLoading}
            >
              <FilePlus2 size={14} />
              <span>+ Input Harian</span>
            </button>
          )}
        </div>
      </div>

      <div className="pelayanan-period-tabs" role="tablist" aria-label="Periode pelayanan">
        {DASHBOARD_PERIODS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={period === option.value}
            className={period === option.value ? 'is-active' : ''}
            onClick={() => setPeriod(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert-box alert-box--danger" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <section className="unit-filter-row desktop-unit-filter-row" aria-label="Filter unit pelayanan">
        <UnitFilterControl
          units={units}
          value={unitFilter}
          onChange={setUnitFilter}
        />
      </section>

      <section className="kpi-grid pelayanan-kpi-grid" aria-label="Ringkasan pelayanan">
        <article className="kpi-card">
          <span className="kpi-label">Statistik Pasien Masuk</span>
          <div className="kpi-split-values">
            <span>
              <strong className="kpi-value">{loading ? '—' : igdPatients.toLocaleString('id-ID')}</strong>
              <small>IGD</small>
            </span>
            <span>
              <strong className="kpi-value">{loading ? '—' : poliPatients.toLocaleString('id-ID')}</strong>
              <small>Poli</small>
            </span>
          </div>
          <span className="kpi-helper">
            Total {loading ? '—' : totalPatients.toLocaleString('id-ID')} pasien pada periode ini
          </span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Rata-rata Waktu Tunggu IGD</span>
          <strong className="kpi-value">
            {loading || averageWait === null ? '—' : `${averageWait.toFixed(1)} mnt`}
          </strong>
          <span
            className={`status-chip ${
              averageWait === null
                ? 'status-chip--neutral'
                : averageWait <= 5
                  ? 'status-chip--ok'
                  : 'status-chip--critical'
            }`}
          >
            {averageWait === null ? 'Belum ada data' : averageWait <= 5 ? 'Aman · ≤ 5 mnt' : 'Kritis · > 5 mnt'}
          </span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Unit Aktif</span>
          <strong className="kpi-value">
            {loading ? '—' : unitSummaries.length}
          </strong>
          <span className="kpi-helper">Jumlah poli/unit pada filter periode ini</span>
        </article>
      </section>

      <section className="service-chart-grid" aria-label="Grafik pelayanan">
        <article className="pwa-section-card service-chart-card">
          <div className="pwa-section-header">
            <div>
              <span className="section-eyebrow">IGD</span>
              <h2 className="pwa-section-title">Waktu Tunggu IGD</h2>
            </div>
            <span className="chart-unit-label">Menit</span>
          </div>
          <WaitingTimeChart items={filteredItems} />
        </article>

        <article className="pwa-section-card service-chart-card">
          <div className="pwa-section-header">
            <div>
              <span className="section-eyebrow">RAWAT JALAN</span>
              <h2 className="pwa-section-title">Produktivitas Poli vs Target</h2>
            </div>
            <div className="chart-legend">
              <span><i className="legend-dot legend-dot--actual" />Aktual</span>
              <span><i className="legend-dot legend-dot--target" />Target</span>
            </div>
          </div>
          {unitSummaries.length === 0 ? (
            <div className="chart-empty">Belum ada data pada unit dan periode ini.</div>
          ) : (
            <div className="unit-bar-chart">
              {unitSummaries.map((unit) => (
                <div className="unit-bar-row" key={unit.id}>
                  <span className="unit-bar-label" title={unit.nama}>{unit.nama}</span>
                  <div className="unit-bar-track">
                    <span
                      className="unit-bar unit-bar--actual"
                      style={{ width: `${(unit.pasien / chartMax) * 100}%` }}
                    />
                    <span
                      className="unit-bar unit-bar--target"
                      style={{ width: `${(unit.target / chartMax) * 100}%` }}
                    />
                  </div>
                  <span className="unit-bar-value">{unit.pasien}/{unit.target || '—'}</span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="pwa-section-card performance-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">EVALUASI OPERASIONAL</span>
            <h2 className="pwa-section-title">Evaluasi Performa Tim &amp; Unit Poli</h2>
          </div>
          <span className="table-count">
            {visibleUnitSummaries.length} unit · {itemsTotal} catatan
          </span>
        </div>
        <div className="performance-toolbar">
          <label className="performance-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={unitSearch}
              onChange={(event) => setUnitSearch(event.target.value)}
              placeholder="Cari poli atau unit..."
              aria-label="Cari poli atau unit"
            />
          </label>
          <div className="performance-status-filters" role="group" aria-label="Filter status performa">
            {[
              { value: 'semua', label: 'Semua' },
              { value: 'kritis', label: 'Kritis' },
              { value: 'waspada', label: 'Waspada' },
              { value: 'aman', label: 'Aman' },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                className={`unit-filter-pill${statusFilter === option.value ? ' is-active' : ''}`}
                onClick={() => setStatusFilter(option.value)}
                aria-pressed={statusFilter === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table performance-table">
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
                <tr><td colSpan={canEdit ? 8 : 7} className="table-state">Memuat data pelayanan...</td></tr>
              ) : visibleUnitSummaries.length === 0 ? (
                <tr><td colSpan={canEdit ? 8 : 7} className="table-state">Belum ada data yang cocok dengan filter ini.</td></tr>
              ) : (
                visibleUnitSummaries.map((unit) => {
                  const status = getUnitStatus(unit);
                  return (
                    <tr key={unit.id}>
                      <td className="table-primary-cell">{unit.nama}</td>
                      <td>{unit.pasien.toLocaleString('id-ID')}</td>
                      <td>{unit.staf.toLocaleString('id-ID')}</td>
                      <td>{unit.rasio === null ? '—' : `${unit.rasio.toFixed(1)} pasien/staf`}</td>
                      <td><span className={`status-chip ${status.className}`}>{status.label}</span></td>
                      <td className="audit-cell">
                        <span>{unit.latestRecord?.created_by || '—'}</span>
                        <small>{formatAuditTime(unit.latestRecord?.created_at) || 'Waktu: —'}</small>
                      </td>
                      <td className="audit-cell">
                        <span>
                          {wasVisitEdited(unit.latestRecord)
                            ? (unit.latestRecord.updated_by || '—')
                            : 'Belum pernah diedit'}
                        </span>
                        <small>
                          {wasVisitEdited(unit.latestRecord)
                            ? formatAuditTime(unit.latestRecord.updated_at)
                            : 'Waktu: —'}
                        </small>
                      </td>
                      {canEdit && (
                        <td>
                          <button
                            type="button"
                            className="stock-edit-btn"
                            onClick={() => openEditVisit(unit.latestRecord)}
                            disabled={!unit.latestRecord}
                            aria-label={`Edit kunjungan ${unit.nama}`}
                            title="Edit kunjungan terbaru"
                          >
                            <Pencil size={14} />
                          </button>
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

      <section className="pwa-section-card pelayanan-history-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">RIWAYAT PERUBAHAN</span>
            <h2 className="pwa-section-title">Riwayat Perubahan Pelayanan</h2>
          </div>
          <div className="pelayanan-history-actions">
            <span className="table-count">{historyTotal} perubahan</span>
            <button
              type="button"
              className="btn-outline"
              onClick={exportHistoryCsv}
              disabled={historyLoading || historyExporting || historyTotal === 0}
              title={historyTotal === 0 ? 'Belum ada riwayat perubahan untuk diunduh.' : 'Unduh seluruh riwayat perubahan'}
            >
              <Download size={14} />
              <span>{historyExporting ? 'Menyiapkan...' : 'Unduh Riwayat'}</span>
            </button>
          </div>
        </div>
        {historyError && (
          <div className="alert-box alert-box--danger" role="alert">
            <AlertCircle size={16} />
            <span>{historyError}</span>
          </div>
        )}
        <div className="table-wrap">
          <table className="data-table pelayanan-history-table">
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
                  <td colSpan={canEdit ? 7 : 6} className="table-state">Memuat riwayat perubahan...</td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="table-state">
                    Belum ada riwayat perubahan pada periode ini.
                  </td>
                </tr>
              ) : (
                pagedHistoryItems.map((audit) => (
                  <tr key={audit.id_audit}>
                    <td>{formatAuditTime(audit.dilakukan_pada) || '—'}</td>
                    <td>
                      <span className={`status-chip ${
                        audit.aksi === 'tambah' ? 'status-chip--ok' : 'status-chip--neutral'
                      }`}>
                        {audit.aksi === 'tambah' ? 'Tambah' : 'Edit'}
                      </span>
                    </td>
                    <td className="table-primary-cell">{audit.nama_poli || '—'}</td>
                    <td>{audit.dilakukan_oleh || '—'}</td>
                    <td className="audit-data-cell">
                      {formatAuditSnapshot(audit.data_lama)}
                    </td>
                    <td className="audit-data-cell">
                      {formatAuditSnapshot(audit.data_baru)}
                    </td>
                    {canEdit && (
                      <td>
                        <button
                          type="button"
                          className="stock-edit-btn"
                          onClick={() => openEditVisit(getAuditEditRecord(audit))}
                          disabled={!getAuditEditRecord(audit)}
                          aria-label={`Edit catatan riwayat ${audit.id_audit}`}
                          title="Edit catatan ini"
                        >
                          <Pencil size={14} />
                        </button>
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
        <p className="feature-hint pelayanan-history-note">
          Riwayat mulai tercatat setelah fitur audit diaktifkan. Data sebelum itu tidak dapat dipulihkan.
        </p>
      </section>

      {canEdit && showVisitModal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingVisit) setShowVisitModal(false);
          }}
        >
          <section
            ref={visitModalRef}
            className="edit-stock-card visit-entry-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="visit-entry-title"
          >
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">DATA PELAYANAN</span>
                <h2 id="visit-entry-title">
                  {editingRecord ? 'Edit Kunjungan Harian' : 'Input Kunjungan Harian'}
                </h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowVisitModal(false)}
                disabled={savingVisit}
                aria-label="Tutup form kunjungan"
              >
                <X size={17} />
              </button>
            </div>
            {error && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form className="visit-entry-form" onSubmit={submitVisit}>
              <label className="form-label" htmlFor="visit-unit">Poli / Unit</label>
              <select
                id="visit-unit"
                className="form-input visit-modal-input"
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

              <label className="form-label" htmlFor="visit-date">Tanggal</label>
              <input
                id="visit-date"
                type="date"
                className="form-input visit-modal-input"
                value={visitForm.tanggal}
                onChange={(event) => setVisitForm((current) => ({ ...current, tanggal: event.target.value }))}
                required
                disabled={savingVisit}
              />

              <label className="form-label" htmlFor="visit-patients">Jumlah pasien</label>
              <input
                id="visit-patients"
                type="number"
                min="0"
                step="1"
                className="form-input visit-modal-input"
                value={visitForm.jumlah_pasien}
                onChange={(event) => setVisitForm((current) => ({ ...current, jumlah_pasien: event.target.value }))}
                required
                disabled={savingVisit}
              />

              {selectedUnit?.jenis_unit === 'igd' && (
                <>
                  <label className="form-label" htmlFor="visit-wait">Rata-rata Tunggu IGD (menit)</label>
                  <input
                    id="visit-wait"
                    type="number"
                    min="0"
                    max="1440"
                    step="0.1"
                    className="form-input visit-modal-input"
                    value={visitForm.rata_rata_tunggu_menit}
                    onChange={(event) => setVisitForm((current) => ({
                      ...current,
                      rata_rata_tunggu_menit: event.target.value,
                    }))}
                    disabled={savingVisit}
                  />
                </>
              )}

              <label className="form-label" htmlFor="visit-staff">Jumlah Staf Jaga</label>
              <input
                id="visit-staff"
                type="number"
                min="0"
                step="1"
                className="form-input visit-modal-input"
                value={visitForm.jumlah_staf_jaga}
                onChange={(event) => setVisitForm((current) => ({ ...current, jumlah_staf_jaga: event.target.value }))}
                required
                disabled={savingVisit}
              />

              <div className="visit-ratio-preview" role="status" aria-live="polite">
                <div className="visit-ratio-preview-heading">
                  <span>Preview Rasio Beban Kerja</span>
                  <strong>
                    {previewRatio === null ? '—' : `${previewRatio.toFixed(1)} pasien/staf`}
                  </strong>
                </div>
                <span className={`status-chip ${previewStatus.className}`}>
                  {previewRatio === null
                    ? 'Isi pasien & staf untuk melihat status'
                    : previewStatus.label}
                </span>
                <p>
                  {previewRatio === null
                    ? 'Rasio dihitung dari jumlah pasien dibagi jumlah staf jaga.'
                    : 'Aman di bawah 15, waspada mulai 15, dan kritis mulai 20 pasien per staf.'}
                </p>
              </div>

              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowVisitModal(false)}
                  disabled={savingVisit}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={savingVisit}>
                  {savingVisit ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
