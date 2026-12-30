import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, PlusSquare, User } from 'lucide-react';
import { Button } from '../components/Button';
import { useAuth } from '../context/AuthContext';
import {
  getHomeRouteForRole,
  getStoredUser,
  getStoredPetugasNama,
  getStoredPetugasShift,
} from '../utils/auth';

const SHIFT_OPTIONS = ['Pagi', 'Sore', 'Malam'];

export default function PilihPetugas() {
  const navigate = useNavigate();
  const { user, setPetugasAktif, logout } = useAuth();

  const [namaPetugas, setNamaPetugas] = useState(() => getStoredPetugasNama());
  const [shift, setShift] = useState(() => getStoredPetugasShift());
  const [error, setError] = useState('');

  const role = user?.role || getStoredUser()?.role || 'farmasi';
  const aksesLabel =
    role === 'admin_it'
      ? 'Admin IT (Semua Modul)'
      : role === 'pelayanan_igd'
        ? 'Pelayanan dan IGD + Tempat Tidur'
        : 'Farmasi & Logistik';

  const handleMulaiTugas = (e) => {
    e.preventDefault();
    const trimmed = namaPetugas.trim();
    if (!trimmed) {
      setError('Nama petugas wajib diisi.');
      return;
    }

    setPetugasAktif(trimmed, shift);
    if (role === 'farmasi') {
      navigate('/farmasi', { replace: true });
    } else if (role === 'pelayanan_igd') {
      navigate('/pelayanan', { replace: true });
    } else {
      navigate(getHomeRouteForRole(role), { replace: true });
    }
  };

  const handleLogout = () => {
    logout('');
    navigate('/login', { replace: true });
  };

  return (
    <main className="shift-page">
      <div className="shift-wrapper">
        <header className="shift-brand">
          <div className="shift-logo-box" aria-hidden="true">
            <PlusSquare size={22} strokeWidth={2} />
          </div>
          <h1 className="shift-brand-title">Dashboard Analitik RS</h1>
        </header>

        <form className="shift-card" onSubmit={handleMulaiTugas} noValidate>
          <div className="shift-card-header">
            <h2 className="shift-card-title">Pilih Petugas Shift</h2>
            <p className="shift-card-subtitle">
              Data ini akan otomatis tercatat pada setiap perubahan stok, tempat tidur, dan
              kunjungan IGD.
            </p>
          </div>

          {error && (
            <div className="alert-box alert-box--danger" role="alert" style={{ margin: 0 }}>
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="shift-field">
            <label htmlFor="nama-petugas" className="form-label">
              Nama Petugas
            </label>
            <div className="input-wrapper">
              <span className="input-icon-left" aria-hidden="true">
                <User size={16} strokeWidth={2} />
              </span>
              <input
                id="nama-petugas"
                type="text"
                value={namaPetugas}
                onChange={(e) => {
                  setNamaPetugas(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Misal: Budi Santoso"
                className="form-input shift-input"
                autoFocus
              />
            </div>
          </div>

          <div className="shift-field">
            <span className="form-label">Shift Bertugas</span>
            <div className="shift-grid" role="group" aria-label="Pilih shift bertugas">
              {SHIFT_OPTIONS.map((item) => {
                const active = shift === item;
                return (
                  <Button
                    key={item}
                    type="button"
                    aria-pressed={active}
                    variant="outline"
                    size="sm"
                    isActive={active}
                    onClick={() => setShift(item)}
                    className={`shift-option-btn${active ? ' is-active' : ''}`}
                  >
                    {item}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="shift-access-info">
            <strong>Akses Aktif:</strong> {aksesLabel}
          </div>

          <Button type="submit" className="btn-primary shift-submit-btn" variant="primary">
            <span>Mulai Tugas</span>
            <ArrowRight size={16} aria-hidden="true" />
          </Button>

          <div className="shift-logout-wrap">
            <Button type="button" className="shift-logout-link" variant="secondary" size="sm" onClick={handleLogout}>
              Logout
            </Button>
          </div>
        </form>
      </div>
    </main>
  );
}
