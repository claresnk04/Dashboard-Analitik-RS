import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from 'chart.js';
import type { ChartData, ChartOptions } from 'chart.js';
import { Bar, Doughnut, Line } from 'react-chartjs-2';
import {
  Activity,
  AlertCircle,
  BedDouble,
  Clock3,
  PackageOpen,
  RefreshCw,
  Users,
} from 'lucide-react';
import { isAxiosError } from 'axios';
import { Link } from 'react-router-dom';
import AppShell from '../components/AppShell';
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import NotificationPermissionBanner from '../components/NotificationPermissionBanner';
import PwaInstallBanner from '../components/PwaInstallBanner';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useDashboard } from '../context/DashboardContext';
import useAutoRefresh from '../hooks/useAutoRefresh';
import type { DashboardSummary } from '../types';
import { shouldShowNotificationPrompt } from '../utils/notifications';

ChartJS.register(
  ArcElement,
  BarElement,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  Legend
);

type SummaryPeriod = DashboardSummary['period'];

const PERIOD_OPTIONS: Array<{ value: SummaryPeriod; label: string }> = [
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
];

const DISCHARGE_STATUS_LABELS = [
  { key: 'PENDING', label: 'Menunggu', color: '#94a3b8' },
  { key: 'BLOCKED', label: 'Terhambat', color: '#e11d48' },
  { key: 'READY', label: 'Siap Pulang', color: '#059669' },
  { key: 'DISCHARGED', label: 'Sudah Pulang', color: '#2563eb' },
] as const;

const lineOptions: ChartOptions<'line'> = {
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
      grid: { display: false },
      ticks: { color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
    },
    y: {
      beginAtZero: true,
      ticks: { precision: 0, color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
      grid: { color: '#e2e8f0' },
    },
  },
};

const bedOptions: ChartOptions<'bar'> = {
  responsive: true,
  maintainAspectRatio: false,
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
    x: { ticks: { color: '#475569', font: { size: 12, weight: 600 }, padding: 6 } },
    y: {
      beginAtZero: true,
      ticks: { precision: 0, color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
      grid: { color: '#e2e8f0' },
    },
  },
};

const dischargeOptions: ChartOptions<'doughnut'> = {
  responsive: true,
  maintainAspectRatio: false,
  cutout: '62%',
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
};

const stockOptions: ChartOptions<'bar'> = {
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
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
      beginAtZero: true,
      ticks: { color: '#475569', font: { size: 12, weight: 600 }, padding: 6 },
      grid: { color: '#e2e8f0' },
    },
    y: { ticks: { color: '#475569', font: { size: 12, weight: 600 }, padding: 6 } },
  },
};

function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function ChartPanel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4">
        <h2 className="m-0 text-base font-semibold text-slate-900">{title}</h2>
        {description && <p className="mb-0 mt-1 text-xs text-slate-500">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-64 items-center justify-center rounded-lg bg-slate-50 px-4 text-center text-sm text-slate-500">
      {message}
    </div>
  );
}

