import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, BedDouble, Download, Minus, Pencil, Plus, RefreshCw, Search, Upload, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import ImportModal from '../components/ImportModal';
import PaginationControls from '../components/PaginationControls';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import useAutoRefresh from '../hooks/useAutoRefresh';
import useModalAccessibility from '../hooks/useModalAccessibility';

const PAGE_SIZE = 20;
const BED_BUTTON_OUTLINE = 'inline-flex h-[34px] items-center gap-1.5 rounded-[7px] border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-gray-900 hover:border-gray-300 hover:bg-[#f9faf7] disabled:cursor-not-allowed disabled:opacity-60';
const BED_BUTTON_PRIMARY = 'inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#4d6b2a] px-4 text-sm font-semibold text-white transition hover:bg-[#3f5922] disabled:cursor-not-allowed disabled:opacity-70';
const BED_TABLE_WRAP = 'w-full max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]';
const BED_TABLE = 'w-full min-w-[780px] border-collapse text-[13.5px] [&_th]:border-b [&_th]:border-[#e6eadd] [&_th]:bg-[#f9faf7] [&_th]:px-3 [&_th]:py-[11px] [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-gray-500 [&_td]:border-b [&_td]:border-[#e6eadd] [&_td]:px-3 [&_td]:py-[11px] [&_td]:text-left [&_tbody_tr:last-child_td]:border-b-0';
const BED_STATUS_BASE = 'inline-flex w-fit max-w-full items-center rounded-full border px-2 py-1 text-[10px] font-bold leading-tight';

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
    return { key: 'neutral', label: 'Belum ada data', className: 'border-slate-200 bg-[#f9faf7] text-gray-500' };
  }
  if (bor > 85) {
    return { key: 'kritis', label: 'Kritis · > 85%', className: 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]' };
  }
  if (bor < 60) {
    return { key: 'waspada', label: 'Waspada · < 60%', className: 'border-[#efd69a] bg-[#fff8e8] text-[#996b19]' };
  }
  return { key: 'aman', label: 'Aman · 60–85%', className: 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]' };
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
  const [showBulkImport, setShowBulkImport] = useState(false);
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

  useAutoRefresh(async () => {
    await Promise.all([
      loadTempatTidur(itemsPage),
      loadBedHistory(historyPage),
      refreshNotifications(),
    ]);
  });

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

  const confirmBulkImport = async (rows) => {
    for (const row of rows) {
      const id = Number(row.id_tt);
      const terisi = Number(row.terisi);
      if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(terisi) || terisi < 0) {
        throw new Error('Kolom id_tt dan terisi harus berupa bilangan bulat yang valid.');
      }
      const item = items.find((entry) => Number(entry.id_tt) === id);
      if (!item) throw new Error(`Tempat tidur dengan ID ${id} tidak ditemukan pada data yang dapat Anda akses.`);
      if (terisi > Number(item.total_kapasitas)) {
        throw new Error(`Keterisian ID ${id} tidak boleh melebihi kapasitas ${item.total_kapasitas}.`);
      }
      await apiClient.put(`/tempat-tidur/${id}`, { terisi });
    }
    setNotice(`${rows.length} data keterisian tempat tidur berhasil diimpor.`);
    await Promise.all([loadTempatTidur(), loadBedHistory(), refreshNotifications()]);
  };

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 max-[480px]:mb-4 max-[480px]:gap-3">
        <div>
          <h2 className="mb-1 text-[22px] font-bold text-gray-900 max-[768px]:text-xl max-[480px]:text-lg">Tempat Tidur (SIRS)</h2>
          <p className="m-0 text-[13.5px] text-gray-500 max-[480px]:text-[12.5px]">
            Ringkasan kapasitas IGD, ICU, dan bangsal rawat inap berdasarkan kategori.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className={BED_BUTTON_OUTLINE} variant="outline" onClick={() => loadTempatTidur()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Muat Ulang</span>
          </Button>
          {canEdit && (
            <Button type="button" className={BED_BUTTON_OUTLINE} variant="outline" onClick={() => setShowBulkImport(true)}>
              <Upload size={14} />
              <span>Impor Data</span>
            </Button>
          )}
          <ExportMenu
            title="Rekap Tempat Tidur"
            fileNamePrefix="laporan-tempat-tidur"
            rows={visibleItems}
            columns={[
              { key: 'id_tt', label: 'ID Tempat Tidur' },
              { key: 'kelas_ruang', label: 'Kelas/Ruang' },
              { key: 'nama_poli', label: 'Unit' },
              { key: 'total_kapasitas', label: 'Kapasitas' },
              { key: 'terisi', label: 'Terisi' },
              { key: 'bor_persen', label: 'BOR (%)' },
            ]}
            summary={{ Kategori: selectedScopeLabel, 'Tanpa data identitas': 'Ya' }}
          />
        </div>
      </div>

      {error && (
        <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      <p className="mb-0 mt-2 text-[10.5px] leading-[1.45] text-[#78816f]">
        Data tempat tidur merupakan snapshot terkini; filter periode tidak mengubah data ini.
      </p>

      <div className="mb-4 flex w-fit max-w-full items-center gap-[3px] overflow-x-auto rounded-[10px] border border-[#dfe5d6] bg-[#f6f8f2] p-1" role="tablist" aria-label="Kategori tempat tidur">
        {BED_SCOPE_OPTIONS.map((option) => (
          <Button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={scopeFilter === option.value}
            className={`min-h-[34px] whitespace-nowrap rounded-[7px] border-0 bg-transparent px-[13px] text-[11px] font-semibold text-[#68715f] hover:bg-[#eef3e6] hover:text-[#355017] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
              scopeFilter === option.value ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : ''
            }`}
            variant="outline"
            size="sm"
            isActive={scopeFilter === option.value}
            onClick={() => setScopeFilter(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>

      <section className="grid grid-cols-2 gap-2 min-[720px]:grid-cols-3 min-[1024px]:gap-3.5 min-[1440px]:grid-cols-4" aria-label="Ringkasan tempat tidur">
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Total Tempat Tidur</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : summary.kapasitas.toLocaleString('id-ID')}
          </strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Kapasitas seluruh kelas</span>
        </article>
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Tempat Tidur Terisi</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : summary.terisi.toLocaleString('id-ID')}
          </strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Terakhir diperbarui dari data SIRS</span>
        </article>
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Tempat Tidur Tersedia</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : summary.tersedia.toLocaleString('id-ID')}
          </strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Sisa kapasitas</span>
        </article>
        <article className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)] min-[720px]:col-span-full min-[1440px]:col-auto">
          <span className="text-xs font-medium text-gray-500">BOR Gabungan</span>
          <strong className="[overflow-wrap:anywhere] text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : `${summary.bor.toFixed(1)}%`}
          </strong>
          <span className={`${BED_STATUS_BASE} ${summaryStatus.className}`}>
            {summaryStatus.label}
          </span>
        </article>
      </section>

      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">KETERSEDIAAN RUANG</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">
              Kapasitas {scopeFilter === 'semua' ? 'Tempat Tidur' : selectedScopeLabel}
            </h2>
          </div>
          <span className="text-[10px] font-semibold text-[#7a8371]">{visibleItems.length} dari {scopedItems.length} unit</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <label className="flex min-h-9 min-w-0 flex-1 basis-[250px] items-center gap-2 rounded-[9px] border border-slate-200 bg-white px-[11px] text-gray-500 focus-within:border-[#4d6b2a] focus-within:ring-[3px] focus-within:ring-[#4d6b2a]/10">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={roomSearch}
              onChange={(event) => setRoomSearch(event.target.value)}
              className="w-full min-w-0 border-0 bg-transparent text-xs text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0"
              placeholder="Cari kelas atau ruangan..."
              aria-label="Cari kelas atau ruangan"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status BOR">
            {[
              { value: 'semua', label: 'Semua' },
              { value: 'kritis', label: 'Kritis' },
              { value: 'waspada', label: 'Waspada' },
              { value: 'aman', label: 'Aman' },
            ].map((option) => (
              <Button
                key={option.value}
                type="button"
                className={`min-h-8 rounded-full border border-[#dfe5d6] bg-white px-2.5 text-[10.5px] font-semibold text-[#67705f] hover:border-[#b9c9a7] hover:bg-[#f5f8f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
                  statusFilter === option.value ? 'border-[#45651e] bg-[#45651e] text-white hover:bg-[#45651e] hover:text-white' : ''
                }`}
                variant="outline"
                size="sm"
                isActive={statusFilter === option.value}
                onClick={() => setStatusFilter(option.value)}
                aria-pressed={statusFilter === option.value}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-3 min-[720px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1024px]:gap-4">
            <div className="min-w-0 rounded-xl border border-[#e1e7d9] bg-white p-4 text-center text-xs text-[#78816f] shadow-[0_2px_8px_rgba(43,55,30,0.035)]">Memuat kapasitas...</div>
          </div>
        ) : scopedItems.length === 0 ? (
          <div className="flex min-h-[100px] items-center justify-center gap-2 rounded-xl border border-dashed border-[#d6ddcd] text-xs text-[#7a8371]">
            <BedDouble size={22} />
            <span>Belum ada data untuk kategori {selectedScopeLabel}.</span>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="flex min-h-[100px] items-center justify-center gap-2 rounded-xl border border-dashed border-[#d6ddcd] text-xs text-[#7a8371]">
            <BedDouble size={22} />
            <span>Belum ada ruangan yang cocok dengan filter.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 min-[720px]:grid-cols-2 min-[1024px]:grid-cols-3 min-[1024px]:gap-4">
            {visibleItems.map((item) => {
              const bor = Number(item.bor_persen) || 0;
              const status = getBorStatus(bor, item.total_kapasitas);
              const critical = bor > 85;
              const progress = Math.min(100, Math.max(0, bor));
              return (
                <article className="min-w-0 rounded-xl border border-[#e1e7d9] bg-white p-4 shadow-[0_2px_8px_rgba(43,55,30,0.035)]" key={item.id_tt}>
                  <div className="flex items-center justify-start gap-3">
                    <div className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[9px] bg-[#f0f4e9] text-[#45651e]"><BedDouble size={17} /></div>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <strong className="overflow-hidden text-ellipsis whitespace-nowrap text-xs text-[#293320]">{item.kelas_ruang}</strong>
                      <span className="mt-0.5 overflow-hidden text-ellipsis whitespace-nowrap text-[10px] text-[#78816f]">{item.nama_poli}</span>
                    </div>
                    <span className={`${BED_STATUS_BASE} ${status.className}`}>
                      {status.label}
                    </span>
                  </div>
                  <div className="my-4 mb-2 flex items-center justify-between gap-3 text-[10px] text-[#77806b]">
                    <span><strong className="text-[13px] text-[#303a28]">{item.terisi}</strong> terisi</span>
                    <span>{item.total_kapasitas} kapasitas</span>
                    <strong className="text-[13px] text-[#303a28]">{bor.toFixed(1)}%</strong>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-[#edf0e9]"
                    role="progressbar"
                    aria-label={`BOR ${item.kelas_ruang}`}
                    aria-valuenow={Math.round(progress)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <span
                      className={`block h-full rounded-full transition-[width] duration-200 ${
                        critical ? 'bg-[#c65a50]' : 'bg-[#5f8132]'
                      }`}
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  {canEditItem(item) && (
                    <div className="mt-2.5 flex justify-end gap-[5px]">
                      <Button
                        type="button"
                        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                        variant="secondary"
                        size="icon"
                        onClick={() => saveOccupancy(item, Number(item.terisi) - 1)}
                        disabled={savingId === item.id_tt || Number(item.terisi) <= 0}
                        aria-label={`Kurangi keterisian ${item.kelas_ruang}`}
                      >
                        <Minus size={14} />
                      </Button>
                      <Button
                        type="button"
                        className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                        variant="secondary"
                        size="icon"
                        onClick={() => saveOccupancy(item, Number(item.terisi) + 1)}
                        disabled={savingId === item.id_tt || Number(item.terisi) >= Number(item.total_kapasitas)}
                        aria-label={`Tambah keterisian ${item.kelas_ruang}`}
                      >
                        <Plus size={14} />
                      </Button>
                      <Button
                        type="button"
                        className="ml-0.5 inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                        variant="outline"
                        size="icon"
                        onClick={() => startEdit(item)}
                        disabled={savingId === item.id_tt}
                        aria-label={`Edit keterisian ${item.kelas_ruang}`}
                      >
                        <Pencil size={14} />
                      </Button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">FORMAT PELAPORAN</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">Rekap Tempat Tidur — Selaras SIRS</h2>
          </div>
        </div>
        <div className={BED_TABLE_WRAP}>
          <table className={BED_TABLE}>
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
                <tr><td colSpan={showActionColumn ? 9 : 8} className="px-3.5 py-7 text-center text-[#737c68]">Memuat data tempat tidur...</td></tr>
              ) : scopedItems.length === 0 ? (
                <tr><td colSpan={showActionColumn ? 9 : 8} className="px-3.5 py-7 text-center text-[#737c68]">Belum ada data untuk kategori {selectedScopeLabel}.</td></tr>
              ) : visibleItems.length === 0 ? (
                <tr><td colSpan={showActionColumn ? 9 : 8} className="px-3.5 py-7 text-center text-[#737c68]">Belum ada ruangan yang cocok dengan filter.</td></tr>
              ) : (
                visibleItems.map((item) => {
                  const bor = Number(item.bor_persen) || 0;
                  const status = getBorStatus(bor, item.total_kapasitas);
                  return (
                    <tr key={item.id_tt}>
                      <td className="font-semibold text-[#293320]">{item.kelas_ruang}</td>
                      <td>{item.nama_poli}</td>
                      <td>{item.total_kapasitas}</td>
                      <td>{item.terisi}</td>
                      <td>{Math.max(0, Number(item.total_kapasitas) - Number(item.terisi))}</td>
                      <td>{bor.toFixed(1)}%</td>
                      <td>
                        <span className={`${BED_STATUS_BASE} ${status.className}`}>
                          {status.label}
                        </span>
                      </td>
                      <td className="max-w-[250px] text-[11px] leading-[1.45] text-gray-500">
                        <span>
                          {item.updated_by ? `Diubah oleh: ${item.updated_by}` : 'Belum ada catatan perubahan'}
                        </span>
                        <small className="block text-[10.5px] text-gray-500">
                          {formatAuditTime(item.updated_at)
                            || (item.tanggal_update ? `Tanggal: ${String(item.tanggal_update).slice(0, 10)}` : '—')}
                        </small>
                      </td>
                      {showActionColumn && (
                        <td>
                          {canEditItem(item) && (
                            <div className="inline-flex items-center gap-[5px]">
                              <Button
                                type="button"
                                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                                variant="secondary"
                                size="icon"
                                onClick={() => saveOccupancy(item, Number(item.terisi) - 1)}
                                disabled={savingId === item.id_tt || Number(item.terisi) <= 0}
                                aria-label={`Kurangi keterisian ${item.kelas_ruang}`}
                              >
                                <Minus size={14} />
                              </Button>
                              <Button
                                type="button"
                                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                                variant="secondary"
                                size="icon"
                                onClick={() => saveOccupancy(item, Number(item.terisi) + 1)}
                                disabled={savingId === item.id_tt || Number(item.terisi) >= Number(item.total_kapasitas)}
                                aria-label={`Tambah keterisian ${item.kelas_ruang}`}
                              >
                                <Plus size={14} />
                              </Button>
                              <Button
                                type="button"
                                className="ml-0.5 inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                                variant="outline"
                                size="icon"
                                onClick={() => startEdit(item)}
                                disabled={savingId === item.id_tt}
                                aria-label={`Edit keterisian ${item.kelas_ruang}`}
                                title="Edit keterisian"
                              >
                                <Pencil size={14} />
                              </Button>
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

      <section className="min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">RIWAYAT PERUBAHAN</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">Riwayat Perubahan Tempat Tidur</h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <span className="text-[10px] font-semibold text-[#7a8371]">{historyTotal} perubahan</span>
            <Button
              type="button"
              className={BED_BUTTON_OUTLINE}
              variant="outline"
              onClick={exportBedHistoryCsv}
              disabled={historyLoading || historyExporting || historyTotal === 0}
              title={historyTotal === 0 ? 'Belum ada riwayat perubahan untuk diunduh.' : 'Unduh seluruh riwayat perubahan'}
            >
              <Download size={14} />
              <span>{historyExporting ? 'Menyiapkan...' : 'Unduh Riwayat'}</span>
            </Button>
          </div>
        </div>
        {historyError && (
          <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
            <AlertCircle size={16} />
            <span>{historyError}</span>
          </div>
        )}
        <div className={BED_TABLE_WRAP}>
          <table className={`${BED_TABLE} min-w-[1160px]`}>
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
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">Memuat riwayat perubahan...</td>
                </tr>
              ) : historyItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">
                    Belum ada riwayat perubahan tempat tidur.
                  </td>
                </tr>
              ) : (
                historyItems.map((audit) => (
                    <tr key={audit.id_audit}>
                      <td>{formatAuditTime(audit.dilakukan_pada) || '—'}</td>
                      <td className="font-semibold text-[#293320]">
                        {audit.data_baru?.kelas_ruang || '—'}
                      </td>
                      <td>{audit.nama_poli || '—'}</td>
                      <td>{audit.dilakukan_oleh || '—'}</td>
                      <td className="max-w-[250px] text-[11px] leading-[1.45] text-gray-500">
                        {formatBedAuditSnapshot(audit.data_lama)}
                      </td>
                      <td className="max-w-[250px] text-[11px] leading-[1.45] text-gray-500">
                        {formatBedAuditSnapshot(audit.data_baru)}
                      </td>
                      {canEdit && (
                        <td>
                          <Button
                            type="button"
                            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                            variant="outline"
                            size="icon"
                            onClick={() => startEdit(getBedAuditEditItem(audit))}
                            disabled={!getBedAuditEditItem(audit)}
                            aria-label={`Edit riwayat tempat tidur ${audit.id_audit}`}
                            title="Edit catatan ini"
                          >
                            <Pencil size={14} />
                          </Button>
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
        <p className="mb-0 mt-3 text-[10.5px] leading-[1.45] text-[#78816f]">
          Riwayat mulai tercatat setelah fitur riwayat perubahan diaktifkan.
        </p>
      </section>

      {notice && <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#b9d9bd] bg-[#edf7ee] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#367349]" role="status">{notice}</div>}

      <ImportModal
        open={showBulkImport && canEdit}
        title="Impor Keterisian Tempat Tidur"
        templateColumns={['id_tt', 'terisi']}
        requiredColumns={['id_tt', 'terisi']}
        sampleRow={{ id_tt: 1, terisi: 10 }}
        onClose={() => setShowBulkImport(false)}
        onConfirmImport={confirmBulkImport}
      />

      {editingItem && canEditItem(editingItem) && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-900/40 p-3 sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId !== editingItem.id_tt) {
              setEditingItem(null);
            }
          }}
        >
          <section
            ref={bedModalRef}
            className="max-h-[min(90dvh,760px)] w-full max-w-[420px] min-w-0 overflow-y-auto rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_18px_50px_rgba(24,31,18,0.2)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bed-edit-title"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">KOREKSI KAPASITAS</span>
                <h2 id="bed-edit-title" className="m-0 text-lg font-bold text-[#293320]">Update Tempat Tidur</h2>
              </div>
              <Button
                type="button"
                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[#c5ccb8] bg-white text-gray-600 hover:bg-[#f9faf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-50"
                variant="secondary"
                size="icon"
                onClick={() => setEditingItem(null)}
                disabled={savingId === editingItem.id_tt}
                aria-label="Tutup form tempat tidur"
              >
                <X size={17} />
              </Button>
            </div>
            <p className="my-3 mb-4 text-xs text-[#66705b]">
              {editingItem.kelas_ruang} · kapasitas {editingItem.total_kapasitas}
            </p>
            {error && (
              <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form
              className="flex flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                saveOccupancy(editingItem, draftTerisi);
              }}
            >
              <label className="mb-1.5 block text-[12.5px] font-semibold text-gray-900" htmlFor="bed-occupied-count">Tempat tidur terisi</label>
              <input
                id="bed-occupied-count"
                type="number"
                min="0"
                max={editingItem.total_kapasitas}
                step="1"
                className="mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70"
                value={draftTerisi}
                onChange={(event) => setDraftTerisi(event.target.value)}
                autoFocus
                disabled={savingId === editingItem.id_tt}
              />
              <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  className={BED_BUTTON_OUTLINE}
                  variant="outline"
                  onClick={() => setEditingItem(null)}
                  disabled={savingId === editingItem.id_tt}
                >
                  Batal
                </Button>
                <Button type="submit" className={BED_BUTTON_PRIMARY} variant="primary" disabled={savingId === editingItem.id_tt}>
                  {savingId === editingItem.id_tt ? 'Menyimpan...' : 'Simpan'}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </AppShell>
  );
}
