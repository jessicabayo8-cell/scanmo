import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderCheck,
  FolderDown,
  PartyPopper,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AnswerKey,
  EcrSectionLink,
  Quiz,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from '../types';
import {
  connectDeviceFolder,
  exportLocalSheetsToFolder,
  getConnectedDeviceFolderInfo,
  getLocalSheetStorageStats,
  isDeviceFolderApiSupported,
  requestPersistentStoragePermission,
} from '../utils/localSheetDb';

interface BackupSafetyModalProps {
  userId: string;
  userEmail?: string;
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
  required?: boolean;
  onComplete: () => void;
  onClose?: () => void;
}

export function BackupSafetyModal({
  userId,
  results,
  required = true,
  onComplete,
  onClose,
}: BackupSafetyModalProps) {
  const folderApiSupported = isDeviceFolderApiSupported();
  const [saveLocallyChecked, setSaveLocallyChecked] = useState(true);
  const [folderConnected, setFolderConnected] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [localSheetCount, setLocalSheetCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [thankYouSummary, setThankYouSummary] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [folderInfo, stats] = await Promise.all([
        getConnectedDeviceFolderInfo(userId),
        getLocalSheetStorageStats(userId),
      ]);
      if (cancelled) return;
      setFolderConnected(folderInfo.connected);
      setFolderName(folderInfo.folderName);
      setLocalSheetCount(stats.count);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const scannedImageCount = Math.max(
    localSheetCount,
    results.filter((r) => Boolean(r.capturedImageUrl)).length,
  );

  const handleAllowLocalSave = async () => {
    if (!saveLocallyChecked) {
      setErrorMessage('Please check "Save Scanned Sheets Locally" to continue.');
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    const completedItems: string[] = [];

    try {
      await requestPersistentStoragePermission();
      if (folderApiSupported && !folderConnected) {
        try {
          const res = await connectDeviceFolder(userId);
          setFolderConnected(true);
          setFolderName(res.folderName);
          completedItems.push(
            `Device Folder Connected: "${res.folderName}" (KeyPop/Scanned Sheets)`,
          );
          if (scannedImageCount > 0) {
            void exportLocalSheetsToFolder(userId, results).catch(() => {});
          }
        } catch {
          completedItems.push(
            'Local Phone / Device Storage Enabled (all scanned answer sheets will be saved on your device)',
          );
        }
      } else if (folderConnected) {
        completedItems.push(
          `Device Folder Active: "${folderName || 'KeyPop'}" (auto-saving every scanned sheet on your device)`,
        );
        if (scannedImageCount > 0) {
          void exportLocalSheetsToFolder(userId, results).catch(() => {});
        }
      } else {
        completedItems.push(
          'Local Phone / Device Storage Enabled (all scanned answer sheets will be saved on your device)',
        );
        if (scannedImageCount > 0) {
          void exportLocalSheetsToFolder(userId, results).catch(() => {});
        }
      }

      try {
        localStorage.setItem(`keypop.localAutoSave.${userId}`, '1');
      } catch {
        // ignore
      }

      setThankYouSummary(completedItems);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not enable local device storage. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Save Scanned Answer Sheets Locally"
      style={{ zIndex: 135 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 460,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
          boxShadow: '0 20px 55px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* Header */}
        <div
          className="kp-modal-hero-head"
          style={{
            background: 'linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
            color: '#ffffff',
            padding: '1rem 1.15rem 0.9rem',
            position: 'relative',
          }}
        >
          {(!required || thankYouSummary) && onClose && (
            <button
              type="button"
              onClick={thankYouSummary ? onComplete : onClose}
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
          )}

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              background: 'rgba(250, 204, 21, 0.22)',
              border: '1px solid rgba(253, 224, 71, 0.55)',
              color: '#fef08a',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              textTransform: 'uppercase',
              padding: '0.2rem 0.55rem',
              borderRadius: 999,
              marginBottom: '0.45rem',
            }}
          >
            {thankYouSummary ? <PartyPopper size={12} /> : <ShieldCheck size={12} />}
            <span>{thankYouSummary ? 'Setup Complete' : 'Save Scanned Papers Locally'}</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, paddingRight: '1.5rem', color: '#ffffff' }}>
            {thankYouSummary
              ? 'Thank You! Local Auto-Save Is Active'
              : 'Save Scanned Answer Sheets on Your Device'}
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#f4f4f5', lineHeight: 1.45 }}>
            {thankYouSummary
              ? 'Your scanned answer sheets will now be saved directly on your phone or device.'
              : 'All scanned answer sheets will be saved directly on your phone or computer so you never lose any student papers.'}
          </p>
        </div>

        {/* Body */}
        {thankYouSummary ? (
          <div style={{ padding: '1.1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div
              style={{
                background: 'var(--accent-soft)',
                border: '1.5px solid var(--accent-border)',
                borderRadius: 12,
                padding: '0.9rem 1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem', color: 'var(--text-primary)' }}>
                <CheckCircle2 size={18} style={{ color: 'var(--accent)' }} />
                <strong style={{ fontSize: '0.95rem' }}>Thank you for securing your scanned sheets!</strong>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                {thankYouSummary.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={onComplete}
            >
              <CheckCircle2 size={16} />
              <span>Continue to KeyPop</span>
            </button>
          </div>
        ) : (
          <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
            {errorMessage && (
              <div
                style={{
                  padding: '0.55rem 0.75rem',
                  borderRadius: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                {errorMessage}
              </div>
            )}

            {/* Checkbox: Save Locally on Phone / Device */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.75rem 0.85rem',
                borderRadius: 12,
                border: saveLocallyChecked ? '1.5px solid var(--accent-border)' : '1px solid var(--border)',
                background: saveLocallyChecked ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={saveLocallyChecked}
                onChange={(e) => setSaveLocallyChecked(e.target.checked)}
                style={{ width: 19, height: 19, marginTop: 2, accentColor: 'var(--accent)', cursor: 'pointer', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                  <FolderDown size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span>Save Scanned Answer Sheets Locally on My Phone / Device</span>
                </strong>
                <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.45 }}>
                  {folderConnected
                    ? `Connected folder: "${folderName}" (${scannedImageCount} sheet(s) on device). Every scan will be saved automatically.`
                    : `Automatically saves every scanned answer sheet photo directly on your phone or device (${scannedImageCount} sheet(s) currently stored).`}
                </span>
              </div>
            </label>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={busy || !saveLocallyChecked}
              onClick={() => {
                if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
                  void Notification.requestPermission().catch(() => undefined);
                }
                void handleAllowLocalSave();
              }}
            >
              <FolderCheck size={16} />
              <span>{busy ? 'Enabling Local Save…' : 'ALLOW & Save Scanned Sheets Locally'}</span>
            </button>

            <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'center' }}>
              You can also export or back up your files anytime under <strong>Downloads</strong>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