export default function BerandaPage() {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const { units, unitsLoading, unitsError } = useDashboard();
  const [period, setPeriod] = useState<SummaryPeriod>('daily');
  const [selectedPoli, setSelectedPoli] = useState('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const [showNotifPrompt, setShowNotifPrompt] = useState(() => (
    shouldShowNotificationPrompt(user?.role)
  ));

  useEffect(() => {
    setShowNotifPrompt(shouldShowNotificationPrompt(user?.role));
  }, [user?.role]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  const loadSummary = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get<DashboardSummary>('/dashboard/summary', {
        params: {
          period,
          ...(selectedPoli ? { id_poli: selectedPoli } : {}),
        },
      });
      if (request === requestId.current) setSummary(data);
    } catch (err) {
      if (request !== requestId.current) return;
      if (isAxiosError(err) && err.response?.status === 401) return;
      setError(
        isAxiosError(err) && !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : (isAxiosError(err) ? err.response?.data?.message : '') || 'Gagal memuat ringkasan dashboard.'
      );
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [period, selectedPoli]);

  useEffect(() => {
    loadSummary();
    return () => {
      requestId.current += 1;
    };
  }, [loadSummary]);

  useAutoRefresh(async () => {
    await loadSummary();
    await refreshNotifications();
  }, 30_000, Boolean(user));

  const periodLabel = PERIOD_OPTIONS.find((option) => option.value === period)?.label || period;
  const exportColumns = useMemo(() => [
    { key: 'unit', label: 'Unit' },
    { key: 'kunjungan', label: 'Kunjungan' },
    { key: 'bor', label: 'BOR (%)', format: (value: unknown) => `${formatNumber(Number(value), 1)}%` },
    { key: 'waktu_tunggu', label: 'Waktu Tunggu (menit)', format: (value: unknown) => formatNumber(Number(value), 1) },
    { key: 'status', label: 'Status' },
  ], []);
  const exportSummary = {
    Periode: periodLabel,
    'Total kunjungan': summary?.kpis.total_kunjungan ?? 0,
    'BOR rumah sakit': `${formatNumber(summary?.kpis.bor_rs ?? 0, 1)}%`,
    'Tanpa data identitas pasien': 'Ya',
  };

  const visitData: ChartData<'line'> | null = summary?.visit_trend.length
    ? {
      labels: summary.visit_trend.map((item) => item.label),
      datasets: [{
        label: 'Kunjungan',
        data: summary.visit_trend.map((item) => item.total_kunjungan),
        borderColor: '#059669',
        backgroundColor: 'rgba(5, 150, 105, 0.13)',
        fill: true,
        tension: 0.3,
        pointRadius: 3,
      }],
    }
    : null;

  const bedData: ChartData<'bar'> = {
    labels: summary?.bed_usage.map((item) => item.unit) ?? [],
    datasets: [
      {
        label: 'Kapasitas',
        data: summary?.bed_usage.map((item) => item.kapasitas) ?? [],
        backgroundColor: '#64748b',
        borderRadius: 5,
      },
      {
        label: 'Terisi',
        data: summary?.bed_usage.map((item) => item.terisi) ?? [],
        backgroundColor: '#059669',
        borderRadius: 5,
      },
      {
        label: 'Tersedia',
        data: summary?.bed_usage.map((item) => item.tersedia) ?? [],
        backgroundColor: '#cbd5e1',
        borderRadius: 5,
      },
    ],
  };

  const dischargeData: ChartData<'doughnut'> = {
    labels: DISCHARGE_STATUS_LABELS.map((item) => item.label),
    datasets: [{
      data: DISCHARGE_STATUS_LABELS.map((item) => summary?.discharge_summary[item.key] ?? 0),
      backgroundColor: DISCHARGE_STATUS_LABELS.map((item) => item.color),
      borderWidth: 0,
    }],
  };

  const stockData: ChartData<'bar'> = {
    labels: summary?.pharmacy_summary.lowest_items.map((item) => item.nama_item) ?? [],
    datasets: [
      {
        label: 'Stok saat ini',
        data: summary?.pharmacy_summary.lowest_items.map((item) => item.jumlah) ?? [],
        backgroundColor: '#e11d48',
        borderRadius: 4,
      },
      {
        label: 'Batas minimum',
        data: summary?.pharmacy_summary.lowest_items.map((item) => item.stock_threshold) ?? [],
        backgroundColor: '#cbd5e1',
        borderRadius: 4,
      },
    ],
  };

  const kpis = [
    { label: 'Total Kunjungan', value: summary?.kpis.total_kunjungan, suffix: '', icon: Users, tone: 'text-emerald-700 bg-emerald-50' },
    { label: 'BOR Rumah Sakit', tooltip: 'Bed Occupancy Rate: persentase tempat tidur rumah sakit yang sedang terisi.', value: summary?.kpis.bor_rs, suffix: '%', digits: 1, icon: BedDouble, tone: 'text-blue-700 bg-blue-50' },
    { label: 'Tempat Tidur Tersedia', value: summary?.kpis.tt_tersedia, suffix: '', icon: BedDouble, tone: 'text-cyan-700 bg-cyan-50' },
    { label: 'Waktu Tunggu IGD', value: summary?.kpis.waktu_tunggu_igd, suffix: ' mnt', digits: 1, icon: Clock3, tone: 'text-amber-700 bg-amber-50' },
    { label: 'Pasien Siap Pulang', tooltip: 'Pasien dengan status Farmasi dan Admin/BPJS sudah Siap (READY).', value: summary?.kpis.pasien_siap_pulang, suffix: '', icon: Activity, tone: 'text-violet-700 bg-violet-50' },
    { label: 'Stok Kritis', tooltip: 'Jumlah item obat/alkes yang stoknya sudah mencapai atau di bawah batas minimum.', value: summary?.kpis.stok_kritis, suffix: ' item', icon: PackageOpen, tone: 'text-rose-700 bg-rose-50', highlightDanger: (summary?.kpis.stok_kritis ?? 0) > 0 },
  ];

  return (
    <AppShell canEdit={false} showGlobalFilter={false}>
      <PwaInstallBanner />
      {showNotifPrompt && (
        <NotificationPermissionBanner onClose={() => setShowNotifPrompt(false)} />
      )}

      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-700">Executive Summary</p>
          <h1 className="m-0 text-2xl font-bold text-slate-900">Ringkasan Operasional Rumah Sakit</h1>
          <p className="mb-0 mt-1 text-sm text-slate-500">Gambaran agregat operasional tanpa identitas pasien.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="summary-unit" className="sr-only">Pilih unit atau poli</label>
          <select
            id="summary-unit"
            className="h-9 min-w-44 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            value={selectedPoli}
            onChange={(event) => setSelectedPoli(event.target.value)}
            disabled={unitsLoading}
          >
            <option value="">Semua unit / poli</option>
            {units.map((unit) => (
              <option key={unit.id_poli} value={unit.id_poli}>{unit.nama_poli}</option>
            ))}
          </select>
          {PERIOD_OPTIONS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="sm"
              variant="outline"
              isActive={period === option.value}
              aria-pressed={period === option.value}
              onClick={() => setPeriod(option.value)}
            >
              {option.label}
            </Button>
          ))}
          <ExportMenu
            title="Executive Summary Dashboard Analitik RS"
            fileNamePrefix="executive-summary-dashboard"
            rows={summary?.unit_summary ?? []}
            columns={exportColumns}
            summary={exportSummary}
            disabled={loading || !summary}
          />
        </div>
      </div>

      {unitsError && (
        <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
          Daftar unit tidak tersedia: {unitsError}
        </p>
      )}

      {error && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800" role="alert">
          <span className="inline-flex items-center gap-2"><AlertCircle size={16} />{error}</span>
          <Button type="button" variant="outline" size="sm" onClick={loadSummary} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Coba lagi
          </Button>
        </div>
      )}

      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3 2xl:grid-cols-6" aria-label="KPI utama">
        {kpis.map(({ label, tooltip, value, suffix, digits = 0, icon: Icon, tone, highlightDanger }) => (
          <article
            key={label}
            title={tooltip}
            className={`min-w-0 rounded-xl border bg-white p-3.5 shadow-sm sm:p-4 ${
              highlightDanger ? 'border-rose-300' : 'border-slate-200'
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-slate-600">{label}</span>
              <span className={`rounded-lg p-2 ${tone}`}><Icon size={16} /></span>
            </div>
            <strong className={`block truncate text-4xl font-bold tracking-tight ${
              highlightDanger ? 'text-rose-700' : 'text-slate-900'
            }`}>
              {loading && !summary ? '—' : `${formatNumber(value ?? 0, digits)}${suffix}`}
            </strong>
          </article>
        ))}
      </section>

      <div className="mb-5 grid min-w-0 gap-4 xl:grid-cols-2">
        <ChartPanel title="Tren Kunjungan" description={`Data agregat periode ${periodLabel.toLowerCase()}.`}>
          {loading && !summary ? <EmptyChart message="Memuat tren kunjungan..." /> : visitData
            ? <div className="h-64"><Line data={visitData} options={lineOptions} /></div>
            : <EmptyChart message="Belum ada data kunjungan untuk filter yang dipilih." />}
        </ChartPanel>

        <ChartPanel title="Penggunaan Tempat Tidur" description="Jumlah tempat tidur terisi dibandingkan yang tersedia.">
          {loading && !summary ? <EmptyChart message="Memuat data tempat tidur..." /> : summary
            ? <div className="h-64"><Bar data={bedData} options={bedOptions} /></div>
            : <EmptyChart message="Data tempat tidur belum tersedia." />}
        </ChartPanel>

        <ChartPanel title="Status Pasien Pulang" description="Status target pemulangan pada periode terpilih.">
          {loading && !summary ? <EmptyChart message="Memuat status pasien pulang..." /> : summary
            ? <div className="mx-auto h-64 max-w-lg"><Doughnut data={dischargeData} options={dischargeOptions} /></div>
            : <EmptyChart message="Data pasien pulang belum tersedia." />}
        </ChartPanel>

        <ChartPanel title="Item Farmasi dengan Stok Terendah" description="Dibandingkan dengan batas minimum masing-masing item.">
          {summary
            ? (
              <>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <span className="block text-xs text-slate-500">Jenis item</span>
                    <strong className="text-sm text-slate-900">{formatNumber(summary.pharmacy_summary.total_jenis_item)}</strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2.5">
                    <span className="block text-xs text-slate-500">Total stok</span>
                    <strong className="text-sm text-slate-900">{formatNumber(summary.pharmacy_summary.total_stok)}</strong>
                  </div>
                  <div className="rounded-lg bg-rose-50 p-2.5">
                    <span className="block text-xs text-rose-700">Kritis / waspada</span>
                    <strong className="text-sm text-rose-800">
                      {formatNumber(summary.pharmacy_summary.stok_kritis)} / {formatNumber(summary.pharmacy_summary.stok_waspada)}
                    </strong>
                  </div>
                </div>
                {summary.pharmacy_summary.lowest_items.length
                  ? <div className="h-64"><Bar data={stockData} options={stockOptions} /></div>
                  : <EmptyChart message={loading ? 'Memuat ringkasan farmasi...' : 'Belum ada item farmasi untuk ditampilkan.'} />
                }
              </>
            )
            : <EmptyChart message={loading ? 'Memuat ringkasan farmasi...' : 'Data stok farmasi belum tersedia.'} />}
        </ChartPanel>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="unit-summary-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="unit-summary-heading" className="m-0 text-base font-semibold text-slate-900">Ringkasan Unit</h2>
              <p className="mb-0 mt-1 text-xs text-slate-500">Kunjungan, BOR, dan waktu tunggu rata-rata.</p>
            </div>
            <span className="text-xs text-slate-500">{periodLabel}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="px-3 py-2 font-semibold">Unit</th>
                  <th className="px-3 py-2 text-right font-semibold">Kunjungan</th>
                  <th className="px-3 py-2 text-right font-semibold">BOR</th>
                  <th className="px-3 py-2 text-right font-semibold">Waktu tunggu</th>
                  <th className="px-3 py-2 text-right font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {(summary?.unit_summary ?? []).map((unit) => {
                  const statusTone = unit.status === 'Kritis'
                    ? 'bg-rose-50 text-rose-700'
                    : unit.status === 'Waspada'
                      ? 'bg-amber-50 text-amber-700'
                      : 'bg-emerald-50 text-emerald-700';
                  return (
                    <tr key={unit.unit} className="border-b border-slate-100 last:border-0">
                      <td className="px-3 py-2.5 font-medium text-slate-800">{unit.unit}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatNumber(unit.kunjungan)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatNumber(unit.bor, 1)}%</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-slate-600">{formatNumber(unit.waktu_tunggu, 1)} mnt</td>
                      <td className="px-3 py-2.5 text-right">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusTone}`}>{unit.status}</span>
                      </td>
                    </tr>
                  );
                })}
                {!loading && summary?.unit_summary.length === 0 && (
                  <tr><td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">Tidak ada data unit.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="priority-alerts-heading">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 id="priority-alerts-heading" className="m-0 text-base font-semibold text-slate-900">Alert Prioritas</h2>
              <p className="mb-0 mt-1 text-xs text-slate-500">Indikator yang memerlukan perhatian.</p>
            </div>
            <AlertCircle size={18} className="text-amber-600" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-2">
            {loading && !summary ? (
              <p className="my-0 py-6 text-center text-sm text-slate-500">Memuat alert...</p>
            ) : summary?.alerts.length ? summary.alerts.map((alert) => (
              <Link
                key={alert.type}
                to={alert.route}
                className="rounded-lg border border-slate-200 p-3 transition-colors hover:border-emerald-300 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              >
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h3 className="m-0 text-sm font-semibold text-slate-900">{alert.title}</h3>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                    alert.priority === 'critical' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                  }`}>
                    {alert.priority === 'critical' ? 'Kritis' : 'Waspada'}
                  </span>
                </div>
                <p className="m-0 text-xs leading-relaxed text-slate-600">{alert.detail}</p>
              </Link>
            )) : (
              <p className="my-0 rounded-lg bg-emerald-50 px-3 py-6 text-center text-sm text-emerald-800">
                Tidak ada alert prioritas untuk periode dan unit ini.
              </p>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
