import { useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderDown,
  HardDriveDownload,
  Trash2,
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
import { exportLocalSheetsToFolder } from '../utils/localSheetDb';

interface EndOfYearBackupModalProps {
  userId: string;
  userEmail: string;
  students: StudentRecord[];
  results: SavedScanResult[];
  sheetMeta: SheetMetadata;
  answerKey: AnswerKey;
  quizzes: Quiz[];
  ecrSheetUrl?: string;
  ecrScriptUrl?: string;
  ecrSectionLinks?: Record<string, EcrSectionLink>;
  onCancelAndRePrompt: () => void;
  onFinishKeepData: () => void;
  onDeleteOldDataForNextSy: () => Promise<void> | void;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function EndOfYearBackupModal({
  userId,
  userEmail,
  students,
  results,
  sheetMeta,
  answerKey,
  quizzes,
  ecrSheetUrl = '',
  ecrScriptUrl = '',
  ecrSectionLinks = {},
  onCancelAndRePrompt,
  onFinishKeepData,
  onDeleteOldDataForNextSy,
}: EndOfYearBackupModalProps) {
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [rosterDownloaded, setRosterDownloaded] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const dateStr = new Date().toISOString().slice(0, 10);

  const handleDownloadFullBackup = () => {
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
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    triggerDownload(blob, `keypop-end-of-year-backup-${dateStr}.json`);
    setBackupDownloaded(true);
    setStatusMsg(
      `Downloaded keypop-end-of-year-backup-${dateStr}.json! You may now keep your files or delete old data to free storage for next School Year.`,
    );
  };

  const handleDownloadRosterCsv = () => {
    const esc = (v: string) =>
      /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    const lines = [
      'Full Name,Student ID,LRN,Grade Level,Section',
      ...students.map((s) =>
        [
          s.fullName,
          s.scanmoId,
          s.lrn || '',
          s.gradeLevel || '',
          s.quizClass || s.section || '',
        ]
          .map(esc)
          .join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    triggerDownload(blob, `keypop-students-backup-${dateStr}.csv`);
    setRosterDownloaded(true);
    setStatusMsg(`Downloaded keypop-students-backup-${dateStr}.csv.`);
  };

  const handleSaveScannedPhotos = async () => {
    try {
      const res = await exportLocalSheetsToFolder(userId, results);
      setStatusMsg(
        res.savedCount > 0
          ? `Saved ${res.savedCount} scanned answer sheet image(s) to your device.`
          : 'No scanned answer sheet images found on this device.',
      );
    } catch {
      setStatusMsg('Scanned sheet export was cancelled.');
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeleteOldDataForNextSy();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="End of School Year Backup & Storage Clean-Up"
      style={{ zIndex: 265 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 520,
          width: '100%',
          maxHeight: '92dvh',
          overflowY: 'auto',
          padding: 0,
          border: '1px solid #bbf7d0',
          boxShadow: '0 20px 55px rgba(15, 23, 42, 0.42)',
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #14532d 0%, #15803d 65%, #b45309 135%)',
            color: '#ffffff',
            padding: '1rem 1.15rem 0.9rem',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={backupDownloaded ? onFinishKeepData : onCancelAndRePrompt}
            aria-label="Cancel"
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

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              background: 'rgba(250, 204, 21, 0.25)',
              border: '1px solid rgba(253, 224, 71, 0.6)',
              color: '#fef08a',
              fontSize: '0.72rem',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.03em',
              padding: '0.2rem 0.55rem',
              borderRadius: 999,
              marginBottom: '0.45rem',
            }}
          >
            <CalendarClock size={12} />
            <span>End-of-School-Year Backup Required</span>
          </div>

          <h2 style={{ margin: 0, fontSize: '1.14rem', fontWeight: 800, paddingRight: '1.8rem' }}>
            Back Up Your Account Before School Closing
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#dcfce7', lineHeight: 1.45 }}>
            Download your backup files now so your exams, rosters, and scores are safe — and free up storage for the next School Year.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
          {statusMsg && (
            <div
              style={{
                padding: '0.55rem 0.75rem',
                borderRadius: 10,
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                fontSize: '0.8rem',
                fontWeight: 600,
                lineHeight: 1.45,
              }}
            >
              {statusMsg}
            </div>
          )}

          {/* Files to Download */}
          <div
            style={{
              border: backupDownloaded ? '1.5px solid #22c55e' : '1.5px solid #f59e0b',
              background: backupDownloaded ? '#f0fdf4' : '#fffbeb',
              borderRadius: 12,
              padding: '0.85rem 0.95rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', gap: '0.5rem' }}>
              <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>
                1. Files Needed to Download
              </strong>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  padding: '0.18rem 0.5rem',
                  borderRadius: 999,
                  background: backupDownloaded ? '#dcfce7' : '#fef3c7',
                  color: backupDownloaded ? '#15803d' : '#92400e',
                }}
              >
                {backupDownloaded ? 'Backed Up ✓' : 'Required'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBottom: '0.65rem' }}>
              <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.5rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ display: 'block', fontSize: '0.82rem', color: '#0f172a' }}>
                    keypop-end-of-year-backup-{dateStr}.json
                  </strong>
                  <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                    {quizzes.length} exam(s) · {students.length} student(s) · {results.length} score(s)
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleDownloadFullBackup}
                >
                  <HardDriveDownload size={14} />
                  <span>{backupDownloaded ? 'Download Again' : 'Download Backup (.json)'}</span>
                </button>
              </div>

              {students.length > 0 && (
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.45rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '0.8rem', color: '#0f172a' }}>
                      keypop-students-backup-{dateStr}.csv
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      Optional Excel/CSV copy of your {students.length} students
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={handleDownloadRosterCsv}
                  >
                    <FileSpreadsheet size={13} />
                    <span>{rosterDownloaded ? 'Downloaded ✓' : 'Download CSV'}</span>
                  </button>
                </div>
              )}

              {results.some((r) => Boolean(r.capturedImageUrl)) && (
                <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.45rem 0.65rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '0.8rem', color: '#0f172a' }}>
                      Scanned Answer Sheet Photos
                    </strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      Save scanned paper photos to your device folder
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => void handleSaveScannedPhotos()}
                  >
                    <FolderDown size={13} />
                    <span>Save Photos</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Step 2: After backup is downloaded, show option to Delete Old Data for Next School Year */}
          {backupDownloaded ? (
            <div
              style={{
                border: '1.5px solid #fecaca',
                background: '#fef2f2',
                borderRadius: 12,
                padding: '0.85rem 0.95rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.3rem', color: '#991b1b' }}>
                <Trash2 size={16} />
                <strong style={{ fontSize: '0.9rem' }}>
                  2. Free Up Storage for Next School Year (Optional)
                </strong>
              </div>
              <p style={{ margin: '0 0 0.65rem', fontSize: '0.79rem', color: '#7f1d1d', lineHeight: 1.45 }}>
                Now that your backup is downloaded, you can delete old exams, student rosters, and scanned scores to prepare clean storage for the next School Year. (Your account &amp; license remain active.)
              </p>

              {!confirmDeleteOpen ? (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <Trash2 size={14} />
                    <span>Delete Old Data for Next SY</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onFinishKeepData}
                  >
                    <CheckCircle2 size={14} />
                    <span>Keep Data &amp; Continue</span>
                  </button>
                </div>
              ) : (
                <div style={{ background: '#ffffff', border: '1px solid #fca5a5', borderRadius: 10, padding: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#b91c1c', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                    <AlertTriangle size={15} />
                    <span>Confirm: Delete {quizzes.length} exam(s), {students.length} student(s) &amp; {results.length} score(s)?</span>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={deleting}
                      onClick={() => void handleConfirmDelete()}
                    >
                      <Trash2 size={14} />
                      <span>{deleting ? 'Clearing…' : 'Yes, Delete Old Data'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setConfirmDeleteOpen(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.75rem', color: '#92400e', fontWeight: 600 }}>
                <Download size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                If you cancel, this reminder will return until you download your backup.
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onCancelAndRePrompt}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
