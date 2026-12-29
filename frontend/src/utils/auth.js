export const TOKEN_STORAGE_KEY = 'rs_auth_token';
export const USER_STORAGE_KEY = 'rs_auth_user';
export const USER_ROLE_KEY = 'user_role';
export const USER_NAME_KEY = 'user_nama';
export const PETUGAS_AKTIF_KEY = 'petugas_aktif';
export const PETUGAS_NAMA_KEY = 'petugas_nama';
export const PETUGAS_SHIFT_KEY = 'petugas_shift';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ROLE_HOME_ROUTES = {
  manajemen: '/beranda',
  farmasi: '/farmasi',
  pelayanan_igd: '/pelayanan',
  kasir: '/discharge-tracker',
  admin_it: '/beranda',
};

export function getHomeRouteForRole(role) {
  return ROLE_HOME_ROUTES[role] || '/login';
}

export function needsPetugasSelection(role) {
  return role === 'farmasi' || role === 'pelayanan_igd' || role === 'admin_it';
}

export function getPostLoginRoute(role, hasPetugas = Boolean(getStoredPetugas())) {
  if (needsPetugasSelection(role) && !hasPetugas) {
    return '/pilih-petugas';
  }
  return getHomeRouteForRole(role);
}

export function isValidEmail(email) {
  return EMAIL_REGEX.test(email.trim());
}

function getSessionStorage() {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function removeLegacyLocalStorageKeys(keys) {
  try {
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Abaikan jika localStorage tidak tersedia.
  }
}

export function saveSession(user) {
  const storage = getSessionStorage();
  if (!storage) return;

  const previousUser = getStoredUser();
  if (previousUser?.email && user?.email && previousUser.email !== user.email) {
    clearPetugas();
  }

  // JWT disimpan di HttpOnly Cookie oleh backend, bukan di storage browser.
  storage.removeItem(TOKEN_STORAGE_KEY);
  storage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  if (user?.role) {
    storage.setItem(USER_ROLE_KEY, user.role);
  }
  if (user?.nama) {
    storage.setItem(USER_NAME_KEY, user.nama);
  }

  // Hapus sesi lama yang mungkin tersisa dari versi localStorage.
  removeLegacyLocalStorageKeys([
    TOKEN_STORAGE_KEY,
    USER_STORAGE_KEY,
    'token',
    USER_NAME_KEY,
    USER_ROLE_KEY,
    PETUGAS_AKTIF_KEY,
    PETUGAS_NAMA_KEY,
    PETUGAS_SHIFT_KEY,
  ]);
}

export function getStoredUser() {
  try {
    const raw = getSessionStorage()?.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function savePetugas(nama, shift) {
  const cleanName = String(nama || '').trim();
  const cleanShift = ['Pagi', 'Sore', 'Malam'].includes(shift) ? shift : 'Pagi';
  const label = `${cleanName} (Shift ${cleanShift})`;
  const storage = getSessionStorage();
  storage?.setItem(PETUGAS_AKTIF_KEY, label);
  storage?.setItem(PETUGAS_NAMA_KEY, cleanName);
  storage?.setItem(PETUGAS_SHIFT_KEY, cleanShift);
  return label;
}

export function getStoredPetugas() {
  try {
    return getSessionStorage()?.getItem(PETUGAS_AKTIF_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPetugasNama() {
  try {
    return getSessionStorage()?.getItem(PETUGAS_NAMA_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPetugasShift() {
  try {
    const shift = getSessionStorage()?.getItem(PETUGAS_SHIFT_KEY);
    return ['Pagi', 'Sore', 'Malam'].includes(shift) ? shift : 'Pagi';
  } catch {
    return 'Pagi';
  }
}

export function clearPetugas() {
  const storage = getSessionStorage();
  storage?.removeItem(PETUGAS_AKTIF_KEY);
  storage?.removeItem(PETUGAS_NAMA_KEY);
  storage?.removeItem(PETUGAS_SHIFT_KEY);
  removeLegacyLocalStorageKeys([PETUGAS_AKTIF_KEY, PETUGAS_NAMA_KEY, PETUGAS_SHIFT_KEY]);
}

export function clearSession() {
  const storage = getSessionStorage();
  [
    TOKEN_STORAGE_KEY,
    USER_STORAGE_KEY,
    'token',
    USER_NAME_KEY,
    USER_ROLE_KEY,
  ].forEach((key) => storage?.removeItem(key));
  removeLegacyLocalStorageKeys([
    TOKEN_STORAGE_KEY,
    USER_STORAGE_KEY,
    'token',
    USER_NAME_KEY,
    USER_ROLE_KEY,
  ]);
  clearPetugas();
}
