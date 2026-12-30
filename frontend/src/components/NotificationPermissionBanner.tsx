import React, { useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { Button } from './Button';
import {
  registerServiceWorker,
  setNotificationPromptStatus,
  urlBase64ToUint8Array,
} from '../utils/notifications';
import apiClient from '../api/client';

export default function NotificationPermissionBanner({ onClose }) {
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState('');

  const handleAllow = async () => {
    setRequesting(true);
    setError('');
    try {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        throw new Error('Browser ini tidak mendukung notifikasi.');
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setNotificationPromptStatus(permission === 'denied' ? 'denied' : 'dismissed');
        onClose();
        return;
      }

      const registration = await registerServiceWorker();
      const { data } = await apiClient.get('/notifikasi/push-key');
      const existingSubscription = await registration.pushManager.getSubscription();
      const subscription = existingSubscription || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(data.public_key),
      });
      await apiClient.post('/notifikasi/subscription', subscription.toJSON());
      setNotificationPromptStatus('granted');
      onClose();
    } catch (err) {
      setNotificationPromptStatus('failed');
      setError(
        err.response?.data?.message
          || err.message
          || 'Gagal mengaktifkan notifikasi. Silakan coba lagi.'
      );
    } finally {
      setRequesting(false);
    }
  };

  const handleBlock = () => {
    setNotificationPromptStatus('dismissed');
    onClose();
  };

  return (
    <section
      className="notif-permission-card"
      role="region"
      aria-labelledby="notif-permission-title"
    >
      <Button
        type="button"
        className="icon-close-btn notif-permission-close"
        variant="secondary"
        size="icon"
        onClick={handleBlock}
        aria-label="Tutup permintaan izin notifikasi"
      >
        <X size={16} />
      </Button>

      <div className="notif-permission-body">
        <div className="notif-permission-header">
          <BellRing size={19} strokeWidth={2} className="notif-permission-icon" />
          <h2 id="notif-permission-title" className="notif-permission-title">
            Izinkan Notifikasi?
          </h2>
        </div>
        <p className="notif-permission-desc">
          Aktifkan Notifikasi agar sistem dapat mengirimkan peringatan saat kondisi operasional
          melewati batas aman.
        </p>
      </div>

      <div className="notif-permission-actions">
        <Button
          type="button"
          className="btn-outline-card"
          variant="secondary"
          size="sm"
          onClick={handleBlock}
          disabled={requesting}
        >
          Blokir
        </Button>
        <Button
          type="button"
          className="btn-solid-green"
          variant="primary"
          size="sm"
          onClick={handleAllow}
          disabled={requesting}
        >
          {requesting ? 'Memproses...' : 'Izinkan'}
        </Button>
      </div>
      {error && <p className="notif-permission-error" role="alert">{error}</p>}
    </section>
  );
}
