import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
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
    keterangan: 'Pembelian / Restok',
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

  // 1. CREATE ADD
  const submitNewItem = async (event) => {
    event.preventDefault();
    const namaItem = newItemForm.nama_item.trim();
    const satuan = newItemForm.satuan.trim();
    const jumlah = Number(newItemForm.jumlah);
    const bufferStock = Number(newItemForm.buffer_stock);

    if (!namaItem || !satuan) {
      setModalError('Nama item dan satuan wajib diisi.');
      return;
    }
    if (!Number.isInteger(jumlah) || jumlah < 0 || !Number.isInteger(bufferStock) || bufferStock < 0) {
      setModalError('Stok awal dan Buffer Stock harus bilangan bulat >= 0.');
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
        ? `Item ditambahkan, tetapi Web Push belum terkirim: ${data.push.warning}`
        : `Item "${namaItem}" berhasil ditambahkan oleh ${activePetugas}.`);
      await Promise.all([reloadAll(), refreshNotifications()]);
    } catch (err) {
      if (err.response?.status === 401) return;
      setModalError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menambahkan item baru.'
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
        setModalError('Buffer Stock harus berupa bilangan bulat >= 0.');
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

  // 3. CREATE BUY (Pembelian / Restok)
  const submitBuy = async (event) => {
    event.preventDefault();
    const item = items.find((entry) => String(entry.id_item) === buyForm.id_item);
    const quantity = Number(buyForm.jumlah_beli);
    if (!item || !Number.isInteger(quantity) || quantity <= 0) {
      setModalError('Pilih item dan masukkan jumlah pembelian berupa bilangan bulat > 0.');
      return;
    }

    setSavingId(item.id_item);
    setModalError('');
    setNotice('');
    try {
      await apiClient.post('/farmasi/buy', {
        id_item: item.id_item,
        jumlah_beli: quantity,
        keterangan: buyForm.keterangan.trim() || 'Pembelian / Restok',
        petugas: activePetugas,
      });
      setShowBuyModal(false);
      setBuyForm({ id_item: '', jumlah_beli: '', keterangan: 'Pembelian / Restok' });
      setNotice(`Pembelian +${quantity} ${item.satuan} "${item.nama_item}" dicatat oleh ${activePetugas}.`);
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

  // 4. UPDATE BUY (Koreksi transaksi pembelian)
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
          : err.response.data?.message || 'Gagal membaca atau mengimpor CSV.'
      );
    } finally {
      setImporting(false);
      event.target.value = '';
    }
  };

  const startEdit = (item) => {
    setEditingItem(item);
    setDraftJumlah(String(item.jumlah));
    setDraftBuffer(String(item.stock_threshold));
    setModalError('');
  };

  const startEditTrx = (trx) => {
    setEditingTrx(trx);
    setTrxDraftQty(String(trx.jumlah));
    setTrxDraftNote(trx.keterangan || '');
    setModalError('');
  };

  return (
    <AppShell canEdit={canEdit}>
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
          {canEdit && (
            <div className="inventory-toolbar-actions">
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  setModalError('');
                  setShowNewItemModal(true);
                }}
                disabled={importing}
              >
                <PackagePlus size={14} />
                <span>Item Baru</span>
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  setModalError('');
                  setBuyForm({
                    id_item: items[0] ? String(items[0].id_item) : '',
                    jumlah_beli: '',
                    keterangan: 'Pembelian / Restok',
                  });
                  setShowBuyModal(true);
                }}
                disabled={items.length === 0 || importing}
              >
                <ShoppingCart size={14} />
                <span>Restok / Beli</span>
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={() => csvInputRef.current?.click()}
                disabled={importing}
              >
                <Upload size={14} />
                <span>{importing ? 'Mengimpor...' : 'Import CSV'}</span>
              </button>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="visually-hidden"
                onChange={importCsv}
                aria-label="Pilih file CSV stok"
              />
            </div>
          )}
        </div>

        <div className="inventory-toolbar">
          <label className="inventory-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama item, kategori, atau satuan..."
              aria-label="Cari item farmasi"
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
                <th>Nama Item</th>
                <th>Kategori</th>
                <th>Stok</th>
                <th>Buffer Stock</th>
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
                    {items.length === 0 ? 'Belum ada data logistik obat.' : 'Tidak ada item yang cocok.'}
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
                              title="Edit stok & Buffer Stock"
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
            CSV menggunakan kolom <code>id_item</code> dan <code>jumlah</code>. Waspada berarti stok
            di atas Buffer Stock hingga 1,5 kali Buffer Stock.
          </p>
        )}
      </section>

      {/* Riwayat Pembelian / Stok Masuk (Audit Trail + Koreksi UPDATE BUY) */}
      <section className="pwa-section-card pharmacy-inventory-section">
        <div className="pwa-section-header">
          <div>
            <span className="section-eyebrow">RIWAYAT &amp; AUDIT TRAIL</span>
            <h2 className="pwa-section-title">
              <History size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Riwayat Pembelian / Stok Masuk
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
                {canEdit && <th>Koreksi</th>}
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
                    Belum ada riwayat pembelian / stok masuk.
                  </td>
                </tr>
              ) : (
                transactions.map((trx) => (
                  <tr key={trx.id_transaksi}>
                    <td>{String(trx.tanggal).slice(0, 10)}</td>
                    <td className="table-primary-cell">{trx.nama_item}</td>
                    <td><strong>+{trx.jumlah}</strong> {trx.satuan}</td>
                    <td>{trx.keterangan || 'Pembelian / Restok'}</td>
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
                          aria-label={`Koreksi transaksi ${trx.id_transaksi}`}
                          title="Koreksi jumlah pembelian"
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

      {/* Modal 1: CREATE ADD (Item Baru) */}
      {canEdit && showNewItemModal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId !== 'new') {
              setShowNewItemModal(false);
            }
          }}
        >
          <section className="edit-stock-card" role="dialog" aria-modal="true" aria-labelledby="new-item-title">
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">CREATE ADD</span>
                <h2 id="new-item-title">Tambah Obat / Alkes Baru</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowNewItemModal(false)}
                disabled={savingId === 'new'}
                aria-label="Tutup form item baru"
              >
                <X size={17} />
              </button>
            </div>
            {modalError && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={submitNewItem} className="farmasi-modal-form">
              <div>
                <label className="form-label" htmlFor="new-item-name">Nama Item</label>
                <input
                  id="new-item-name"
                  type="text"
                  className="form-input stock-modal-input"
                  value={newItemForm.nama_item}
                  onChange={(e) => setNewItemForm((p) => ({ ...p, nama_item: e.target.value }))}
                  placeholder="Misal: Cefixime 100mg"
                  required
                  autoFocus
                />
              </div>
              <div className="farmasi-form-row">
                <div>
                  <label className="form-label" htmlFor="new-item-category">Kategori</label>
                  <select
                    id="new-item-category"
                    className="form-input stock-modal-input"
                    value={newItemForm.kategori}
                    onChange={(e) => setNewItemForm((p) => ({ ...p, kategori: e.target.value }))}
                  >
                    <option value="obat">Obat</option>
                    <option value="alkes">Alkes</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" htmlFor="new-item-unit">Satuan</label>
                  <input
                    id="new-item-unit"
                    type="text"
                    className="form-input stock-modal-input"
                    value={newItemForm.satuan}
                    onChange={(e) => setNewItemForm((p) => ({ ...p, satuan: e.target.value }))}
                    placeholder="strip / box / pcs"
                    required
                  />
                </div>
              </div>
              <div className="farmasi-form-row">
                <div>
                  <label className="form-label" htmlFor="new-item-qty">Stok Awal</label>
                  <input
                    id="new-item-qty"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input stock-modal-input"
                    value={newItemForm.jumlah}
                    onChange={(e) => setNewItemForm((p) => ({ ...p, jumlah: e.target.value }))}
                    required
                  />
                </div>
                <div>
                  <label className="form-label" htmlFor="new-item-buffer">Buffer Stock</label>
                  <input
                    id="new-item-buffer"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input stock-modal-input"
                    value={newItemForm.buffer_stock}
                    onChange={(e) => setNewItemForm((p) => ({ ...p, buffer_stock: e.target.value }))}
                    required
                  />
                </div>
              </div>
              <p className="audit-preview-note">Dicatat sebagai: <strong>{activePetugas}</strong></p>
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowNewItemModal(false)}
                  disabled={savingId === 'new'}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary edit-stock-submit" disabled={savingId === 'new'}>
                  {savingId === 'new' ? 'Menyimpan...' : 'Simpan Item Baru'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal 2: UPDATE ADD (Ubah Stok & Buffer Stock) */}
      {editingItem && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId !== editingItem.id_item) {
              setEditingItem(null);
            }
          }}
        >
          <section className="edit-stock-card" role="dialog" aria-modal="true" aria-labelledby="edit-stock-title">
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">UPDATE ADD</span>
                <h2 id="edit-stock-title">Ubah / Opname Stok</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setEditingItem(null)}
                disabled={savingId === editingItem.id_item}
                aria-label="Tutup form ubah stok"
              >
                <X size={17} />
              </button>
            </div>
            <p className="edit-stock-item-name">{editingItem.nama_item}</p>
            {modalError && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                updateStock(editingItem, draftJumlah, draftBuffer);
              }}
              className="farmasi-modal-form"
            >
              <div>
                <label className="form-label" htmlFor="edit-stock-quantity">
                  Jumlah stok ({editingItem.satuan})
                </label>
                <input
                  id="edit-stock-quantity"
                  type="number"
                  min="0"
                  step="1"
                  className="form-input stock-modal-input"
                  value={draftJumlah}
                  onChange={(event) => setDraftJumlah(event.target.value)}
                  autoFocus
                  disabled={savingId === editingItem.id_item}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="edit-buffer-stock">
                  Buffer Stock ({editingItem.satuan})
                </label>
                <input
                  id="edit-buffer-stock"
                  type="number"
                  min="0"
                  step="1"
                  className="form-input stock-modal-input"
                  value={draftBuffer}
                  onChange={(event) => setDraftBuffer(event.target.value)}
                  disabled={savingId === editingItem.id_item}
                />
              </div>
              <p className="audit-preview-note">Diperbarui oleh: <strong>{activePetugas}</strong></p>
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setEditingItem(null)}
                  disabled={savingId === editingItem.id_item}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="btn-primary edit-stock-submit"
                  disabled={savingId === editingItem.id_item}
                >
                  {savingId === editingItem.id_item ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal 3: CREATE BUY (Pembelian / Restok Baru) */}
      {canEdit && showBuyModal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId === null) {
              setShowBuyModal(false);
            }
          }}
        >
          <section className="edit-stock-card" role="dialog" aria-modal="true" aria-labelledby="buy-stock-title">
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">CREATE BUY</span>
                <h2 id="buy-stock-title">Pembelian / Restok</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowBuyModal(false)}
                disabled={savingId !== null}
                aria-label="Tutup form pembelian"
              >
                <X size={17} />
              </button>
            </div>
            {modalError && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={submitBuy} className="farmasi-modal-form">
              <div>
                <label className="form-label" htmlFor="buy-stock-item">Item</label>
                <select
                  id="buy-stock-item"
                  className="form-input stock-modal-input"
                  value={buyForm.id_item}
                  onChange={(event) => setBuyForm((p) => ({ ...p, id_item: event.target.value }))}
                  required
                  disabled={savingId !== null}
                >
                  {items.map((item) => (
                    <option key={item.id_item} value={item.id_item}>
                      {item.nama_item} · {item.jumlah} {item.satuan}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label" htmlFor="buy-stock-quantity">Jumlah Pembelian</label>
                <input
                  id="buy-stock-quantity"
                  type="number"
                  min="1"
                  step="1"
                  className="form-input stock-modal-input"
                  value={buyForm.jumlah_beli}
                  onChange={(event) => setBuyForm((p) => ({ ...p, jumlah_beli: event.target.value }))}
                  required
                  autoFocus
                  disabled={savingId !== null}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="buy-stock-note">Keterangan</label>
                <input
                  id="buy-stock-note"
                  type="text"
                  className="form-input stock-modal-input"
                  value={buyForm.keterangan}
                  onChange={(event) => setBuyForm((p) => ({ ...p, keterangan: event.target.value }))}
                  placeholder="Misal: Restok Supplier"
                  disabled={savingId !== null}
                />
              </div>
              <p className="audit-preview-note">Dicatat sebagai: <strong>{activePetugas}</strong></p>
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowBuyModal(false)}
                  disabled={savingId !== null}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary edit-stock-submit" disabled={savingId !== null}>
                  {savingId !== null ? 'Menyimpan...' : 'Simpan Pembelian'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Modal 4: UPDATE BUY (Koreksi Transaksi Pembelian) */}
      {canEdit && editingTrx && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId === null) {
              setEditingTrx(null);
            }
          }}
        >
          <section className="edit-stock-card" role="dialog" aria-modal="true" aria-labelledby="edit-trx-title">
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">UPDATE BUY</span>
                <h2 id="edit-trx-title">Koreksi Pembelian #{editingTrx.id_transaksi}</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setEditingTrx(null)}
                disabled={savingId !== null}
                aria-label="Tutup form koreksi transaksi"
              >
                <X size={17} />
              </button>
            </div>
            <p className="edit-stock-item-name">
              {editingTrx.nama_item} (sebelumnya +{editingTrx.jumlah} {editingTrx.satuan})
            </p>
            {modalError && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={submitEditTrx} className="farmasi-modal-form">
              <div>
                <label className="form-label" htmlFor="edit-trx-qty">
                  Jumlah Baru ({editingTrx.satuan})
                </label>
                <input
                  id="edit-trx-qty"
                  type="number"
                  min="1"
                  step="1"
                  className="form-input stock-modal-input"
                  value={trxDraftQty}
                  onChange={(e) => setTrxDraftQty(e.target.value)}
                  required
                  autoFocus
                  disabled={savingId !== null}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="edit-trx-note">Keterangan</label>
                <input
                  id="edit-trx-note"
                  type="text"
                  className="form-input stock-modal-input"
                  value={trxDraftNote}
                  onChange={(e) => setTrxDraftNote(e.target.value)}
                  disabled={savingId !== null}
                />
              </div>
              <p className="audit-preview-note">
                Selisih akan otomatis menyesuaikan stok utama. Diubah oleh: <strong>{activePetugas}</strong>
              </p>
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setEditingTrx(null)}
                  disabled={savingId !== null}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary edit-stock-submit" disabled={savingId !== null}>
                  {savingId !== null ? 'Menyimpan...' : 'Simpan Koreksi'}
                </button>
              </div>
            </form>
          </section>
        </div>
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
  if (quoted) throw new Error('CSV memiliki tanda kutip yang tidak berpasangan.');
  fields.push(value.trim());
  return fields;
}

function parseStockCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length < 2) throw new Error('CSV harus memiliki header dan minimal satu baris item.');
  if (lines.length > 501) throw new Error('CSV maksimal memuat 500 baris item.');
  const headers = splitCsvRow(lines[0]).map((header) => header.toLocaleLowerCase('id-ID'));
  const idIndex = headers.indexOf('id_item');
  const quantityIndex = headers.indexOf('jumlah');
  if (idIndex < 0 || quantityIndex < 0) {
    throw new Error('Header CSV wajib berisi id_item dan jumlah.');
  }

  const importedIds = new Set();
  return lines.slice(1).map((line, index) => {
    const fields = splitCsvRow(line);
    const idItem = Number(fields[idIndex]);
    const quantity = Number(fields[quantityIndex]);
    if (!Number.isInteger(idItem) || idItem <= 0 || !Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`Baris ${index + 2} harus memiliki id_item valid dan jumlah bilangan bulat >= 0.`);
    }
    if (importedIds.has(idItem)) {
      throw new Error(`Baris ${index + 2} mengulang id_item ${idItem}.`);
    }
    importedIds.add(idItem);
    return { id_item: idItem, jumlah: quantity };
  });
}
