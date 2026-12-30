import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  History,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Upload,
  X,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import ModalStokObat from '../components/ModalStokObat';
import PaginationControls from '../components/PaginationControls';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getStoredPetugas } from '../utils/auth';
import useModalAccessibility from '../hooks/useModalAccessibility';
import type { FarmasiAuditRow, InventoryItem, InventoryTransaction } from '../types';

const INVENTORY_FILTERS = [
  { value: 'semua', label: 'Semua' },
  { value: 'kritis', label: 'Kritis' },
  { value: 'waspada', label: 'Waspada' },
  { value: 'obat', label: 'Obat' },
  { value: 'alkes', label: 'Alkes' },
];

const TRANSACTION_PAGE_SIZE = 20;
const AUDIT_PAGE_SIZE = 20;

function getStockStatus(item: Pick<InventoryItem, 'jumlah' | 'stock_threshold'>) {
  const quantity = Number(item.jumlah);
  const thresholdStock = Number(item.stock_threshold);
  if (quantity <= thresholdStock) return 'kritis';
  if (quantity <= thresholdStock * 1.5) return 'waspada';
  return 'aman';
}

function formatAuditTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function wasTransactionEdited(transaction: Pick<InventoryTransaction, 'created_at' | 'updated_at'>) {
  if (!transaction?.updated_at || !transaction?.created_at) return false;
  const createdAt = new Date(transaction.created_at).getTime();
  const updatedAt = new Date(transaction.updated_at).getTime();
  return Number.isFinite(createdAt) && Number.isFinite(updatedAt) && updatedAt !== createdAt;
}

function formatAuditSnapshot(value) {
  if (value === null || value === undefined) return '—';
  return JSON.stringify(value, null, 2);
}

