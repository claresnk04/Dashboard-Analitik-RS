import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  NotebookPen,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import useModalAccessibility from '../hooks/useModalAccessibility';
import type { ShiftHandoverNote } from '../types';
import { getStoredPetugasShift } from '../utils/auth';
import { getRoleDisplayLabel } from '../utils/dischargeLabels';
import { Button } from './Button';

const HANDOVER_WRITE_ROLES = new Set(['pelayanan_igd', 'farmasi', 'admin_it']);
const SHIFT_OPTIONS = ['Pagi', 'Sore', 'Malam'] as const;

type ShiftHandoverModalProps = {
  open: boolean;
  onClose: () => void;
  onCountsChange?: (counts: { activeCount: number; activeUrgentCount: number }) => void;
};

function formatHandoverTime(value?: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return `${parsed.toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })} WIB`;
}

export default function ShiftHandoverModal({
  open,
  onClose,
  onCountsChange,
}: ShiftHandoverModalProps) {
  const { user } = useAuth();
  const canWrite = HANDOVER_WRITE_ROLES.has(user?.role || '');

  const [notes, setNotes] = useState<ShiftHandoverNote[]>([]);
  const [includeResolved, setIncludeResolved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [noteText, setNoteText] = useState('');
  const [priority, setPriority] = useState<'NORMAL' | 'URGENT'>('NORMAL');
  const [shift, setShift] = useState<'Pagi' | 'Sore' | 'Malam'>(() => {
    const stored = getStoredPetugasShift();
    return stored === 'Sore' || stored === 'Malam' ? stored : 'Pagi';
  });

  const modalRef = useModalAccessibility({
    open,
    onClose: () => {
      if (!saving) onClose();
    },
    closeDisabled: saving,
  });

  const fetchNotes = useCallback(async (showAll: boolean) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get<{
        data: ShiftHandoverNote[];
        active_count?: number;
        active_urgent_count?: number;
      }>('/handover-notes', {
        params: { include_resolved: showAll ? 'true' : 'false' },
      });
      setNotes(Array.isArray(data?.data) ? data.data : []);
      onCountsChange?.({
        activeCount: Number(data?.active_count || 0),
        activeUrgentCount: Number(data?.active_urgent_count || 0),
      });
    } catch (err: unknown) {
      const apiErr = err as { response?: { status?: number; data?: { error?: string; message?: string } } };
      if (apiErr.response?.status === 401) return;
      setError(
        !apiErr.response
          ? 'Gagal terhubung ke server. Periksa koneksi lalu coba lagi.'
          : apiErr.response.data?.error || apiErr.response.data?.message || 'Gagal memuat catatan operan shift.'
      );
    } finally {
      setLoading(false);
    }
  }, [onCountsChange]);

  useEffect(() => {
    if (!open) return;
    setNotice('');
    setShift(() => {
      const stored = getStoredPetugasShift();
      return stored === 'Sore' || stored === 'Malam' ? stored : 'Pagi';
    });
    void fetchNotes(includeResolved);
  }, [open, includeResolved, fetchNotes]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canWrite) return;
    const trimmed = noteText.trim();
    if (!trimmed) {
      setError('Catatan operan wajib diisi.');
      return;
    }
    if (trimmed.length > 500) {
      setError('Catatan operan maksimal 500 karakter.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiClient.post('/handover-notes', {
        note: trimmed,
        priority,
        shift,
      });
      setNoteText('');
      setPriority('NORMAL');
      setNotice('Catatan operan berhasil disimpan untuk shift berikutnya.');
      await fetchNotes(includeResolved);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string; message?: string } } };
      setError(
        !apiErr.response
          ? 'Gagal terhubung ke server. Catatan belum tersimpan.'
          : apiErr.response.data?.error || apiErr.response.data?.message || 'Gagal menyimpan catatan operan.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResolve = async (noteId: number) => {
    if (!canWrite) return;
    setResolvingId(noteId);
    setError('');
    setNotice('');
    try {
      await apiClient.patch(`/handover-notes/${noteId}/resolve`);
      setNotice('Catatan operan ditandai sudah ditindaklanjuti.');
      await fetchNotes(includeResolved);
    } catch (err: unknown) {
      const apiErr = err as { response?: { data?: { error?: string; message?: string } } };
      setError(
        !apiErr.response
          ? 'Gagal terhubung ke server.'
          : apiErr.response.data?.error || apiErr.response.data?.message || 'Gagal menandai catatan selesai.'
      );
    } finally {
      setResolvingId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 overflow-y-auto print:hidden"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shift-handover-title"
        ref={modalRef}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4b5c2a]">
              <NotebookPen size={13} aria-hidden="true" />
              OPERAN ANTAR-SHIFT
            </span>
            <h2 id="shift-handover-title" className="mt-0.5 text-lg font-bold text-slate-900">
              Catatan Operan Shift
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Ringkasan hal mendesak untuk shift berikutnya tanpa nama pasien, NIK, atau No. RM.
            </p>
          </div>
          <Button
            type="button"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
            variant="secondary"
            size="icon"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup modal catatan operan shift"
          >
            <X size={18} />
          </Button>
        </div>

        {error && (
          <div
            className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            role="alert"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div
            className="mb-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700"
            role="status"
          >
            <CheckCircle2 size={15} className="shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {canWrite && (
          <form onSubmit={handleSubmit} className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" role="group" aria-label="Prioritas catatan">
                <button
                  type="button"
                  onClick={() => setPriority('NORMAL')}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    priority === 'NORMAL'
                      ? 'border-[#4b5c2a] bg-[#4b5c2a] text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Biasa
                </button>
                <button
                  type="button"
                  onClick={() => setPriority('URGENT')}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    priority === 'URGENT'
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                  }`}
                >
                  <AlertTriangle size={12} aria-hidden="true" />
                  Mendesak
                </button>
              </div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <span>Shift</span>
                <select
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                  value={shift}
                  onChange={(event) => setShift(event.target.value as 'Pagi' | 'Sore' | 'Malam')}
                  disabled={saving}
                >
                  {SHIFT_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="handover-note-input" className="sr-only">
                Isi catatan operan shift
              </label>
              <textarea
                id="handover-note-input"
                rows={3}
                maxLength={500}
                required
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4b5c2a] focus:ring-2 focus:ring-[#4b5c2a]/15"
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
                placeholder="Contoh: Stok obat injeksi menipis; episode EP-2026-001 masih menunggu tanda tangan DPJP."
                disabled={saving}
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>Non-PII · {noteText.length}/500</span>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={saving || !noteText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#4b5c2a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#3e4d23] disabled:opacity-60"
                >
                  <Send size={12} />
                  {saving ? 'Menyimpan...' : 'Kirim Catatan'}
                </Button>
              </div>
            </div>
          </form>
        )}

        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setIncludeResolved(false)}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                !includeResolved ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => setIncludeResolved(true)}
              className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                includeResolved ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void fetchNotes(includeResolved)}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            Muat ulang
          </Button>
        </div>

        {loading && notes.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">Memuat catatan operan shift...</div>
        ) : notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
            {includeResolved
              ? 'Belum ada catatan operan yang tercatat.'
              : 'Tidak ada catatan operan aktif saat ini.'}
          </div>
        ) : (
          <ul className="space-y-2.5">
            {notes.map((item) => {
              const isResolved = Boolean(item.resolved_at);
              const isUrgent = item.priority === 'URGENT';
              return (
                <li
                  key={item.id_note}
                  className={`rounded-xl border p-3 text-xs ${
                    isResolved
                      ? 'border-slate-200 bg-slate-50 text-slate-600'
                      : isUrgent
                        ? 'border-rose-200 bg-rose-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        isResolved
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : isUrgent
                            ? 'border-rose-200 bg-rose-100 text-rose-700'
                            : 'border-slate-200 bg-slate-100 text-slate-700'
                      }`}>
                        {isResolved ? 'Selesai' : isUrgent ? 'Mendesak' : 'Biasa'}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {getRoleDisplayLabel(item.role)}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">Shift {item.shift}</span>
                    </div>
                    <small className="text-[11px] text-slate-500">
                      {formatHandoverTime(item.created_at)}
                    </small>
                  </div>
                  <p className="m-0 whitespace-pre-wrap break-words text-sm leading-snug">
                    {item.note}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>Oleh: {item.author_name}</span>
                    {!isResolved && canWrite && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={resolvingId === item.id_note}
                        onClick={() => void handleResolve(item.id_note)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                      >
                        <CheckCircle2 size={12} />
                        {resolvingId === item.id_note ? 'Menyimpan...' : 'Tandai Selesai'}
                      </Button>
                    )}
                    {isResolved && (
                      <span className="text-emerald-700">
                        Ditindaklanjuti {formatHandoverTime(item.resolved_at)}
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
