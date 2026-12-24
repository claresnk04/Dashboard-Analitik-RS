export const TOKEN_STORAGE_KEY = 'rs_auth_token';
export const USER_STORAGE_KEY = 'rs_auth_user';
export const USER_ROLE_KEY = 'user_role';
export const PETUGAS_AKTIF_KEY = 'petugas_aktif';
export const PETUGAS_NAMA_KEY = 'petugas_nama';
export const PETUGAS_SHIFT_KEY = 'petugas_shift';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ROLE_HOME_ROUTES = {
  manajemen: '/beranda',
  farmasi: '/farmasi',
  pelayanan_igd: '/pelayanan',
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

export function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
}

export function getTokenRemainingMs(token) {
  const payload = parseJwtPayload(token);
  if (!payload || typeof payload.exp !== 'number') return 0;
  return payload.exp * 1000 - Date.now();
}

export function isTokenExpired(token) {
  return getTokenRemainingMs(token) <= 0;
}

export function saveSession(token, user) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  if (user?.role) {
    localStorage.setItem(USER_ROLE_KEY, user.role);
  }
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function savePetugas(nama, shift) {
  const cleanName = String(nama || '').trim();
  const cleanShift = ['Pagi', 'Sore', 'Malam'].includes(shift) ? shift : 'Pagi';
  const label = `${cleanName} (Shift ${cleanShift})`;
  localStorage.setItem(PETUGAS_AKTIF_KEY, label);
  localStorage.setItem(PETUGAS_NAMA_KEY, cleanName);
  localStorage.setItem(PETUGAS_SHIFT_KEY, cleanShift);
  return label;
}

export function getStoredPetugas() {
  try {
    return localStorage.getItem(PETUGAS_AKTIF_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPetugasNama() {
  try {
    return localStorage.getItem(PETUGAS_NAMA_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPetugasShift() {
  try {
    const shift = localStorage.getItem(PETUGAS_SHIFT_KEY);
    return ['Pagi', 'Sore', 'Malam'].includes(shift) ? shift : 'Pagi';
  } catch {
    return 'Pagi';
  }
}

export function clearPetugas() {
  localStorage.removeItem(PETUGAS_AKTIF_KEY);
  localStorage.removeItem(PETUGAS_NAMA_KEY);
  localStorage.removeItem(PETUGAS_SHIFT_KEY);
}

export function clearSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
  localStorage.removeItem('token');
  localStorage.removeItem('user_nama');
  localStorage.removeItem(USER_ROLE_KEY);
  clearPetugas();
}
