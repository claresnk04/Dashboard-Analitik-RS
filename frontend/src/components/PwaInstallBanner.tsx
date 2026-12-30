import React, { useEffect, useRef, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { Button } from './Button';

const DISMISS_KEY = 'rs_pwa_install_dismissed';

function isStandaloneMode() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function wasDismissed() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberDismissal() {
  try {
    sessionStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Abaikan jika storage tidak tersedia.
  }
}

export default function PwaInstallBanner() {
  const deferredPromptRef = useRef(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (isStandaloneMode() || wasDismissed()) return undefined;

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      deferredPromptRef.current = event;
      setInstallPrompt(event);
    };

    const handleAppInstalled = () => {
      deferredPromptRef.current = null;
      setInstallPrompt(null);
      setInstalling(false);
      rememberDismissal();
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (!installPrompt || isStandaloneMode()) return null;

  const handleInstall = async () => {
    const promptEvent = deferredPromptRef.current;
    if (!promptEvent || installing) return;

    setInstalling(true);
    try {
      await promptEvent.prompt();
      const result = await promptEvent.userChoice;
      if (result?.outcome === 'accepted') {
        rememberDismissal();
        setInstallPrompt(null);
        deferredPromptRef.current = null;
      } else {
        rememberDismissal();
        setInstallPrompt(null);
        deferredPromptRef.current = null;
      }
    } finally {
      setInstalling(false);
    }
  };

  const handleDismiss = () => {
    rememberDismissal();
    setInstallPrompt(null);
    deferredPromptRef.current = null;
  };

  return (
    <section
      className="pwa-install-card"
      role="region"
      aria-labelledby="pwa-install-title"
    >
      <Button
        type="button"
        className="icon-close-btn pwa-install-close"
        variant="secondary"
        size="icon"
        onClick={handleDismiss}
        disabled={installing}
        aria-label="Tutup ajakan instalasi aplikasi"
      >
        <X size={16} />
      </Button>

      <div className="pwa-install-icon" aria-hidden="true">
        <Smartphone size={19} strokeWidth={2.1} />
      </div>
      <div className="pwa-install-body">
        <h2 id="pwa-install-title" className="pwa-install-title">
          Pasang Dashboard Analitik
        </h2>
        <p className="pwa-install-desc">
          Akses dashboard lebih cepat dari layar utama perangkat Anda.
        </p>
      </div>
      <Button
        type="button"
        className="pwa-install-action"
        variant="primary"
        size="sm"
        onClick={handleInstall}
        disabled={installing}
      >
        <Download size={14} />
        <span>{installing ? 'Memproses...' : 'Pasang aplikasi'}</span>
      </Button>
    </section>
  );
}
