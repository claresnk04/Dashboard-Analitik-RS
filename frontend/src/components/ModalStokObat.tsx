import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Button } from './Button';
import useModalAccessibility from '../hooks/useModalAccessibility';

const MODAL_LABEL = 'mb-1.5 block text-[12.5px] font-semibold text-gray-900';
const MODAL_INPUT = 'mb-4 h-11 w-full rounded-lg border border-[#d1d5db] bg-[#f9faf7] px-3 text-[13.5px] text-gray-900 outline-none transition focus:border-[#4d6b2a] focus:bg-white focus:ring-[3px] focus:ring-[#4d6b2a]/15 disabled:cursor-not-allowed disabled:opacity-70';
const MODAL_BUTTON_OUTLINE = 'inline-flex h-[34px] items-center justify-center gap-1.5 rounded-[7px] border border-slate-200 bg-white px-3 text-[12.5px] font-semibold text-gray-900 hover:border-gray-300 hover:bg-[#f9faf7] disabled:cursor-not-allowed disabled:opacity-60';
const MODAL_BUTTON_PRIMARY = 'inline-flex h-[38px] min-w-[150px] items-center justify-center gap-2 rounded-lg border border-[#4d6b2a] bg-[#4d6b2a] px-3.5 text-xs font-semibold text-white hover:bg-[#3f5922] disabled:cursor-not-allowed disabled:opacity-60';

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
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-gray-900/40 p-3 sm:p-4" role="presentation" onMouseDown={handleBackdropMouseDown}>
      <section
        ref={modalRef}
        className="max-h-[min(90dvh,760px)] w-full max-w-[480px] min-w-0 overflow-y-auto rounded-[14px] border border-slate-200 bg-white p-[22px] shadow-[0_18px_50px_rgba(24,31,18,0.2)]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="farmasi-stock-modal-title"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="mb-1 block text-[9px] font-bold tracking-[0.1em] text-[#78816f]">STOK &amp; TRANSAKSI</span>
            <h2 id="farmasi-stock-modal-title" className="m-0 text-lg font-bold text-[#293320]">{title}</h2>
          </div>
          <Button
            type="button"
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-md border border-[#c5ccb8] bg-white text-gray-600 hover:bg-[#f9faf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-50"
            variant="secondary"
            size="icon"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Tutup modal stok dan transaksi"
          >
            <X size={17} />
          </Button>
        </div>

        <div className="mb-4 mt-0.5 grid grid-cols-2 gap-1 rounded-[10px] border border-slate-200 bg-[#f9faf7] p-1" role="tablist" aria-label="Jenis perubahan farmasi">
          <Button
            type="button"
            role="tab"
            aria-selected={isAddTab}
            className={`flex min-h-[42px] flex-col items-center justify-center gap-px rounded-[7px] border-0 px-2.5 py-[7px] text-[11.5px] font-bold leading-tight text-gray-500 hover:bg-[#eef3e6] hover:text-[#4d6b2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-65 ${
              isAddTab ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : 'bg-transparent'
            }`}
            variant="outline"
            size="sm"
            isActive={isAddTab}
            onClick={() => onChangeTab('add')}
            disabled={isSaving}
          >
            Edit
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={!isAddTab}
            className={`flex min-h-[42px] flex-col items-center justify-center gap-px rounded-[7px] border-0 px-2.5 py-[7px] text-[11.5px] font-bold leading-tight text-gray-500 hover:bg-[#eef3e6] hover:text-[#4d6b2a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4d6b2a] disabled:cursor-not-allowed disabled:opacity-65 ${
              !isAddTab ? 'bg-[#4d6b2a] text-white shadow-sm hover:bg-[#4d6b2a] hover:text-white' : 'bg-transparent'
            }`}
            variant="outline"
            size="sm"
            isActive={!isAddTab}
            onClick={() => onChangeTab('buy')}
            disabled={isSaving}
          >
            Restok
          </Button>
        </div>

        {modalError && (
          <div className="mb-3.5 mt-1.5 flex items-start gap-2 rounded-lg border border-[#edc2b7] bg-[#fdf0ed] px-3 py-2.5 text-[12.5px] leading-[1.4] text-[#9f3f36]" role="alert">
            <AlertCircle size={16} />
            <span>{modalError}</span>
          </div>
        )}

        {isAddTab && !isEditingItem && (
          <form onSubmit={onSubmitNewItem} className="flex flex-col gap-3">
            <p className="-mt-0.5 text-[11.5px] leading-[1.4] text-gray-500">
               Tambahkan obat atau alat kesehatan beserta stok awal dan batas stok minimum.
            </p>
            <div>
               <label className={MODAL_LABEL} htmlFor="new-item-name">Nama Obat / Alat Kesehatan</label>
              <input
                id="new-item-name"
                type="text"
                className={MODAL_INPUT}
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
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                 <label className={MODAL_LABEL} htmlFor="new-item-category">Jenis</label>
                <select
                  id="new-item-category"
                  className={MODAL_INPUT}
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
                <label className={MODAL_LABEL} htmlFor="new-item-unit">Satuan</label>
                <input
                  id="new-item-unit"
                  type="text"
                  className={MODAL_INPUT}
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
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={MODAL_LABEL} htmlFor="new-item-qty">Stok Awal</label>
                <input
                  id="new-item-qty"
                  type="number"
                  min="0"
                  step="1"
                  className={MODAL_INPUT}
                  value={newItemForm.jumlah}
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    jumlah: event.target.value,
                  }))}
                  required
                />
              </div>
              <div>
                  <label className={MODAL_LABEL} htmlFor="new-item-threshold">Batas Stok Minimum</label>
                <input
                  id="new-item-threshold"
                  type="number"
                  min="0"
                  step="1"
                  className={MODAL_INPUT}
                  value={newItemForm.stock_threshold}
                  onChange={(event) => setNewItemForm((current) => ({
                    ...current,
                    stock_threshold: event.target.value,
                  }))}
                  required
                />
              </div>
            </div>
            <p className="m-0 rounded-lg border border-[#dce5cd] bg-[#eef3e6] px-2.5 py-[7px] text-[11.5px] text-[#4d6b2a]">
               Dicatat oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" className={MODAL_BUTTON_OUTLINE} variant="outline" onClick={onClose} disabled={isSaving}>
                Batal
              </Button>
              <Button type="submit" className={MODAL_BUTTON_PRIMARY} variant="primary" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Obat / Alkes Baru'}
              </Button>
            </div>
          </form>
        )}

        {isAddTab && isEditingItem && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onUpdateStock(editingItem, draftJumlah, draftThreshold);
            }}
            className="flex flex-col gap-3"
          >
            <p className="my-3 mb-4 text-xs text-[#66705b]">{editingItem.nama_item}</p>
            <div>
              <label className={MODAL_LABEL} htmlFor="edit-stock-quantity">
                Jumlah Stok ({editingItem.satuan})
              </label>
              <input
                id="edit-stock-quantity"
                type="number"
                min="0"
                step="1"
                className={MODAL_INPUT}
                value={draftJumlah}
                onChange={(event) => setDraftJumlah(event.target.value)}
                autoFocus
                disabled={isSaving}
              />
            </div>
            <div>
               <label className={MODAL_LABEL} htmlFor="edit-stock-threshold">
                 Batas Stok Minimum ({editingItem.satuan})
              </label>
              <input
                 id="edit-stock-threshold"
                type="number"
                min="0"
                step="1"
                className={MODAL_INPUT}
                 value={draftThreshold}
                 onChange={(event) => setDraftThreshold(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <p className="m-0 rounded-lg border border-[#dce5cd] bg-[#eef3e6] px-2.5 py-[7px] text-[11.5px] text-[#4d6b2a]">
              Diperbarui oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" className={MODAL_BUTTON_OUTLINE} variant="outline" onClick={onClose} disabled={isSaving}>
                Batal
              </Button>
              <Button type="submit" className={MODAL_BUTTON_PRIMARY} variant="primary" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </Button>
            </div>
          </form>
        )}

        {!isAddTab && !isEditingTransaction && (
          <form onSubmit={onSubmitBuy} className="flex flex-col gap-3">
            <p className="-mt-0.5 text-[11.5px] leading-[1.4] text-gray-500">
              Catat restok dan stok utama akan bertambah otomatis.
            </p>
            <div>
               <label className={MODAL_LABEL} htmlFor="buy-stock-item">Obat / Alat Kesehatan</label>
              <select
                id="buy-stock-item"
                className={MODAL_INPUT}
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
              <label className={MODAL_LABEL} htmlFor="buy-stock-quantity">Jumlah Restok</label>
              <input
                id="buy-stock-quantity"
                type="number"
                min="1"
                step="1"
                className={MODAL_INPUT}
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
              <label className={MODAL_LABEL} htmlFor="buy-stock-note">Keterangan</label>
              <input
                id="buy-stock-note"
                type="text"
                className={MODAL_INPUT}
                value={buyForm.keterangan}
                onChange={(event) => setBuyForm((current) => ({
                  ...current,
                  keterangan: event.target.value,
                }))}
                placeholder="Misal: Restok Supplier"
                disabled={isSaving}
              />
            </div>
            <p className="m-0 rounded-lg border border-[#dce5cd] bg-[#eef3e6] px-2.5 py-[7px] text-[11.5px] text-[#4d6b2a]">
              Dicatat sebagai: <strong>{activePetugas}</strong>
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" className={MODAL_BUTTON_OUTLINE} variant="outline" onClick={onClose} disabled={isSaving}>
                Batal
              </Button>
              <Button type="submit" className={MODAL_BUTTON_PRIMARY} variant="primary" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Restok'}
              </Button>
            </div>
          </form>
        )}

        {!isAddTab && isEditingTransaction && (
          <form onSubmit={onSubmitEditTrx} className="flex flex-col gap-3">
            <p className="my-3 mb-4 text-xs text-[#66705b]">
              {editingTrx.nama_item} (sebelumnya +{editingTrx.jumlah} {editingTrx.satuan})
            </p>
            <div>
              <label className={MODAL_LABEL} htmlFor="edit-trx-qty">
                Jumlah Baru ({editingTrx.satuan})
              </label>
              <input
                id="edit-trx-qty"
                type="number"
                min="1"
                step="1"
                className={MODAL_INPUT}
                value={trxDraftQty}
                onChange={(event) => setTrxDraftQty(event.target.value)}
                required
                autoFocus
                disabled={isSaving}
              />
            </div>
            <div>
              <label className={MODAL_LABEL} htmlFor="edit-trx-note">Keterangan</label>
              <input
                id="edit-trx-note"
                type="text"
                className={MODAL_INPUT}
                value={trxDraftNote}
                onChange={(event) => setTrxDraftNote(event.target.value)}
                disabled={isSaving}
              />
            </div>
            <p className="m-0 rounded-lg border border-[#dce5cd] bg-[#eef3e6] px-2.5 py-[7px] text-[11.5px] text-[#4d6b2a]">
              Selisih otomatis menyesuaikan stok utama. Diubah oleh: <strong>{activePetugas}</strong>
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" className={MODAL_BUTTON_OUTLINE} variant="outline" onClick={onClose} disabled={isSaving}>
                Batal
              </Button>
              <Button type="submit" className={MODAL_BUTTON_PRIMARY} variant="primary" disabled={isSaving}>
                {isSaving ? 'Menyimpan...' : 'Simpan Edit'}
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
