import { useEffect, useState } from 'react';
import {
  CheckCircle2,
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
  const [folderConnected, setFolderConnected] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [localSheetCount, setLocalSheetCount] = useState(0);
  const [sheetsDone, setSheetsDone] = useState(false);
  const [backupDone, setBackupDone] = useState(false);
  const [busyStep, setBusyStep] = useState<'sheets' | 'backup' | null>(null);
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
      if (folderInfo.connected) {
        setSheetsDone(true);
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

  const handleConnectFolder = async () => {
    setBusyStep('sheets');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await connectDeviceFolder(userId);
      setFolderConnected(true);
      setFolderName(res.folderName);
      if (scannedImageCount > 0) {
        await exportLocalSheetsToFolder(userId, results);
      }
      await requestPersistentStoragePermission();
      setSheetsDone(true);
      setStatusMessage(
        `Connected "${res.folderName}"! Scanned answer sheets and backups will now save locally automatically.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Folder connection was cancelled.',
      );
    } finally {
      setBusyStep(null);
    }
  };

  const handleSaveScannedSheets = async () => {
    setBusyStep('sheets');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await requestPersistentStoragePermission();
      if (scannedImageCount > 0) {
        const res = await exportLocalSheetsToFolder(userId, results);
        setSheetsDone(true);
        if (res.mode === 'folder') {
          setStatusMessage(
            `Saved ${res.savedCount} scanned answer sheet(s) to your device folder.`,
          );
        } else {
          setStatusMessage(
            `Downloaded ${res.savedCount} scanned answer sheet(s) locally & enabled persistent device storage.`,
          );
        }
      } else {
        setSheetsDone(true);
        setStatusMessage(
          'Local device storage enabled! Every answer sheet you scan will be saved locally on your device.',
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not save scanned sheets.',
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

  const canProceed = sheetsDone && backupDone;

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Required Backup & Local Sheet Save"
      style={{ zIndex: 135 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 500,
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
            <span>{required ? 'Required Safety Step' : 'Data Protection & Backup'}</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, paddingRight: '1.5rem' }}>
            Back Up Files &amp; Save Scanned Sheets Locally
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: '#dcfce7', lineHeight: 1.45 }}>
            To make sure you never lose your scanned answer sheet photos, student lists, or scores, please complete these 2 quick steps.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: '1.05rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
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
              }}
            >
              {errorMessage}
            </div>
          )}

          {/* Step 1: Save Scanned Answer Sheets Locally */}
          <div
            style={{
              border: sheetsDone ? '1.5px solid #22c55e' : '1.5px solid #cbd5e1',
              background: sheetsDone ? '#f0fdf4' : '#ffffff',
              borderRadius: 12,
              padding: '0.85rem 0.95rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <FolderDown size={17} style={{ color: '#15803d' }} />
                <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                  1. Save Scanned Answer Sheets Locally
                </strong>
              </div>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  padding: '0.18rem 0.5rem',
                  borderRadius: 999,
                  background: sheetsDone ? '#dcfce7' : '#fef3c7',
                  color: sheetsDone ? '#15803d' : '#92400e',
                  whiteSpace: 'nowrap',
                }}
              >
                {sheetsDone ? 'Done ✓' : 'Required'}
              </span>
            </div>
            <p style={{ margin: '0 0 0.65rem', fontSize: '0.8rem', color: '#475569', lineHeight: 1.45 }}>
              {folderConnected
                ? `Connected folder: "${folderName}". Scanned sheets (${scannedImageCount} on device) save automatically.`
                : `You currently have ${scannedImageCount} scanned sheet image(s). Save them locally on your phone or PC so they are never lost if browser data is cleared.`}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {folderApiSupported && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyStep === 'sheets'}
                  onClick={() => void handleConnectFolder()}
                >
                  <FolderCheck size={14} />
                  <span>
                    {folderConnected
                      ? 'Change Device Folder'
                      : 'Connect Device Folder (Auto-Save)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={folderApiSupported ? 'btn btn-soft btn-sm' : 'btn btn-primary btn-sm'}
                disabled={busyStep === 'sheets'}
                onClick={() => void handleSaveScannedSheets()}
              >
                <FolderDown size={14} />
                <span>
                  {busyStep === 'sheets'
                    ? 'Saving…'
                    : scannedImageCount > 0
                      ? `Save ${scannedImageCount} Scanned Sheet(s) Now`
                      : 'Enable Local Sheet Storage'}
                </span>
              </button>
            </div>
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
                  2. Back Up All Files (.json)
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
            <p style={{ margin: '0 0 0.65rem', fontSize: '0.8rem', color: '#475569', lineHeight: 1.45 }}>
              Downloads a complete backup of your exams ({quizzes.length}), students ({students.length}), and scores ({results.length}) to your phone/PC.
            </p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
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
              paddingTop: '0.25rem',
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: '0.76rem', color: canProceed ? '#15803d' : '#64748b', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              {canProceed ? (
                <>
                  <ShieldCheck size={15} /> All safety steps complete!
                </>
              ) : (
                'Complete both steps above to continue'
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
