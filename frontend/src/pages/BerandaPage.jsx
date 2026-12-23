import React, { useEffect, useState } from 'react';
import { AlertCircle, Pencil, RefreshCw } from 'lucide-react';
import AppShell from '../components/AppShell';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function BerandaPage() {
  const { user } = useAuth();
  const canEdit = user?.role === 'admin_it';

  const [ringkasan, setRingkasan] = useState({
    total_pasien: 0,
    bor_persen: 0,
    alert_aktif: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBeranda = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/beranda');
      if (data?.ringkasan) {
        setRingkasan(data.ringkasan);
      }
    } catch (err) {
      if (err.response?.status === 401) return; // ditangani interceptor -> redirect /login
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat ringkasan beranda.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBeranda();
  }, []);

  return (
    <AppShell canEdit={canEdit}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Beranda (Executive Summary)</h1>
          <p className="page-subtitle">
            {canEdit
              ? 'Akses Admin IT aktif: tombol edit tersedia di semua modul.'
              : 'Mode Manajemen aktif: tampilan pemantauan (read-only).'}
          </p>
        </div>

        <button type="button" className="btn-outline" onClick={loadBeranda} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {error && (
        <div className="alert-box alert-box--danger" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="stats-grid">
        <div className="panel-card">
          <div className="stat-label">Total Kunjungan Pasien</div>
          <div className="stat-value">{loading ? '—' : ringkasan.total_pasien.toLocaleString('id-ID')}</div>
          <div className="stat-meta">Akumulasi tabel kunjungan_harian</div>
        </div>

        <div className="panel-card">
          <div className="stat-label">BOR Tempat Tidur (SIRS)</div>
          <div className="stat-value">{loading ? '—' : `${ringkasan.bor_persen}%`}</div>
          <div className="stat-meta">Standar ideal Kemenkes: 60% – 85%</div>
        </div>

        <div className="panel-card">
          <div className="stat-label">Notifikasi Kritis Aktif</div>
          <div className="stat-value">{loading ? '—' : ringkasan.alert_aktif}</div>
          <div className="stat-meta">Belum dibaca pada notifikasi_kritis</div>
        </div>
      </div>

      <section className="panel-card">
        <div className="page-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 className="login-card-title" style={{ marginBottom: 4 }}>
              Kontrol Modul Operasional
            </h2>
            <p className="page-subtitle">
              {canEdit
                ? 'Sebagai admin_it, Anda dapat mengubah data operasional di modul Pelayanan, Tempat Tidur, dan Farmasi.'
                : 'Akun manajemen hanya memiliki hak akses baca (read-only) untuk memantau indikator KPI rumah sakit.'}
            </p>
          </div>
          {canEdit && (
            <button type="button" className="btn-small">
              <Pencil size={13} />
              <span>Edit Data Modul</span>
            </button>
          )}
        </div>
      </section>
    </AppShell>
  );
}
