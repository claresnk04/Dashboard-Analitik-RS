import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, BedDouble, Download, Minus, Pencil, Plus, RefreshCw, Search, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import PaginationControls from '../components/PaginationControls';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import useModalAccessibility from '../hooks/useModalAccessibility';

const PAGE_SIZE = 20;

const BED_SCOPE_OPTIONS = [
  { value: 'semua', label: 'Semua' },
  { value: 'igd', label: 'IGD' },
  { value: 'icu', label: 'ICU' },
  { value: 'rawat_inap', label: 'Rawat Inap' },
];

function getRoomCategory(item) {
  if (item.kategori_tempat_tidur) return item.kategori_tempat_tidur;
  const roomText = `${item.kelas_ruang || ''} ${item.nama_poli || ''}`;
  if (/\bIGD\b/i.test(roomText)) return 'igd';
  if (/\bICU\b/i.test(roomText)) return 'icu';
  if (/\b(?:VVIP|VIP|Kelas\s*[1-3])\b/i.test(roomText)) return 'rawat_inap';
  return null;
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

function escapeCsvValue(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

function formatBedAuditSnapshot(snapshot) {
  if (!snapshot) return 'Belum ada data sebelumnya';
  const kapasitas = Number(snapshot.total_kapasitas) || 0;
  const terisi = Number(snapshot.terisi) || 0;
  const bor = kapasitas > 0 ? `${((terisi / kapasitas) * 100).toFixed(1)}%` : '—';
  return [
    `Ruang: ${snapshot.kelas_ruang || '—'}`,
    `Kapasitas: ${kapasitas}`,
    `Terisi: ${terisi}`,
    `BOR: ${bor}`,
  ].join(' · ');
}

function getBedAuditEditItem(audit) {
  const snapshot = audit?.data_baru;
  if (!snapshot) return null;
  return {
    ...snapshot,
    id_tt: audit.id_tt,
    id_poli: Number(snapshot.id_poli || audit.id_poli),
    total_kapasitas: Number(snapshot.total_kapasitas) || 0,
    terisi: Number(snapshot.terisi) || 0,
    nama_poli: snapshot.nama_poli || audit.nama_poli,
    jenis_unit: snapshot.jenis_unit || audit.jenis_unit,
  };
}

function getBorStatus(bor, capacity) {
  if (Number(capacity) <= 0) {
    return { key: 'neutral', label: 'Belum ada data', className: 'status-chip--neutral' };
  }
  if (bor > 85) {
    return { key: 'kritis', label: 'Kritis · > 85%', className: 'status-chip--critical' };
  }
  if (bor < 60) {
    return { key: 'waspada', label: 'Waspada · < 60%', className: 'status-chip--warning' };
  }
  return { key: 'aman', label: 'Aman · 60–85%', className: 'status-chip--ok' };
}

export default function TempatTidurPage() {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const canEdit = user?.role === 'admin_it' || user?.role === 'pelayanan_igd';
  const canEditItem = (_item) => canEdit;

  const [items, setItems] = useState([]);
  const [itemsTotal, setItemsTotal] = useState(0);
  const [itemsPage, setItemsPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyItems, setHistoryItems] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyExporting, setHistoryExporting] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [draftTerisi, setDraftTerisi] = useState('');
  const [roomSearch, setRoomSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [scopeFilter, setScopeFilter] = useState('semua');
  const bedModalRef = useModalAccessibility({
    open: Boolean(editingItem && canEditItem(editingItem)),
    onClose: () => {
      if (savingId === null) setEditingItem(null);
    },
    closeDisabled: savingId !== null,
  });

  const loadTempatTidur = async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/tempat-tidur', {
        params: {
          page,
          page_size: PAGE_SIZE,
        },
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setItemsTotal(Number.isInteger(data?.total) ? data.total : 0);
      setItemsPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat data tempat tidur.'
      );
    } finally {
      setLoading(false);
    }
  };

  const loadBedHistory = async (page = 1) => {
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const { data } = await apiClient.get('/tempat-tidur/riwayat', {
        params: {
          page,
          page_size: PAGE_SIZE,
        },
      });
      setHistoryItems(Array.isArray(data?.items) ? data.items : []);
      setHistoryTotal(Number.isInteger(data?.total) ? data.total : 0);
      setHistoryPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      setHistoryError(
        !err.response
          ? 'Gagal terhubung ke server.'
          : err.response.data?.message || 'Gagal memuat riwayat perubahan tempat tidur.'
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    loadTempatTidur();
    loadBedHistory();
  }, []);

  const saveOccupancy = async (item, terisi) => {
    if (!canEditItem(item)) {
      setError('Anda tidak memiliki izin mengubah kategori tempat tidur ini.');
      return false;
    }
    const quantity = Number(terisi);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > Number(item.total_kapasitas)) {
      setError(`Keterisian harus berada di antara 0 dan ${item.total_kapasitas}.`);
      return false;
    }

    setSavingId(item.id_tt);
    setError('');
    setNotice('');
    try {
      const { data } = await apiClient.put(`/tempat-tidur/${item.id_tt}`, { terisi: quantity });
      setEditingItem(null);
      setNotice(data.push?.warning
        ? `Data tersimpan, tetapi Web Push belum terkirim: ${data.push.warning}`
        : 'Keterisian tempat tidur berhasil diperbarui.');
      await Promise.all([loadTempatTidur(), loadBedHistory(), refreshNotifications()]);
      return true;
    } catch (err) {
      if (err.response?.status === 401) return false;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memperbarui keterisian.'
      );
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const startEdit = (item) => {
    setEditingItem(item);
    setDraftTerisi(String(item.terisi));
    setError('');
  };

  const roomItems = useMemo(
    () => items.filter((item) => getRoomCategory(item)),
    [items]
  );
  const scopedItems = useMemo(
    () => scopeFilter === 'semua'
      ? roomItems
      : roomItems.filter((item) => getRoomCategory(item) === scopeFilter),
    [roomItems, scopeFilter]
  );

  const summary = useMemo(() => {
    const kapasitas = scopedItems.reduce((sum, item) => sum + Number(item.total_kapasitas || 0), 0);
    const terisi = scopedItems.reduce((sum, item) => sum + Number(item.terisi || 0), 0);
    return {
      kapasitas,
      terisi,
      tersedia: Math.max(0, kapasitas - terisi),
      bor: kapasitas > 0 ? (terisi / kapasitas) * 100 : 0,
      kritis: scopedItems.filter((item) => Number(item.bor_persen) > 85).length,
    };
  }, [scopedItems]);
  const summaryStatus = getBorStatus(summary.bor, summary.kapasitas);
  const normalizedSearch = roomSearch.trim().toLocaleLowerCase('id-ID');
  const visibleItems = useMemo(
    () => scopedItems.filter((item) => {
      const searchableText = `${item.kelas_ruang || ''} ${item.nama_poli || ''}`
        .toLocaleLowerCase('id-ID');
      const status = getBorStatus(Number(item.bor_persen) || 0, item.total_kapasitas);
      const matchesSearch = !normalizedSearch || searchableText.includes(normalizedSearch);
      const matchesStatus = statusFilter === 'semua' || status.key === statusFilter;
      return matchesSearch && matchesStatus;
    }),
    [scopedItems, normalizedSearch, statusFilter]
  );
  const selectedScopeLabel =
    BED_SCOPE_OPTIONS.find((option) => option.value === scopeFilter)?.label || 'Semua';
  const showActionColumn = canEdit;

  const exportBedHistoryCsv = async () => {
    if (historyTotal === 0) {
      setHistoryError('Belum ada riwayat perubahan yang dapat diunduh.');
      return;
    }

    setHistoryExporting(true);
    setHistoryError('');
    try {
      const { data } = await apiClient.get('/tempat-tidur/riwayat/export');
      const exportItems = Array.isArray(data?.items) ? data.items : [];
      if (exportItems.length === 0) {
        setHistoryError('Belum ada riwayat perubahan yang dapat diunduh.');
        return;
      }

      const headers = [
        'id_audit',
        'id_tt',
        'id_poli',
        'aksi',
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
      link.download = `riwayat-tempat-tidur-${dateLabel}.csv`;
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
          : err.response.data?.message || 'Gagal mengunduh riwayat tempat tidur.'
      );
    } finally {
      setHistoryExporting(false);
    }
  };

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="page-header">
        <div>
          <h2 className="page-title">Tempat Tidur (SIRS)</h2>
          <p className="page-subtitle">
            Ringkasan kapasitas IGD, ICU, dan bangsal rawat inap berdasarkan kategori.
          </p>
        </div>
        <button type="button" className="btn-outline" onClick={() => loadTempatTidur()} disabled={loading}>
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
      <p className="feature-hint snapshot-note">
        Data tempat tidur merupakan snapshot terkini; filter periode tidak mengubah data ini.
      </p>

      <div className="beds-scope-tabs" role="tablist" aria-label="Kategori tempat tidur">
        {BED_SCOPE_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={scopeFilter === option.value}
            className={scopeFilter === option.value ? 'is-active' : ''}
            onClick={() => setScopeFilter(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      <section className="kpi-grid beds-summary-grid" aria-label="Ringkasan tempat tidur">
        <article className="kpi-card">
          <span className="kpi-label">Total Tempat Tidur</span>
          <strong className="kpi-value">
            {loading ? '—' : summary.kapasitas.toLocaleString('id-ID')}
          </strong>
          <span className="kpi-helper">Kapasitas seluruh kelas</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Tempat Tidur Terisi</span>
          <strong className="kpi-value">
            {loading ? '—' : summary.terisi.toLocaleString('id-ID')}
          </strong>
          <span className="kpi-helper">Terakhir diperbarui dari data SIRS</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Tempat Tidur Tersedia</span>
          <strong className="kpi-value">
            {loading ? '—' : summary.tersedia.toLocaleString('id-ID')}
          </strong>
          <span className="kpi-helper">Sisa kapasitas</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">BOR Gabungan</span>
          <strong className="kpi-value">
            {loading ? '—' : `${summary.bor.toFixed(1)}%`}
          </strong>
          <span className={`status-chip ${summaryStatus.className}`}>
            {summaryStatus.label}
          </span>
        </article>
      </section>

      <section className="beds-section">
        <div className="section-heading-row">
          <div>
            <span className="section-eyebrow">KETERSEDIAAN RUANG</span>
            <h2 className="pwa-section-title">
              Kapasitas {scopeFilter === 'semua' ? 'Tempat Tidur' : selectedScopeLabel}
            </h2>
          </div>
          <span className="table-count">{visibleItems.length} dari {scopedItems.length} unit</span>
        </div>

        <div className="beds-toolbar">
          <label className="beds-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={roomSearch}
              onChange={(event) => setRoomSearch(event.target.value)}
              placeholder="Cari kelas atau ruangan..."
              aria-label="Cari kelas atau ruangan"
            />
          </label>
          <div className="beds-status-filters" role="group" aria-label="Filter status BOR">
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

        {loading ? (
          <div className="beds-card-grid">
            <div className="beds-room-card beds-room-card--loading">Memuat kapasitas...</div>
          </div>
        ) : scopedItems.length === 0 ? (
          <div className="beds-empty-state">
            <BedDouble size={22} />
            <span>Belum ada data untuk kategori {selectedScopeLabel}.</span>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="beds-empty-state">
            <BedDouble size={22} />
            <span>Belum ada ruangan yang cocok dengan filter.</span>
          </div>
        ) : (
          <div className="beds-card-grid">
            {visibleItems.map((item) => {
              const bor = Number(item.bor_persen) || 0;
              const status = getBorStatus(bor, item.total_kapasitas);
              const critical = bor > 85;
              const progress = Math.min(100, Math.max(0, bor));
              return (
                <article className="beds-room-card" key={item.id_tt}>
                  <div className="beds-room-heading">
                    <div className="beds-room-icon"><BedDouble size={17} /></div>
                    <div className="beds-room-name">
                      <strong>{item.kelas_ruang}</strong>
                      <span>{item.nama_poli}</span>
                    </div>
                    <span className={`status-chip ${status.className}`}>
                      {status.label}
                    </span>
                  </div>
                  <div className="beds-room-stats">
                    <span><strong>{item.terisi}</strong> terisi</span>
                    <span>{item.total_kapasitas} kapasitas</span>
                    <strong>{bor.toFixed(1)}%</strong>
                  </div>
                  <div
                    className="beds-progress-track"
                    role="progressbar"
                    aria-label={`BOR ${item.kelas_ruang}`}
                    aria-valuenow={Math.round(progress)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={`beds-progress-fill${critical ? ' is-critical' : ''}`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  {canEditItem(item) && (
                    <div className="beds-room-actions">
                      <button
                        type="button"
                        className="stock-step-btn"
                        onClick={() => saveOccupancy(item, Number(item.terisi) - 1)}
                        disabled={savingId === item.id_tt || Number(item.terisi) <= 0}
                        aria-label={`Kurangi keterisian ${item.kelas_ruang}`}
                      >
                        <Minus size={14} />
                      </button>
                      <button
                        type="button"
                        className="stock-step-btn"
                        onClick={() => saveOccupancy(item, Number(item.terisi) + 1)}
                        disabled={savingId === item.id_tt || Number(item.terisi) >= Number(item.total_kapasitas)}
                        aria-label={`Tambah keterisian ${item.kelas_ruang}`}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        className="stock-edit-btn"
                        onClick={() => startEdit(item)}
                        disabled={savingId === item.id_tt}
                        aria-label={`Edit keterisian ${item.kelas_ruang}`}
                      >
                        <Pencil size={14} />
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="pwa-section-card beds-table-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">FORMAT PELAPORAN</span>
            <h2 className="pwa-section-title">Rekap Tempat Tidur — Selaras SIRS</h2>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Kelas / Ruang</th>
                <th>Unit</th>
                <th>Kapasitas</th>
                <th>Terisi</th>
                <th>Tersedia</th>
                <th>BOR</th>
                <th>Status</th>
                <th>Terakhir Diubah</th>
                {showActionColumn && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={showActionColumn ? 9 : 8} className="table-state">Memuat data tempat tidur...</td></tr>
              ) : scopedItems.length === 0 ? (
                <tr><td colSpan={showActionColumn ? 9 : 8} className="table-state">Belum ada data untuk kategori {selectedScopeLabel}.</td></tr>
              ) : visibleItems.length === 0 ? (
                <tr><td colSpan={showActionColumn ? 9 : 8} className="table-state">Belum ada ruangan yang cocok dengan filter.</td></tr>
              ) : (
                visibleItems.map((item) => {
                  const bor = Number(item.bor_persen) || 0;
                  const status = getBorStatus(bor, item.total_kapasitas);
                  return (
                    <tr key={item.id_tt}>
                      <td className="table-primary-cell">{item.kelas_ruang}</td>
                      <td>{item.nama_poli}</td>
                      <td>{item.total_kapasitas}</td>
                      <td>{item.terisi}</td>
                      <td>{Math.max(0, Number(item.total_kapasitas) - Number(item.terisi))}</td>
                      <td>{bor.toFixed(1)}%</td>
                      <td>
                        <span className={`status-chip ${status.className}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="audit-cell">
                        <span>
                          {item.updated_by ? `Diubah oleh: ${item.updated_by}` : 'Belum ada catatan perubahan'}
                        </span>
                        <small>
                          {formatAuditTime(item.updated_at)
                            || (item.tanggal_update ? `Tanggal: ${String(item.tanggal_update).slice(0, 10)}` : '—')}
                        </small>
                      </td>
                      {showActionColumn && (
                        <td>
                          {canEditItem(item) && (
                            <div className="stock-row-actions">
                              <button
                                type="button"
                                className="stock-step-btn"
                                onClick={() => saveOccupancy(item, Number(item.terisi) - 1)}
                                disabled={savingId === item.id_tt || Number(item.terisi) <= 0}
                                aria-label={`Kurangi keterisian ${item.kelas_ruang}`}
                              >
                                <Minus size={14} />
                              </button>
                              <button
                                type="button"
                                className="stock-step-btn"
                                onClick={() => saveOccupancy(item, Number(item.terisi) + 1)}
                                disabled={savingId === item.id_tt || Number(item.terisi) >= Number(item.total_kapasitas)}
                                aria-label={`Tambah keterisian ${item.kelas_ruang}`}
                              >
                                <Plus size={14} />
                              </button>
                              <button
                                type="button"
                                className="stock-edit-btn"
                                onClick={() => startEdit(item)}
                                disabled={savingId === item.id_tt}
                                aria-label={`Edit keterisian ${item.kelas_ruang}`}
                                title="Edit keterisian"
                              >
                                <Pencil size={14} />
                              </button>
                            </div>
                          )}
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
          pageCount={Math.max(1, Math.ceil(itemsTotal / PAGE_SIZE))}
          pageSize={PAGE_SIZE}
          total={itemsTotal}
          onPageChange={loadTempatTidur}
        />
      </section>

      <section className="pwa-section-card beds-history-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">RIWAYAT PERUBAHAN</span>
            <h2 className="pwa-section-title">Riwayat Perubahan Tempat Tidur</h2>
          </div>
          <div className="beds-history-actions">
            <span className="table-count">{historyTotal} perubahan</span>
            <button
              type="button"
              className="btn-outline"
              onClick={exportBedHistoryCsv}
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
          <table className="data-table beds-history-table">
            <thead>
              <tr>
                <th>Waktu Perubahan</th>
                <th>Ruang</th>
                <th>Unit</th>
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
                    Belum ada riwayat perubahan tempat tidur.
                  </td>
                </tr>
              ) : (
                historyItems.map((audit) => (
                    <tr key={audit.id_audit}>
                      <td>{formatAuditTime(audit.dilakukan_pada) || '—'}</td>
                      <td className="table-primary-cell">
                        {audit.data_baru?.kelas_ruang || '—'}
                      </td>
                      <td>{audit.nama_poli || '—'}</td>
                      <td>{audit.dilakukan_oleh || '—'}</td>
                      <td className="audit-data-cell">
                        {formatBedAuditSnapshot(audit.data_lama)}
                      </td>
                      <td className="audit-data-cell">
                        {formatBedAuditSnapshot(audit.data_baru)}
                      </td>
                      {canEdit && (
                        <td>
                          <button
                            type="button"
                            className="stock-edit-btn"
                            onClick={() => startEdit(getBedAuditEditItem(audit))}
                            disabled={!getBedAuditEditItem(audit)}
                            aria-label={`Edit riwayat tempat tidur ${audit.id_audit}`}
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
          pageCount={Math.max(1, Math.ceil(historyTotal / PAGE_SIZE))}
          pageSize={PAGE_SIZE}
          total={historyTotal}
          onPageChange={loadBedHistory}
        />
        <p className="feature-hint beds-history-note">
          Riwayat mulai tercatat setelah fitur riwayat perubahan diaktifkan.
        </p>
      </section>

      {notice && <div className="alert-box alert-box--success" role="status">{notice}</div>}

      {editingItem && canEditItem(editingItem) && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId !== editingItem.id_tt) {
              setEditingItem(null);
            }
          }}
        >
          <section
            ref={bedModalRef}
            className="edit-stock-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bed-edit-title"
          >
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">KOREKSI KAPASITAS</span>
                <h2 id="bed-edit-title">Update Tempat Tidur</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setEditingItem(null)}
                disabled={savingId === editingItem.id_tt}
                aria-label="Tutup form tempat tidur"
              >
                <X size={17} />
              </button>
            </div>
            <p className="edit-stock-item-name">
              {editingItem.kelas_ruang} · kapasitas {editingItem.total_kapasitas}
            </p>
            {error && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                saveOccupancy(editingItem, draftTerisi);
              }}
            >
              <label className="form-label" htmlFor="bed-occupied-count">Tempat tidur terisi</label>
              <input
                id="bed-occupied-count"
                type="number"
                min="0"
                max={editingItem.total_kapasitas}
                step="1"
                className="form-input stock-modal-input"
                value={draftTerisi}
                onChange={(event) => setDraftTerisi(event.target.value)}
                autoFocus
                disabled={savingId === editingItem.id_tt}
              />
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setEditingItem(null)}
                  disabled={savingId === editingItem.id_tt}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={savingId === editingItem.id_tt}>
                  {savingId === editingItem.id_tt ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
