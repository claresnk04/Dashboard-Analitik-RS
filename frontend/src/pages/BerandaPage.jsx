import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Calendar, RefreshCw } from 'lucide-react';
import AppShell from '../components/AppShell';
import NotificationPermissionBanner from '../components/NotificationPermissionBanner';
import PwaInstallBanner from '../components/PwaInstallBanner';
import PatientTrendChart from '../components/PatientTrendChart';
import UnitFilterControl, { getUnitPoliIds } from '../components/UnitFilterControl';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import {
  getNotificationPromptStatus,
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
  const canEdit = user?.role === 'admin_it';
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const periodControlRef = useRef(null);

  const [showNotifPrompt, setShowNotifPrompt] = useState(() => {
    if (user?.role !== 'manajemen') return false;
    const status = getNotificationPromptStatus();
    if (['granted', 'denied', 'dismissed', 'unsupported'].includes(status)) return false;
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission !== 'denied';
    }
    return true;
  });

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
      {unitsError && <p className="dashboard-filter-error">{unitsError}</p>}
    </div>
  );

  return (
    <AppShell canEdit={canEdit} unitFilterContent={unitFilterContent}>
      <div className="beranda-intro">
        <p className="page-subtitle">
          Ringkasan operasional RS &middot; {unitFilter === 'semua' ? 'Keseluruhan RS' : 'Terfilter per Unit'}
        </p>
      </div>

      <PwaInstallBanner />

      {showNotifPrompt && (
        <NotificationPermissionBanner onClose={() => setShowNotifPrompt(false)} />
      )}

      {error && (
        <div className="alert-box alert-box--danger beranda-error-banner" role="alert">
          <div className="beranda-error-content">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="beranda-retry-btn"
            onClick={loadBeranda}
            disabled={loading}
          >
            <RefreshCw size={13} className={loading ? 'spin' : ''} />
            <span>Coba lagi</span>
          </button>
        </div>
      )}

      <section className="kpi-grid beranda-kpi-grid" aria-label="Ringkasan KPI utama">
        <div className="kpi-card">
          <span className="kpi-label">Kunjungan</span>
          <strong className="kpi-value">
            {loading ? '—' : ringkasan.total_pasien.toLocaleString('id-ID')}
          </strong>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            BOR (%)
            {unitFilter !== 'semua' && <small className="kpi-scope-label">(Seluruh RS)</small>}
          </span>
          <strong className="kpi-value">
            {loading ? '—' : `${ringkasan.bor_persen.toFixed(1)} %`}
          </strong>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">
            Waktu Tunggu IGD
            {unitFilter !== 'semua' && <small className="kpi-scope-label">(IGD)</small>}
          </span>
          <strong className="kpi-value">
            {loading ? '—' : `${ringkasan.waktu_tunggu_igd.toFixed(1)} mnt`}
          </strong>
        </div>

      </section>

      <div className="beranda-content-grid">
        <section className="pwa-section-card" aria-labelledby="grafik-pasien-heading">
          <div className="pwa-section-header">
            <h2 id="grafik-pasien-heading" className="pwa-section-title">
              Grafik Pasien
            </h2>
            <div className="chart-period-control" ref={periodControlRef}>
              <button
                type="button"
                className="chart-period-btn"
                onClick={() => setPeriodMenuOpen((isOpen) => !isOpen)}
                title="Filter Periode"
                aria-label={`Filter periode; saat ini ${selectedPeriod}`}
                aria-expanded={periodMenuOpen}
                aria-haspopup="true"
              >
                <Calendar size={15} className="chart-period-icon" />
                <span>{selectedPeriod}</span>
              </button>
              {periodMenuOpen && (
                <div className="chart-period-menu" role="group" aria-label="Pilih periode grafik pasien">
                  {DASHBOARD_PERIODS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={period === option.value ? 'is-active' : ''}
                      aria-pressed={period === option.value}
                      onClick={() => {
                        setPeriod(option.value);
                        setPeriodMenuOpen(false);
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <PatientTrendChart data={trend} />
        </section>

        <section className="pwa-section-card beranda-alerts" aria-labelledby="alert-section-heading">
          <div className="pwa-section-header">
            <h2 id="alert-section-heading" className="pwa-section-title">Alert</h2>
            <button type="button" className="link-btn" onClick={openModal}>
              Lihat semua
            </button>
          </div>

          <div className="alert-summary-list">
            {loading ? (
              <div className="notif-empty">Memuat peringatan...</div>
            ) : summaryAlerts.length === 0 ? (
              <div className="notif-empty">
                Seluruh indikator operasional berada dalam batas aman.
              </div>
            ) : (
              summaryAlerts.map((item) => {
                const { title, detail } = splitAlertMessage(item.pesan);
                const isKritis = item.level === 'kritis';

                return (
                  <article
                    key={item.id_notif}
                    className={`summary-alert-card ${
                      isKritis
                        ? 'summary-alert-card--kritis'
                        : 'summary-alert-card--waspada'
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
                    <div className="summary-alert-top">
                      <h3 className="summary-alert-title">{title}</h3>
                      <span
                        className={`level-pill ${
                          isKritis ? 'level-pill--kritis' : 'level-pill--waspada'
                        }`}
                      >
                        {isKritis ? 'Kritis' : 'Waspada'}
                      </span>
                    </div>
                    <p className="summary-alert-detail">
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