function escapeCsvValue(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

export default function FarmasiPage() {
  const { user, petugasAktif } = useAuth();
  const { refreshNotifications } = useNotifications();
  const canEdit = user?.role === 'farmasi' || user?.role === 'admin_it';

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [transactionTotal, setTransactionTotal] = useState(0);
  const [transactionPage, setTransactionPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [trxLoading, setTrxLoading] = useState(false);
  const [transactionExporting, setTransactionExporting] = useState(false);
  const [activeTab, setActiveTab] = useState('inventory');
  const [auditRows, setAuditRows] = useState<FarmasiAuditRow[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [auditFilters, setAuditFilters] = useState({
    source: 'semua',
    aksi: 'semua',
    actor: '',
  });
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('semua');
  const [savingId, setSavingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [modalTab, setModalTab] = useState('add');

  // Modal UPDATE ADD (opname / edit stok & batas stok minimum)
  const [editingItem, setEditingItem] = useState(null);
  const [draftJumlah, setDraftJumlah] = useState('');
  const [draftThreshold, setDraftThreshold] = useState('');

  // Modal CREATE ADD (item baru)
  const [showNewItemModal, setShowNewItemModal] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    nama_item: '',
    kategori: 'obat',
    satuan: 'strip',
    jumlah: '0',
    stock_threshold: '10',
  });

  // Modal CREATE BUY (pembelian / restok)
  const [showBuyModal, setShowBuyModal] = useState(false);
  const [buyForm, setBuyForm] = useState({
    id_item: '',
    jumlah_beli: '',
    keterangan: 'Restok',
  });

  // Modal UPDATE BUY (koreksi transaksi pembelian)
  const [editingTrx, setEditingTrx] = useState(null);
  const [trxDraftQty, setTrxDraftQty] = useState('');
  const [trxDraftNote, setTrxDraftNote] = useState('');

  const [importing, setImporting] = useState(false);
  const csvInputRef = useRef(null);
  const [importPreview, setImportPreview] = useState(null);
  const [importFileName, setImportFileName] = useState('');

  const loadFarmasi = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/farmasi');
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat data farmasi.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTransactions = useCallback(async (page = 1) => {
    setTrxLoading(true);
    try {
      const { data } = await apiClient.get('/farmasi/transaksi', {
        params: {
          page,
          page_size: TRANSACTION_PAGE_SIZE,
        },
      });
      setTransactions(Array.isArray(data?.items) ? data.items : []);
      setTransactionTotal(Number.isInteger(data?.total) ? data.total : 0);
      setTransactionPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      // Jangan timpa error utama bila tabel riwayat belum siap
      console.warn('Gagal memuat riwayat pembelian:', err.message);
    } finally {
      setTrxLoading(false);
    }
  }, []);

  const loadAudit = useCallback(async (page = 1) => {
    setAuditLoading(true);
    setAuditError('');
    try {
      const { data } = await apiClient.get('/farmasi/audit', {
        params: {
          page,
          page_size: AUDIT_PAGE_SIZE,
          source: auditFilters.source,
          aksi: auditFilters.aksi === 'semua' ? undefined : auditFilters.aksi,
          actor: auditFilters.actor.trim() || undefined,
        },
      });
      setAuditRows(Array.isArray(data?.items) ? data.items : []);
      setAuditTotal(Number.isInteger(data?.total) ? data.total : 0);
      setAuditPage(Number.isInteger(data?.page) ? data.page : page);
    } catch (err) {
      if (err.response?.status === 401) return;
      setAuditError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat riwayat perubahan Farmasi.'
      );
    } finally {
      setAuditLoading(false);
    }
  }, [auditFilters]);

  const reloadAll = useCallback(async () => {
    await Promise.all([loadFarmasi(), loadTransactions()]);
  }, [loadFarmasi, loadTransactions]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

  useEffect(() => {
    if (activeTab === 'audit') loadAudit(1);
  }, [activeTab, loadAudit]);

  const criticalCount = items.filter((item) => getStockStatus(item) === 'kritis').length;
  const totalQuantity = items.reduce((sum, item) => sum + (Number(item.jumlah) || 0), 0);
  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('id-ID');
    return items.filter((item) => {
      const matchesSearch =
        !normalizedSearch ||
        `${item.nama_item} ${item.kategori} ${item.satuan}`
          .toLocaleLowerCase('id-ID')
          .includes(normalizedSearch);
      const status = getStockStatus(item);
      const matchesFilter =
        filter === 'semua' ||
        (filter === 'kritis' && status === 'kritis') ||
        (filter === 'waspada' && status === 'waspada') ||
        (filter === 'obat' && item.kategori === 'obat') ||
        (filter === 'alkes' && item.kategori === 'alkes');
      return matchesSearch && matchesFilter;
    });
  }, [filter, items, search]);

  const activePetugas = petugasAktif || getStoredPetugas() || 'Unknown';

  const closeStockModal = () => {
    if (savingId !== null) return;
    setShowNewItemModal(false);
    setEditingItem(null);
    setShowBuyModal(false);
    setEditingTrx(null);
    setModalError('');
  };

  const openNewItemModal = () => {
    setModalTab('add');
    setEditingItem(null);
    setEditingTrx(null);
    setShowBuyModal(false);
    setModalError('');
    setNewItemForm({
      nama_item: '',
      kategori: 'obat',
      satuan: 'strip',
      jumlah: '0',
      stock_threshold: '10',
    });
    setShowNewItemModal(true);
  };

  const openBuyModal = () => {
    setModalTab('buy');
    setShowNewItemModal(false);
    setEditingItem(null);
    setEditingTrx(null);
    setModalError('');
    setBuyForm({
      id_item: items[0] ? String(items[0].id_item) : '',
      jumlah_beli: '',
        keterangan: 'Restok',
    });
    setShowBuyModal(true);
  };

  const changeModalTab = (nextTab) => {
    if (savingId !== null || nextTab === modalTab) return;
    setModalTab(nextTab);
    setModalError('');
    if (nextTab === 'add') {
      setShowBuyModal(false);
      setEditingTrx(null);
      if (!editingItem) setShowNewItemModal(true);
    } else {
      setShowNewItemModal(false);
      setEditingItem(null);
      if (!editingTrx) {
        setBuyForm({
          id_item: items[0] ? String(items[0].id_item) : '',
          jumlah_beli: '',
          keterangan: 'Restok',
        });
        setShowBuyModal(true);
      }
    }
  };

  // 1. CREATE ADD
  const submitNewItem = async (event) => {
    event.preventDefault();
    const namaItem = newItemForm.nama_item.trim();
    const satuan = newItemForm.satuan.trim();
    const jumlah = Number(newItemForm.jumlah);
    const thresholdStock = Number(newItemForm.stock_threshold);

    if (!namaItem || !satuan) {
      setModalError('Nama obat/alat dan satuan wajib diisi.');
      return;
    }
    if (!Number.isInteger(jumlah) || jumlah < 0 || !Number.isInteger(thresholdStock) || thresholdStock < 0) {
      setModalError('Stok awal dan batas stok minimum harus berupa bilangan bulat >= 0.');
      return;
    }

    setSavingId('new');
    setModalError('');
    setNotice('');
    try {
      const { data } = await apiClient.post('/farmasi/add', {
        nama_item: namaItem,
        kategori: newItemForm.kategori,
        satuan,
        jumlah,
        stock_threshold: thresholdStock,
        petugas: activePetugas,
      });
      setShowNewItemModal(false);
      setNewItemForm({
        nama_item: '',
        kategori: 'obat',
        satuan: 'strip',
        jumlah: '0',
        stock_threshold: '10',
      });
      setNotice(data.push?.warning
        ? `Obat/alat ditambahkan, tetapi notifikasi belum terkirim: ${data.push.warning}`
        : `Obat/alat "${namaItem}" berhasil ditambahkan oleh ${activePetugas}.`);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      if (err.response?.status === 401) return;
      setModalError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menambahkan obat atau alat kesehatan baru.'
      );
    } finally {
      setSavingId(null);
    }
  };

  // 2. UPDATE ADD (dipakai tombol -/+ dan modal Edit Stok)
  const updateStock = async (
    item: InventoryItem,
    quantity: number,
    nextStockThreshold?: number | string
  ) => {
    const parsed = Number(quantity);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setModalError('Jumlah stok harus berupa bilangan bulat >= 0.');
      return false;
    }

    const payload: { jumlah: number; petugas: string; stock_threshold?: number } = {
      jumlah: parsed,
      petugas: activePetugas,
    };
    if (nextStockThreshold !== undefined && nextStockThreshold !== '') {
      const parsedThreshold = Number(nextStockThreshold);
      if (!Number.isInteger(parsedThreshold) || parsedThreshold < 0) {
        setModalError('Batas stok minimum harus berupa bilangan bulat >= 0.');
        return false;
      }
      payload.stock_threshold = parsedThreshold;
    }

    setSavingId(item.id_item);
    setError('');
    setModalError('');
    setNotice('');
    try {
      const { data } = await apiClient.put(`/farmasi/add/${item.id_item}`, payload);
      const updated = data?.data;
      setItems((previous) =>
        previous.map((entry) =>
          entry.id_item === item.id_item
            ? {
                ...entry,
                ...(updated || { jumlah: parsed, updated_by: activePetugas }),
              }
            : entry
        )
      );
      setEditingItem(null);
      setNotice(data.push?.warning
        ? `Stok tersimpan, tetapi Web Push belum terkirim: ${data.push.warning}`
        : `Stok "${item.nama_item}" diperbarui oleh ${activePetugas}.`);
      await Promise.all([loadTransactions(), refreshNotifications()]);
      return true;
    } catch (err) {
      if (err.response?.status === 401) return false;
      const msg = !err.response
        ? 'Gagal terhubung ke server, coba lagi.'
        : err.response.data?.message || 'Gagal memperbarui stok.';
      if (editingItem) {
        setModalError(msg);
      } else {
        setError(msg);
      }
      return false;
    } finally {
      setSavingId(null);
    }
  };

  // 3. CREATE RESTOCK
  const submitBuy = async (event) => {
    event.preventDefault();
    const item = items.find((entry) => String(entry.id_item) === buyForm.id_item);
    const quantity = Number(buyForm.jumlah_beli);
    if (!item || !Number.isInteger(quantity) || quantity <= 0) {
      setModalError('Pilih obat/alat dan masukkan jumlah restok berupa bilangan bulat > 0.');
      return;
    }

    setSavingId(item.id_item);
    setModalError('');
    setNotice('');
    try {
      await apiClient.post('/farmasi/buy', {
        id_item: item.id_item,
        jumlah_beli: quantity,
        keterangan: buyForm.keterangan.trim() || 'Restok',
        petugas: activePetugas,
      });
      setShowBuyModal(false);
      setBuyForm({ id_item: '', jumlah_beli: '', keterangan: 'Restok' });
      setNotice(`Restok +${quantity} ${item.satuan} "${item.nama_item}" dicatat oleh ${activePetugas}.`);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      if (err.response?.status === 401) return;
      setModalError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal mencatat pembelian.'
      );
    } finally {
      setSavingId(null);
    }
  };

  // 4. UPDATE RESTOCK
  const submitEditTrx = async (event) => {
    event.preventDefault();
    if (!editingTrx) return;
    const jumlahBaru = Number(trxDraftQty);
    if (!Number.isInteger(jumlahBaru) || jumlahBaru <= 0) {
      setModalError('Jumlah baru harus berupa bilangan bulat > 0.');
      return;
    }

    setSavingId(`trx-${editingTrx.id_transaksi}`);
    setModalError('');
    setNotice('');
    try {
      await apiClient.put(`/farmasi/buy/${editingTrx.id_transaksi}`, {
        jumlah_baru: jumlahBaru,
        keterangan: trxDraftNote.trim(),
        petugas: activePetugas,
      });
      setEditingTrx(null);
      setNotice(`Transaksi #${editingTrx.id_transaksi} dikoreksi oleh ${activePetugas}.`);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      if (err.response?.status === 401) return;
      setModalError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal mengoreksi transaksi pembelian.'
      );
    } finally {
      setSavingId(null);
    }
  };

  const importCsv = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran file maksimal 5 MB.');
      event.target.value = '';
      return;
    }
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const rows = await parseStockFile(file);
      setImportFileName(file.name);
      setImportPreview(rows);
    } catch (err) {
      setImportPreview(null);
      setImportFileName('');
      setError(err.message || 'Gagal membaca file stok.');
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

  const confirmImport = async () => {
    if (!importPreview?.length) return;
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const { data } = await apiClient.post('/farmasi/import', {
        items: importPreview,
        petugas: activePetugas,
      });
      setImportPreview(null);
      setImportFileName('');
      setNotice(data.pushWarnings?.length
        ? `${data.message} Web Push belum terkirim: ${data.pushWarnings.join(' ')}`
        : data.message);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menyimpan data stok.'
      );
    } finally {
      setImporting(false);
    }
  };

  const closeImportPreview = () => {
    if (importing) return;
    setImportPreview(null);
    setImportFileName('');
  };

  const importPreviewRef = useModalAccessibility({
    open: Boolean(importPreview),
    onClose: closeImportPreview,
    closeDisabled: importing,
  });

  const exportStockCsv = () => {
    if (items.length === 0) {
      setError('Belum ada data stok yang dapat diunduh.');
      return;
    }

    const headers = [
      'id_item',
      'nama_item',
      'kategori',
      'satuan',
      'jumlah',
      'stock_threshold',
      'created_by',
      'created_at',
      'updated_by',
      'updated_at',
    ];
    const csvRows = items.map((item) => headers.map((header) => item[header]));
    const csvContent = [
      headers.join(','),
      ...csvRows.map((row) => row.map(escapeCsvValue).join(',')),
    ].join('\r\n');
    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateLabel = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `data-stok-farmasi-${dateLabel}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`${items.length} data stok berhasil diunduh.`);
  };

  const exportRestockCsv = async () => {
    if (transactionTotal === 0) {
      setError('Belum ada riwayat restok yang dapat diunduh.');
      return;
    }

    setTransactionExporting(true);
    setError('');
    try {
      const { data } = await apiClient.get('/farmasi/transaksi/export');
      const exportTransactions = Array.isArray(data?.items) ? data.items : [];
      if (exportTransactions.length === 0) {
        setError('Belum ada riwayat restok yang dapat diunduh.');
        return;
      }

      const headers = [
        'id_transaksi',
        'tanggal',
        'id_item',
        'nama_item',
        'satuan',
        'jumlah',
        'keterangan',
        'created_by',
        'created_at',
        'updated_by',
        'updated_at',
      ];
      const csvRows = exportTransactions.map((transaction) => headers.map((header) => transaction[header]));
      const csvContent = [
        headers.join(','),
        ...csvRows.map((row) => row.map(escapeCsvValue).join(',')),
      ].join('\r\n');
      const blob = new Blob([`\uFEFF${csvContent}`], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateLabel = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `riwayat-restok-farmasi-${dateLabel}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice(`${exportTransactions.length} riwayat restok berhasil diunduh.`);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server saat menyiapkan file ekspor.'
          : err.response.data?.message || 'Gagal mengunduh riwayat restok.'
      );
    } finally {
      setTransactionExporting(false);
    }
  };

  const startEdit = (item) => {
    setModalTab('add');
    setShowNewItemModal(false);
    setShowBuyModal(false);
    setEditingTrx(null);
    setEditingItem(item);
    setDraftJumlah(String(item.jumlah));
    setDraftThreshold(String(item.stock_threshold));
    setModalError('');
  };

  const startEditTrx = (trx) => {
    setModalTab('buy');
    setShowNewItemModal(false);
    setShowBuyModal(false);
    setEditingItem(null);
    setEditingTrx(trx);
    setTrxDraftQty(String(trx.jumlah));
    setTrxDraftNote(trx.keterangan || '');
    setModalError('');
  };

  return (
    <AppShell canEdit={canEdit} showGlobalFilter={false}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Farmasi &amp; Logistik</h1>
          <p className="page-subtitle">
            {canEdit
              ? 'Pantau dan perbarui stok obat serta alat kesehatan. Setiap perubahan tercatat otomatis.'
              : 'Pemantauan ketersediaan stok obat dan alat kesehatan.'}
          </p>
        </div>
        <button type="button" className="btn-outline" onClick={reloadAll} disabled={loading}>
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

      {notice && <div className="alert-box alert-box--success" role="status">{notice}</div>}

      <section className="kpi-grid pharmacy-summary-grid" aria-label="Ringkasan farmasi">
        <article className="kpi-card">
          <span className="kpi-label">Total Jenis Item</span>
          <strong className="kpi-value">{loading ? '—' : items.length}</strong>
          <span className="kpi-helper">Obat dan alat kesehatan</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Total Stok</span>
          <strong className="kpi-value">
            {loading ? '—' : totalQuantity.toLocaleString('id-ID')}
          </strong>
          <span className="kpi-helper">Akumulasi satuan stok</span>
        </article>
        <article className="kpi-card">
          <span className="kpi-label">Stok Kritis</span>
          <strong className="kpi-value">{loading ? '—' : criticalCount}</strong>
          <span className={`status-chip ${criticalCount > 0 ? 'status-chip--critical' : 'status-chip--ok'}`}>
            {criticalCount > 0 ? 'Perlu ditindaklanjuti' : 'Tidak ada stok kritis'}
          </span>
        </article>
      </section>
      <p className="feature-hint snapshot-note">
        Data stok merupakan snapshot terkini; filter periode tidak mengubah persediaan.
      </p>

      <div className="pharmacy-tabs" role="tablist" aria-label="Tampilan data Farmasi">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inventory'}
          className={activeTab === 'inventory' ? 'is-active' : ''}
          onClick={() => setActiveTab('inventory')}
        >
          Persediaan
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transactions'}
          className={activeTab === 'transactions' ? 'is-active' : ''}
          onClick={() => setActiveTab('transactions')}
        >
          Riwayat Restok
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className={activeTab === 'audit' ? 'is-active' : ''}
          onClick={() => setActiveTab('audit')}
        >
          <History size={14} />
          Riwayat Perubahan
        </button>
      </div>

      {activeTab === 'inventory' && (
      <section className="pwa-section-card pharmacy-inventory-section">
        <div className="pwa-section-header pharmacy-table-heading">
          <div>
            <span className="section-eyebrow">PERSEDIAAN</span>
            <h2 className="pwa-section-title">Stok Obat &amp; Alat Kesehatan</h2>
          </div>
        </div>

        <div className="inventory-toolbar">
          <label className="inventory-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
               placeholder="Cari nama obat, alat kesehatan, atau satuan..."
               aria-label="Cari obat atau alat kesehatan"
            />
          </label>
          <div className="inventory-filters" role="group" aria-label="Filter stok farmasi">
            {INVENTORY_FILTERS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`unit-filter-pill${filter === option.value ? ' is-active' : ''}`}
                onClick={() => setFilter(option.value)}
                aria-pressed={filter === option.value}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="inventory-action-area">
          <div className={`inventory-toolbar-actions${canEdit ? '' : ' is-read-only'}`}>
            {canEdit && (
              <>
                <button
                  type="button"
                  className="btn-primary inventory-primary-action"
                  onClick={openNewItemModal}
                  disabled={importing}
                >
                  <PackagePlus size={14} />
                  <span>+ Tambah Obat</span>
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={openBuyModal}
                  disabled={items.length === 0 || importing}
                  title={items.length === 0 ? 'Tambahkan obat terlebih dahulu untuk melakukan restok.' : 'Tambah stok obat'}
                  aria-label={items.length === 0 ? 'Restok belum tersedia karena belum ada obat' : 'Restok'}
                >
                  <ShoppingCart size={14} />
                  <span>Restok</span>
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => csvInputRef.current?.click()}
                  disabled={importing}
                >
                  <Upload size={14} />
                  <span>{importing ? 'Memproses File...' : 'Unggah File Stok'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="btn-outline"
              onClick={exportStockCsv}
              disabled={loading || items.length === 0}
              title={items.length === 0 ? 'Belum ada data stok untuk diunduh.' : 'Unduh data stok'}
            >
              <Download size={14} />
              <span>Unduh Data Stok</span>
            </button>
            {canEdit && (
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="visually-hidden"
                onChange={importCsv}
                aria-label="Pilih file stok"
              />
            )}
          </div>
          {canEdit && (
            <div className="inventory-action-hints">
              {!loading && items.length === 0 && (
                <span role="status">Tambahkan obat terlebih dahulu sebelum melakukan restok.</span>
              )}
              <span>Format unggah: CSV atau Excel. Jumlah stok akan menggantikan stok saat ini.</span>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table inventory-table">
            <thead>
              <tr>
                <th>Nama Obat / Alat Kesehatan</th>
                <th>Kategori</th>
                <th>Stok</th>
                <th>Batas Stok Minimum</th>
                <th>Status</th>
                <th>Diubah Terakhir</th>
                {canEdit && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="table-state">Memuat data stok...</td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="table-state">
                    {items.length === 0 ? 'Belum ada data logistik obat.' : 'Tidak ada data yang cocok.'}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const status = getStockStatus(item);
                  const isSaving = savingId === item.id_item;
                  return (
                    <tr key={item.id_item}>
                      <td className="table-primary-cell">{item.nama_item}</td>
                      <td><span className="category-tag">{item.kategori}</span></td>
                      <td className="stock-quantity-cell">
                        <strong>{item.jumlah}</strong> {item.satuan}
                      </td>
                      <td>{item.stock_threshold} {item.satuan}</td>
                      <td>
                        <span className={`status-chip ${
                          status === 'kritis'
                            ? 'status-chip--critical'
                            : status === 'waspada'
                              ? 'status-chip--warning'
                              : 'status-chip--ok'
                        }`}>
                          {status === 'kritis' ? 'Kritis' : status === 'waspada' ? 'Waspada' : 'Aman'}
                        </span>
                      </td>
                      <td className="audit-cell">
                        <span>{item.updated_by || item.created_by || '—'}</span>
                        {item.updated_at && (
                          <small>{formatAuditTime(item.updated_at)}</small>
                        )}
                      </td>
                      {canEdit && (
                        <td>
                          <div className="stock-row-actions">
                            <button
                              type="button"
                              className="stock-step-btn"
                              onClick={() => updateStock(item, Math.max(0, Number(item.jumlah) - 1))}
                              disabled={isSaving || Number(item.jumlah) <= 0}
                              aria-label={`Kurangi stok ${item.nama_item}`}
                              title="Kurangi satu"
                            >
                              <Minus size={14} />
                            </button>
                            <button
                              type="button"
                              className="stock-step-btn"
                              onClick={() => updateStock(item, Number(item.jumlah) + 1)}
                              disabled={isSaving}
                              aria-label={`Tambah stok ${item.nama_item}`}
                              title="Tambah satu"
                            >
                              <Plus size={14} />
                            </button>
                            <button
                              type="button"
                              className="stock-edit-btn"
                              onClick={() => startEdit(item)}
                              disabled={isSaving}
                              aria-label={`Edit stok ${item.nama_item}`}
                              title="Edit stok dan batas minimum"
                            >
                              <Pencil size={14} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {canEdit && (
          <p className="feature-hint">
                File stok harus berisi Kode Item dan Jumlah Stok. Status waspada berarti stok
                berada di atas batas minimum hingga 1,5 kali batas minimum.
          </p>
        )}
      </section>
      )}

      {/* Riwayat restok (audit trail) */}
      {activeTab === 'transactions' && (
      <section className="pwa-section-card pharmacy-inventory-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">RIWAYAT PERUBAHAN</span>
            <h2 className="pwa-section-title">
              <History size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Riwayat Restok
            </h2>
          </div>
          <div className="pharmacy-history-actions">
            <span className="table-count">{transactionTotal} transaksi</span>
            <button
              type="button"
              className="btn-outline"
              onClick={exportRestockCsv}
              disabled={trxLoading || transactionExporting || transactionTotal === 0}
              title={transactionTotal === 0 ? 'Belum ada riwayat restok untuk diunduh.' : 'Unduh seluruh riwayat restok'}
            >
              <Download size={14} />
              <span>{transactionExporting ? 'Menyiapkan...' : 'Unduh Riwayat Restok'}</span>
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Item</th>
                <th>Jumlah</th>
                <th>Keterangan</th>
                <th>Dicatat / Diubah</th>
                {canEdit && <th>Edit</th>}
              </tr>
            </thead>
            <tbody>
              {trxLoading ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="table-state">Memuat riwayat transaksi...</td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="table-state">
                    Belum ada riwayat restok.
                  </td>
                </tr>
              ) : (
                transactions.map((trx) => (
                  <tr key={trx.id_transaksi}>
                    <td>{String(trx.tanggal).slice(0, 10)}</td>
                    <td className="table-primary-cell">{trx.nama_item}</td>
                    <td><strong>+{trx.jumlah}</strong> {trx.satuan}</td>
                    <td>{trx.keterangan || 'Restok'}</td>
                    <td className="audit-cell">
                      <span>
                        Dicatat oleh: {trx.created_by || '—'}
                      </span>
                      <small>
                        {formatAuditTime(trx.created_at)
                          ? `Waktu dicatat: ${formatAuditTime(trx.created_at)}`
                          : 'Waktu dicatat: —'}
                      </small>
                      <span className="audit-cell__updated">
                        {wasTransactionEdited(trx) && trx.updated_by
                          ? `Diubah oleh: ${trx.updated_by}`
                          : 'Belum pernah diedit'}
                      </span>
                      <small>
                        {wasTransactionEdited(trx)
                          ? `Waktu diubah: ${formatAuditTime(trx.updated_at)}`
                          : 'Waktu diubah: —'}
                      </small>
                    </td>
                    {canEdit && (
                      <td>
                        <button
                          type="button"
                          className="stock-edit-btn"
                          onClick={() => startEditTrx(trx)}
                           aria-label={`Edit restok ${trx.id_transaksi}`}
                           title="Edit jumlah restok"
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
          page={transactionPage}
          pageCount={Math.max(1, Math.ceil(transactionTotal / TRANSACTION_PAGE_SIZE))}
          pageSize={TRANSACTION_PAGE_SIZE}
          total={transactionTotal}
          onPageChange={loadTransactions}
        />
      </section>
      )}

      {activeTab === 'audit' && (
        <section className="pwa-section-card pharmacy-inventory-section">
          <div className="pwa-section-header">
            <div>
              <span className="section-eyebrow">RIWAYAT PERUBAHAN PERMANEN</span>
              <h2 className="pwa-section-title">
                <History size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                Riwayat Perubahan Farmasi
              </h2>
            </div>
            <span className="table-count">{auditTotal} perubahan</span>
          </div>

          <div className="farmasi-audit-filters" aria-label="Filter riwayat perubahan Farmasi">
            <label>
              <span>Sumber</span>
              <select
                value={auditFilters.source}
                onChange={(event) => setAuditFilters((current) => ({
                  ...current,
                  source: event.target.value,
                }))}
              >
                <option value="semua">Semua</option>
                <option value="master">Master stok</option>
                <option value="transaksi">Transaksi restok</option>
              </select>
            </label>
            <label>
              <span>Aksi</span>
              <select
                value={auditFilters.aksi}
                onChange={(event) => setAuditFilters((current) => ({
                  ...current,
                  aksi: event.target.value,
                }))}
              >
                <option value="semua">Semua</option>
                <option value="tambah">Tambah</option>
                <option value="ubah">Ubah</option>
                <option value="hapus">Hapus</option>
              </select>
            </label>
            <label className="farmasi-audit-actor-filter">
              <span>Actor</span>
              <input
                type="search"
                value={auditFilters.actor}
                onChange={(event) => setAuditFilters((current) => ({
                  ...current,
                  actor: event.target.value,
                }))}
                placeholder="Cari actor..."
                maxLength={100}
              />
            </label>
            <button
              type="button"
              className="btn-outline"
              onClick={() => loadAudit(auditPage)}
              disabled={auditLoading}
            >
              <RefreshCw size={14} className={auditLoading ? 'spin' : ''} />
              Muat Ulang
            </button>
          </div>

          {auditError && (
            <div className="alert-box alert-box--danger" role="alert">
              <AlertCircle size={16} />
              <span>{auditError}</span>
            </div>
          )}

          <div className="table-wrap">
            <table className="data-table farmasi-audit-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Sumber</th>
                  <th>Item</th>
                  <th>Aksi</th>
                  <th>Petugas</th>
                  <th>Perubahan</th>
                </tr>
              </thead>
              <tbody>
                {auditLoading ? (
                  <tr>
                    <td colSpan={6} className="table-state">Memuat riwayat perubahan Farmasi...</td>
                  </tr>
                ) : auditRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="table-state">Belum ada riwayat perubahan yang sesuai filter.</td>
                  </tr>
                ) : (
                  auditRows.map((audit) => {
                    const itemName = audit.nama_item
                      || items.find((item) => item.id_item === audit.id_item)?.nama_item
                      || `Item #${audit.id_item || '—'}`;
                    return (
                      <tr key={`${audit.sumber}-${audit.id_audit}`}>
                        <td>{formatAuditTime(audit.dilakukan_pada) || '—'}</td>
                        <td>{audit.sumber === 'master' ? 'Master stok' : 'Transaksi restok'}</td>
                        <td className="table-primary-cell">
                          {itemName}
                          <small>ID item: {audit.id_item || '—'}</small>
                        </td>
                        <td>
                          <span className={`audit-action audit-action--${audit.aksi}`}>
                            {audit.aksi}
                          </span>
                        </td>
                        <td>{audit.dilakukan_oleh || '—'}</td>
                        <td>
                          <details className="audit-change-details">
                            <summary>Lihat snapshot</summary>
                            <div className="audit-snapshot-grid">
                              <div>
                                <strong>Sebelum</strong>
                                <pre>{formatAuditSnapshot(audit.data_lama)}</pre>
                              </div>
                              <div>
                                <strong>Sesudah</strong>
                                <pre>{formatAuditSnapshot(audit.data_baru)}</pre>
                              </div>
                            </div>
                          </details>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={auditPage}
            pageCount={Math.max(1, Math.ceil(auditTotal / AUDIT_PAGE_SIZE))}
            pageSize={AUDIT_PAGE_SIZE}
            total={auditTotal}
            onPageChange={loadAudit}
          />
        </section>
      )}

      {canEdit && (showNewItemModal || editingItem || showBuyModal || editingTrx) && (
        <ModalStokObat
          mode={modalTab}
          modalError={modalError}
          savingId={savingId}
          activePetugas={activePetugas}
          items={items}
          newItemForm={newItemForm}
          setNewItemForm={setNewItemForm}
          onSubmitNewItem={submitNewItem}
          editingItem={editingItem}
          draftJumlah={draftJumlah}
          setDraftJumlah={setDraftJumlah}
          draftThreshold={draftThreshold}
          setDraftThreshold={setDraftThreshold}
          onUpdateStock={updateStock}
          buyForm={buyForm}
          setBuyForm={setBuyForm}
          onSubmitBuy={submitBuy}
          editingTrx={editingTrx}
          trxDraftQty={trxDraftQty}
          setTrxDraftQty={setTrxDraftQty}
          trxDraftNote={trxDraftNote}
          setTrxDraftNote={setTrxDraftNote}
          onSubmitEditTrx={submitEditTrx}
          onClose={closeStockModal}
          onChangeTab={changeModalTab}
        />
      )}

      {importPreview && (
        <div className="modal-backdrop" role="presentation">
          <section
            ref={importPreviewRef}
            className="edit-stock-card farmasi-import-preview"
            role="dialog"
            aria-modal="true"
            aria-labelledby="farmasi-import-preview-title"
          >
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">PERIKSA DATA</span>
                <h2 id="farmasi-import-preview-title">Pratinjau Unggah Stok</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={closeImportPreview}
                disabled={importing}
                aria-label="Tutup pratinjau file stok"
              >
                <X size={17} />
              </button>
            </div>
            <p className="farmasi-modal-context">
              {importFileName} · {importPreview.length} baris. Jumlah Stok akan menjadi stok akhir.
            </p>
            <div className="table-wrap farmasi-import-preview-table">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>Nama Obat / Alat</th>
                    <th>Jenis</th>
                    <th>Satuan</th>
                    <th>Jumlah Stok</th>
                    <th>Batas Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.slice(0, 10).map((row) => (
                    <tr key={row.id_item}>
                      <td>{row.id_item}</td>
                      <td>{row.nama_item}</td>
                      <td>{row.kategori === 'alkes' ? 'Alat Kesehatan' : 'Obat'}</td>
                      <td>{row.satuan}</td>
                      <td>{row.jumlah}</td>
                      <td>{row.stock_threshold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importPreview.length > 10 && (
              <p className="feature-hint">Menampilkan 10 baris pertama dari {importPreview.length} baris.</p>
            )}
            <div className="edit-stock-actions">
              <button type="button" className="btn-outline" onClick={closeImportPreview} disabled={importing}>
                Batal
              </button>
              <button type="button" className="btn-primary" onClick={confirmImport} disabled={importing}>
                {importing ? 'Menyimpan...' : 'Simpan Data Stok'}
              </button>
            </div>
          </section>
        </div>
      )}

    </AppShell>
  );
}

async function parseStockFile(file) {
  const extension = file.name.toLowerCase().split('.').pop();
  if (!['csv', 'xlsx', 'xls'].includes(extension)) {
    throw new Error('Pilih file CSV atau Excel (.xlsx).');
  }

  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: false });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  if (rows.length < 2) throw new Error('File stok harus memiliki judul kolom dan minimal satu baris data.');
  if (rows.length > 501) throw new Error('File stok maksimal memuat 500 baris data.');

  const headers = rows[0].map((header) => String(header).trim().toLocaleLowerCase('id-ID'));
  const requiredHeaders = ['id_item', 'nama_item', 'kategori', 'satuan', 'jumlah', 'stock_threshold'];
  const missingHeader = requiredHeaders.find((header) => !headers.includes(header));
  if (missingHeader) {
    throw new Error(`File stok belum memiliki kolom ${getImportHeaderLabel(missingHeader)}.`);
  }

  const indexes = Object.fromEntries(
    requiredHeaders.map((header) => [header, headers.indexOf(header)])
  ) as Record<string, number>;
  const importedIds = new Set();
  return rows.slice(1).map((row, index) => {
    const lineNumber = index + 2;
    const idItem = Number(row[indexes.id_item]);
    const namaItem = String(row[indexes.nama_item] ?? '').trim();
    const kategori = String(row[indexes.kategori] ?? '').trim().toLowerCase();
    const satuan = String(row[indexes.satuan] ?? '').trim();
    const quantity = Number(row[indexes.jumlah]);
    const stockThreshold = Number(row[indexes.stock_threshold]);
    if (!Number.isInteger(idItem) || idItem <= 0) {
      throw new Error(`Baris ${lineNumber}: Kode Item harus berupa angka yang valid.`);
    }
    if (!namaItem || namaItem.length > 150) {
      throw new Error(`Baris ${lineNumber}: Nama Obat / Alat wajib diisi (maksimal 150 karakter).`);
    }
    if (!['obat', 'alkes'].includes(kategori)) {
      throw new Error(`Baris ${lineNumber}: Jenis harus diisi dengan obat atau alkes.`);
    }
    if (!satuan || satuan.length > 30) {
      throw new Error(`Baris ${lineNumber}: Satuan wajib diisi (maksimal 30 karakter).`);
    }
    if (
      !Number.isInteger(quantity)
      || quantity < 0
      || quantity > 2147483647
      || !Number.isInteger(stockThreshold)
      || stockThreshold < 0
      || stockThreshold > 2147483647
    ) {
      throw new Error(`Baris ${lineNumber}: Jumlah Stok dan Batas Stok Minimum harus berupa bilangan bulat >= 0.`);
    }
    if (importedIds.has(idItem)) {
      throw new Error(`Baris ${lineNumber} mengulang Kode Item ${idItem}.`);
    }
    importedIds.add(idItem);
    return {
      id_item: idItem,
      nama_item: namaItem,
      kategori,
      satuan,
      jumlah: quantity,
      stock_threshold: stockThreshold,
    };
  });
}

function getImportHeaderLabel(header) {
  return {
    id_item: 'Kode Item',
    nama_item: 'Nama Obat / Alat Kesehatan',
    kategori: 'Jenis',
    satuan: 'Satuan',
    jumlah: 'Jumlah Stok',
    stock_threshold: 'Batas Stok Minimum',
  }[header] || header;
}
