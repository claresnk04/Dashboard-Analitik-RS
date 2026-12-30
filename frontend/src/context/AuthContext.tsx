import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import apiClient, { setUnauthorizedHandler } from '../api/client';
import {
  AuthUser,
  clearSession,
  getStoredPetugas,
  getStoredUser,
  savePetugas,
  saveSession,
} from '../utils/auth';
import useModalAccessibility from '../hooks/useModalAccessibility';
import { Button } from '../components/Button';

type SessionResponse = {
  idle_timeout_seconds?: number;
};

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  petugasAktif: string;
  setPetugasAktif: (nama: string, shift: string) => string;
  isAuthenticated: boolean;
  isInitializing: boolean;
  sessionNotice: string;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: (reason?: string) => void;
  clearSessionNotice: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const EXPIRED_SESSION_MESSAGE = 'Sesi Anda telah berakhir, silakan masuk kembali.';
const DEFAULT_IDLE_TIMEOUT_SECONDS = 15 * 60;
const IDLE_WARNING_MS = 60 * 1000;
const SERVER_ACTIVITY_REFRESH_MS = 60 * 1000;
const IDLE_ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll', 'wheel'];

function getIdleSessionMessage(timeoutSeconds) {
  return `Anda telah logout karena tidak ada aktivitas selama ${Math.ceil(timeoutSeconds / 60)} menit.`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [idleWarningVisible, setIdleWarningVisible] = useState(false);
  const [idleTimeoutSeconds, setIdleTimeoutSeconds] = useState(DEFAULT_IDLE_TIMEOUT_SECONDS);
  const [petugasAktif, setPetugasAktifState] = useState(() => getStoredPetugas());
  const [isInitializing, setIsInitializing] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const idleWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleLogoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastActivityRef = useRef(0);
  const lastServerActivityRef = useRef(0);
  const serverActivityRequestRef = useRef<Promise<void> | null>(null);

  const applySessionResponse = useCallback((data: SessionResponse) => {
    const nextTimeout = Number(data?.idle_timeout_seconds);
    if (Number.isFinite(nextTimeout) && nextTimeout > 0) {
      setIdleTimeoutSeconds(nextTimeout);
    }
    lastServerActivityRef.current = Date.now();
  }, []);

  const clearIdleTimers = useCallback(() => {
    if (idleWarningTimerRef.current) {
      clearTimeout(idleWarningTimerRef.current);
      idleWarningTimerRef.current = null;
    }
    if (idleLogoutTimerRef.current) {
      clearTimeout(idleLogoutTimerRef.current);
      idleLogoutTimerRef.current = null;
    }
  }, []);

  const logout = useCallback(
    (reason = '') => {
      clearIdleTimers();
      apiClient.post('/auth/logout').catch(() => {});
      clearSession();
      setToken(null);
      setUser(null);
      setIdleWarningVisible(false);
      setPetugasAktifState('');
      setSessionNotice(reason);
    },
    [clearIdleTimers]
  );

  const setPetugasAktif = useCallback((nama, shift) => {
    const label = savePetugas(nama, shift);
    setPetugasAktifState(label);
    return label;
  }, []);

  const refreshServerActivity = useCallback(() => {
    if (!token || !user) return;

    const now = Date.now();
    if (
      serverActivityRequestRef.current
      || now - lastServerActivityRef.current < SERVER_ACTIVITY_REFRESH_MS
    ) {
      return;
    }

    lastServerActivityRef.current = now;
    serverActivityRequestRef.current = apiClient.get('/auth/me')
      .then(({ data }) => {
        applySessionResponse(data);
      })
      .catch(() => {
        // Error 401 ditangani oleh interceptor global. Error jaringan tidak
        // langsung mengeluarkan user; timer lokal tetap menjadi pengaman.
      })
      .finally(() => {
        serverActivityRequestRef.current = null;
      });
  }, [applySessionResponse, token, user]);

  const scheduleIdleLogout = useCallback(() => {
    clearIdleTimers();
    if (!token || !user) return;

    idleWarningTimerRef.current = setTimeout(() => {
      setIdleWarningVisible(true);
    }, Math.max(0, idleTimeoutSeconds * 1000 - IDLE_WARNING_MS));

    idleLogoutTimerRef.current = setTimeout(() => {
      logout(getIdleSessionMessage(idleTimeoutSeconds));
    }, idleTimeoutSeconds * 1000);
  }, [clearIdleTimers, idleTimeoutSeconds, logout, token, user]);

  const registerActivity = useCallback(() => {
    if (!token || !user) return;

    const now = Date.now();
    if (now - lastActivityRef.current < 1000) return;
    lastActivityRef.current = now;
    setIdleWarningVisible(false);
    scheduleIdleLogout();
    refreshServerActivity();
  }, [refreshServerActivity, scheduleIdleLogout, token, user]);
  const idleModalRef = useModalAccessibility<HTMLElement>({
    open: idleWarningVisible,
    onClose: registerActivity,
  });

  useEffect(() => {
    if (!token || !user || isInitializing) {
      clearIdleTimers();
      setIdleWarningVisible(false);
      return undefined;
    }

    registerActivity();
    IDLE_ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, registerActivity, { passive: true });
    });

    return () => {
      IDLE_ACTIVITY_EVENTS.forEach((eventName) => {
        window.removeEventListener(eventName, registerActivity);
      });
      clearIdleTimers();
    };
  }, [clearIdleTimers, isInitializing, registerActivity, token, user]);

  // Daftarkan handler global untuk respons 401 (token habis / tidak valid)
  useEffect(() => {
    setUnauthorizedHandler((message) => {
      logout(message || EXPIRED_SESSION_MESSAGE);
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // Pulihkan & verifikasi sesi saat aplikasi pertama kali dimuat
  useEffect(() => {
    let isMounted = true;

    async function hydrateSession() {
      const savedUser = getStoredUser();

      try {
        const { data } = await apiClient.get('/auth/me');
        if (isMounted && data?.user) {
          setToken('cookie');
          setUser(data.user);
          saveSession(data.user);
          applySessionResponse(data);
        }
      } catch (err) {
        if (isMounted && savedUser && err.response?.status === 401) {
          clearSession();
          setSessionNotice(EXPIRED_SESSION_MESSAGE);
        }
        if (isMounted && !err.response && savedUser) {
          setToken('cookie');
          setUser(savedUser);
        }
        // Jika server sedang mati/offline, jangan bikin layar putih.
        if (isMounted && !err.response) {
          console.warn('Tidak dapat memverifikasi sesi ke server:', err.message);
        }
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    }

    hydrateSession();

    return () => {
      isMounted = false;
    };
  }, [applySessionResponse]);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthUser> => {
      const normalizedEmail = email.trim().toLowerCase();
      const { data } = await apiClient.post('/auth/login', {
        email: normalizedEmail,
        password,
      });

      if (!data?.user?.role) {
        throw new Error('Respons server tidak lengkap.');
      }

      saveSession(data.user);
      applySessionResponse(data);
      setToken('cookie');
      setUser(data.user);
      setSessionNotice('');

      return data.user;
    },
    [applySessionResponse]
  );

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const value: AuthContextValue = {
    token,
    user,
    petugasAktif,
    setPetugasAktif,
    isAuthenticated: Boolean(token && user),
    isInitializing,
    sessionNotice,
    login,
    logout,
    clearSessionNotice,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
      {idleWarningVisible && (
        <div className="modal-backdrop session-timeout-backdrop" role="presentation">
          <section
            ref={idleModalRef}
            className="edit-stock-card session-timeout-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="session-timeout-title"
          >
            <span className="section-eyebrow">SESI AKAN BERAKHIR</span>
            <h2 id="session-timeout-title">Tidak ada aktivitas</h2>
            <p>
              Sesi akan logout dalam 1 menit karena tidak ada aktivitas.
            </p>
            <Button type="button" className="btn-primary" onClick={registerActivity}>
              Tetap Di Sini
            </Button>
          </section>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam <AuthProvider>.');
  }
  return ctx;
}
