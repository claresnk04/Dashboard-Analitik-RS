export const TOKEN_STORAGE_KEY = 'rs_auth_token';
export const USER_STORAGE_KEY = 'rs_auth_user';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ROLE_HOME_ROUTES = {
  manajemen: '/beranda',
  farmasi: '/farmasi',
  admin_it: '/beranda',
};

export function getHomeRouteForRole(role) {
  return ROLE_HOME_ROUTES[role] || '/login';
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

export function clearSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}
