import {
  Camera,
  Download,
  FileSpreadsheet,
  HelpCircle,
  KeyRound,
  Printer,
  Smartphone,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function HelpModal({ open, onClose }: HelpModalProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  if (!open) return null;

  const isIos =
    typeof navigator !== 'undefined' &&
    /iphone|ipad|ipod/i.test(navigator.userAgent) &&
    !(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalled(true);
    }
    setDeferredPrompt(null);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="help-modal-title">
      <div className="modal-card" style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <h2 id="help-modal-title" className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HelpCircle size={20} color="#1d4ed8" />
            <span>KeyPop Quick Teacher Guide</span>
          </h2>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gap: '0.85rem' }}>
          {/* Install App Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
              color: '#ffffff',
              borderRadius: 14,
              padding: '1rem 1.1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.85rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1, minWidth: 210 }}>
              <Smartphone size={22} color="#93c5fd" />
              <div>
                <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>Install KeyPop App</div>
                <div style={{ fontSize: '0.82rem', color: 'rgba(255,255,255,0.82)' }}>
                  {installed
                    ? 'KeyPop is installed on this device!'
                    : isIos
                      ? 'On iPhone/iPad: tap Share (↑) in Safari → Add to Home Screen.'
                      : 'Install on Android, iOS, or Laptop for full-screen access.'}
                </div>
              </div>
            </div>
            {deferredPrompt && !installed && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#ffffff', color: '#0f172a', fontWeight: 800 }}
                onClick={() => void handleInstallClick()}
              >
                <Download size={14} />
                <span>Install Now</span>
              </button>
            )}
          </div>

          {/* 4 Helpful Tips */}
          <div className="help-tips-grid">
            <div className="help-tip-item">
              <div className="help-tip-icon">
                <Printer size={18} />
              </div>
              <div>
                <strong>1. Print Answer Sheets</strong>
                <p>
                  Choose 20, 25, 50, or 60 items in <strong>Sheets</strong>. Print on clean white paper
                  and keep all 4 corner squares visible.
                </p>
              </div>
            </div>

            <div className="help-tip-item">
              <div className="help-tip-icon">
                <Camera size={18} />
              </div>
              <div>
                <strong>2. Accurate Mobile Scanning</strong>
                <p>
                  Place the sheet on a flat, well-lit surface. Align the 4 black-and-white corner
                  squares inside the 4 viewfinder boxes until they turn blue.
                </p>
              </div>
            </div>

            <div className="help-tip-item">
              <div className="help-tip-icon">
                <FileSpreadsheet size={18} />
              </div>
              <div>
                <strong>3. Import &amp; Export CSV</strong>
                <p>
                  Import your student roster with 5-digit KeyPop IDs in <strong>Students</strong>,
                  then export graded scores and item analysis in <strong>Quizzes</strong> or{' '}
                  <strong>Classes</strong>.
                </p>
              </div>
            </div>

            <div className="help-tip-item">
              <div className="help-tip-icon">
                <KeyRound size={18} />
              </div>
              <div>
                <strong>4. Sync &amp; License Codes</strong>
                <p>
                  Use the same account on your phone and laptop—everything syncs automatically.
                  Redeem single-use license codes anytime in <strong>My Account</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
