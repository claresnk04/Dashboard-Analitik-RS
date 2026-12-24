import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BedDouble,
  Bell,
  Eye,
  LayoutGrid,
  ListFilter,
  LogOut,
  Pencil,
  Pill,
  SquarePlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DASHBOARD_PERIODS, useDashboard } from '../context/DashboardContext';
import { useNotifications } from '../context/NotificationContext';
import { needsPetugasSelection } from '../utils/auth';

export default function AppShell({ canEdit, unitFilterContent, children }) {
  const { user, petugasAktif, logout } = useAuth();
  const { unreadCount, openModal } = useNotifications();
  const { period, setPeriod, filterOpen, setFilterOpen } = useDashboard();
  const navigate = useNavigate();
  const showPetugasBadge = needsPetugasSelection(user?.role);
  const filterMenuRef = useRef(null);
  const mobileFilterButtonRef = useRef(null);
  const desktopFilterButtonRef = useRef(null);
  const [filterMenuPosition, setFilterMenuPosition] = useState({});

  useEffect(() => {
    if (!filterOpen) return undefined;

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
  }, [filterOpen, setFilterOpen]);

  const handleLogout = () => {
    logout('');
    navigate('/login', { replace: true });
  };

  const canViewBeranda = user?.role === 'manajemen' || user?.role === 'admin_it';
  const canViewPelayanan = user?.role === 'manajemen' || user?.role === 'pelayanan_igd' || user?.role === 'admin_it';
  const canViewFarmasi = user?.role === 'manajemen' || user?.role === 'farmasi' || user?.role === 'admin_it';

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
        </nav>

        <div className="desktop-sidebar-footer">
          {showPetugasBadge && (
            <div className="sidebar-petugas-badge">
              <div className="sidebar-petugas-text">
                <span>Petugas Aktif</span>
                <strong>{petugasAktif || 'Belum dipilih'}</strong>
              </div>
              <button
                type="button"
                className="petugas-change-btn"
                onClick={() => navigate('/pilih-petugas')}
              >
                Ganti
              </button>
            </div>
          )}
          <div className="sidebar-user">
            <div className="sidebar-avatar" aria-hidden="true">
              {(user?.nama || 'RS').slice(0, 1).toUpperCase()}
            </div>
            <div className="sidebar-user-copy">
              <strong>{user?.nama}</strong>
              <span>{user?.role}</span>
            </div>
            <button
              type="button"
              className="sidebar-logout-btn"
              onClick={handleLogout}
              aria-label="Keluar"
              title="Keluar"
            >
              <LogOut size={16} />
            </button>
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
            <button
              type="button"
              ref={mobileFilterButtonRef}
              className="pwa-icon-btn pwa-filter-toggle"
              onClick={() => setFilterOpen((open) => !open)}
              aria-label={filterOpen ? 'Tutup filter' : 'Buka filter'}
              aria-expanded={filterOpen}
              title="Filter"
            >
              <ListFilter size={18} strokeWidth={2} />
            </button>

            <button
              type="button"
              className="pwa-icon-btn pwa-bell-btn"
              onClick={openModal}
              aria-label={`Notifikasi kritis (${unreadCount} belum dibaca)`}
              title="Notifikasi Kritis"
            >
              <Bell size={18} strokeWidth={2} />
              {unreadCount > 0 && (
                <span className="pwa-bell-badge" aria-hidden="true">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <header className="desktop-topbar">
          <div className="desktop-page-heading">
            <h1>Dashboard Analitik</h1>
          </div>
          <div className="desktop-topbar-actions">
            <button
              type="button"
              ref={desktopFilterButtonRef}
              className="desktop-filter-btn pwa-filter-toggle"
              onClick={() => setFilterOpen((open) => !open)}
              aria-label={filterOpen ? 'Tutup filter' : 'Buka filter'}
              aria-expanded={filterOpen}
              title="Filter"
            >
              <ListFilter size={19} />
            </button>
            <button
              type="button"
              className="desktop-notification-btn"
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
            </button>
          </div>
        </header>

        {filterOpen && (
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
                <button
                  key={option.value}
                  type="button"
                  className={period === option.value ? 'is-active' : ''}
                  aria-pressed={period === option.value}
                  onClick={() => {
                    setPeriod(option.value);
                    setFilterOpen(false);
                  }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {unitFilterContent}
          </div>
        )}

        <div className="pwa-status-strip">
          <div className="pwa-status-left">
            {showPetugasBadge ? (
              <span className="petugas-inline-badge">
                Petugas: <strong>{petugasAktif || 'Belum dipilih'}</strong>
                <button
                  type="button"
                  className="petugas-inline-change"
                  onClick={() => navigate('/pilih-petugas')}
                >
                  [Ganti]
                </button>
              </span>
            ) : (
              <span className="pwa-user-label">
                {user?.nama} &middot; <code>{user?.role}</code>
              </span>
            )}
          </div>
          <div className="pwa-status-right">
            <span
              className={`mode-badge ${canEdit ? 'mode-badge--edit' : 'mode-badge--readonly'}`}
            >
              {canEdit ? <Pencil size={11} /> : <Eye size={11} />}
              {canEdit ? 'Mode Edit' : 'Read-Only'}
            </span>
            <button
              type="button"
              className="pwa-logout-link"
              onClick={handleLogout}
              title="Keluar"
            >
              <LogOut size={13} />
              <span>Keluar</span>
            </button>
          </div>
        </div>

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
        </nav>
      </div>
    </div>
  );
}
