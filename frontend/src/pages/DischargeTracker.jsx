import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ClipboardCheck,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import AppShell from '../components/AppShell';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import useModalAccessibility from '../hooks/useModalAccessibility';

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
];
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
const MOCK_TARGETS = [
  {
    id_target: 1,
    episode_code: 'EP-2026-001',
    nama_poli: 'Penyakit Dalam',
    status_admin_bpjs: 'READY',
    status_farmasi: 'PENDING',
    status_lab_penunjang: 'READY',
    status_transportasi: 'PENDING',
    barriers: [{ id_barrier: 1, category: 'PHARMACY_MEDS', catatan: 'Menunggu racikan obat pulang' }],
  },
  {
    id_target: 2,
    episode_code: 'EP-2026-002',
    nama_poli: 'Bedah Umum',
    status_admin_bpjs: 'BLOCKED',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'READY',
    barriers: [{ id_barrier: 2, category: 'INSURANCE_AUTH', catatan: 'Verifikasi SEP belum selesai' }],
  },
  {
    id_target: 3,
    episode_code: 'EP-2026-003',
    nama_poli: 'Anak',
    status_admin_bpjs: 'READY',
    status_farmasi: 'READY',
    status_lab_penunjang: 'READY',
    status_transportasi: 'READY',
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

function getBarrierLabel(category) {
  return BARRIER_CATEGORIES.find((item) => item.value === category)?.label || category || 'Lainnya';
}

function getInitialsStatus(value) {
  return STATUS_CLASS[value] || STATUS_CLASS.PENDING;
}

export default function DischargeTracker({ useMockFallback = true }) {
  const { user } = useAuth();
  const userRole = user?.role || 'manajemen';
  const canEdit = userRole !== 'manajemen';
  const [targetDate, setTargetDate] = useState(getJakartaDate(1));
  const [targets, setTargets] = useState([]);
  const [windows, setWindows] = useState([]);
  const [pareto, setPareto] = useState([]);
  const [summary, setSummary] = useState(null);
  const [lastUpdated, setLastUpdated] = useState('');
  const [usingMock, setUsingMock] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [barrierModal, setBarrierModal] = useState(null);
  const [barrierCategory, setBarrierCategory] = useState(
    userRole === 'farmasi' ? 'PHARMACY_MEDS' : 'CLINICAL_PENDING'
  );
  const [barrierNote, setBarrierNote] = useState('');

  const modalRef = useModalAccessibility({
    open: Boolean(barrierModal),
    onClose: () => {
      if (!saving) setBarrierModal(null);
    },
    closeDisabled: saving,
  });

  const applyMockData = useCallback(() => {
    setTargets(MOCK_TARGETS);
    setWindows(MOCK_WINDOWS);
    setPareto(MOCK_PARETO);
    setSummary({
      total_targets: MOCK_TARGETS.length,
      total_discharged: 42,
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
      const [targetResponse, kpiResponse, paretoResponse] = await Promise.all([
        apiClient.get('/discharge/targets', { params: { date: targetDate } }),
        apiClient.get('/discharge/kpi', { params: { from: targetDate, to: targetDate } }),
        apiClient.get('/discharge/barriers/pareto', { params: { from: targetDate, to: targetDate } }),
      ]);
      setTargets(Array.isArray(targetResponse.data?.data) ? targetResponse.data.data : []);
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
  }, [applyMockData, targetDate, useMockFallback]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canEditField = (field) => {
    if (!canEdit) return false;
    if (userRole === 'admin_it') return true;
    if (userRole === 'farmasi') return field === 'status_farmasi';
    return field !== 'status_farmasi';
  };

  const handleStatusChange = async (idTarget, field, value) => {
    if (!canEditField(field)) return;
    setSaving(true);
    setError('');
    try {
      if (!usingMock) {
        await apiClient.patch(`/discharge/targets/${idTarget}/checklist`, { [field]: value });
      }
      setTargets((current) => current.map((row) => (
        row.id_target === idTarget ? { ...row, [field]: value, updated_at: new Date().toISOString() } : row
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
    setBarrierCategory(userRole === 'farmasi' ? 'PHARMACY_MEDS' : 'CLINICAL_PENDING');
    setBarrierNote('');
    setBarrierModal({ targetId: row.id_target, episodeCode: row.episode_code });
  };

  const submitBarrier = async (event) => {
    event.preventDefault();
    if (!barrierModal) return;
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

  const windowChartData = useMemo(() => ({
    labels: windows.map((item) => item.discharge_window),
    datasets: [{
      label: 'Jumlah episode',
      data: windows.map((item) => Number(item.total_pasien || 0)),
      backgroundColor: ['#5b8c5a', '#4e79a7', '#c58a2b'],
      borderRadius: 6,
      maxBarThickness: 54,
    }],
  }), [windows]);

  const paretoChartData = useMemo(() => ({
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

  const availableCategories = userRole === 'farmasi'
    ? BARRIER_CATEGORIES.filter((item) => item.value === 'PHARMACY_MEDS')
    : BARRIER_CATEGORIES;

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="discharge-page">
        <div className="page-header discharge-page-header">
          <div>
            <span className="section-eyebrow">PELAYANAN OPERASIONAL</span>
            <h2 className="page-title">Discharge Readiness &amp; Barrier Tracker</h2>
            <p className="page-subtitle">
              Pantau kesiapan episode pulang menggunakan kode pseudonim tanpa data identitas pasien.
            </p>
          </div>
          <div className="discharge-header-actions">
            <label className="discharge-date-control">
              <span>Target tanggal</span>
              <input
                type="date"
                value={targetDate}
                onChange={(event) => setTargetDate(event.target.value)}
              />
            </label>
            <button type="button" className="btn-outline" onClick={loadData} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              Muat ulang
            </button>
          </div>
        </div>

        <div className="discharge-meta-row">
          <span>
            Last update: <strong>{formatDateTime(lastUpdated)}</strong> WIB
          </span>
          <span className={`discharge-mode-badge${usingMock ? ' is-mock' : ''}`}>
            {usingMock ? 'Mode Mock' : 'Data API'}
          </span>
        </div>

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

        <section className="kpi-grid discharge-kpi-grid" aria-label="Ringkasan discharge">
          <article className="kpi-card">
            <span className="kpi-label">Target Pulang</span>
            <strong className="kpi-value">{loading ? '—' : Number(summary?.total_targets || targets.length).toLocaleString('id-ID')}</strong>
            <span className="kpi-helper">Episode pada tanggal terpilih</span>
          </article>
          <article className="kpi-card">
            <span className="kpi-label">Sudah Keluar</span>
            <strong className="kpi-value">{loading ? '—' : Number(summary?.total_discharged || 0).toLocaleString('id-ID')}</strong>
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

        <section className="discharge-chart-grid" aria-label="Analitik discharge">
          <article className="pwa-section-card discharge-chart-card">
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
          <article className="pwa-section-card discharge-chart-card">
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
                <Bar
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
              {targets.length} episode · Role: {userRole}
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table discharge-table">
              <thead>
                <tr>
                  <th>Kode Episode</th>
                  <th>Unit/Poli</th>
                  {CHECKLIST_FIELDS.map((field) => <th key={field.key}>{field.label}</th>)}
                  <th>Hambatan</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={8} className="table-state">Memuat data discharge...</td></tr>
                ) : targets.length === 0 ? (
                  <tr><td colSpan={8} className="table-state">Belum ada target pulang pada tanggal ini.</td></tr>
                ) : (
                  targets.map((row) => (
                    <tr key={row.id_target}>
                      <td className="table-primary-cell discharge-episode-code">{row.episode_code}</td>
                      <td>{row.nama_poli || '—'}</td>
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
                      <td>
                        {row.barriers?.length ? (
                          <span className="discharge-barrier-summary">
                            {row.barriers.length} · {getBarrierLabel(row.barriers[0].category)}
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        {canEdit && (
                          <button type="button" className="btn-outline btn-small" onClick={() => openBarrierModal(row)}>
                            <Plus size={13} />
                            Barrier
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {barrierModal && (
          <div className="modal-backdrop" role="presentation">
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
                    disabled={saving || userRole === 'farmasi'}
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
      </div>
    </AppShell>
  );
}
