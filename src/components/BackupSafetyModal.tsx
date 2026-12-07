import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  FolderCheck,
  FolderDown,
  HardDriveDownload,
  ShieldAlert,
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
  autoSaveBackupToConnectedFolder,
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
  const [driveSyncedFolder, setDriveSyncedFolder] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [backupDone, setBackupDone] = useState(false);
  const [busyStep, setBusyStep] = useState<'allow' | 'backup' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      if (folderInfo.connected && getDriveAutoSyncEnabled(userId)) {
        setStorageReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const scannedImageCount = Math.max(
    localSheetCount,
    results.filter((r) => Boolean(r.capturedImageUrl)).length,
  );

  const handleAllowAndSetupStorage = async () => {
    if (!saveLocallyChecked && !saveToDriveChecked) {
      setErrorMessage('Please check at least one storage option (Save Locally and/or Google Drive).');
      return;
    }

    setBusyStep('allow');
    setErrorMessage(null);
    setStatusMessage(null);
    const messages: string[] = [];

    try {
      // 1. Local Device Save
      if (saveLocallyChecked) {
        await requestPersistentStoragePermission();
        if (folderApiSupported && !folderConnected) {
          try {
            const res = await connectDeviceFolder(userId);
            setFolderConnected(true);
            setFolderName(res.folderName);
            messages.push(`Local folder "${res.folderName}" connected (KeyPop/Scanned Sheets)`);
          } catch {
            // User skipped picker or unsupported; still export/protect locally
            if (scannedImageCount > 0) {
              const exp = await exportLocalSheetsToFolder(userId, results);
              messages.push(`Saved ${exp.savedCount} scanned sheet(s) locally`);
            } else {
              messages.push('Persistent local device storage enabled');
            }
          }
        } else if (scannedImageCount > 0) {
          const exp = await exportLocalSheetsToFolder(userId, results);
          messages.push(`Saved ${exp.savedCount} scanned sheet(s) locally`);
        } else {
          messages.push('Local device storage enabled for all future scans');
        }
        try {
          localStorage.setItem(`keypop.localAutoSave.${userId}`, '1');
        } catch {
          // ignore
        }
      }

      // 2. Google Drive Auto-Upload (creates "KeyPop Data/Scanned Sheets" automatically)
      if (saveToDriveChecked) {
        const clientId = googleClientId.trim();
        if (!clientId) {
          throw new Error(
            'To enable Google Drive auto-upload, please enter a Google OAuth Client ID (or uncheck Google Drive to save locally only).',
          );
        }
        saveGoogleClientId(clientId);
        const driveRes = await syncWorkspaceToGoogleDrive(
          clientId,
          {
            version: 1,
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
          },
          { forcePrompt: true, includeImages: true },
        );
        setDriveAutoSyncEnabled(userId, true);
        setDriveSyncedFolder(driveRes.folderName);
        messages.push(
          `Google Drive folder "${driveRes.folderName}" created & auto-upload enabled (${driveRes.uploadedSheets} sheet(s) uploaded)`,
        );
      } else {
        setDriveAutoSyncEnabled(userId, false);
      }

      setStorageReady(true);
      setStatusMessage(messages.join(' • '));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not complete permission setup.',
      );
    } finally {
      setBusyStep(null);
    }
  };

  const handleDownloadBackup = async () => {
    setBusyStep('backup');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const payload = {
        version: 1,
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
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const dateStr = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `keypop-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      if (folderConnected) {
        await autoSaveBackupToConnectedFolder(userId, payload);
      }

      setBackupDone(true);
      setStatusMessage(
        `Downloaded keypop-backup-${dateStr}.json (${students.length} students, ${results.length} scans, ${quizzes.length} exams).`,
      );
    } catch {
      setErrorMessage('Could not generate backup file. Please try again.');
    } finally {
      setBusyStep(null);
    }
  };

  const canProceed = storageReady && backupDone;

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Required Backup & Auto-Save Setup"
      style={{ zIndex: 135 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 520,
          width: '94%',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 0,
          border: '1px solid #bbf7d0',
          boxShadow: '0 20px 55px rgba(15, 23, 42, 0.38)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #14532d 0%, #15803d 100%)',
            color: '#ffffff',
            padding: '1.05rem 1.2rem 0.95rem',
            position: 'relative',
          }}
        >
          {!required && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              style={{
                position: 'absolute',
                top: '0.85rem',
                right: '0.85rem',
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
            <ShieldAlert size={12} />
            <span>{required ? 'Required Safety Setup' : 'Auto-Save & Backup'}</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, paddingRight: '1.5rem' }}>
            Save Scanned Sheets Locally &amp; Google Drive
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#dcfce7', lineHeight: 1.45 }}>
            Protect your students&apos; scanned answer sheets! Check where you want your scanned sheets saved automatically, click <strong>ALLOW</strong>, and download a quick backup.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {statusMessage && (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                borderRadius: 10,
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                fontSize: '0.8rem',
                fontWeight: 600,
                lineHeight: 1.4,
              }}
            >
              {statusMessage}
            </div>
          )}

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

          {/* Step 1: Choose Local Save and/or Google Drive Auto-Upload */}
          <div
            style={{
              border: storageReady ? '1.5px solid #22c55e' : '1.5px solid #cbd5e1',
              background: storageReady ? '#f0fdf4' : '#ffffff',
              borderRadius: 12,
              padding: '0.85rem 0.95rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <FolderDown size={17} style={{ color: '#15803d' }} />
                <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                  1. Auto-Save Scanned Answer Sheets
                </strong>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  padding: '0.18rem 0.5rem',
                  borderRadius: 999,
                  background: storageReady ? '#dcfce7' : '#fef3c7',
                  color: storageReady ? '#15803d' : '#92400e',
                  whiteSpace: 'nowrap',
                }}
              >
                {storageReady ? 'Allowed ✓' : 'Required'}
              </span>
            </div>

            {/* Checkbox A: Save Locally */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.55rem',
                padding: '0.55rem 0.65rem',
                borderRadius: 10,
                border: saveLocallyChecked ? '1.5px solid #86efac' : '1px solid #e2e8f0',
                background: saveLocallyChecked ? '#f0fdf4' : '#f8fafc',
                cursor: 'pointer',
                marginBottom: '0.5rem',
              }}
            >
              <input
                type="checkbox"
                checked={saveLocallyChecked}
                onChange={(e) => setSaveLocallyChecked(e.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: '#15803d', cursor: 'pointer' }}
              />
              <div style={{ flex: 1 }}>
                <strong style={{ display: 'block', fontSize: '0.84rem', color: '#0f172a' }}>
                  Save Locally on This Device
                </strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: '#475569' }}>
                  {folderConnected
                    ? `Connected folder: "${folderName}" (${scannedImageCount} sheet(s) on device).`
                    : `Automatically saves scanned sheets (${scannedImageCount} on device) to your local folder / persistent device storage.`}
                </span>
              </div>
            </label>

            {/* Checkbox B: Auto-Upload to Google Drive */}
            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.55rem',
                padding: '0.55rem 0.65rem',
                borderRadius: 10,
                border: saveToDriveChecked ? '1.5px solid #93c5fd' : '1px solid #e2e8f0',
                background: saveToDriveChecked ? '#eff6ff' : '#f8fafc',
                cursor: 'pointer',
                marginBottom: '0.6rem',
              }}
            >
              <input
                type="checkbox"
                checked={saveToDriveChecked}
                onChange={(e) => setSaveToDriveChecked(e.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: '#1d4ed8', cursor: 'pointer' }}
              />
              <div style={{ flex: 1 }}>
                <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.84rem', color: '#0f172a' }}>
                  <CloudUpload size={14} style={{ color: '#1d4ed8' }} />
                  <span>Auto-Upload to My Google Drive Folder</span>
                </strong>
                <span style={{ display: 'block', fontSize: '0.76rem', color: '#475569' }}>
                  {driveSyncedFolder
                    ? `Connected! Automatically creating & uploading to "${driveSyncedFolder}".`
                    : 'Automatically creates "KeyPop Data/Scanned Sheets" in your Google Drive and uploads every scanned sheet once allowed.'}
                </span>
              </div>
            </label>

            {saveToDriveChecked && !getGoogleClientId() && (
              <div style={{ marginBottom: '0.6rem' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Paste Google OAuth Client ID (e.g. 123456-xxx.apps.googleusercontent.com)"
                  value={googleClientId}
                  onChange={(e) => setGoogleClientId(e.target.value)}
                  style={{ fontSize: '0.78rem' }}
                />
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              disabled={busyStep === 'allow' || (!saveLocallyChecked && !saveToDriveChecked)}
              onClick={() => void handleAllowAndSetupStorage()}
            >
              <FolderCheck size={15} />
              <span>
                {busyStep === 'allow'
                  ? 'Setting Up Permissions…'
                  : 'ALLOW & Enable Selected Auto-Save'}
              </span>
            </button>
          </div>

          {/* Step 2: Download Full Workspace Backup (.json) */}
          <div
            style={{
              border: backupDone ? '1.5px solid #22c55e' : '1.5px solid #cbd5e1',
              background: backupDone ? '#f0fdf4' : '#ffffff',
              borderRadius: 12,
              padding: '0.85rem 0.95rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <HardDriveDownload size={17} style={{ color: '#1d4ed8' }} />
                <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                  2. Back Up Account Files (.json)
                </strong>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  padding: '0.18rem 0.5rem',
                  borderRadius: 999,
                  background: backupDone ? '#dcfce7' : '#fef3c7',
                  color: backupDone ? '#15803d' : '#92400e',
                  whiteSpace: 'nowrap',
                }}
              >
                {backupDone ? 'Done ✓' : 'Required'}
              </span>
            </div>
            <p style={{ margin: '0 0 0.6rem', fontSize: '0.8rem', color: '#475569', lineHeight: 1.45 }}>
              Downloads a complete backup of your exams ({quizzes.length}), students ({students.length}), and scores ({results.length}).
            </p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busyStep === 'backup'}
              onClick={() => void handleDownloadBackup()}
            >
              <HardDriveDownload size={14} />
              <span>{busyStep === 'backup' ? 'Creating Backup…' : 'Download Full Backup (.json)'}</span>
            </button>
          </div>

          {/* Footer Action */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              paddingTop: '0.2rem',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.76rem', color: canProceed ? '#15803d' : '#64748b', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              {canProceed ? (
                <>
                  <ShieldCheck size={15} /> All safety steps complete!
                </>
              ) : (
                'Click ALLOW & Download Backup above to continue'
              )}
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!canProceed}
              onClick={onComplete}
            >
              <CheckCircle2 size={15} />
              <span>Continue to KeyPop</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
