import { useState } from 'react';
import { BellRing, CheckCircle2, X } from 'lucide-react';

interface NotificationPermissionModalProps {
  onClose: () => void;
}

export function NotificationPermissionModal({ onClose }: NotificationPermissionModalProps) {
  const [busy, setBusy] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleAllow = async () => {
    setBusy(true);
    try {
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
              new Notification('KeyPop Notifications Enabled', {
                body: 'You will now receive live updates and announcements from KeyPop Admin.',
              });
            } catch {
              // ignore in restricted mobile webviews
            }
          }
        } catch {
          // ignore if WebView blocks native prompt; in-app live alerts still work
        }
      }
      setDoneMsg('Thank you! Live KeyPop notifications are now enabled.');
      window.setTimeout(onClose, 1100);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Allow KeyPop Notifications"
      style={{ zIndex: 250 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 440,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid #bbf7d0',
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.35)',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(135deg, #14532d 0%, #15803d 100%)',
            color: '#ffffff',
            padding: '1rem 1.15rem 0.9rem',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute',
              top: '0.8rem',
              right: '0.8rem',
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', paddingRight: '1.8rem' }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.18)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BellRing size={19} color="#fef08a" />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                Stay Updated with Live Alerts
              </h2>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: '#dcfce7' }}>
                Get instant pop-up announcements &amp; promos
              </p>
            </div>
          </div>
        </div>

        <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {doneMsg ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.75rem',
                borderRadius: 10,
                background: '#f0fdf4',
                border: '1px solid #86efac',
                color: '#14532d',
                fontSize: '0.86rem',
                fontWeight: 700,
              }}
            >
              <CheckCircle2 size={18} />
              <span>{doneMsg}</span>
            </div>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: '0.86rem', color: '#334155', lineHeight: 1.55 }}>
                Tap <strong>ALLOW</strong> so KeyPop can notify you right away whenever the Admin posts important announcements, referral rewards, or system updates.
              </p>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ flex: '1 1 110px' }}
                  onClick={onClose}
                >
                  Not Now
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: '2 1 170px' }}
                  disabled={busy}
                  onClick={() => void handleAllow()}
                >
                  <BellRing size={15} />
                  <span>{busy ? 'Requesting…' : 'ALLOW Notifications'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
