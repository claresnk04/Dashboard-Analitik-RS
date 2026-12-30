export type UserRole = 'manajemen' | 'farmasi' | 'pelayanan_igd' | 'kasir' | 'admin_it' | 'dokter';

export type AuthUser = {
  id_user: number;
  nama: string;
  email?: string;
  role: UserRole;
};

export const TOKEN_STORAGE_KEY = 'rs_auth_token';
export const USER_STORAGE_KEY = 'rs_auth_user';
export const USER_ROLE_KEY = 'user_role';
export const USER_NAME_KEY = 'user_nama';
export const PETUGAS_AKTIF_KEY = 'petugas_aktif';
export const PETUGAS_NAMA_KEY = 'petugas_nama';
export const PETUGAS_SHIFT_KEY = 'petugas_shift';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ROLE_HOME_ROUTES: Record<UserRole, string> = {
  manajemen: '/beranda',
  farmasi: '/farmasi',
  pelayanan_igd: '/pelayanan',
  dokter: '/discharge-tracker',
  kasir: '/discharge-tracker',
  admin_it: '/beranda',
};

export function getHomeRouteForRole(role: UserRole | string): string {
  return role in ROLE_HOME_ROUTES
    ? ROLE_HOME_ROUTES[role as UserRole]
    : '/login';
}

export function needsPetugasSelection(role: UserRole | string): boolean {
  return role === 'farmasi' || role === 'pelayanan_igd' || role === 'admin_it';
}

export function getPostLoginRoute(
  role: UserRole | string,
  hasPetugas = Boolean(getStoredPetugas())
): string {
  if (needsPetugasSelection(role) && !hasPetugas) {
    return '/pilih-petugas';
  }
  return getHomeRouteForRole(role);
}

export function isValidEmail(email: string): boolean {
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

export function saveSession(user: AuthUser): void {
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

export function getStoredUser(): AuthUser | null {
  try {
    const raw = getSessionStorage()?.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const stored: unknown = JSON.parse(raw);
    if (typeof stored !== 'object' || stored === null) return null;

    const candidate = stored as Partial<AuthUser>;
    if (
      typeof candidate.id_user !== 'number'
      || typeof candidate.nama !== 'string'
      || typeof candidate.role !== 'string'
      || !(candidate.role in ROLE_HOME_ROUTES)
    ) {
      return null;
    }

    return {
      id_user: candidate.id_user,
      nama: candidate.nama,
      email: typeof candidate.email === 'string' ? candidate.email : undefined,
      role: candidate.role as UserRole,
    };
  } catch {
    return null;
  }
}

export function savePetugas(nama: string, shift: string): string {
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

export function getStoredPetugasNama(): string {
  try {
    return getSessionStorage()?.getItem(PETUGAS_NAMA_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredPetugasShift(): string {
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
