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
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { getStoredPetugas } from '../utils/auth';

const INVENTORY_FILTERS = [
  { value: 'semua', label: 'Semua' },
  { value: 'kritis', label: 'Kritis' },
  { value: 'waspada', label: 'Waspada' },
  { value: 'obat', label: 'Obat' },
  { value: 'alkes', label: 'Alkes' },
];

function getStockStatus(item) {
  const quantity = Number(item.jumlah);
  const bufferStock = Number(item.stock_threshold);
  if (quantity <= bufferStock) return 'kritis';
  if (quantity <= bufferStock * 1.5) return 'waspada';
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

  const [items, setItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [trxLoading, setTrxLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalError, setModalError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('semua');
  const [savingId, setSavingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [modalTab, setModalTab] = useState('add');

  // Modal UPDATE ADD (opname / edit stok & buffer stock)
  const [editingItem, setEditingItem] = useState(null);
  const [draftJumlah, setDraftJumlah] = useState('');
  const [draftBuffer, setDraftBuffer] = useState('');

  // Modal CREATE ADD (item baru)
  const [showNewItemModal, setShowNewItemModal] = useState(false);
  const [newItemForm, setNewItemForm] = useState({
    nama_item: '',
    kategori: 'obat',
    satuan: 'strip',
    jumlah: '0',
    buffer_stock: '10',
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

  const loadTransactions = useCallback(async () => {
    setTrxLoading(true);
    try {
      const { data } = await apiClient.get('/farmasi/transaksi');
      setTransactions(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      if (err.response?.status === 401) return;
      // Jangan timpa error utama bila tabel riwayat belum siap
      console.warn('Gagal memuat riwayat pembelian:', err.message);
    } finally {
      setTrxLoading(false);
    }
  }, []);

  const reloadAll = useCallback(async () => {
    await Promise.all([loadFarmasi(), loadTransactions()]);
  }, [loadFarmasi, loadTransactions]);

  useEffect(() => {
    reloadAll();
  }, [reloadAll]);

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
      buffer_stock: '10',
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
    const bufferStock = Number(newItemForm.buffer_stock);

    if (!namaItem || !satuan) {
      setModalError('Nama obat/alat dan satuan wajib diisi.');
      return;
    }
    if (!Number.isInteger(jumlah) || jumlah < 0 || !Number.isInteger(bufferStock) || bufferStock < 0) {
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
        buffer_stock: bufferStock,
        petugas: activePetugas,
      });
      setShowNewItemModal(false);
      setNewItemForm({
        nama_item: '',
        kategori: 'obat',
        satuan: 'strip',
        jumlah: '0',
        buffer_stock: '10',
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
  const updateStock = async (item, quantity, nextBufferStock = undefined) => {
    const parsed = Number(quantity);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setModalError('Jumlah stok harus berupa bilangan bulat >= 0.');
      return false;
    }

    const payload = { jumlah: parsed, petugas: activePetugas };
    if (nextBufferStock !== undefined && nextBufferStock !== '') {
      const parsedBuffer = Number(nextBufferStock);
      if (!Number.isInteger(parsedBuffer) || parsedBuffer < 0) {
        setModalError('Batas stok minimum harus berupa bilangan bulat >= 0.');
        return false;
      }
      payload.buffer_stock = parsedBuffer;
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
    setImporting(true);
    setError('');
    setNotice('');
    try {
      const rows = parseStockCsv(await file.text());
      const { data } = await apiClient.post('/farmasi/import', {
        items: rows,
        petugas: activePetugas,
      });
      setNotice(data.pushWarnings?.length
        ? `${data.message} Web Push belum terkirim: ${data.pushWarnings.join(' ')}`
        : data.message);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal membaca atau mengunggah file stok.'
      );
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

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

  const startEdit = (item) => {
    setModalTab('add');
    setShowNewItemModal(false);
    setShowBuyModal(false);
    setEditingTrx(null);
    setEditingItem(item);
    setDraftJumlah(String(item.jumlah));
    setDraftBuffer(String(item.stock_threshold));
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

      <section className="pwa-section-card pharmacy-inventory-section">
        <div className="pwa-section-header pharmacy-table-heading">
          <div>
            <span className="section-eyebrow">PERSEDIAAN</span>
            <h2 className="pwa-section-title">Stok Obat &amp; Alat Kesehatan</h2>
          </div>
          <div className="inventory-toolbar-actions">
            {canEdit && (
              <>
                <button
                  type="button"
                  className="btn-outline"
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
                accept=".csv,text/csv"
                className="visually-hidden"
                onChange={importCsv}
                aria-label="Pilih file stok"
              />
            )}
            {canEdit && !loading && items.length === 0 && (
              <span className="inventory-action-hint" role="status">
                Tambahkan obat terlebih dahulu sebelum melakukan restok.
              </span>
            )}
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

        <div className="table-wrap">
          <table className="data-table inventory-table">
            <thead>
              <tr>
                <th>Nama Obat / Alat Kesehatan</th>
                <th>Kategori</th>
                <th>Stok</th>
                <th>Batas Stok Minimum</th>
                <th>Status</th>
                <th>Audit Terakhir</th>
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

      {/* Riwayat restok (audit trail) */}
      <section className="pwa-section-card pharmacy-inventory-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">RIWAYAT &amp; AUDIT TRAIL</span>
            <h2 className="pwa-section-title">
              <History size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Riwayat Restok
            </h2>
          </div>
          <span className="table-count">{transactions.length} transaksi</span>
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
                      <span>{trx.updated_by || trx.created_by || '—'}</span>
                      {trx.updated_at && <small>{formatAuditTime(trx.updated_at)}</small>}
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
      </section>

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
          draftBuffer={draftBuffer}
          setDraftBuffer={setDraftBuffer}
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

    </AppShell>
  );
}

function splitCsvRow(line) {
  const fields = [];
  let value = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === ',' && !quoted) {
      fields.push(value.trim());
      value = '';
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error('File stok memiliki tanda kutip yang tidak berpasangan.');
  fields.push(value.trim());
  return fields;
}

function parseStockCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length < 2) throw new Error('File stok harus memiliki judul kolom dan minimal satu baris data.');
  if (lines.length > 501) throw new Error('File stok maksimal memuat 500 baris data.');
  const headers = splitCsvRow(lines[0]).map((header) => header.toLocaleLowerCase('id-ID'));
  const idIndex = headers.indexOf('id_item');
  const quantityIndex = headers.indexOf('jumlah');
  if (idIndex < 0 || quantityIndex < 0) {
    throw new Error('File stok wajib memiliki kolom Kode Item dan Jumlah Stok.');
  }

  const importedIds = new Set();
  return lines.slice(1).map((line, index) => {
    const fields = splitCsvRow(line);
    const idItem = Number(fields[idIndex]);
    const quantity = Number(fields[quantityIndex]);
    if (!Number.isInteger(idItem) || idItem <= 0 || !Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`Baris ${index + 2} harus memiliki Kode Item valid dan Jumlah Stok berupa bilangan bulat >= 0.`);
    }
    if (importedIds.has(idItem)) {
      throw new Error(`Baris ${index + 2} mengulang Kode Item ${idItem}.`);
    }
    importedIds.add(idItem);
    return { id_item: idItem, jumlah: quantity };
  });
}
