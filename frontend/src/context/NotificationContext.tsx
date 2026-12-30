import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import apiClient from '../api/client';
import { useAuth } from './AuthContext';
import NotificationModal from '../components/NotificationModal';
import type { NotificationCounts, NotificationItem } from '../utils/notifications';

type NotificationContextValue = {
  items: NotificationItem[];
  counts: NotificationCounts;
  unreadCount: number;
  loading: boolean;
  error: string;
  refreshNotifications: () => Promise<void>;
  openModal: () => void;
  closeModal: () => void;
  markAllRead: () => Promise<void>;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  const canViewCriticalAlerts = Boolean(isAuthenticated && user?.role !== 'kasir');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [counts, setCounts] = useState<NotificationCounts>({ semua: 0, kritis: 0, waspada: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [markingRead, setMarkingRead] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (!canViewCriticalAlerts) {
      setItems([]);
      setCounts({ semua: 0, kritis: 0, waspada: 0 });
      setUnreadCount(0);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/notifikasi');
      setItems(Array.isArray(data?.items) ? data.items : []);
      setCounts(data?.counts || { semua: 0, kritis: 0, waspada: 0 });
      setUnreadCount(Number(data?.unread_count || 0));
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal memuat notifikasi.'
      );
    } finally {
      setLoading(false);
    }
  }, [canViewCriticalAlerts]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  const openModal = useCallback(() => {
    setIsModalOpen(true);
    refreshNotifications();
  }, [refreshNotifications]);

  const closeModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  const markAllRead = useCallback(async () => {
    setMarkingRead(true);
    setError('');
    try {
      await apiClient.patch('/notifikasi/read-all');
      setItems((prev) => prev.map((item) => ({ ...item, status_baca: true })));
      setUnreadCount(0);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(
        !err.response
          ? 'Gagal terhubung ke server, coba lagi.'
          : err.response.data?.message || 'Gagal menandai notifikasi dibaca.'
      );
    } finally {
      setMarkingRead(false);
    }
  }, []);

  const value: NotificationContextValue = {
    items,
    counts,
    unreadCount,
    loading,
    error,
    refreshNotifications,
    openModal,
    closeModal,
    markAllRead,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
      {canViewCriticalAlerts && (
        <NotificationModal
          isOpen={isModalOpen}
          onClose={closeModal}
          items={items}
          counts={counts}
          unreadCount={unreadCount}
          loading={loading}
          error={error}
          onMarkAllRead={markAllRead}
          markingRead={markingRead}
        />
      )}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications harus digunakan di dalam <NotificationProvider>.');
  }
  return ctx;
}
