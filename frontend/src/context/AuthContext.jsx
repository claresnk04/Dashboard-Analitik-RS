import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import apiClient, { setUnauthorizedHandler } from '../api/client';
import {
  clearSession,
  getStoredPetugas,
  getStoredToken,
  getStoredUser,
  getTokenRemainingMs,
  isTokenExpired,
  savePetugas,
  saveSession,
} from '../utils/auth';
import useModalAccessibility from '../hooks/useModalAccessibility';

const AuthContext = createContext(null);

const EXPIRED_SESSION_MESSAGE = 'Sesi Anda telah berakhir, silakan masuk kembali.';
const IDLE_SESSION_MESSAGE = 'Anda telah logout karena tidak ada aktivitas selama 15 menit.';
const IDLE_TIMEOUT_MS = 15 * 60 * 1000;
const IDLE_WARNING_MS = 60 * 1000;
const IDLE_ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll', 'wheel'];

export function AuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [idleWarningVisible, setIdleWarningVisible] = useState(false);
  const [petugasAktif, setPetugasAktifState] = useState(() => getStoredPetugas());
  const [isInitializing, setIsInitializing] = useState(true);
  const [sessionNotice, setSessionNotice] = useState('');
  const expiryTimerRef = useRef(null);
  const idleWarningTimerRef = useRef(null);
  const idleLogoutTimerRef = useRef(null);
  const lastActivityRef = useRef(0);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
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
      clearExpiryTimer();
      clearIdleTimers();
      clearSession();
      setToken(null);
      setUser(null);
      setIdleWarningVisible(false);
      setPetugasAktifState('');
      setSessionNotice(reason);
    },
    [clearExpiryTimer, clearIdleTimers]
  );

  const setPetugasAktif = useCallback((nama, shift) => {
    const label = savePetugas(nama, shift);
    setPetugasAktifState(label);
    return label;
  }, []);

  const scheduleExpiryLogout = useCallback(
    (jwtToken) => {
      clearExpiryTimer();
      const remainingMs = getTokenRemainingMs(jwtToken);
      if (remainingMs <= 0) {
        logout(EXPIRED_SESSION_MESSAGE);
        return;
      }
      // Batasi setTimeout agar tidak overflow 32-bit integer (~24.8 hari)
      const safeDelay = Math.min(remainingMs, 2147483647);
      expiryTimerRef.current = setTimeout(() => {
        logout(EXPIRED_SESSION_MESSAGE);
      }, safeDelay);
    },
    [clearExpiryTimer, logout]
  );

  const scheduleIdleLogout = useCallback(() => {
    clearIdleTimers();
    if (!token || !user) return;

    idleWarningTimerRef.current = setTimeout(() => {
      setIdleWarningVisible(true);
    }, IDLE_TIMEOUT_MS - IDLE_WARNING_MS);

    idleLogoutTimerRef.current = setTimeout(() => {
      logout(IDLE_SESSION_MESSAGE);
    }, IDLE_TIMEOUT_MS);
  }, [clearIdleTimers, logout, token, user]);

  const registerActivity = useCallback(() => {
    if (!token || !user) return;

    const now = Date.now();
    if (now - lastActivityRef.current < 1000) return;
    lastActivityRef.current = now;
    setIdleWarningVisible(false);
    scheduleIdleLogout();
  }, [scheduleIdleLogout, token, user]);
  const idleModalRef = useModalAccessibility({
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
      const savedToken = getStoredToken();
      const savedUser = getStoredUser();

      if (!savedToken || !savedUser) {
        clearSession();
        if (isMounted) setIsInitializing(false);
        return;
      }

      if (isTokenExpired(savedToken)) {
        clearSession();
        if (isMounted) {
          setSessionNotice(EXPIRED_SESSION_MESSAGE);
          setIsInitializing(false);
        }
        return;
      }

      setToken(savedToken);
      setUser(savedUser);
      scheduleExpiryLogout(savedToken);

      try {
        const { data } = await apiClient.get('/auth/me');
        if (isMounted && data?.user) {
          setUser(data.user);
          saveSession(savedToken, data.user);
        }
      } catch (err) {
        // Jika 401, interceptor sudah otomatis memanggil logout() + redirect ke /login.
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
      clearExpiryTimer();
    };
  }, [clearExpiryTimer, scheduleExpiryLogout]);

  const login = useCallback(
    async (email, password) => {
      const normalizedEmail = email.trim().toLowerCase();
      const { data } = await apiClient.post('/auth/login', {
        email: normalizedEmail,
        password,
      });

      if (!data?.token || !data?.user?.role) {
        throw new Error('Respons server tidak lengkap.');
      }

      saveSession(data.token, data.user);
      setToken(data.token);
      setUser(data.user);
      setSessionNotice('');
      scheduleExpiryLogout(data.token);

      return data.user;
    },
    [scheduleExpiryLogout]
  );

  const clearSessionNotice = useCallback(() => {
    setSessionNotice('');
  }, []);

  const value = {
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
            <button type="button" className="btn-primary" onClick={registerActivity}>
              Tetap Di Sini
            </button>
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
