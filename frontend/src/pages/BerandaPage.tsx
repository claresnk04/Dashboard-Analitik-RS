import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Calendar, RefreshCw } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import NotificationPermissionBanner from '../components/NotificationPermissionBanner';
import PwaInstallBanner from '../components/PwaInstallBanner';
import PatientTrendChart from '../components/PatientTrendChart';
import UnitFilterControl, { getUnitPoliIds } from '../components/UnitFilterControl';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import {
  shouldShowNotificationPrompt,
  splitAlertMessage,
} from '../utils/notifications';

export default function BerandaPage() {
  const { user } = useAuth();
  const { openModal, refreshNotifications } = useNotifications();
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
  const selectedPeriod = DASHBOARD_PERIODS.find((option) => option.value === period)?.label;
  const canEdit = false;
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const periodControlRef = useRef(null);

  const [showNotifPrompt, setShowNotifPrompt] = useState(() => (
    shouldShowNotificationPrompt(user?.role)
  ));

  useEffect(() => {
    setShowNotifPrompt(shouldShowNotificationPrompt(user?.role));
  }, [user?.role]);

  const [ringkasan, setRingkasan] = useState({
    total_pasien: 0,
    bor_persen: 0,
    waktu_tunggu_igd: 0,
  });
  const [trend, setTrend] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBeranda = useCallback(async () => {
    if (unitsLoading && unitFilter !== 'semua') return;
    const idPoli = getUnitPoliIds(units, unitFilter);
    if (!idPoli) {
      setError(unitsError || 'Unit yang dipilih belum tersedia di database.');
      setAlerts([]);
      setTrend([]);
      setRingkasan((current) => ({ ...current, total_pasien: 0 }));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/beranda', {
        params: { periode: period, id_poli: idPoli },
      });
      if (data?.ringkasan) setRingkasan(data.ringkasan);
      setTrend(Array.isArray(data?.trend) ? data.trend : []);
      setAlerts(Array.isArray(data?.alerts) ? data.alerts : []);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat ringkasan beranda.'
      );
    } finally {
      setLoading(false);
    }
  }, [period, unitFilter, units, unitsError, unitsLoading]);

  useEffect(() => {
    loadBeranda();
    refreshNotifications();
  }, [loadBeranda, refreshNotifications]);

  useEffect(() => {
    if (!periodMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (event.target instanceof Node && !periodControlRef.current?.contains(event.target)) {
        setPeriodMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setPeriodMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [periodMenuOpen]);

  // Sinkronkan ringkasan alert dengan modal notifikasi bila ada perubahan
  const summaryAlerts = alerts.slice(0, 3);
  const executiveExportRows = [{
    periode: selectedPeriod || period,
    total_pasien: ringkasan.total_pasien,
    bor_persen: ringkasan.bor_persen,
    waktu_tunggu_igd: ringkasan.waktu_tunggu_igd,
  }];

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
      {unitsError && <p className="mb-0 mt-2 text-[11px] text-[#a63e39]">{unitsError}</p>}
    </div>
  );

  return (
    <AppShell canEdit={canEdit} unitFilterContent={unitFilterContent}>
      <PwaInstallBanner />

      <div className="mb-3 flex justify-end print:hidden">
        <ExportMenu
          title="Executive Summary Dashboard Analitik RS"
          fileNamePrefix="executive-summary-dashboard"
          rows={executiveExportRows}
          columns={[
            { key: 'periode', label: 'Periode' },
            { key: 'total_pasien', label: 'Kunjungan' },
            { key: 'bor_persen', label: 'BOR (%)' },
            { key: 'waktu_tunggu_igd', label: 'Waktu Tunggu IGD (menit)' },
          ]}
          summary={{ Periode: selectedPeriod || period, 'Tanpa data identitas': 'Ya' }}
        />
      </div>

      {showNotifPrompt && (
        <NotificationPermissionBanner onClose={() => setShowNotifPrompt(false)} />
      )}

      {error && (
        <div className="mb-3.5 mt-1.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
          <div className="inline-flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <Button
            type="button"
            className="inline-flex items-center gap-[5px] border-0 bg-transparent text-xs font-bold text-[#9f3f36] underline hover:no-underline disabled:cursor-not-allowed disabled:opacity-60"
            variant="secondary"
            size="sm"
            onClick={loadBeranda}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>Coba lagi</span>
          </Button>
        </div>
      )}

      <section className="grid grid-cols-2 gap-2 min-[1024px]:grid-cols-3 min-[1024px]:gap-3.5" aria-label="Ringkasan KPI utama">
        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Kunjungan</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : ringkasan.total_pasien.toLocaleString('id-ID')}
          </strong>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">
            BOR (%)
            {unitFilter !== 'semua' && <small className="ml-1.5 text-[10px] font-medium text-[#7a8370]">(Seluruh RS)</small>}
          </span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : `${ringkasan.bor_persen.toFixed(1)} %`}
          </strong>
        </div>

        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">
            Waktu Tunggu IGD
            {unitFilter !== 'semua' && <small className="ml-1.5 text-[10px] font-medium text-[#7a8370]">(IGD)</small>}
          </span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : `${ringkasan.waktu_tunggu_igd.toFixed(1)} mnt`}
          </strong>
        </div>

      </section>

      <div className="flex min-w-0 flex-col gap-4 min-[1024px]:gap-5">
        <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]" aria-labelledby="grafik-pasien-heading">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 id="grafik-pasien-heading" className="m-0 text-sm font-bold text-gray-900">
              Grafik Pasien
            </h2>
            <div className="relative inline-flex" ref={periodControlRef}>
              <Button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#f7f9f4] px-2.5 py-1.5 text-xs font-semibold text-gray-900 hover:border-[#4d6b2a] hover:bg-[#eef3e6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a]"
                variant="outline"
                size="sm"
                isActive={periodMenuOpen}
                onClick={() => setPeriodMenuOpen((isOpen) => !isOpen)}
                title="Filter Periode"
                aria-label={`Filter periode; saat ini ${selectedPeriod}`}
                aria-expanded={periodMenuOpen}
                aria-haspopup="true"
              >
                <Calendar size={15} className="text-[#4d6b2a]" />
                <span>{selectedPeriod}</span>
              </Button>
              {periodMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-max items-center gap-1 rounded-xl border border-[#dfe5d6] bg-white p-1.5 shadow-[0_10px_24px_rgba(28,32,23,0.14)]" role="group" aria-label="Pilih periode grafik pasien">
                  {DASHBOARD_PERIODS.map((option) => (
                    <Button
                      key={option.value}
                      type="button"
                      className={`min-h-8 whitespace-nowrap rounded-lg border-0 px-3 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
                        period === option.value
                          ? 'bg-[#4d6b2a] text-white hover:bg-[#4d6b2a] hover:text-white'
                          : 'bg-transparent text-gray-700 hover:bg-[#f1f4eb] hover:text-[#2d3b1e]'
                      }`}
                      variant="outline"
                      size="sm"
                      isActive={period === option.value}
                      aria-pressed={period === option.value}
                      onClick={() => {
                        setPeriod(option.value);
                        setPeriodMenuOpen(false);
                      }}
                    >
                      {option.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <PatientTrendChart data={trend} />
        </section>

        <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]" aria-labelledby="alert-section-heading">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <h2 id="alert-section-heading" className="m-0 text-sm font-bold text-gray-900">Alert</h2>
            <Button type="button" variant="outline" size="sm" onClick={openModal}>
              Lihat semua
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            {loading ? (
              <div className="px-3 py-[18px] text-center text-[12.5px] text-gray-500">Memuat peringatan...</div>
            ) : summaryAlerts.length === 0 ? (
              <div className="px-3 py-[18px] text-center text-[12.5px] text-gray-500">
                Seluruh indikator operasional berada dalam batas aman.
              </div>
            ) : (
              summaryAlerts.map((item) => {
                const { title, detail } = splitAlertMessage(item.pesan);
                const isKritis = item.level === 'kritis';

                return (
                  <article
                    key={item.id_notif}
                    className={`cursor-pointer rounded-lg px-3 py-[11px] transition-transform duration-[80ms] hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
                      isKritis
                        ? 'border-[1.5px] border-[#b86c6c] bg-white'
                        : 'border border-[#cfd6c2] bg-[#f5f7ef]'
                    }`}
                    onClick={openModal}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openModal();
                      }
                    }}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <h3 className="m-0 text-[13px] font-bold text-gray-900">{title}</h3>
                      <span
                        className={`inline-flex shrink-0 items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          isKritis
                            ? 'border-[#d48383] bg-[#fbe9e9] text-[#a93232]'
                            : 'border-[#d8c673] bg-[#f9f3d1] text-[#7c6210]'
                        }`}
                      >
                        {isKritis ? 'Kritis' : 'Waspada'}
                      </span>
                    </div>
                    <p className="m-0 text-xs text-gray-500">
                      {detail || 'Perlu pemeriksaan segera.'}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
