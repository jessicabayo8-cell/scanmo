import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  LayoutGrid,
  Link2,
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
          DESKTOP / LAPTOP: MODERN PROJECT KEYPOP DASHBOARD (>= 769px)
      ══════════════════════════════════════════════════════════════════ */}
      <div className="web-home-portal" style={{ maxWidth: 1200, margin: '0 auto', padding: '1.25rem 1.5rem 2.5rem', display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
        {/* 1. Modern Top Command Hero + Live KPI Bento */}
        <section
          style={{
            background: 'linear-gradient(135deg, #064e3b 0%, #15803d 55%, #0f766e 100%)',
            borderRadius: 22,
            padding: '1.65rem 1.85rem',
            color: '#ffffff',
            boxShadow: '0 14px 36px rgba(6, 78, 59, 0.18)',
            display: 'grid',
            gridTemplateColumns: 'minmax(280px, 1.35fr) minmax(280px, 1fr)',
            gap: '1.5rem',
            alignItems: 'center',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                background: 'rgba(255, 255, 255, 0.14)',
                border: '1px solid rgba(255, 255, 255, 0.22)',
                borderRadius: 999,
                padding: '0.25rem 0.75rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.02em',
                marginBottom: '0.75rem',
              }}
            >
              <ScanLine size={13} />
              <span>Project KEYPOP &bull; {getGreeting()}, {currentUserName}</span>
            </div>
            <h1 style={{ margin: '0 0 0.5rem', fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.2, letterSpacing: '-0.02em' }}>
              Knowledge Evaluation &amp; Yield Profiling for Optimized Pedagogy
            </h1>
            <p style={{ margin: '0 0 1.15rem', fontSize: '0.92rem', color: 'rgba(236, 253, 245, 0.88)', lineHeight: 1.55, maxWidth: 560 }}>
              Prepare answer keys, print sheets, and analyze MPS, Item Analysis, Distractor Patterns, and Remediation Plans from your laptop — synced with your mobile scanner.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
              <button
                type="button"
                className="btn"
                style={{ background: '#ffffff', color: '#064e3b', fontWeight: 800 }}
                onClick={onCreateQuiz}
              >
                <Plus size={16} />
                <span>New Quiz</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.28)' }}
                onClick={() => onSelectTab('sheets')}
              >
                <Printer size={16} />
                <span>Answer Sheets</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.28)' }}
                onClick={() => onSelectTab('students')}
              >
                <Upload size={16} />
                <span>Import Students</span>
              </button>
              <button
                type="button"
                className="btn"
                style={{ background: 'rgba(255,255,255,0.16)', color: '#ffffff', border: '1px solid rgba(255,255,255,0.28)' }}
                onClick={() => onSelectTab('classes')}
              >
                <FileSpreadsheet size={16} />
                <span>Class Reports</span>
              </button>
            </div>
          </div>

          {/* 2x2 Live KPI Bento Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
            <div style={{ background: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 14, padding: '0.95rem 1.05rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#bbf7d0', textTransform: 'uppercase' }}>Papers Checked</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>{papersChecked}</div>
              <div style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>Across {classesCount} section{classesCount === 1 ? '' : 's'}</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 14, padding: '0.95rem 1.05rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#bbf7d0', textTransform: 'uppercase' }}>Active Quizzes</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>{quizzesCount}</div>
              <div style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>Pre/Post, Long &amp; Term</div>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(8px)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 14, padding: '0.95rem 1.05rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#bbf7d0', textTransform: 'uppercase' }}>Students</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>{studentsCount}</div>
              <div style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>Centralized school roster</div>
            </div>
            <div style={{ background: needsReviewCount > 0 ? 'rgba(251, 191, 36, 0.22)' : 'rgba(255,255,255,0.12)', backdropFilter: 'blur(8px)', border: `1px solid ${needsReviewCount > 0 ? 'rgba(253, 224, 71, 0.45)' : 'rgba(255,255,255,0.2)'}`, borderRadius: 14, padding: '0.95rem 1.05rem' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#fef08a', textTransform: 'uppercase' }}>Need Review</div>
              <div style={{ fontSize: '1.75rem', fontWeight: 900, lineHeight: 1.15, marginTop: 4 }}>{needsReviewCount}</div>
              <div style={{ fontSize: '0.74rem', color: 'rgba(255,255,255,0.78)', marginTop: 2 }}>{currentUserEmail}</div>
            </div>
          </div>
        </section>

        {/* 2. Recent Quizzes Quick-Access Grid */}
        <section className="card" style={{ padding: '1.2rem 1.35rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', gap: '0.75rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: '#0f172a' }}>
                Recent Assessments &amp; Quick Actions
              </h2>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                Jump straight into Item Analysis, Answer Key editing, or Answer Sheet printing.
              </p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSelectTab('quizzes')}>
              <span>View All ({quizzesCount})</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {quizzes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem 1rem', background: '#f8fafc', borderRadius: 12, border: '1px dashed #cbd5e1' }}>
              <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#475569' }}>
                No assessments created yet. Create your first Pre-Test, Quiz, Summative Test, or Term Exam.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={onCreateQuiz}>
                <Plus size={15} />
                <span>Create First Assessment</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.8rem' }}>
              {quizzes.slice(0, 6).map((q) => (
                <div
                  key={q.id}
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 14,
                    padding: '0.9rem 1rem',
                    background: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '0.65rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                      <strong style={{ fontSize: '0.95rem', color: '#0f172a', wordBreak: 'break-word' }}>{q.name}</strong>
                      <span className="badge badge-blue" style={{ flexShrink: 0 }}>{q.questionCount}Q</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 4 }}>
                      {[q.department, q.gradeLevel].filter(Boolean).join(' • ') || 'General'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-primary btn-xs" onClick={() => onEditQuizKey(q.id)}>
                      <ClipboardList size={12} />
                      <span>Open</span>
                    </button>
                    <button type="button" className="btn btn-secondary btn-xs" onClick={() => onDownloadQuizSheet(q.id)}>
                      <Printer size={12} />
                      <span>Sheets</span>
                    </button>
                    {onCopyStudentLink && (
                      <button type="button" className="btn btn-outline btn-xs" onClick={() => onCopyStudentLink(q.id)}>
                        <Link2 size={12} />
                        <span>Quiz Link</span>
                      </button>
                    )}
                    {onOpenQuizDocx && (
                      <button type="button" className="btn btn-outline btn-xs" onClick={() => onOpenQuizDocx(q.id)}>
                        <FileText size={12} />
                        <span>DOCX</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Two-Column Row: 3-Step Workflow + Android HD QR / iOS Safari Card */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.15rem' }}>
          {/* Left: Clean 3-Step Workflow */}
          <div className="card" style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.85rem' }}>
            <div>
              <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                3-Step Classroom Workflow
              </h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
                Simple daily flow from test prep to DepEd reporting.
              </p>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <button
                type="button"
                onClick={() => onSelectTab('sheets')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.75rem 0.9rem', borderRadius: 12, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <span style={{ width: 28, height: 28, borderRadius: 8, background: '#15803d', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.82rem', flexShrink: 0 }}>1</span>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.88rem', color: '#0f172a' }}>Print 20–60 Item Answer Sheets</strong>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>4-up A4 DOCX, PDF, or HD PNG with student names &amp; IDs</span>
                  </div>
                </div>
                <ArrowRight size={15} style={{ color: '#64748b', flexShrink: 0 }} />
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('quizzes')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.75rem 0.9rem', borderRadius: 12, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <span style={{ width: 28, height: 28, borderRadius: 8, background: '#15803d', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.82rem', flexShrink: 0 }}>2</span>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.88rem', color: '#0f172a' }}>Set Answer Key &amp; Scan on Mobile</strong>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Offline-ready camera OMR or 1-submit Online Quiz link</span>
                  </div>
                </div>
                <ArrowRight size={15} style={{ color: '#64748b', flexShrink: 0 }} />
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('classes')}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.75rem 0.9rem', borderRadius: 12, border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <span style={{ width: 28, height: 28, borderRadius: 8, background: '#15803d', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: '0.82rem', flexShrink: 0 }}>3</span>
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.88rem', color: '#0f172a' }}>Export MPS, Research Stats &amp; eCR</strong>
                    <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Download A4 DOCX reports, CSVs, and push to Google Sheets</span>
                  </div>
                </div>
                <ArrowRight size={15} style={{ color: '#64748b', flexShrink: 0 }} />
              </button>
            </div>
          </div>

          {/* Right: Android HD QR Download + iOS Safari Notice */}
          <div
            className="card"
            style={{
              background: 'linear-gradient(135deg, #f0fdf4 0%, #ffffff 60%, #eff6ff 100%)',
              borderColor: '#bbf7d0',
              padding: '1.25rem 1.35rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.1rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '1 1 210px', minWidth: 0 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#15803d', color: '#ffffff', fontSize: '0.7rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: 999, marginBottom: '0.45rem', textTransform: 'uppercase' }}>
                <Smartphone size={12} />
                <span>Android Devices Only</span>
              </div>
              <h3 style={{ margin: '0 0 0.3rem', fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                Get KeyPop Mobile App
              </h3>
              <p style={{ margin: '0 0 0.55rem', fontSize: '0.83rem', color: '#334155', lineHeight: 1.45 }}>
                Scan this HD QR code with your <strong>Android phone camera</strong> to download the KeyPop Android APK.
              </p>
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 10, padding: '0.5rem 0.7rem', fontSize: '0.78rem', color: '#1e3a8a', lineHeight: 1.45 }}>
                <strong>Using iPhone / iOS?</strong> The QR download is for <strong>Android only</strong>. On iOS, just open this link directly in <strong>Safari</strong>!
              </div>
            </div>

            <div style={{ background: '#ffffff', border: '2px solid #16a34a', borderRadius: 14, padding: '0.55rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.3rem', boxShadow: '0 8px 20px rgba(15, 23, 42, 0.08)', flexShrink: 0 }}>
              <img
                src="/keypop-android-qr.png"
                alt="Scan QR Code to Download KeyPop Android App"
                style={{ width: 148, height: 148, display: 'block', imageRendering: 'crisp-edges', borderRadius: 8 }}
              />
              <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#15803d' }}>
                Scan with Android Camera
              </span>
            </div>
          </div>
        </section>

        {/* 4. Project KEYPOP 3-Pillar Strip */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.9rem' }}>
          <div className="card" style={{ padding: '1rem 1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, color: '#15803d', fontWeight: 800, fontSize: '0.92rem' }}>
              <ScanLine size={17} />
              <span>Knowledge Evaluation</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              Fast OMR answer sheet scanning, online quizzing, and automated checking with 4-corner accuracy.
            </p>
          </div>
          <div className="card" style={{ padding: '1rem 1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, color: '#1d4ed8', fontWeight: 800, fontSize: '0.92rem' }}>
              <FileSpreadsheet size={17} />
              <span>Yield Profiling</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              Instant MPS, DepEd Item Analysis, KR-20 reliability, Pre/Post gain, and item-level distractor patterns.
            </p>
          </div>
          <div className="card" style={{ padding: '1rem 1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, color: '#7e22ce', fontWeight: 800, fontSize: '0.92rem' }}>
              <ShieldCheck size={17} />
              <span>Optimized Pedagogy</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              Root-cause error diagnosis paired with actionable remediation plans and targeted learner watchlists.
            </p>
          </div>
        </section>

        {/* 5. Clean Minimal Footer */}
        <footer className="web-footer" style={{ borderRadius: 18 }}>
          <div className="web-footer-inner">
            <div className="web-footer-col">
              <div className="web-footer-brand">
                <ScanLine size={20} />
                <span>PROJECT KEYPOP</span>
              </div>
              <p className="web-footer-desc">
                Knowledge Evaluation and Yield Profiling for Optimized Pedagogy.
              </p>
            </div>

            <div className="web-footer-col">
              <h5>PORTAL</h5>
              <button type="button" onClick={() => onSelectTab('quizzes')}>Quizzes</button>
              <button type="button" onClick={() => onSelectTab('classes')}>Classes &amp; Reports</button>
              <button type="button" onClick={() => onSelectTab('students')}>Students &amp; Import</button>
              <button type="button" onClick={() => onSelectTab('sheets')}>Printable Answer Sheets</button>
            </div>

            <div className="web-footer-col">
              <h5>ACCOUNT &amp; INFO</h5>
              <button type="button" onClick={() => onSelectTab('account')}>My Account</button>
              <button type="button" onClick={() => onSelectTab('about')}>About Project KEYPOP</button>
              <span className="web-footer-credit">Developer: Randy A. de Guzman, Teacher II</span>
            </div>
          </div>
          <div className="web-footer-bottom">
            <span>&copy; 2026 Project KEYPOP. Para sa Bata, Para sa Paaralan.</span>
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
