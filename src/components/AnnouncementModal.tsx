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
  const [notifStatus, setNotifStatus] = useState<'default' | 'granted' | 'denied'>(() => {
    try {
      if (localStorage.getItem('keypop.inAppAlertsAllowed') === '1') {
        return 'granted';
      }
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') return 'granted';
    }
    return 'default';
  });
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const handleEnableNotifications = async () => {
    // Always enable KeyPop live in-app pop-up alerts (works in Messenger, iPhone Safari, Android Chrome & PWA)
    try {
      localStorage.setItem('keypop.inAppAlertsAllowed', '1');
    } catch {
      // ignore
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        const perm = await Notification.requestPermission();
        if (perm === 'granted') {
          try {
            new Notification(announcement.title, {
              body: announcement.body.slice(0, 140),
            });
          } catch {
            // ignore in restricted webviews
          }
        }
      } catch {
        // ignore if WebView blocks native prompt; in-app live alerts still work
      }
    }

    setNotifStatus('granted');
    const isMessenger =
      typeof navigator !== 'undefined' && /FBAN|FBAV|Messenger/i.test(navigator.userAgent);
    setNotifFeedback(
      isMessenger
        ? 'Notifications enabled! You will receive live KeyPop alerts here. For best experience, tap ⋮ / Share → Open in Chrome or Safari.'
        : 'Notifications enabled! You will receive live pop-up alerts for future admin announcements.',
    );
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
          border: '1px solid var(--border-strong)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.42)',
        }}
      >
        {/* Decorative Header */}
        <div
          className="kp-modal-hero-head"
          style={{
            background: 'linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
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
            <Megaphone size={22} style={{ flexShrink: 0, marginTop: 2, color: '#fca5a5' }} />
            <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, lineHeight: 1.3, color: '#ffffff' }}>
              {announcement.title}
            </h2>
          </div>
        </div>

        {/* Body */}
        <div style={{ padding: '1.15rem 1.25rem' }}>
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '0.9rem 1rem',
              fontSize: '0.92rem',
              lineHeight: 1.6,
              color: 'var(--text-primary)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {announcement.body}
          </div>

          <div
            style={{
              marginTop: '0.6rem',
              fontSize: '0.75rem',
              color: 'var(--text-muted)',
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
                background: notifStatus === 'granted' ? 'var(--green-bg)' : 'var(--amber-bg)',
                color: notifStatus === 'granted' ? 'var(--green-text)' : 'var(--amber-text)',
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
                  color: 'var(--green-text)',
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
