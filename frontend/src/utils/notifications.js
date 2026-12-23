export const NOTIF_PROMPT_KEY = 'rs_notif_prompt_status';

export const ALERT_CATEGORY_META = {
  bor: { label: 'TEMPAT TIDUR', route: '/tempat-tidur' },
  stok: { label: 'FARMASI', route: '/farmasi' },
  igd: { label: 'PELAYANAN', route: '/pelayanan' },
  pelayanan: { label: 'PELAYANAN', route: '/pelayanan' },
};

export function getAlertMeta(kategori) {
  return ALERT_CATEGORY_META[kategori] || { label: 'OPERASIONAL', route: '/beranda' };
}

export function formatRelativeTime(isoDate) {
  if (!isoDate) return 'Baru saja';
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return 'Baru saja';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return 'Baru saja';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} mnt lalu`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} hari lalu`;
}

export function splitAlertMessage(pesan) {
  if (!pesan || typeof pesan !== 'string') {
    return { title: 'Peringatan operasional', detail: '' };
  }
  const parts = pesan.split('|').map((s) => s.trim());
  if (parts.length >= 2) {
    return { title: parts[0], detail: parts.slice(1).join(' · ') };
  }
  const sentenceSplit = pesan.split(/\.\s+/);
  if (sentenceSplit.length >= 2) {
    return {
      title: sentenceSplit[0],
      detail: sentenceSplit.slice(1).join('. '),
    };
  }
  return { title: pesan, detail: '' };
}

export function getNotificationPromptStatus() {
  try {
    return localStorage.getItem(NOTIF_PROMPT_KEY);
  } catch {
    return null;
  }
}

export function setNotificationPromptStatus(status) {
  try {
    localStorage.setItem(NOTIF_PROMPT_KEY, status);
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

export async function registerServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    throw new Error('Browser ini tidak mendukung Service Worker.');
  }
  return navigator.serviceWorker.register('/sw.js');
}

export function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = `${base64String}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}
