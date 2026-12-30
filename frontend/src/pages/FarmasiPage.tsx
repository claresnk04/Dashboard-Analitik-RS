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
import { Button } from '../components/Button';
import ExportMenu from '../components/ExportMenu';
import ImportModal from '../components/ImportModal';
import ModalStokObat from '../components/ModalStokObat';
import PaginationControls from '../components/PaginationControls';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getStoredPetugas } from '../utils/auth';
import useAutoRefresh from '../hooks/useAutoRefresh';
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

const FARMASI_BUTTON_OUTLINE = 'inline-flex h-[34px] items-center gap-1.5 rounded-[7px] border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-gray-900 hover:border-gray-300 hover:bg-[#f9faf7] disabled:cursor-not-allowed disabled:opacity-60';
const FARMASI_BUTTON_PRIMARY = 'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#4d6b2a] bg-[#4d6b2a] px-[13px] text-xs font-semibold text-white hover:border-[#3f5922] hover:bg-[#3f5922] disabled:cursor-not-allowed disabled:opacity-60';
const FARMASI_TABLE_WRAP = 'w-full max-w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]';
const FARMASI_TABLE = 'w-full min-w-max border-collapse text-[13.5px] [&_th]:border-b [&_th]:border-[#e6eadd] [&_th]:bg-[#f9faf7] [&_th]:px-3 [&_th]:py-[11px] [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-gray-500 [&_td]:border-b [&_td]:border-[#e6eadd] [&_td]:px-3 [&_td]:py-[11px] [&_td]:text-left [&_tbody_tr:last-child_td]:border-b-0';
const FARMASI_SECTION = 'min-w-0 rounded-[10px] border border-slate-200 bg-white p-3.5 shadow-[0_2px_12px_rgba(17,24,39,0.05)]';
const FARMASI_STATUS_BASE = 'inline-flex w-fit max-w-full items-center rounded-full border px-2 py-1 text-[10px] font-bold leading-tight';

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
  const [showBulkImport, setShowBulkImport] = useState(false);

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

  useAutoRefresh(async () => {
    await reloadAll();
    if (activeTab === 'audit') await loadAudit(auditPage);
    await refreshNotifications();
  });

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

  const confirmBulkImport = async (rows) => {
    const items = rows.map((row) => ({
      id_item: Number(row.id_item),
      nama_item: String(row.nama_item || '').trim(),
      kategori: String(row.kategori || '').trim().toLowerCase(),
      satuan: String(row.satuan || '').trim(),
      jumlah: Number(row.jumlah),
      stock_threshold: Number(row.stock_threshold),
    }));
    const { data } = await apiClient.post('/farmasi/import', {
      items,
      petugas: activePetugas,
    });
    setNotice(data.pushWarnings?.length
      ? `${data.message} Web Push belum terkirim: ${data.pushWarnings.join(' ')}`
      : data.message);
    await Promise.all([reloadAll(), refreshNotifications()]);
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
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4 max-[480px]:mb-4 max-[480px]:gap-3">
        <div>
          <h1 className="mb-1 text-[22px] font-bold text-gray-900 max-[768px]:text-xl max-[480px]:text-lg">Farmasi &amp; Logistik</h1>
          <p className="m-0 text-[13.5px] text-gray-500 max-[480px]:text-[12.5px]">
            {canEdit
              ? 'Pantau dan perbarui stok obat serta alat kesehatan. Setiap perubahan tercatat otomatis.'
              : 'Pemantauan ketersediaan stok obat dan alat kesehatan.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className={FARMASI_BUTTON_OUTLINE} variant="outline" onClick={reloadAll} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Muat Ulang</span>
          </Button>
          <ExportMenu
            title="Farmasi dan Logistik"
            fileNamePrefix="laporan-farmasi-logistik"
            rows={filteredItems}
            columns={[
              { key: 'id_item', label: 'Kode Item' },
              { key: 'nama_item', label: 'Nama Obat/Alat' },
              { key: 'kategori', label: 'Jenis' },
              { key: 'satuan', label: 'Satuan' },
              { key: 'jumlah', label: 'Jumlah Stok' },
              { key: 'stock_threshold', label: 'Batas Stok Minimum' },
            ]}
            summary={{ 'Total jenis item': items.length, 'Stok kritis': criticalCount }}
          />
        </div>
      </div>

      {error && (
        <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {notice && <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#b9d9bd] bg-[#edf7ee] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#367349]" role="status">{notice}</div>}

      <section className="mb-2 grid grid-cols-2 gap-2 min-[720px]:grid-cols-3" aria-label="Ringkasan farmasi">
        <article className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Total Jenis Item</span>
          <strong className="text-[22px] font-bold tracking-tight text-gray-900">{loading ? '—' : items.length}</strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Obat dan alat kesehatan</span>
        </article>
        <article className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Total Stok</span>
          <strong className="text-[22px] font-bold tracking-tight text-gray-900">
            {loading ? '—' : totalQuantity.toLocaleString('id-ID')}
          </strong>
          <span className="text-[10.5px] leading-[1.4] text-[#77806b]">Akumulasi satuan stok</span>
        </article>
        <article className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(17,24,39,0.05)]">
          <span className="text-xs font-medium text-gray-500">Stok Kritis</span>
          <strong className="text-[22px] font-bold tracking-tight text-gray-900">{loading ? '—' : criticalCount}</strong>
          <span className={`${FARMASI_STATUS_BASE} ${
            criticalCount > 0
              ? 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]'
              : 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]'
          }`}>
            {criticalCount > 0 ? 'Perlu ditindaklanjuti' : 'Tidak ada stok kritis'}
          </span>
        </article>
      </section>
      <p className="mb-0 mt-2 text-[10.5px] leading-[1.45] text-[#78816f]">
        Data stok merupakan snapshot terkini; filter periode tidak mengubah persediaan.
      </p>

      <div className="my-4 flex w-fit max-w-full items-center gap-[3px] overflow-x-auto rounded-[10px] border border-slate-200 bg-[#f9faf7] p-1" role="tablist" aria-label="Tampilan data Farmasi">
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inventory'}
          className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[11px] font-semibold text-gray-500 hover:bg-[#eef3e6] hover:text-[#4d6b2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
            activeTab === 'inventory' ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : ''
          }`}
          variant="outline"
          size="sm"
          isActive={activeTab === 'inventory'}
          onClick={() => setActiveTab('inventory')}
        >
          Persediaan
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'transactions'}
          className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[11px] font-semibold text-gray-500 hover:bg-[#eef3e6] hover:text-[#4d6b2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
            activeTab === 'transactions' ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : ''
          }`}
          variant="outline"
          size="sm"
          isActive={activeTab === 'transactions'}
          onClick={() => setActiveTab('transactions')}
        >
          Riwayat Restok
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'audit'}
          className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[11px] font-semibold text-gray-500 hover:bg-[#eef3e6] hover:text-[#4d6b2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] ${
            activeTab === 'audit' ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : ''
          }`}
          variant="outline"
          size="sm"
          isActive={activeTab === 'audit'}
          onClick={() => setActiveTab('audit')}
        >
          <History size={14} />
          Riwayat Perubahan
        </Button>
      </div>

      {activeTab === 'inventory' && (
      <section className={FARMASI_SECTION}>
        <div className="mb-2.5 flex h-auto min-h-0 flex-none flex-wrap items-start justify-start gap-3">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">PERSEDIAAN</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">Stok Obat &amp; Alat Kesehatan</h2>
          </div>
        </div>

        <div className="my-4 mb-2.5 flex h-auto min-h-0 flex-none flex-wrap items-start justify-between gap-3">
          <label className="flex min-h-[38px] min-w-0 max-w-full flex-1 basis-[300px] items-center gap-2 rounded-[9px] border border-[#dfe5d6] bg-white px-[11px] text-[#77806b] focus-within:border-[#4d6b2a] focus-within:ring-2 focus-within:ring-[#4d6b2a]/10">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
               className="h-9 min-w-0 w-full border-0 bg-transparent text-[11px] text-[#30382a] outline-none placeholder:text-[#959c8b] focus:ring-0"
               placeholder="Cari nama obat, alat kesehatan, atau satuan..."
               aria-label="Cari obat atau alat kesehatan"
            />
          </label>
          <div className="flex min-w-0 max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-[3px] [-webkit-overflow-scrolling:touch]" role="group" aria-label="Filter stok farmasi">
            {INVENTORY_FILTERS.map((option) => (
              <Button
                key={option.value}
                type="button"
                className={`min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-semibold text-[#67705f] transition-colors hover:border-[#b9c9a7] hover:bg-[#f5f8f0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:text-[#a4aa9a] ${
                  filter === option.value ? 'border-[#45651e] bg-[#45651e] text-white hover:bg-[#45651e] hover:text-white' : 'border-[#dfe5d6] bg-white'
                }`}
                variant="outline"
                size="sm"
                isActive={filter === option.value}
                onClick={() => setFilter(option.value)}
                aria-pressed={filter === option.value}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <div className="flex min-w-0 flex-wrap items-center justify-start gap-2">
            {canEdit && (
              <>
                <Button
                  type="button"
                  className={FARMASI_BUTTON_PRIMARY}
                  variant="primary"
                  onClick={openNewItemModal}
                  disabled={importing}
                >
                  <PackagePlus size={14} />
                  <span>+ Tambah Obat</span>
                </Button>
                <Button
                  type="button"
                  className={FARMASI_BUTTON_OUTLINE}
                  variant="outline"
                  onClick={openBuyModal}
                  disabled={items.length === 0 || importing}
                  title={items.length === 0 ? 'Tambahkan obat terlebih dahulu untuk melakukan restok.' : 'Tambah stok obat'}
                  aria-label={items.length === 0 ? 'Restok belum tersedia karena belum ada obat' : 'Restok'}
                >
                  <ShoppingCart size={14} />
                  <span>Restok</span>
                </Button>
                <Button
                  type="button"
                  className={FARMASI_BUTTON_OUTLINE}
                  variant="outline"
                  onClick={() => setShowBulkImport(true)}
                  disabled={importing}
                >
                  <Upload size={14} />
                  <span>Impor Data</span>
                </Button>
              </>
            )}
            {canEdit && (
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                className="sr-only"
                onChange={importCsv}
                aria-label="Pilih file stok"
              />
            )}
          </div>
          {canEdit && (
            <div className="mt-[7px] flex flex-wrap items-center gap-x-4 gap-y-2 text-[10.5px] leading-[1.35] text-gray-500">
              {!loading && items.length === 0 && (
                <span role="status">Tambahkan obat terlebih dahulu sebelum melakukan restok.</span>
              )}
              <span>Format unggah: CSV atau Excel. Jumlah stok akan menggantikan stok saat ini.</span>
            </div>
          )}
        </div>

        <div className={FARMASI_TABLE_WRAP}>
          <table className={`${FARMASI_TABLE} min-w-[760px]`}>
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
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">Memuat data stok...</td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className="px-3.5 py-7 text-center text-[#737c68]">
                    {items.length === 0 ? 'Belum ada data logistik obat.' : 'Tidak ada data yang cocok.'}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const status = getStockStatus(item);
                  const isSaving = savingId === item.id_item;
                  return (
                    <tr key={item.id_item}>
                      <td className="font-semibold text-[#293320]">{item.nama_item}</td>
                      <td><span className="rounded-full bg-[#f1f4ec] px-[7px] py-[3px] text-[9.5px] font-bold capitalize text-[#5e6e4b]">{item.kategori}</span></td>
                      <td className="tabular-nums">
                        <strong>{item.jumlah}</strong> {item.satuan}
                      </td>
                      <td>{item.stock_threshold} {item.satuan}</td>
                      <td>
                        <span className={`${FARMASI_STATUS_BASE} ${
                          status === 'kritis'
                            ? 'border-[#edc2b7] bg-[#fdf0ed] text-[#9f3f36]'
                            : status === 'waspada'
                              ? 'border-[#efd69a] bg-[#fff8e8] text-[#996b19]'
                              : 'border-[#b9d9bd] bg-[#edf7ee] text-[#367349]'
                        }`}>
                          {status === 'kritis' ? 'Kritis' : status === 'waspada' ? 'Waspada' : 'Aman'}
                        </span>
                      </td>
                      <td className="text-xs leading-[1.3] text-gray-900">
                        <span>{item.updated_by || item.created_by || '—'}</span>
                        {item.updated_at && (
                          <small className="block text-[10.5px] text-gray-500">{formatAuditTime(item.updated_at)}</small>
                        )}
                      </td>
                      {canEdit && (
                        <td>
                          <div className="inline-flex items-center gap-[5px]">
                            <Button
                              type="button"
                              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                              variant="secondary"
                              size="icon"
                              onClick={() => updateStock(item, Math.max(0, Number(item.jumlah) - 1))}
                              disabled={isSaving || Number(item.jumlah) <= 0}
                              aria-label={`Kurangi stok ${item.nama_item}`}
                              title="Kurangi satu"
                            >
                              <Minus size={14} />
                            </Button>
                            <Button
                              type="button"
                              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#536244] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                              variant="secondary"
                              size="icon"
                              onClick={() => updateStock(item, Number(item.jumlah) + 1)}
                              disabled={isSaving}
                              aria-label={`Tambah stok ${item.nama_item}`}
                              title="Tambah satu"
                            >
                              <Plus size={14} />
                            </Button>
                            <Button
                              type="button"
                              className="ml-0.5 inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-45"
                              variant="outline"
                              size="icon"
                              onClick={() => startEdit(item)}
                              disabled={isSaving}
                              aria-label={`Edit stok ${item.nama_item}`}
                              title="Edit stok dan batas minimum"
                            >
                              <Pencil size={14} />
                            </Button>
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
          <p className="mb-0 mt-2 text-[10.5px] leading-[1.45] text-[#78816f]">
                File stok harus berisi Kode Item dan Jumlah Stok. Status waspada berarti stok
                berada di atas batas minimum hingga 1,5 kali batas minimum.
          </p>
        )}
      </section>
      )}

      {/* Riwayat restok (audit trail) */}
      {activeTab === 'transactions' && (
      <section className={FARMASI_SECTION}>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">RIWAYAT PERUBAHAN</span>
            <h2 className="m-0 text-sm font-bold text-gray-900">
              <History size={15} className="mr-1 inline align-[-2px]" />
              Riwayat Restok
            </h2>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2.5">
            <span className="text-[10px] font-semibold text-[#7a8371]">{transactionTotal} transaksi</span>
            <Button
              type="button"
              className={FARMASI_BUTTON_OUTLINE}
              variant="outline"
              onClick={exportRestockCsv}
              disabled={trxLoading || transactionExporting || transactionTotal === 0}
              title={transactionTotal === 0 ? 'Belum ada riwayat restok untuk diunduh.' : 'Unduh seluruh riwayat restok'}
            >
              <Download size={14} />
              <span>{transactionExporting ? 'Menyiapkan...' : 'Unduh Riwayat Restok'}</span>
            </Button>
          </div>
        </div>

        <div className={FARMASI_TABLE_WRAP}>
          <table className={FARMASI_TABLE}>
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
                  <td colSpan={canEdit ? 6 : 5} className="px-3.5 py-7 text-center text-[#737c68]">Memuat riwayat transaksi...</td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="px-3.5 py-7 text-center text-[#737c68]">
                    Belum ada riwayat restok.
                  </td>
                </tr>
              ) : (
                transactions.map((trx) => (
                  <tr key={trx.id_transaksi}>
                    <td>{String(trx.tanggal).slice(0, 10)}</td>
                    <td className="font-semibold text-[#293320]">{trx.nama_item}</td>
                    <td><strong>+{trx.jumlah}</strong> {trx.satuan}</td>
                    <td>{trx.keterangan || 'Restok'}</td>
                    <td className="text-xs leading-[1.3] text-gray-900">
                      <span>
                        Dicatat oleh: {trx.created_by || '—'}
                      </span>
                      <small className="block text-[10.5px] text-gray-500">
                        {formatAuditTime(trx.created_at)
                          ? `Waktu dicatat: ${formatAuditTime(trx.created_at)}`
                          : 'Waktu dicatat: —'}
                      </small>
                      <span className="mt-[5px] block">
                        {wasTransactionEdited(trx) && trx.updated_by
                          ? `Diubah oleh: ${trx.updated_by}`
                          : 'Belum pernah diedit'}
                      </span>
                      <small className="block text-[10.5px] text-gray-500">
                        {wasTransactionEdited(trx)
                          ? `Waktu diubah: ${formatAuditTime(trx.updated_at)}`
                          : 'Waktu diubah: —'}
                      </small>
                    </td>
                    {canEdit && (
                      <td>
                        <Button
                          type="button"
                          className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[7px] border border-[#dce3d3] bg-white text-[#45651e] hover:border-[#b9c9a7] hover:bg-[#f4f7ef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a]"
                          variant="outline"
                          size="icon"
                          onClick={() => startEditTrx(trx)}
                           aria-label={`Edit restok ${trx.id_transaksi}`}
                           title="Edit jumlah restok"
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
          page={transactionPage}
          pageCount={Math.max(1, Math.ceil(transactionTotal / TRANSACTION_PAGE_SIZE))}
          pageSize={TRANSACTION_PAGE_SIZE}
          total={transactionTotal}
          onPageChange={loadTransactions}
        />
      </section>
      )}

      {activeTab === 'audit' && (
        <section className={FARMASI_SECTION}>
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">RIWAYAT PERUBAHAN PERMANEN</span>
              <h2 className="m-0 text-sm font-bold text-gray-900">
                <History size={15} className="mr-1 inline align-[-2px]" />
                Riwayat Perubahan Farmasi
              </h2>
            </div>
            <span className="text-[10px] font-semibold text-[#7a8371]">{auditTotal} perubahan</span>
          </div>

          <div className="mb-3.5 flex flex-wrap items-end gap-2.5 rounded-[9px] border border-slate-200 bg-[#eef3e6] p-2.5" aria-label="Filter riwayat perubahan Farmasi">
            <label className="flex min-w-[150px] flex-col gap-[5px] text-[10.5px] font-bold text-gray-500">
              <span>Sumber</span>
              <select
                className="min-h-[34px] rounded-[7px] border border-slate-200 bg-white px-[9px] py-1.5 text-[11.5px] font-normal text-gray-900 focus:border-[#4d6b2a] focus:outline-none focus:ring-2 focus:ring-[#4d6b2a]/15"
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
            <label className="flex min-w-[150px] flex-col gap-[5px] text-[10.5px] font-bold text-gray-500">
              <span>Aksi</span>
              <select
                className="min-h-[34px] rounded-[7px] border border-slate-200 bg-white px-[9px] py-1.5 text-[11.5px] font-normal text-gray-900 focus:border-[#4d6b2a] focus:outline-none focus:ring-2 focus:ring-[#4d6b2a]/15"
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
            <label className="flex min-w-[150px] flex-1 basis-[190px] flex-col gap-[5px] text-[10.5px] font-bold text-gray-500">
              <span>Actor</span>
              <input
                className="min-h-[34px] rounded-[7px] border border-slate-200 bg-white px-[9px] py-1.5 text-[11.5px] font-normal text-gray-900 focus:border-[#4d6b2a] focus:outline-none focus:ring-2 focus:ring-[#4d6b2a]/15"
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
            <Button
              type="button"
              className={FARMASI_BUTTON_OUTLINE}
              variant="outline"
              onClick={() => loadAudit(auditPage)}
              disabled={auditLoading}
            >
              <RefreshCw size={14} className={auditLoading ? 'animate-spin' : ''} />
              Muat Ulang
            </Button>
          </div>

          {auditError && (
            <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
              <AlertCircle size={16} />
              <span>{auditError}</span>
            </div>
          )}

          <div className={FARMASI_TABLE_WRAP}>
            <table className={`${FARMASI_TABLE} min-w-[900px]`}>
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
                    <td colSpan={6} className="px-3.5 py-7 text-center text-[#737c68]">Memuat riwayat perubahan Farmasi...</td>
                  </tr>
                ) : auditRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3.5 py-7 text-center text-[#737c68]">Belum ada riwayat perubahan yang sesuai filter.</td>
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
                        <td className="font-semibold text-[#293320]">
                          {itemName}
                          <small className="mt-[3px] block text-[10px] font-normal text-gray-500">ID item: {audit.id_item || '—'}</small>
                        </td>
                        <td>
                          <span className={`inline-flex rounded-full px-[7px] py-[3px] text-[10.5px] font-bold capitalize ${
                            audit.aksi === 'tambah'
                              ? 'bg-[#e5f4e9] text-[#286642]'
                              : audit.aksi === 'ubah'
                                ? 'bg-[#fff3d5] text-[#805d13]'
                                : 'bg-[#fde9e7] text-[#9a3a32]'
                          }`}>
                            {audit.aksi}
                          </span>
                        </td>
                        <td>{audit.dilakukan_oleh || '—'}</td>
                        <td>
                          <details>
                            <summary className="cursor-pointer text-[11px] font-bold text-[#4d6b2a]">Lihat snapshot</summary>
                            <div className="mt-2 grid min-w-[380px] grid-cols-2 gap-2">
                              <div>
                                <strong className="text-[10.5px] text-gray-500">Sebelum</strong>
                                <pre className="my-1 max-h-[150px] max-w-[260px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-[#eef3e6] p-[7px] text-[9.5px] leading-[1.35] text-gray-900">{formatAuditSnapshot(audit.data_lama)}</pre>
                              </div>
                              <div>
                                <strong className="text-[10.5px] text-gray-500">Sesudah</strong>
                                <pre className="my-1 max-h-[150px] max-w-[260px] overflow-auto whitespace-pre-wrap break-words rounded-md border border-slate-200 bg-[#eef3e6] p-[7px] text-[9.5px] leading-[1.35] text-gray-900">{formatAuditSnapshot(audit.data_baru)}</pre>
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
        <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-900/40 p-3 sm:p-4" role="presentation">
          <section
            ref={importPreviewRef}
            className="max-h-[min(90dvh,760px)] w-full max-w-[760px] min-w-0 overflow-y-auto rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_18px_50px_rgba(24,31,18,0.2)]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="farmasi-import-preview-title"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">PERIKSA DATA</span>
                <h2 id="farmasi-import-preview-title" className="m-0 text-lg font-bold text-[#293320]">Pratinjau Unggah Stok</h2>
              </div>
              <Button
                type="button"
                className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[#c5ccb8] bg-white text-gray-600 hover:bg-[#f9faf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-50"
                variant="secondary"
                size="icon"
                onClick={closeImportPreview}
                disabled={importing}
                aria-label="Tutup pratinjau file stok"
              >
                <X size={17} />
              </Button>
            </div>
            <p className="mb-3 mt-0 text-[11.5px] leading-[1.4] text-gray-500">
              {importFileName} · {importPreview.length} baris. Jumlah Stok akan menjadi stok akhir.
            </p>
            <div className="my-3 max-h-[300px] overflow-auto rounded-lg border border-slate-200">
              <table className={`${FARMASI_TABLE} min-w-[650px]`}>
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
              <p className="mb-0 mt-2 text-[10.5px] leading-[1.45] text-[#78816f]">Menampilkan 10 baris pertama dari {importPreview.length} baris.</p>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
              <Button type="button" className={FARMASI_BUTTON_OUTLINE} variant="outline" onClick={closeImportPreview} disabled={importing}>
                Batal
              </Button>
              <Button type="button" className={FARMASI_BUTTON_PRIMARY} variant="primary" onClick={confirmImport} disabled={importing}>
                {importing ? 'Menyimpan...' : 'Simpan Data Stok'}
              </Button>
            </div>
          </section>
        </div>
      )}

      <ImportModal
        open={showBulkImport && canEdit}
        title="Impor Stok Farmasi"
        templateColumns={['id_item', 'nama_item', 'kategori', 'satuan', 'jumlah', 'stock_threshold']}
        requiredColumns={['id_item', 'nama_item', 'kategori', 'satuan', 'jumlah', 'stock_threshold']}
        sampleRow={{
          id_item: 1,
          nama_item: 'Contoh Obat',
          kategori: 'obat',
          satuan: 'tablet',
          jumlah: 100,
          stock_threshold: 20,
        }}
        onClose={() => setShowBulkImport(false)}
        onConfirmImport={confirmBulkImport}
      />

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
