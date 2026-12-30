import { useEffect, useRef } from 'react';

const DEFAULT_INTERVAL_MS = 30_000;

/**
 * Menjaga tampilan operasional mengikuti perubahan role lain tanpa
 * mengirim request terus-menerus saat tab sedang tidak dilihat.
 */
export default function useAutoRefresh(
  callback: () => void | Promise<void>,
  intervalMs = DEFAULT_INTERVAL_MS,
  enabled = true
) {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled) return undefined;

    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void callbackRef.current();
      }
    };

    const intervalId = window.setInterval(refreshIfVisible, intervalMs);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshIfVisible();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, intervalMs]);
}
