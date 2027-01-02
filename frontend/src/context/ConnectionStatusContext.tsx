import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import apiClient, { setConnectionListeners } from '../api/client';

export type ConnectionStatus = 'checking' | 'connected' | 'disconnected';
export type DisconnectReason = 'offline' | 'server' | 'database' | null;

type ConnectionStatusContextValue = {
  status: ConnectionStatus;
  reason: DisconnectReason;
  isChecking: boolean;
  lastCheckedAt: string | null;
  checkConnection: () => Promise<boolean>;
};

const CONNECTED_POLL_INTERVAL_MS = 30_000;
const DISCONNECTED_POLL_INTERVAL_MS = 10_000;
const HEALTH_CHECK_TIMEOUT_MS = 5_000;

const ConnectionStatusContext = createContext<ConnectionStatusContextValue | null>(null);

export function ConnectionStatusProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>(() => (
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'disconnected' : 'checking'
  ));
  const [reason, setReason] = useState<DisconnectReason>(() => (
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : null
  ));
  const [isChecking, setIsChecking] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (inFlightRef.current) return inFlightRef.current;

    const run = async (): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (mountedRef.current) {
          setStatus('disconnected');
          setReason('offline');
          setLastCheckedAt(new Date().toISOString());
          setIsChecking(false);
        }
        return false;
      }

      if (mountedRef.current) setIsChecking(true);
      try {
        const response = await apiClient.get<{ status?: string; database?: string }>('/health', {
          timeout: HEALTH_CHECK_TIMEOUT_MS,
        });
        const isHealthy = response.data?.status === 'ok';
        if (mountedRef.current) {
          setStatus(isHealthy ? 'connected' : 'disconnected');
          setReason(isHealthy ? null : 'server');
          setLastCheckedAt(new Date().toISOString());
        }
        return isHealthy;
      } catch (err: unknown) {
        const responseStatus = (
          typeof err === 'object'
          && err !== null
          && 'response' in err
          && typeof (err as { response?: { status?: number } }).response?.status === 'number'
        )
          ? (err as { response: { status: number } }).response.status
          : undefined;
        if (mountedRef.current) {
          setStatus('disconnected');
          setReason(responseStatus === 503 ? 'database' : 'server');
          setLastCheckedAt(new Date().toISOString());
        }
        return false;
      } finally {
        if (mountedRef.current) setIsChecking(false);
        inFlightRef.current = null;
      }
    };

    const promise = run();
    inFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setConnectionListeners({
      onSuccess: () => {
        if (!mountedRef.current) return;
        setStatus('connected');
        setReason(null);
        setLastCheckedAt(new Date().toISOString());
      },
      onFailure: (failureReason) => {
        if (!mountedRef.current) return;
        setStatus('disconnected');
        setReason(
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : failureReason
        );
        setLastCheckedAt(new Date().toISOString());
      },
    });
    return () => {
      setConnectionListeners({ onSuccess: null, onFailure: null });
    };
  }, []);

  useEffect(() => {
    void checkConnection();

    const handleOnline = () => {
      void checkConnection();
    };
    const handleOffline = () => {
      if (!mountedRef.current) return;
      setStatus('disconnected');
      setReason('offline');
      setLastCheckedAt(new Date().toISOString());
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkConnection();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [checkConnection]);

  useEffect(() => {
    const intervalMs = status === 'disconnected'
      ? DISCONNECTED_POLL_INTERVAL_MS
      : CONNECTED_POLL_INTERVAL_MS;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkConnection();
      }
    }, intervalMs);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [status, checkConnection]);

  return (
    <ConnectionStatusContext.Provider
      value={{
        status,
        reason,
        isChecking,
        lastCheckedAt,
        checkConnection,
      }}
    >
      {children}
    </ConnectionStatusContext.Provider>
  );
}

export function useConnectionStatus() {
  const ctx = useContext(ConnectionStatusContext);
  if (!ctx) {
    throw new Error('useConnectionStatus harus digunakan di dalam <ConnectionStatusProvider>.');
  }
  return ctx;
}
