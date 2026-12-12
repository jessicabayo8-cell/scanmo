import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Link2,
  MonitorSmartphone,
  Pencil,
  Plus,
  Printer,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { NavTab, Quiz } from '../types';

interface HomeDashboardProps {
  papersChecked: number;
  quizzesCount: number;
  classesCount: number;
  studentsCount: number;
  needsReviewCount: number;
  quizzes: Quiz[];
  currentUserName?: string;
  currentUserEmail?: string;
  onSelectTab: (tab: NavTab) => void;
  onOpenCameraScan: () => void;
  onScanQuiz: (quizId: string) => void;
  onDownloadQuizSheet: (quizId: string) => void;
  onSyncQuizToEcr?: (quizId: string) => void;
  onOpenQuizDocx?: (quizId: string) => void;
  onCopyStudentLink?: (quizId: string) => void;
  onEditQuizKey: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onCreateQuiz: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeDashboard({
  papersChecked,
  quizzesCount,
  classesCount,
  studentsCount,
  needsReviewCount,
  quizzes,
  currentUserName = 'Teacher',
  currentUserEmail = '',
  onSelectTab,
  onOpenCameraScan: _onOpenCameraScan,
  onScanQuiz,
  onDownloadQuizSheet,
  onSyncQuizToEcr,
  onOpenQuizDocx,
  onCopyStudentLink,
  onEditQuizKey,
  onDeleteQuiz,
  onCreateQuiz,
}: HomeDashboardProps) {
  const [actionQuiz, setActionQuiz] = useState<Quiz | null>(null);

  return (
    <>
      {/* ══════════════════════════════════════════════════════════════════
          DESKTOP / LAPTOP: ZIPGRADE-STYLE COMPANION WEBSITE (>= 769px)
      ══════════════════════════════════════════════════════════════════ */}
      <div className="web-home-portal">
        {/* Editorial Hero Section */}
        <section className="web-hero-section">
          <div className="web-hero-eyebrow">
            Welcome, {currentUserName} ({currentUserEmail})
          </div>
          <h1 className="web-hero-lead">
            Touchless grading on your phone...
          </h1>

          {/* Visual Split Showcase */}
          <div className="web-hero-showcase">
            <div className="web-showcase-pane web-showcase-left">
              <div className="web-showcase-icon-row">
                <Smartphone size={26} />
                <span>Mobile Phone Scanner</span>
              </div>
              <h3>Scan papers in seconds</h3>
              <p>
                Point your phone camera at any 20-, 25-, 50-, or 60-item KeyPop sheet using the
                KeyPop Mobile App. Scores and Student IDs are detected automatically.
              </p>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.45rem 0.85rem',
                  borderRadius: 10,
                  background: 'rgba(255, 255, 255, 0.14)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  color: '#dcfce7',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                }}
              >
                <Smartphone size={15} />
                <span>Scan Papers via KeyPop Mobile App</span>
              </span>
            </div>

            <div className="web-showcase-divider" aria-hidden="true" />

            <div className="web-showcase-pane web-showcase-right">
              <div className="web-showcase-icon-row">
                <MonitorSmartphone size={26} />
                <span>Desktop Web Portal</span>
              </div>
              <h3>Import, export &amp; manage everything</h3>
              <p>
                Prepare answer keys, bulk-import student rosters, download printable
                answer sheets, and export class reports right from your laptop.
              </p>
              <div className="web-showcase-actions">
                <button
                  type="button"
                  className="web-showcase-btn-primary"
                  onClick={() => onSelectTab('sheets')}
                >
                  <Download size={16} />
                  <span>Download Sheets</span>
                </button>
                <button
                  type="button"
                  className="web-showcase-btn-ghost"
                  onClick={() => onSelectTab('students')}
                >
                  <Upload size={16} />
                  <span>Import Students</span>
                </button>
              </div>
            </div>
          </div>

          <h2 className="web-hero-trail">
            ...synced seamlessly to your KeyPop Web Portal.
          </h2>

          <div className="web-hero-cta-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onSelectTab('quizzes')}
            >
              <ClipboardList size={17} />
              <span>Manage Quizzes &amp; Keys</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onSelectTab('classes')}
            >
              <FileSpreadsheet size={17} />
              <span>View Class Reports &amp; Export</span>
            </button>
          </div>

          {/* ── Android App HD QR Download Banner ── */}
          <div
            style={{
              marginTop: '1.35rem',
              background: 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 60%, #eff6ff 100%)',
              border: '1.5px solid #bbf7d0',
              borderRadius: 18,
              padding: '1.15rem 1.35rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.25rem',
              flexWrap: 'wrap',
              textAlign: 'left',
              boxShadow: '0 8px 26px rgba(21, 128, 61, 0.08)',
            }}
          >
            <div style={{ flex: '1 1 280px', minWidth: 0 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: '#15803d', color: '#ffffff', fontSize: '0.72rem', fontWeight: 800, padding: '0.22rem 0.65rem', borderRadius: 999, marginBottom: '0.5rem', letterSpacing: '0.02em', textTransform: 'uppercase' }}>
                <Smartphone size={13} />
                <span>Android Devices Only</span>
              </div>
              <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.08rem', fontWeight: 800, color: '#0f172a' }}>
                Download KeyPop Android App
              </h3>
              <p style={{ margin: '0 0 0.55rem', fontSize: '0.86rem', color: '#334155', lineHeight: 1.5 }}>
                Point your <strong>Android phone camera</strong> at the HD QR code to download and install the KeyPop mobile app right away.
              </p>
              <div
                style={{
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 10,
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.8rem',
                  color: '#1e3a8a',
                  lineHeight: 1.45,
                }}
              >
                <strong>Using iPhone / iOS?</strong> The QR download is for <strong>Android devices only</strong>. On iOS, simply open this website link directly in <strong>Safari</strong> on your iPhone!
              </div>
            </div>

            <div
              style={{
                background: '#ffffff',
                border: '2px solid #16a34a',
                borderRadius: 16,
                padding: '0.65rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.35rem',
                boxShadow: '0 10px 24px rgba(15, 23, 42, 0.1)',
                flexShrink: 0,
              }}
            >
              <img
                src="/keypop-android-qr.png"
                alt="Scan QR Code to Download KeyPop Android App"
                style={{
                  width: 164,
                  height: 164,
                  display: 'block',
                  imageRendering: 'crisp-edges',
                  borderRadius: 8,
                }}
              />
              <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#15803d' }}>
                Scan with Android Camera
              </span>
            </div>
          </div>
        </section>

        {/* Full-Width Navy Sync & Stats Banner */}
        <section className="web-banner-strip" aria-label="Workspace Summary">
          <div className="web-banner-strip-inner">
            <div className="web-banner-copy">
              <strong>Your Classroom Data, Synced Across Devices</strong>
              <span>
                Scan papers using your mobile phone in class, then review results,
                import rosters, and export reports on your laptop.
              </span>
            </div>
            <div className="web-banner-stats">
              <div className="web-banner-stat">
                <strong>{papersChecked}</strong>
                <span>Papers Checked</span>
              </div>
              <div className="web-banner-stat">
                <strong>{quizzesCount}</strong>
                <span>Quizzes</span>
              </div>
              <div className="web-banner-stat">
                <strong>{studentsCount}</strong>
                <span>Students</span>
              </div>
              <div className="web-banner-stat">
                <strong>{needsReviewCount}</strong>
                <span>Need Review</span>
              </div>
            </div>
          </div>
        </section>

        {/* 6-Feature Companion Website Grid (ZipGrade-style) */}
        <section className="web-features-section" aria-label="Platform Capabilities">
          <div className="web-features-grid">
            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <Smartphone size={28} />
              </div>
              <h3>Scan on Mobile Phone</h3>
              <ul>
                <li>Use your iPhone or Android browser camera to grade papers</li>
                <li>Automatic 4-corner fiducial alignment &amp; Student ID detection</li>
                <li>Results sync immediately to your KeyPop web account</li>
              </ul>
            </article>

            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <MonitorSmartphone size={28} />
              </div>
              <h3>Companion Web Portal</h3>
              <ul>
                <li>Full-screen desktop workspace for quizzes, keys, and item analysis</li>
                <li>Review flagged sheets and override answers when needed</li>
                <li>View class-wide scores and performance summaries</li>
              </ul>
            </article>

            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <FileSpreadsheet size={28} />
              </div>
              <h3>Import &amp; Export CSV</h3>
              <ul>
                <li>Import student rosters and KeyPop IDs in seconds</li>
                <li>Export graded quiz results to CSV for your class record</li>
                <li>Organize learners by section and grade level</li>
              </ul>
            </article>

            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <Printer size={28} />
              </div>
              <h3>Flexible Answer Sheets</h3>
              <ul>
                <li>Standard 20-, 25-, 50-, and 60-item KeyPop answer sheets</li>
                <li>Supports Multiple Choice, True/False, and Matching Type sections</li>
                <li>Download high-resolution PNG sheets or print directly</li>
              </ul>
            </article>

            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <ShieldCheck size={28} />
              </div>
              <h3>One Account Everywhere</h3>
              <ul>
                <li>Create a teacher account on your phone or use an assigned account</li>
                <li>Log in with the exact same credentials on this desktop website</li>
                <li>All quizzes, keys, rosters, and scanned results stay in sync</li>
              </ul>
            </article>

            <article className="web-feature-block">
              <div className="web-feature-icon-box">
                <CheckCircle2 size={28} />
              </div>
              <h3>Save Time &amp; Paper</h3>
              <ul>
                <li>Print crisp answer sheets on ordinary bond paper</li>
                <li>No expensive proprietary OMR machines or special ink required</li>
                <li>Built for teachers—para sa bata at para sa paaralan</li>
              </ul>
            </article>
          </div>
        </section>

        {/* 3-Step Workflow Strip */}
        <section className="web-workflow-section">
          <h2 className="web-workflow-heading">Getting Started Workflow</h2>
          <div className="web-workflow-steps">
            <button
              type="button"
              className="web-step-card"
              onClick={() => onSelectTab('sheets')}
            >
              <span className="web-step-num">1</span>
              <h4>Download &amp; Print Sheets</h4>
              <p>Choose 20, 25, 50, or 60 items and customize sections for your test.</p>
              <span className="web-step-link">
                Go to Answer Sheets <ArrowRight size={14} />
              </span>
            </button>

            <button
              type="button"
              className="web-step-card"
              onClick={() => onSelectTab('quizzes')}
            >
              <span className="web-step-num">2</span>
              <h4>Set Answer Key &amp; Scan on Phone</h4>
              <p>Create your quiz key here, then scan student papers with your phone.</p>
              <span className="web-step-link">
                Go to Quizzes <ArrowRight size={14} />
              </span>
            </button>

            <button
              type="button"
              className="web-step-card"
              onClick={() => onSelectTab('classes')}
            >
              <span className="web-step-num">3</span>
              <h4>Review &amp; Export Reports</h4>
              <p>Inspect item analysis, class averages, and export CSV scores.</p>
              <span className="web-step-link">
                Go to Classes <ArrowRight size={14} />
              </span>
            </button>
          </div>
        </section>

        {/* ZipGrade-style Deep Navy Footer */}
        <footer className="web-footer">
          <div className="web-footer-inner">
            <div className="web-footer-col">
              <div className="web-footer-brand">
                <ScanLine size={20} />
                <span>KEYPOP</span>
              </div>
              <p className="web-footer-desc">
                Classroom OMR answer sheet generator, mobile scanner, and web grading portal.
              </p>
            </div>

            <div className="web-footer-col">
              <h5>PRODUCT</h5>
              <button type="button" onClick={() => onSelectTab('quizzes')}>Quizzes</button>
              <button type="button" onClick={() => onSelectTab('classes')}>Classes &amp; Reports</button>
              <button type="button" onClick={() => onSelectTab('students')}>Students &amp; Import</button>
              <button type="button" onClick={() => onSelectTab('sheets')}>Printable Answer Sheets</button>
            </div>

            <div className="web-footer-col">
              <h5>ACCOUNT &amp; INFO</h5>
              <button type="button" onClick={() => onSelectTab('account')}>My Account</button>
              <button type="button" onClick={() => onSelectTab('about')}>About KeyPop</button>
              <span className="web-footer-credit">Developer: Randy A. de Guzman, Teacher II</span>
            </div>
          </div>
          <div className="web-footer-bottom">
            <span>&copy; 2026 KeyPop. Para sa Bata, Para sa Paaralan.</span>
          </div>
        </footer>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          MOBILE / PHONE APP VIEW (<= 768px) — QUIZNAP-STYLE SIMPLE EXAMS
      ══════════════════════════════════════════════════════════════════ */}
      <section className="mobile-home-portal">
        {/* Green Summary Banner Card */}
        <div className="kp-summary-card">
          <div className="kp-summary-greeting">
            <span aria-hidden="true">👋</span>
            <span>{getGreeting()}!</span>
          </div>
          <p className="kp-summary-sub">Here&apos;s your app summary for today</p>

