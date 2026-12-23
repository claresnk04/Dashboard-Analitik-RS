import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Pencil, RefreshCw } from 'lucide-react';
import AppShell from '../components/AppShell';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function FarmasiPage() {
  const { user } = useAuth();
  const canEdit = user?.role === 'farmasi' || user?.role === 'admin_it';

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [draftJumlah, setDraftJumlah] = useState('');
  const [savingId, setSavingId] = useState(null);

  const loadFarmasi = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/farmasi');
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      if (err.response?.status === 401) return; // ditangani interceptor -> redirect /login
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

  const startEdit = (item) => {
    setEditingId(item.id_item);
    setDraftJumlah(String(item.jumlah));
    setError('');
  };

  const saveEdit = async (idItem) => {
    const parsed = Number(draftJumlah);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError('Jumlah stok harus berupa angka >= 0.');
      return;
    }

    setSavingId(idItem);
    setError('');
    try {
      await apiClient.put(`/farmasi/${idItem}`, { jumlah: Math.floor(parsed) });
      setItems((prev) =>
        prev.map((item) =>
          item.id_item === idItem ? { ...item, jumlah: Math.floor(parsed) } : item
        )
      );
      setEditingId(null);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memperbarui stok.'
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <AppShell canEdit={canEdit}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Farmasi &amp; Logistik</h1>
          <p className="page-subtitle">
            {canEdit
              ? 'Mode edit aktif: Anda dapat memperbarui stok obat dan alkes.'
              : 'Mode baca (read-only): pemantauan ketersediaan stok obat dan alkes.'}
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

      <section className="panel-card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nama Item</th>
                <th>Kategori</th>
                <th>Stok</th>
                <th>Ambang Batas</th>
                <th>Status</th>
                {canEdit && <th>Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} style={{ textAlign: 'center', color: '#5d6355' }}>
                    Memuat data stok...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} style={{ textAlign: 'center', color: '#5d6355' }}>
                    Belum ada data pada tabel <code>logistik_obat</code>.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isKritis = item.jumlah <= item.stock_threshold;
                  const isEditing = editingId === item.id_item;

                  return (
                    <tr key={item.id_item}>
                      <td>{item.nama_item}</td>
                      <td style={{ textTransform: 'capitalize' }}>{item.kategori}</td>
                      <td>
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            className="inline-number-input"
                            value={draftJumlah}
                            onChange={(e) => setDraftJumlah(e.target.value)}
                            disabled={savingId === item.id_item}
                          />
                        ) : (
                          `${item.jumlah} ${item.satuan}`
                        )}
                      </td>
                      <td>
                        {item.stock_threshold} {item.satuan}
                      </td>
                      <td>
                        <span
                          className={`stock-badge ${
                            isKritis ? 'stock-badge--kritis' : 'stock-badge--aman'
                          }`}
                        >
                          {isKritis ? 'Kritis' : 'Aman'}
                        </span>
                      </td>
                      {canEdit && (
                        <td>
                          {isEditing ? (
                            <div className="inline-edit-group">
                              <button
                                type="button"
                                className="btn-small"
                                onClick={() => saveEdit(item.id_item)}
                                disabled={savingId === item.id_item}
                              >
                                <Check size={13} />
                                <span>{savingId === item.id_item ? 'Menyimpan...' : 'Simpan'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn-outline"
                                onClick={() => setEditingId(null)}
                                disabled={savingId === item.id_item}
                                style={{ height: 32 }}
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn-outline"
                              style={{ height: 32 }}
                              onClick={() => startEdit(item)}
                            >
                              <Pencil size={13} />
                              <span>Edit Stok</span>
                            </button>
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
      </section>
    </AppShell>
  );
}
