import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';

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

export default function FarmasiPage() {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const canEdit = user?.role === 'farmasi' || user?.role === 'admin_it';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('semua');
  const [editingItem, setEditingItem] = useState(null);
  const [draftJumlah, setDraftJumlah] = useState('');
  const [savingId, setSavingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [showAddStockModal, setShowAddStockModal] = useState(false);
  const [addItemId, setAddItemId] = useState('');
  const [addQuantity, setAddQuantity] = useState('');
  const [importing, setImporting] = useState(false);
  const csvInputRef = useRef(null);

  const loadFarmasi = async () => {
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
  };

  useEffect(() => {
    loadFarmasi();
  }, []);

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

  const updateStock = async (item, quantity) => {
    const parsed = Number(quantity);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError('Jumlah stok harus berupa bilangan bulat >= 0.');
      return false;
    }

    setSavingId(item.id_item);
    setError('');
    setNotice('');
    try {
      const { data } = await apiClient.put(`/farmasi/${item.id_item}`, { jumlah: parsed });
      setItems((previous) =>
        previous.map((entry) =>
          entry.id_item === item.id_item ? { ...entry, jumlah: parsed } : entry
        )
      );
      setEditingItem(null);
      setNotice(data.push?.warning
        ? `Stok tersimpan, tetapi Web Push belum terkirim: ${data.push.warning}`
        : 'Stok berhasil diperbarui.');
      await refreshNotifications();
      return true;
    } catch (err) {
      if (err.response?.status === 401) return false;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memperbarui stok.'
      );
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const addStock = async (event) => {
    event.preventDefault();
    const item = items.find((entry) => String(entry.id_item) === addItemId);
    const quantity = Number(addQuantity);
    if (!item || !Number.isInteger(quantity) || quantity <= 0) {
      setError('Pilih item dan masukkan jumlah stok masuk berupa bilangan bulat > 0.');
      return;
    }

    setSavingId(item.id_item);
    setError('');
    setNotice('');
    try {
      const { data } = await apiClient.post(`/farmasi/${item.id_item}/stock-in`, {
        jumlah: quantity,
      });
      setItems((previous) => previous.map((entry) => (
        entry.id_item === item.id_item ? { ...entry, jumlah: data.jumlah } : entry
      )));
      setShowAddStockModal(false);
      setAddQuantity('');
      setNotice('Stok masuk berhasil dicatat.');
      await refreshNotifications();
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menambah stok.'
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
      const { data } = await apiClient.post('/farmasi/import', { items: rows });
      setNotice(data.pushWarnings?.length
        ? `${data.message} Web Push belum terkirim: ${data.pushWarnings.join(' ')}`
        : data.message);
      await Promise.all([loadFarmasi(), refreshNotifications()]);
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
    setError('');
  };

  const submitEdit = (event) => {
    event.preventDefault();
    if (editingItem) updateStock(editingItem, draftJumlah);
  };

  return (
    <AppShell canEdit={canEdit}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Farmasi &amp; Logistik</h1>
          <p className="page-subtitle">
            {canEdit
              ? 'Pantau dan perbarui stok obat serta alat kesehatan.'
              : 'Pemantauan ketersediaan stok obat dan alat kesehatan.'}
          </p>
        </div>
        <button type="button" className="btn-outline" onClick={loadFarmasi} disabled={loading}>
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
                  setError('');
                  setAddItemId(items[0] ? String(items[0].id_item) : '');
                  setAddQuantity('');
                  setShowAddStockModal(true);
                }}
                disabled={items.length === 0 || importing}
              >
                <Plus size={14} />
                <span>Tambah Stok</span>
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
                <th>Tracehold Stock</th>
                <th>Status</th>
                {canEdit && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="table-state">Memuat data stok...</td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="table-state">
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
                              title="Edit stok"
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
            di atas Tracehold Stock hingga 1,5 kali Tracehold Stock.
          </p>
        )}
      </section>

      {notice && <div className="alert-box alert-box--success" role="status">{notice}</div>}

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
          <section
            className="edit-stock-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-stock-title"
          >
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">PERUBAHAN PERSEDIAAN</span>
                <h2 id="edit-stock-title">Ubah Stok</h2>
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
            {error && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={submitEdit}>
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

      {canEdit && showAddStockModal && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && savingId === null) {
              setShowAddStockModal(false);
            }
          }}
        >
          <section
            className="edit-stock-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-stock-title"
          >
            <div className="edit-stock-heading">
              <div>
                <span className="section-eyebrow">STOK MASUK</span>
                <h2 id="add-stock-title">Tambah Stok</h2>
              </div>
              <button
                type="button"
                className="icon-close-btn"
                onClick={() => setShowAddStockModal(false)}
                disabled={savingId !== null}
                aria-label="Tutup form tambah stok"
              >
                <X size={17} />
              </button>
            </div>
            {error && (
              <div className="alert-box alert-box--danger" role="alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            <form onSubmit={addStock}>
              <label className="form-label" htmlFor="add-stock-item">Item</label>
              <select
                id="add-stock-item"
                className="form-input stock-modal-input"
                value={addItemId}
                onChange={(event) => setAddItemId(event.target.value)}
                required
                disabled={savingId !== null}
              >
                {items.map((item) => (
                  <option key={item.id_item} value={item.id_item}>
                    {item.nama_item} · {item.jumlah} {item.satuan}
                  </option>
                ))}
              </select>
              <label className="form-label" htmlFor="add-stock-quantity">Jumlah masuk</label>
              <input
                id="add-stock-quantity"
                type="number"
                min="1"
                step="1"
                className="form-input stock-modal-input"
                value={addQuantity}
                onChange={(event) => setAddQuantity(event.target.value)}
                required
                autoFocus
                disabled={savingId !== null}
              />
              <div className="edit-stock-actions">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setShowAddStockModal(false)}
                  disabled={savingId !== null}
                >
                  Batal
                </button>
                <button type="submit" className="btn-primary" disabled={savingId !== null}>
                  {savingId !== null ? 'Menyimpan...' : 'Simpan Stok Masuk'}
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
