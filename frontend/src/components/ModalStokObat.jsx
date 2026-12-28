import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import useModalAccessibility from '../hooks/useModalAccessibility';

export default function ModalStokObat({
  mode,
  modalError,
  savingId,
  activePetugas,
  items,
  newItemForm,
  setNewItemForm,
  onSubmitNewItem,
  editingItem,
  draftJumlah,
  setDraftJumlah,
  draftThreshold,
  setDraftThreshold,
  onUpdateStock,
  buyForm,
  setBuyForm,
  onSubmitBuy,
  editingTrx,
  trxDraftQty,
  setTrxDraftQty,
  trxDraftNote,
  setTrxDraftNote,
  onSubmitEditTrx,
  onClose,
  onChangeTab,
}) {
  const isAddTab = mode === 'add';
  const isEditingItem = isAddTab && Boolean(editingItem);
  const isEditingTransaction = !isAddTab && Boolean(editingTrx);
  const isSaving = savingId !== null;

  const title = isEditingItem
    ? 'Edit Stok'
    : isEditingTransaction
      ? `Edit Restok #${editingTrx.id_transaksi}`
      : isAddTab
         ? 'Tambah Obat / Alat Kesehatan Baru'
        : 'Restok';

  const handleBackdropMouseDown = (event) => {
    if (event.target === event.currentTarget && !isSaving) onClose();
  };
  const modalRef = useModalAccessibility({
    open: true,
    onClose,
    closeDisabled: isSaving,
  });

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={handleBackdropMouseDown}>
      <section
        ref={modalRef}
        className="edit-stock-card farmasi-stock-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="farmasi-stock-modal-title"
      >
        <div className="edit-stock-heading">
          <div>
            <span className="section-eyebrow">STOK &amp; TRANSAKSI</span>
            <h2 id="farmasi-stock-modal-title">{title}</h2>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Tutup modal stok dan transaksi"
          >
            <X size={17} />
          </button>
        </div>

        <div className="farmasi-modal-tabs" role="tablist" aria-label="Jenis perubahan farmasi">
          <button
            type="button"
            role="tab"
            aria-selected={isAddTab}
            className={isAddTab ? 'is-active' : ''}
            onClick={() => onChangeTab('add')}
            disabled={isSaving}
          >
            Edit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isAddTab}
            className={!isAddTab ? 'is-active' : ''}
            onClick={() => onChangeTab('buy')}
            disabled={isSaving}
          >
            Restok
          </button>
        </div>

        {modalError && (
          <div className="alert-box alert-box--danger" role="alert">
            <AlertCircle size={16} />
            <span>{modalError}</span>
          </div>
        )}

        {isAddTab && !isEditingItem && (
          <form onSubmit={onSubmitNewItem} className="farmasi-modal-form">
            <p className="farmasi-modal-context">
               Tambahkan obat atau alat kesehatan beserta stok awal dan batas stok minimum.
            </p>
            <div>
               <label className="form-label" htmlFor="new-item-name">Nama Obat / Alat Kesehatan</label>
              <input
                id="new-item-name"
                type="text"
                className="form-input stock-modal-input"
                value={newItemForm.nama_item}
                onChange={(event) => setNewItemForm((current) => ({
                  ...current,
                  nama_item: event.target.value,
                }))}
                placeholder="Misal: Cefixime 100mg"
                required
                autoFocus
              />
            </div>
            <div className="farmasi-form-row">
              <div>
                 <label className="form-label" htmlFor="new-item-category">Jenis</label>
                <select
                  id="new-item-category"
                  className="form-input stock-modal-input"
                  value={newItemForm.kategori}
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    kategori: event.target.value,
                  }))}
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
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    satuan: event.target.value,
                  }))}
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
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    jumlah: event.target.value,
                  }))}
                  required
                />
              </div>
              <div>
                  <label className="form-label" htmlFor="new-item-threshold">Batas Stok Minimum</label>
                <input
                  id="new-item-threshold"
                  type="number"
                  min="0"
                  step="1"
                  className="form-input stock-modal-input"
                  value={newItemForm.stock_threshold}
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    stock_threshold: event.target.value,
                  }))}
                  required
                />
              </div>
            </div>
            <p className="audit-preview-note">
               Dicatat oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="edit-stock-actions">
              <button type="button" className="btn-outline" onClick={onClose} disabled={isSaving}>
                Batal
              </button>
              <button type="submit" className="btn-primary edit-stock-submit" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Obat / Alkes Baru'}
              </button>
            </div>
          </form>
        )}

        {isAddTab && isEditingItem && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onUpdateStock(editingItem, draftJumlah, draftThreshold);
            }}
            className="farmasi-modal-form"
          >
            <p className="edit-stock-item-name">{editingItem.nama_item}</p>
            <div>
              <label className="form-label" htmlFor="edit-stock-quantity">
                Jumlah Stok ({editingItem.satuan})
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
                disabled={isSaving}
              />
            </div>
            <div>
               <label className="form-label" htmlFor="edit-stock-threshold">
                 Batas Stok Minimum ({editingItem.satuan})
              </label>
              <input
                 id="edit-stock-threshold"
                type="number"
                min="0"
                step="1"
                className="form-input stock-modal-input"
                 value={draftThreshold}
                 onChange={(event) => setDraftThreshold(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <p className="audit-preview-note">
              Diperbarui oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="edit-stock-actions">
              <button type="button" className="btn-outline" onClick={onClose} disabled={isSaving}>
                Batal
              </button>
              <button type="submit" className="btn-primary edit-stock-submit" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        )}

        {!isAddTab && !isEditingTransaction && (
          <form onSubmit={onSubmitBuy} className="farmasi-modal-form">
            <p className="farmasi-modal-context">
              Catat restok dan stok utama akan bertambah otomatis.
            </p>
            <div>
               <label className="form-label" htmlFor="buy-stock-item">Obat / Alat Kesehatan</label>
              <select
                id="buy-stock-item"
                className="form-input stock-modal-input"
                value={buyForm.id_item}
                onChange={(event) => setBuyForm((current) => ({
                  ...current,
                  id_item: event.target.value,
                }))}
                required
                disabled={isSaving}
              >
                {items.map((item) => (
                  <option key={item.id_item} value={item.id_item}>
                    {item.nama_item} · {item.jumlah} {item.satuan}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="buy-stock-quantity">Jumlah Restok</label>
              <input
                id="buy-stock-quantity"
                type="number"
                min="1"
                step="1"
                className="form-input stock-modal-input"
                value={buyForm.jumlah_beli}
                onChange={(event) => setBuyForm((current) => ({
                  ...current,
                  jumlah_beli: event.target.value,
                }))}
                required
                autoFocus
                disabled={isSaving}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="buy-stock-note">Keterangan</label>
              <input
                id="buy-stock-note"
                type="text"
                className="form-input stock-modal-input"
                value={buyForm.keterangan}
                onChange={(event) => setBuyForm((current) => ({
                  ...current,
                  keterangan: event.target.value,
                }))}
                placeholder="Misal: Restok Supplier"
                disabled={isSaving}
              />
            </div>
            <p className="audit-preview-note">
              Dicatat sebagai: <strong>{activePetugas}</strong>
            </p>
            <div className="edit-stock-actions">
              <button type="button" className="btn-outline" onClick={onClose} disabled={isSaving}>
                Batal
              </button>
              <button type="submit" className="btn-primary edit-stock-submit" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Restok'}
              </button>
            </div>
          </form>
        )}

        {!isAddTab && isEditingTransaction && (
          <form onSubmit={onSubmitEditTrx} className="farmasi-modal-form">
            <p className="edit-stock-item-name">
              {editingTrx.nama_item} (sebelumnya +{editingTrx.jumlah} {editingTrx.satuan})
            </p>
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
                onChange={(event) => setTrxDraftQty(event.target.value)}
                required
                autoFocus
                disabled={isSaving}
              />
            </div>
            <div>
              <label className="form-label" htmlFor="edit-trx-note">Keterangan</label>
              <input
                id="edit-trx-note"
                type="text"
                className="form-input stock-modal-input"
                value={trxDraftNote}
                onChange={(event) => setTrxDraftNote(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <p className="audit-preview-note">
              Selisih otomatis menyesuaikan stok utama. Diubah oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="edit-stock-actions">
              <button type="button" className="btn-outline" onClick={onClose} disabled={isSaving}>
                Batal
              </button>
              <button type="submit" className="btn-primary edit-stock-submit" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Edit'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
