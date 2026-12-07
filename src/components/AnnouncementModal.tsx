import { useState } from 'react';
import { Bell, BellRing, CheckCircle2, Gift, Megaphone, X } from 'lucide-react';

export interface AdminAnnouncement {
  id: string;
  title: string;
  badgeText?: string;
  body: string;
  active: boolean;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
}

interface AnnouncementModalProps {
  announcement: AdminAnnouncement;
  onClose: () => void;
}

export function AnnouncementModal({ announcement, onClose }: AnnouncementModalProps) {
  const [notifStatus, setNotifStatus] = useState<'default' | 'granted' | 'denied' | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  });
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const handleEnableNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('unsupported');
      setNotifFeedback('Browser notifications are not supported on this device.');
      return;
    }
    try {
      const perm = await Notification.requestPermission();
      setNotifStatus(perm);
      if (perm === 'granted') {
        setNotifFeedback('Notifications enabled! You will be alerted for future admin announcements.');
        try {
          new Notification(announcement.title, {
            body: announcement.body.slice(0, 140),
          });
        } catch {
          // ignore if Notification constructor is restricted in mobile webview
        }
      } else if (perm === 'denied') {
        setNotifFeedback('Notification permission was blocked in browser settings.');
      }
    } catch {
      setNotifFeedback('Could not request notification permission.');
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Announcement"
      style={{ zIndex: 260 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 460,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid #bbf7d0',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
        }}
      >
        {/* Decorative Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #14532d 0%, #15803d 60%, #0d9488 100%)',
            padding: '1.15rem 1.25rem 1rem',
            color: '#ffffff',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close announcement"
            style={{
              position: 'absolute',
              top: '0.85rem',
              right: '0.85rem',
              width: 32,
              height: 32,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.35)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              background: 'rgba(250, 204, 21, 0.22)',
              border: '1px solid rgba(253, 224, 71, 0.55)',
              color: '#fef08a',
              fontSize: '0.73rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              padding: '0.24rem 0.6rem',
              borderRadius: 999,
              marginBottom: '0.55rem',
            }}
          >
            <Gift size={13} />
            <span>{announcement.badgeText || 'Admin Announcement'}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', paddingRight: '2rem' }}>
            <Megaphone size={22} style={{ flexShrink: 0, marginTop: 2, color: '#bbf7d0' }} />
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, lineHeight: 1.3 }}>
              {announcement.title}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '1.15rem 1.25rem' }}>
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 12,
              padding: '0.9rem 1rem',
              fontSize: '0.92rem',
              lineHeight: 1.6,
              color: '#1e293b',
              whiteSpace: 'pre-wrap',
            }}
          >
            {announcement.body}
          </div>

          <div
            style={{
              marginTop: '0.6rem',
              fontSize: '0.75rem',
              color: '#64748b',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.3rem',
            }}
          >
            <span>Posted by {announcement.createdBy || 'KeyPop Admin'}</span>
            <span>{new Date(announcement.createdAt).toLocaleDateString()}</span>
          </div>

          {notifFeedback && (
            <div
              style={{
                marginTop: '0.65rem',
                padding: '0.5rem 0.7rem',
                borderRadius: 8,
                background: notifStatus === 'granted' ? '#ecfdf5' : '#fef3c7',
                color: notifStatus === 'granted' ? '#065f46' : '#92400e',
                fontSize: '0.78rem',
                fontWeight: 600,
              }}
            >
              {notifFeedback}
            </div>
          )}

          {/* Actions: Permission to be notified + Close */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.55rem',
              marginTop: '1rem',
            }}
          >
            {notifStatus === 'granted' ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: '#15803d',
                }}
              >
                <CheckCircle2 size={15} />
                <span>Notifications Enabled</span>
              </span>
            ) : (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => void handleEnableNotifications()}
              >
                {notifStatus === 'denied' ? <Bell size={14} /> : <BellRing size={14} />}
                <span>Notify Me of Promos</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onClose}
            >
              <span>Got It</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
