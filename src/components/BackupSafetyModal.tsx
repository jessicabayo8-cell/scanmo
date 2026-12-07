import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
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
  getDriveAutoSyncEnabled,
  getGoogleClientId,
  saveGoogleClientId,
  setDriveAutoSyncEnabled,
  syncWorkspaceToGoogleDrive,
} from '../utils/googleDriveDb';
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
  userEmail = '',
  students,
  results,
  sheetMeta,
  answerKey,
  quizzes,
  ecrSheetUrl = '',
  ecrScriptUrl = '',
  ecrSectionLinks = {},
  required = true,
  onComplete,
  onClose,
}: BackupSafetyModalProps) {
  const folderApiSupported = isDeviceFolderApiSupported();
  const [saveLocallyChecked, setSaveLocallyChecked] = useState(true);
  const [saveToDriveChecked, setSaveToDriveChecked] = useState(() =>
    getDriveAutoSyncEnabled(userId) || Boolean(getGoogleClientId()),
  );
  const [googleClientId, setGoogleClientId] = useState(() => getGoogleClientId());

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

  const handleAllowAndSetup = async () => {
    if (!saveLocallyChecked && !saveToDriveChecked) {
      setErrorMessage('Please check at least one option (Save Locally and/or Google Drive).');
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    const completedItems: string[] = [];

    try {
      // 1. Local Device Save
      if (saveLocallyChecked) {
        await requestPersistentStoragePermission();
        if (folderApiSupported && !folderConnected) {
          try {
            const res = await connectDeviceFolder(userId);
            setFolderConnected(true);
            setFolderName(res.folderName);
            completedItems.push(
              `Local Folder Connected: "${res.folderName}" (KeyPop/Scanned Sheets)`,
            );
            if (scannedImageCount > 0) {
              void exportLocalSheetsToFolder(userId, results).catch(() => {});
            }
          } catch {
            completedItems.push(
              'Local Device Storage Enabled (all scanned sheets stay saved on this device)',
            );
          }
        } else if (folderConnected) {
          completedItems.push(
            `Local Folder Active: "${folderName || 'KeyPop'}" (auto-saving every scan)`,
          );
          if (scannedImageCount > 0) {
            void exportLocalSheetsToFolder(userId, results).catch(() => {});
          }
        } else {
          completedItems.push(
            'Local Device Storage Enabled (all scanned sheets stay saved on this device)',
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
      }

      // 2. Google Drive Auto-Upload (creates "KeyPop Data/Scanned Sheets" fast, then uploads images in background)
      if (saveToDriveChecked) {
        const clientId = googleClientId.trim();
        if (!clientId) {
          throw new Error(
            'Please enter a Google OAuth Client ID for Google Drive, or uncheck Google Drive to save locally only.',
          );
        }
        saveGoogleClientId(clientId);

        const payload = {
          version: 1 as const,
          updatedAt: new Date().toISOString(),
          userId,
          userEmail,
          students,
          results,
          sheetMeta,
          answerKey,
          quizzes,
          ecrSheetUrl,
          ecrScriptUrl,
          ecrSectionLinks,
        };

        // Fast permission + folder creation ("KeyPop Data/Scanned Sheets") without freezing UI
        const driveRes = await syncWorkspaceToGoogleDrive(clientId, payload, {
          forcePrompt: true,
          includeImages: false,
        });
        setDriveAutoSyncEnabled(userId, true);
        completedItems.push(
          `Google Drive Folder Ready: "${driveRes.folderName}" (auto-uploading scanned sheets)`,
        );

        // Upload any existing scanned sheet images smoothly in the background
        if (scannedImageCount > 0) {
          void syncWorkspaceToGoogleDrive(clientId, payload, {
            forcePrompt: false,
            includeImages: true,
          }).catch(() => {});
        }
      } else {
        setDriveAutoSyncEnabled(userId, false);
      }

      setThankYouSummary(completedItems);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Permission was cancelled. Please try again.';
      const isUnverified = /access_denied|403|verification|tester|blocked/i.test(rawMsg);
      if (isUnverified && saveLocallyChecked) {
        setDriveAutoSyncEnabled(userId, false);
        setSaveToDriveChecked(false);
        setErrorMessage(
          'Google Drive blocked access (Error 403: app is still in Google OAuth Testing mode). We kept Local Auto-Save enabled—click ALLOW again to continue with Local Save, or ask Admin to publish the Google OAuth app.',
        );
      } else {
        setErrorMessage(rawMsg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Auto-Save Scanned Answer Sheets"
      style={{ zIndex: 135 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 460,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid #bbf7d0',
          boxShadow: '0 20px 55px rgba(15, 23, 42, 0.38)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #14532d 0%, #15803d 100%)',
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
            <span>{thankYouSummary ? 'Setup Complete' : 'Protect Your Scanned Papers'}</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, paddingRight: '1.5rem' }}>
            {thankYouSummary
              ? 'Thank You! Auto-Save Is Active'
              : 'Save Scanned Sheets Automatically'}
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#dcfce7', lineHeight: 1.45 }}>
            {thankYouSummary
              ? 'Your permission has been granted. Every scanned answer sheet will now be safely stored.'
              : 'Choose where to save your students’ scanned answer sheets and click ALLOW to activate.'}
          </p>
        </div>

        {/* Body */}
        {thankYouSummary ? (
          <div style={{ padding: '1.1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div
              style={{
                background: '#f0fdf4',
                border: '1.5px solid #86efac',
                borderRadius: 12,
                padding: '0.9rem 1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem', color: '#14532d' }}>
                <CheckCircle2 size={18} />
                <strong style={{ fontSize: '0.95rem' }}>Thank you for securing your files!</strong>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem', color: '#166534' }}>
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
          <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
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

            {/* Checkbox 1: Save Locally */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.7rem 0.8rem',
                borderRadius: 12,
                border: saveLocallyChecked ? '1.5px solid #22c55e' : '1px solid #e2e8f0',
                background: saveLocallyChecked ? '#f0fdf4' : '#f8fafc',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={saveLocallyChecked}
                onChange={(e) => setSaveLocallyChecked(e.target.checked)}
                style={{ width: 19, height: 19, marginTop: 2, accentColor: '#15803d', cursor: 'pointer', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.88rem', color: '#0f172a' }}>
                  <FolderDown size={15} style={{ color: '#15803d', flexShrink: 0 }} />
                  <span>Save Scanned Sheets Locally</span>
                </strong>
                <span style={{ display: 'block', fontSize: '0.78rem', color: '#475569', marginTop: '0.15rem', lineHeight: 1.4 }}>
                  {folderConnected
                    ? `Connected folder: "${folderName}" (${scannedImageCount} sheet(s) on device).`
                    : `Saves every scanned paper locally on your phone/PC (${scannedImageCount} sheet(s) stored).`}
                </span>
              </div>
            </label>

            {/* Checkbox 2: Auto-Upload to Google Drive */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.7rem 0.8rem',
                borderRadius: 12,
                border: saveToDriveChecked ? '1.5px solid #3b82f6' : '1px solid #e2e8f0',
                background: saveToDriveChecked ? '#eff6ff' : '#f8fafc',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={saveToDriveChecked}
                onChange={(e) => setSaveToDriveChecked(e.target.checked)}
                style={{ width: 19, height: 19, marginTop: 2, accentColor: '#1d4ed8', cursor: 'pointer', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.88rem', color: '#0f172a' }}>
                  <CloudUpload size={15} style={{ color: '#1d4ed8', flexShrink: 0 }} />
                  <span>Auto-Upload to Google Drive Folder</span>
                </strong>
                <span style={{ display: 'block', fontSize: '0.78rem', color: '#475569', marginTop: '0.15rem', lineHeight: 1.4 }}>
                  Automatically creates <strong>KeyPop Data / Scanned Sheets</strong> in your Google Drive and uploads every scanned sheet once allowed.
                </span>
              </div>
            </label>

            {saveToDriveChecked && !getGoogleClientId() && (
              <div>
                <input
                  type="text"
                  className="input"
                  placeholder="Google OAuth Client ID (e.g. 123456-xxx.apps.googleusercontent.com)"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  style={{ fontSize: '0.78rem' }}
                />
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={busy || (!saveLocallyChecked && !saveToDriveChecked)}
              onClick={() => void handleAllowAndSetup()}
            >
              <FolderCheck size={16} />
              <span>{busy ? 'Requesting Permission…' : 'ALLOW & Activate Auto-Save'}</span>
            </button>

            <p style={{ margin: 0, fontSize: '0.74rem', color: '#64748b', textAlign: 'center' }}>
              You can also download a full account backup anytime under <strong>Downloads</strong>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
