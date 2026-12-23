import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { Eye, LogOut, Pencil, SquarePlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AppShell({ canEdit, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout('');
    navigate('/login', { replace: true });
  };

  const canViewBeranda = user?.role === 'manajemen' || user?.role === 'admin_it';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand-inline">
            <div className="brand-mark" aria-hidden="true">
              <SquarePlus size={18} strokeWidth={2.2} />
            </div>
            <div>
              <p className="brand-name">Dashboard Analitik RS</p>
              <p className="brand-sub">Sistem Monitoring Operasional (PWA)</p>
            </div>
          </div>

          <nav className="app-nav" aria-label="Navigasi modul">
            {canViewBeranda && (
              <NavLink
                to="/beranda"
                className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
              >
                Beranda
              </NavLink>
            )}
            <NavLink
              to="/farmasi"
              className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
            >
              Farmasi
            </NavLink>
          </nav>

          <div className="user-meta">
            <span
              className={`mode-badge ${canEdit ? 'mode-badge--edit' : 'mode-badge--readonly'}`}
            >
              {canEdit ? <Pencil size={12} /> : <Eye size={12} />}
              {canEdit ? 'Mode Edit Aktif' : 'Read-Only'}
            </span>

            <div className="user-chip">
              <div className="user-chip-name">{user?.nama}</div>
              <span className="role-pill">{user?.role}</span>
            </div>

            <button type="button" className="btn-outline" onClick={handleLogout}>
              <LogOut size={14} />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">{children}</main>
    </div>
  );
}