          <div className="kp-summary-stats">
            <div className="kp-stat-col">
              <strong>{papersChecked}</strong>
              <span>SCANS</span>
            </div>
            <div className="kp-stat-col">
              <strong>{quizzesCount}</strong>
              <span>EXAMS</span>
            </div>
            <div className="kp-stat-col">
              <strong>{classesCount}</strong>
              <span>CLASSES</span>
            </div>
            <div className="kp-stat-col">
              <strong>{studentsCount}</strong>
              <span>STUDENTS</span>
            </div>
          </div>
        </div>

        {/* Exams Card */}
        <div className="kp-exams-card">
          <div className="kp-exams-header">
            <h2>Exams ({quizzes.length})</h2>
            <button
              type="button"
              className="kp-create-btn"
              onClick={onCreateQuiz}
            >
              <Plus size={15} />
              <span>CREATE</span>
            </button>
          </div>

          {quizzes.length === 0 ? (
            <div className="kp-exams-empty">
              <p>No exams yet. Tap <strong>+ CREATE</strong> to set up your first answer key.</p>
            </div>
          ) : (
            <div className="kp-exams-list">
              {quizzes.map((q) => (
                <div
                  key={q.id}
                  className="kp-exam-row"
                  onClick={() => setActionQuiz(q)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActionQuiz(q);
                    }
                  }}
                >
                  <div className="kp-exam-row-left">
                    <div className="kp-exam-icon" aria-hidden="true">
                      <LayoutGrid size={18} />
                    </div>
                    <div className="kp-exam-meta">
                      <strong>{q.name}</strong>
                      <span>{q.subject || q.gradeLevel || 'General Class'}</span>
                    </div>
                  </div>

                  <div className="kp-exam-row-right">
                    <span className="kp-exam-items">{q.questionCount} items</span>
                    <button
                      type="button"
                      className="kp-scan-pill-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onScanQuiz(q.id);
                      }}
                    >
                      SCAN
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* QuiZnap-Style Exam Bottom Action Sheet */}
        {actionQuiz && (
          <div
            className="kp-sheet-backdrop no-print"
            role="dialog"
            aria-modal="true"
            aria-label={actionQuiz.name}
            onClick={() => setActionQuiz(null)}
          >
            <div className="kp-action-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="kp-action-sheet-head">
                <h3>{actionQuiz.name}</h3>
                <p>Select an action</p>
              </div>

              <div className="kp-action-sheet-list">
                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onScanQuiz(id);
                  }}
                >
                  <CheckCircle2 size={20} />
                  <span>Scan paper</span>
                </button>

                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onDownloadQuizSheet(id);
                  }}
                >
                  <FileText size={20} />
                  <span>Download answer sheet</span>
                </button>

                {onSyncQuizToEcr && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onSyncQuizToEcr(id);
                    }}
                  >
                    <FileSpreadsheet size={20} style={{ color: '#15803d' }} />
                    <span>Sync to eCR (Google Sheets)</span>
                  </button>
                )}

                {onOpenQuizDocx && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onOpenQuizDocx(id);
                    }}
                  >
                    <FileText size={20} style={{ color: '#15803d' }} />
                    <span>MPS / LMS Report (A4 DOCX)</span>
                  </button>
                )}

                {onCopyStudentLink && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onCopyStudentLink(id);
                    }}
                  >
                    <Link2 size={20} />
                    <span>Share online link (Students)</span>
                  </button>
                )}

                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onEditQuizKey(id);
                  }}
                >
                  <Pencil size={20} />
                  <span>Edit answer key</span>
                </button>

                <button
                  type="button"
                  className="kp-action-item kp-action-danger"
                  onClick={() => {
                    const q = actionQuiz;
                    setActionQuiz(null);
                    if (window.confirm(`Remove "${q.name}"?`)) {
                      onDeleteQuiz(q.id);
                    }
                  }}
                >
                  <Trash2 size={20} />
                  <span>Remove exam</span>
                </button>

                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => setActionQuiz(null)}
                >
                  <X size={20} />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
