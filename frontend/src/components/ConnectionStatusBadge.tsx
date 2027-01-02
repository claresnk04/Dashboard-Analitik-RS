import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useConnectionStatus, type DisconnectReason } from '../context/ConnectionStatusContext';

function getDisconnectMessage(reason: DisconnectReason): string {
  if (reason === 'offline') {
    return 'Perangkat sedang offline. Data yang tampil mungkin belum terbaru — data di server tidak hilang.';
  }
  if (reason === 'database') {
    return 'Database server belum tersedia. Data yang tampil mungkin belum terbaru — data Anda tidak hilang.';
  }
  return 'Koneksi ke server terputus. Data yang tampil mungkin belum terbaru atau memakai data sementara — data Anda tidak hilang.';
}

function getStatusTitle(status: string, reason: DisconnectReason): string {
  if (status === 'connected') {
    return 'Terhubung ke server. Klik untuk memeriksa ulang koneksi.';
  }
  if (status === 'checking') {
    return 'Sedang memeriksa koneksi ke server...';
  }
  return `${getDisconnectMessage(reason)} Klik untuk mencoba menghubungkan ulang.`;
}

export function ConnectionStatusBadge() {
  const { status, reason, isChecking, checkConnection } = useConnectionStatus();

  const isConnected = status === 'connected';
  const isDisconnected = status === 'disconnected';
  const label = isDisconnected
    ? 'Terputus'
    : isConnected
      ? 'Terhubung'
      : 'Memeriksa...';

  const toneClass = isDisconnected
    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
    : isConnected
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100';

  const dotClass = isDisconnected
    ? 'bg-rose-500'
    : isConnected
      ? 'bg-emerald-500'
      : 'bg-slate-400 animate-pulse';

  const title = getStatusTitle(status, reason);

  return (
    <button
      type="button"
      onClick={() => void checkConnection()}
      disabled={isChecking}
      title={title}
      aria-label={`Status koneksi server: ${label}. Klik untuk memeriksa ulang.`}
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-[#4b5c2a]/20 disabled:cursor-wait disabled:opacity-80 print:hidden ${toneClass}`}
    >
      <span
        className={`h-2 w-2 rounded-full ${dotClass} ${isChecking ? 'animate-pulse' : ''}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </button>
  );
}

export function ConnectionStatusBanner() {
  const { status, reason, isChecking, checkConnection } = useConnectionStatus();

  if (status !== 'disconnected') return null;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="mx-3.5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 shadow-sm sm:mx-6 lg:mx-[34px] print:hidden"
    >
      <div className="flex min-w-0 items-center gap-2">
        <WifiOff size={15} className="shrink-0 text-rose-600" aria-hidden="true" />
        <span className="font-medium leading-snug">{getDisconnectMessage(reason)}</span>
      </div>
      <button
        type="button"
        onClick={() => void checkConnection()}
        disabled={isChecking}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:cursor-wait disabled:opacity-70"
      >
        <RefreshCw size={12} className={isChecking ? 'animate-spin' : ''} aria-hidden="true" />
        <span>{isChecking ? 'Memeriksa...' : 'Coba Lagi'}</span>
      </button>
    </div>
  );
}
