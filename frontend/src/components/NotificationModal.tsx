import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from './Button';
import useModalAccessibility from '../hooks/useModalAccessibility';
import {
  formatRelativeTime,
  getAlertMeta,
  NotificationCounts,
  NotificationItem,
  splitAlertMessage,
} from '../utils/notifications';

type NotificationModalProps = {
  isOpen: boolean;
  onClose: () => void;
  items: NotificationItem[];
  counts: NotificationCounts;
  unreadCount: number;
  loading: boolean;
  error: string;
  onMarkAllRead: () => Promise<void>;
  markingRead: boolean;
};

export default function NotificationModal({
  isOpen,
  onClose,
  items,
  counts,
  unreadCount,
  loading,
  error,
  onMarkAllRead,
  markingRead,
}: NotificationModalProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'semua' | 'kritis' | 'waspada'>('semua');
  const modalRef = useModalAccessibility({
    open: isOpen,
    onClose,
  });

  if (!isOpen) return null;

  const filteredItems =
    activeTab === 'semua'
      ? items
      : items.filter((item) => item.level === activeTab);

  const handleJump = (kategori) => {
    const meta = getAlertMeta(kategori);
    onClose();
    navigate(meta.route);
  };

  return (
    <div
      ref={modalRef}
      className="modal-backdrop notification-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="notif-modal-card">
        <div className="notif-modal-header">
          <div>
            <h2 id="notif-modal-title" className="notif-modal-title">
              Notifikasi Kritis ({unreadCount})
            </h2>
            <p className="notif-modal-subtitle">Web Push Alert &middot; Real-time</p>
          </div>
          <Button
            type="button"
            className="icon-close-btn"
            variant="secondary"
            size="icon"
            onClick={onClose}
            aria-label="Tutup notifikasi kritis"
          >
            <X size={18} />
          </Button>
        </div>

        <div className="notif-modal-divider" />

        <div className="notif-tabs" role="tablist" aria-label="Filter tingkat notifikasi">
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'semua'}
            className={`notif-tab${activeTab === 'semua' ? ' is-active' : ''}`}
            variant="outline"
            size="sm"
            isActive={activeTab === 'semua'}
            onClick={() => setActiveTab('semua')}
          >
            Semua ({counts.semua})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'kritis'}
            className={`notif-tab${activeTab === 'kritis' ? ' is-active' : ''}`}
            variant="outline"
            size="sm"
            isActive={activeTab === 'kritis'}
            onClick={() => setActiveTab('kritis')}
          >
            Kritis ({counts.kritis})
          </Button>
          <Button
            type="button"
            role="tab"
            aria-selected={activeTab === 'waspada'}
            className={`notif-tab${activeTab === 'waspada' ? ' is-active' : ''}`}
            variant="outline"
            size="sm"
            isActive={activeTab === 'waspada'}
            onClick={() => setActiveTab('waspada')}
          >
            Waspada ({counts.waspada})
          </Button>
        </div>

        <div className="notif-list">
          {loading ? (
            <div className="notif-empty">Memuat notifikasi...</div>
          ) : error ? (
            <div className="notif-empty notif-empty--error">{error}</div>
          ) : filteredItems.length === 0 ? (
            <div className="notif-empty">
              Tidak ada notifikasi pada kategori ini.
            </div>
          ) : (
            filteredItems.map((item) => {
              const meta = getAlertMeta(item.kategori);
              const { title, detail } = splitAlertMessage(item.pesan);
              const isKritis = item.level === 'kritis';

              return (
                <article
                  key={item.id_notif}
                  className={`notif-item ${
                    isKritis ? 'notif-item--kritis' : 'notif-item--waspada'
                  }${item.status_baca ? ' is-read' : ''}`}
                >
                  <div className="notif-item-top">
                    <span className="notif-item-meta">
                      {meta.label} &middot; {formatRelativeTime(item.created_at)}
                    </span>
                    <span
                      className={`level-pill ${
                        isKritis ? 'level-pill--kritis' : 'level-pill--waspada'
                      }`}
                    >
                      {isKritis ? 'Kritis' : 'Waspada'}
                    </span>
                  </div>

                  <h3 className="notif-item-title">{title}</h3>

                  <div className="notif-item-bottom">
                    <p className="notif-item-detail">{detail || 'Perlu tindak lanjut unit terkait.'}</p>
                    <Button
                      type="button"
                      className="btn-lihat"
                      variant="outline"
                      size="sm"
                      onClick={() => handleJump(item.kategori)}
                    >
                      Lihat
                    </Button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <div className="notif-modal-footer">
          <Button
            type="button"
            className="btn-outline-card"
            variant="outline"
            size="sm"
            onClick={onMarkAllRead}
            disabled={markingRead || unreadCount === 0}
          >
            {markingRead ? 'Menyimpan...' : 'Tandai Dibaca'}
          </Button>
          <Button type="button" className="btn-solid-green" variant="primary" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
}
