import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  BedDouble,
  Bell,
  ClipboardCheck,
  ChevronUp,
  Eye,
  LayoutGrid,
  ListFilter,
  LogOut,
  NotebookPen,
  Pencil,
  Pill,
  SquarePlus,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import { useNotifications } from '../context/NotificationContext';
import {
  getStoredPetugasNama,
  getStoredPetugasShift,
  needsPetugasSelection,
} from '../utils/auth';
import { getRoleDisplayLabel } from '../utils/dischargeLabels';
import apiClient from '../api/client';
import { Button } from './Button';
import { ConnectionStatusBadge, ConnectionStatusBanner } from './ConnectionStatusBadge';
import { TextSizeToggle } from './TextSizeToggle';
import ShiftHandoverModal from './ShiftHandoverModal';

type AppShellProps = {
  canEdit: boolean;
  unitFilterContent?: React.ReactNode;
  showGlobalFilter?: boolean;
  children: React.ReactNode;
};

export default function AppShell({
  canEdit,
  unitFilterContent = null,
  showGlobalFilter = true,
  children,
}: AppShellProps) {
  const { user, petugasAktif, logout } = useAuth();
  const { unreadCount, openModal } = useNotifications();
  const { period, setPeriod, filterOpen, setFilterOpen } = useDashboard();
  const navigate = useNavigate();
  const showPetugasSwitch = needsPetugasSelection(user?.role);
  const filterMenuRef = useRef(null);
  const mobileFilterButtonRef = useRef(null);
  const desktopFilterButtonRef = useRef(null);
  const desktopAccountRef = useRef(null);
  const mobileAccountRef = useRef(null);
  const [filterMenuPosition, setFilterMenuPosition] = useState({});
  const [desktopAccountOpen, setDesktopAccountOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [handoverCounts, setHandoverCounts] = useState({ activeCount: 0, activeUrgentCount: 0 });

  useEffect(() => {
    let active = true;
    if (!user) return undefined;
    const loadHandoverCounts = () => {
      if (document.visibilityState !== 'visible') return;
      apiClient
        .get<{ active_count?: number; active_urgent_count?: number }>('/handover-notes')
        .then(({ data }) => {
          if (!active) return;
          setHandoverCounts({
            activeCount: Number(data?.active_count || 0),
            activeUrgentCount: Number(data?.active_urgent_count || 0),
          });
        })
        .catch(() => {});
    };
    loadHandoverCounts();
    const intervalId = window.setInterval(loadHandoverCounts, 60_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [user]);

  const petugasNama = showPetugasSwitch ? (getStoredPetugasNama() || user?.nama || 'Petugas') : (user?.nama || 'Pengguna');
  const petugasShift = showPetugasSwitch ? getStoredPetugasShift() : '';
  const activeSummary = showPetugasSwitch && petugasAktif
    ? `${petugasNama} · Shift ${petugasShift} (${user?.role})`
    : `${user?.nama || 'Pengguna'} (${user?.role || ''})`;

  useEffect(() => {
    if (!filterOpen || !showGlobalFilter) return undefined;

    const updateFilterMenuPosition = () => {
      const filterButton = [
        desktopFilterButtonRef.current,
        mobileFilterButtonRef.current,
      ].find((button) => button?.getClientRects().length);
      if (!filterButton) return;

      const buttonRect = filterButton.getBoundingClientRect();
      const right = Math.max(12, window.innerWidth - buttonRect.right);
      const width = Math.max(220, Math.min(320, window.innerWidth - right - 12));
      setFilterMenuPosition({
        top: `${Math.round(buttonRect.bottom + 8)}px`,
        right: `${Math.round(right)}px`,
        width: `${Math.round(width)}px`,
      });
    };
    const handlePointerDown = (event) => {
      if (!(event.target instanceof Element)) return;
      if (
        !filterMenuRef.current?.contains(event.target)
        && !event.target.closest('.pwa-filter-toggle')
      ) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setFilterOpen(false);
    };

    updateFilterMenuPosition();
    window.addEventListener('resize', updateFilterMenuPosition);
    window.addEventListener('scroll', updateFilterMenuPosition, true);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updateFilterMenuPosition);
      window.removeEventListener('scroll', updateFilterMenuPosition, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [filterOpen, setFilterOpen, showGlobalFilter]);

  useEffect(() => {
    if (!showGlobalFilter && filterOpen) setFilterOpen(false);
  }, [filterOpen, setFilterOpen, showGlobalFilter]);

  useEffect(() => {
    if (!desktopAccountOpen && !mobileAccountOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!(event.target instanceof Node)) return;
      if (desktopAccountOpen && !desktopAccountRef.current?.contains(event.target)) {
        setDesktopAccountOpen(false);
      }
      if (mobileAccountOpen && !mobileAccountRef.current?.contains(event.target)) {
        setMobileAccountOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setDesktopAccountOpen(false);
        setMobileAccountOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [desktopAccountOpen, mobileAccountOpen]);

  const handleLogout = () => {
    setDesktopAccountOpen(false);
    setMobileAccountOpen(false);
    logout('');
    navigate('/login', { replace: true });
  };

  const handleSwitchPetugas = () => {
    setDesktopAccountOpen(false);
    setMobileAccountOpen(false);
    navigate('/pilih-petugas');
  };

  const canViewBeranda = ['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it'].includes(user?.role);
  const canViewPelayanan = user?.role === 'manajemen'
    || user?.role === 'pelayanan_igd'
    || user?.role === 'dokter'
    || user?.role === 'admin_it';
  const canViewFarmasi = user?.role === 'manajemen'
    || user?.role === 'farmasi'
    || user?.role === 'pelayanan_igd'
    || user?.role === 'dokter'
    || user?.role === 'kasir'
    || user?.role === 'admin_it';
  const canViewDischarge = ['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'dokter', 'admin_it'].includes(user?.role);

  return (
    <div className="pwa-shell">
      <aside className="desktop-sidebar" aria-label="Navigasi dashboard">
        <div className="desktop-sidebar-brand">
          <div className="desktop-brand-mark" aria-hidden="true">RS</div>
          <div className="desktop-brand-copy">
            <strong>Dashboard Analitik</strong>
          </div>
        </div>

        <nav className="desktop-nav" aria-label="Menu utama">
          {canViewBeranda && (
            <NavLink to="/beranda" className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
              <LayoutGrid size={18} />
              <span>Beranda</span>
            </NavLink>
          )}
          {canViewPelayanan && (
            <NavLink to="/pelayanan" className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
              <Activity size={18} />
              <span>Pelayanan &amp; IGD</span>
            </NavLink>
          )}
          {canViewPelayanan && (
            <NavLink to="/tempat-tidur" className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
              <BedDouble size={18} />
              <span>Tempat Tidur</span>
            </NavLink>
          )}
          {canViewFarmasi && (
            <NavLink to="/farmasi" className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
              <Pill size={18} />
              <span>Farmasi</span>
            </NavLink>
          )}
          {canViewDischarge && (
            <NavLink to="/discharge-tracker" className={({ isActive }) => `desktop-nav-link${isActive ? ' is-active' : ''}`}>
              <ClipboardCheck size={18} />
              <span>Pelacakan Pasien Pulang</span>
            </NavLink>
          )}
        </nav>

        <div className="desktop-sidebar-footer">
          <div className="sidebar-account-wrap" ref={desktopAccountRef}>
            {desktopAccountOpen && (
              <div
                className="account-dropdown account-dropdown--up"
                role="menu"
                aria-label="Menu akun dan shift"
              >
                <div className="account-dropdown-header">
                  <span className="account-dropdown-kicker">Info Aktif</span>
                  <strong>{activeSummary}</strong>
                </div>
                <div className="account-dropdown-divider" />
                {showPetugasSwitch && (
                  <Button
                    type="button"
                    role="menuitem"
                    className="account-dropdown-item"
                    variant="secondary"
                    size="sm"
                    onClick={handleSwitchPetugas}
                  >
                    <ArrowLeftRight size={15} />
                    <span>Ganti Petugas Shift</span>
                  </Button>
                )}
                <Button
                  type="button"
                  role="menuitem"
                  className="account-dropdown-item account-dropdown-item--danger"
                  variant="danger"
                  size="sm"
                  onClick={handleLogout}
                >
                  <LogOut size={15} />
                  <span>Keluar / Logout</span>
                </Button>
              </div>
            )}

            <Button
              type="button"
              className={`sidebar-user sidebar-user-trigger${desktopAccountOpen ? ' is-open' : ''}`}
              variant="secondary"
              onClick={() => setDesktopAccountOpen((open) => !open)}
              aria-expanded={desktopAccountOpen}
              aria-haspopup="menu"
            >
              <div className="sidebar-avatar" aria-hidden="true">
                {(petugasNama || 'RS').slice(0, 1).toUpperCase()}
              </div>
              <div className="sidebar-user-copy">
                <strong>{showPetugasSwitch && petugasAktif ? petugasNama : user?.nama}</strong>
                <span>
                  {showPetugasSwitch && petugasAktif
                    ? `Shift ${petugasShift} · ${user?.role}`
                    : user?.role}
                </span>
              </div>
              <ChevronUp
                size={16}
                className={`sidebar-user-chevron${desktopAccountOpen ? ' is-open' : ''}`}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>
      </aside>

      <div className="pwa-frame">
        <header className="pwa-header">
          <div className="pwa-brand">
            <div className="pwa-logo-box" aria-hidden="true">
              <SquarePlus size={18} strokeWidth={2.2} />
            </div>
            <div>
              <span className="pwa-brand-kicker">RS</span>
              <h1 className="pwa-brand-title">Dashboard Analitik</h1>
            </div>
          </div>

          <div className="pwa-header-actions">
            {showGlobalFilter && (
              <Button
                type="button"
                ref={mobileFilterButtonRef}
                className="pwa-icon-btn pwa-filter-toggle"
                variant="secondary"
                size="icon"
                onClick={() => {
                  setMobileAccountOpen(false);
                  setFilterOpen((open) => !open);
                }}
                aria-label={filterOpen ? 'Tutup filter' : 'Buka filter'}
                aria-expanded={filterOpen}
                title="Filter"
              >
                <ListFilter size={18} strokeWidth={2} />
              </Button>
            )}

            <div className="pwa-account-wrap" ref={mobileAccountRef}>
              <Button
                type="button"
                className="pwa-icon-btn pwa-profile-btn"
                variant="secondary"
                size="icon"
                onClick={() => {
                  setFilterOpen(false);
                  setMobileAccountOpen((open) => !open);
                }}
                aria-label="Menu akun dan petugas shift"
                aria-expanded={mobileAccountOpen}
                aria-haspopup="menu"
                title="Akun & Shift"
              >
                <User size={18} strokeWidth={2} />
              </Button>

              {mobileAccountOpen && (
                <div
                  className="account-dropdown account-dropdown--down"
                  role="menu"
                  aria-label="Menu akun dan shift"
                >
                  <div className="account-dropdown-header">
                    <span className="account-dropdown-kicker">
                      {showPetugasSwitch ? 'Petugas Shift Aktif' : 'Akun Aktif'}
                    </span>
                    <strong>{activeSummary}</strong>
                  </div>
                  <div className="account-dropdown-divider" />
                  {showPetugasSwitch && (
                    <Button
                      type="button"
                      role="menuitem"
                      className="account-dropdown-item"
                      variant="secondary"
                      size="sm"
                      onClick={handleSwitchPetugas}
                    >
                      <ArrowLeftRight size={15} />
                      <span>Ganti Petugas Shift</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    role="menuitem"
                    className="account-dropdown-item account-dropdown-item--danger"
                    variant="danger"
                    size="sm"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} />
                    <span>Keluar / Logout</span>
                  </Button>
                </div>
              )}
            </div>

            <Button
              type="button"
              className="pwa-icon-btn pwa-bell-btn"
              variant="outline"
              size="icon"
              onClick={() => {
                setMobileAccountOpen(false);
                setHandoverOpen(true);
              }}
              aria-label={`Catatan operan shift (${handoverCounts.activeCount} aktif)`}
              title="Catatan Operan Shift"
            >
              <NotebookPen size={18} strokeWidth={2} />
              {handoverCounts.activeCount > 0 && (
                <span
                  className="pwa-bell-badge"
                  style={handoverCounts.activeUrgentCount > 0 ? undefined : { backgroundColor: '#4b5c2a' }}
                  aria-hidden="true"
                >
                  {handoverCounts.activeUrgentCount > 0
                    ? handoverCounts.activeUrgentCount
                    : handoverCounts.activeCount > 99 ? '99+' : handoverCounts.activeCount}
                </span>
              )}
            </Button>

            <Button
              type="button"
              className="pwa-icon-btn pwa-bell-btn"
              variant="outline"
              size="icon"
              onClick={() => {
                setMobileAccountOpen(false);
                openModal();
              }}
              aria-label={`Notifikasi kritis (${unreadCount} belum dibaca)`}
              title="Notifikasi Kritis"
            >
              <Bell size={18} strokeWidth={2} />
              {unreadCount > 0 && (
                <span className="pwa-bell-badge" aria-hidden="true">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Button>
          </div>
        </header>

        <header className="desktop-topbar">
          <div className="desktop-page-heading">
            <span className="desktop-breadcrumb">RS</span>
            <h1>Dashboard Analitik</h1>
          </div>
          <div className="desktop-topbar-actions">
            <ConnectionStatusBadge />
            <TextSizeToggle />
            {showGlobalFilter && (
              <Button
                type="button"
                ref={desktopFilterButtonRef}
                className="desktop-filter-btn pwa-filter-toggle"
                variant="secondary"
                size="icon"
                onClick={() => setFilterOpen((open) => !open)}
                aria-label={filterOpen ? 'Tutup filter' : 'Buka filter'}
                aria-expanded={filterOpen}
                title="Filter"
              >
                <ListFilter size={19} />
              </Button>
            )}
            <Button
              type="button"
              className="desktop-notification-btn"
              variant="outline"
              size="icon"
              onClick={() => setHandoverOpen(true)}
              aria-label={`Catatan operan shift (${handoverCounts.activeCount} aktif)`}
              title="Catatan Operan Shift"
            >
              <NotebookPen size={19} />
              {handoverCounts.activeCount > 0 && (
                <span
                  className="desktop-notification-badge"
                  style={handoverCounts.activeUrgentCount > 0 ? undefined : { backgroundColor: '#4b5c2a' }}
                >
                  {handoverCounts.activeUrgentCount > 0
                    ? handoverCounts.activeUrgentCount
                    : handoverCounts.activeCount > 99 ? '99+' : handoverCounts.activeCount}
                </span>
              )}
            </Button>
            <Button
              type="button"
              className="desktop-notification-btn"
              variant="outline"
              size="icon"
              onClick={openModal}
              aria-label={`Notifikasi kritis (${unreadCount} belum dibaca)`}
              title="Notifikasi Kritis"
            >
              <Bell size={19} />
              {unreadCount > 0 && (
                <span className="desktop-notification-badge">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </Button>
          </div>
        </header>

        {showGlobalFilter && filterOpen && (
          <div
            ref={filterMenuRef}
            className="dashboard-filter-menu"
            role="group"
            aria-label="Filter dashboard"
            style={filterMenuPosition}
          >
            <div className="dashboard-filter-heading">Periode</div>
            <div className="dashboard-period-options">
              {DASHBOARD_PERIODS.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  className={period === option.value ? 'is-active' : ''}
                  variant="outline"
                  size="sm"
                  isActive={period === option.value}
                  aria-pressed={period === option.value}
                  onClick={() => {
                    setPeriod(option.value);
                    setFilterOpen(false);
                  }}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            {unitFilterContent}
          </div>
        )}

        <div className="pwa-status-strip">
          <div className="pwa-status-left">
            <span className="pwa-user-label">
              {showPetugasSwitch && petugasAktif ? (
                <>
                  <strong>{petugasNama}</strong> &middot; Shift {petugasShift}
                </>
              ) : (
                <>
                  {user?.nama} &middot; <span>{getRoleDisplayLabel(user?.role)}</span>
                </>
              )}
            </span>
          </div>
          <div className="pwa-status-right">
            <ConnectionStatusBadge />
            <TextSizeToggle compact />
            <span
              className={`mode-badge ${canEdit ? 'mode-badge--edit' : 'mode-badge--readonly'}`}
            >
              {canEdit ? <Pencil size={11} /> : <Eye size={11} />}
              {canEdit ? 'Mode Edit' : 'Hanya Lihat'}
            </span>
          </div>
        </div>

        <ConnectionStatusBanner />

        <main className="pwa-main">{children}</main>

        <nav className="pwa-bottom-nav" aria-label="Navigasi utama">
          {canViewBeranda && (
            <NavLink
              to="/beranda"
              className={({ isActive }) => `pwa-nav-item${isActive ? ' is-active' : ''}`}
            >
              <LayoutGrid size={18} strokeWidth={1.9} />
              <span>Beranda</span>
            </NavLink>
          )}

          {canViewPelayanan && (
            <NavLink
              to="/pelayanan"
              className={({ isActive }) => `pwa-nav-item${isActive ? ' is-active' : ''}`}
            >
              <Activity size={18} strokeWidth={1.9} />
              <span>Pelayanan &amp; IGD</span>
            </NavLink>
          )}

          {canViewPelayanan && (
            <NavLink
              to="/tempat-tidur"
              className={({ isActive }) => `pwa-nav-item${isActive ? ' is-active' : ''}`}
            >
              <BedDouble size={18} strokeWidth={1.9} />
              <span>Tempat Tidur</span>
            </NavLink>
          )}

          {canViewFarmasi && (
            <NavLink
              to="/farmasi"
              className={({ isActive }) => `pwa-nav-item${isActive ? ' is-active' : ''}`}
            >
              <Pill size={18} strokeWidth={1.9} />
              <span>Farmasi</span>
            </NavLink>
          )}

          {canViewDischarge && (
            <NavLink
              to="/discharge-tracker"
              className={({ isActive }) => `pwa-nav-item${isActive ? ' is-active' : ''}`}
            >
              <ClipboardCheck size={18} strokeWidth={1.9} />
              <span>Pasien Pulang</span>
            </NavLink>
          )}
        </nav>
      </div>

      <ShiftHandoverModal
        open={handoverOpen}
        onClose={() => setHandoverOpen(false)}
        onCountsChange={setHandoverCounts}
      />
    </div>
  );
}
