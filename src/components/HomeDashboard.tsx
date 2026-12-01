import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  MonitorSmartphone,
  Printer,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { NavTab } from '../types';

interface HomeDashboardProps {
  papersChecked: number;
  quizzesCount: number;
  studentsCount: number;
  needsReviewCount: number;
  currentUserName?: string;
  currentUserEmail?: string;
  onSelectTab: (tab: NavTab) => void;
  onOpenCameraScan: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getFormattedDate(): string {
  return new Date().toLocaleDateString('en-PH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function HomeDashboard({
  papersChecked,
  quizzesCount,
  studentsCount,
  needsReviewCount,
  currentUserName = 'Teacher',
  currentUserEmail = '',
  onSelectTab,
  onOpenCameraScan,
}: HomeDashboardProps) {
  const firstName = currentUserName.split(/[\s,]+/)[0] || 'Teacher';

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
                Point your phone camera at any 20-, 25-, or 50-item ScanMO sheet.
                Scores and Student IDs are detected automatically.
              </p>
              <button
                type="button"
                className="web-showcase-btn"
                onClick={onOpenCameraScan}
              >
                <Camera size={16} />
                <span>Open Scanner</span>
              </button>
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
            ...synced seamlessly to your ScanMO Web Portal.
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
                <li>Results sync immediately to your ScanMO web account</li>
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
                <li>Import student rosters and ScanMO IDs in seconds</li>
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
                <li>Standard 20-, 25-, and 50-item ScanMO answer sheets</li>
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
              <p>Choose 20, 25, or 50 items and customize sections for your test.</p>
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
                <span>SCANMO</span>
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
              <button type="button" onClick={() => onSelectTab('about')}>About ScanMO</button>
              <span className="web-footer-credit">Developer: Randy A. de Guzman, Teacher II</span>
            </div>
          </div>
          <div className="web-footer-bottom">
            <span>&copy; 2026 ScanMO. Para sa Bata, Para sa Paaralan.</span>
          </div>
        </footer>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          MOBILE / PHONE APP VIEW (<= 768px) — PRESERVED AS REQUESTED
      ══════════════════════════════════════════════════════════════════ */}
      <section className="mobile-home-portal">
        <div className="home-hero">
          <div className="home-hero-bg-pattern" aria-hidden="true" />
          <div className="home-hero-content">
            <div className="home-hero-brand">
              <div className="home-hero-logo">
                <ScanLine size={24} />
              </div>
              <span className="home-hero-brand-name">ScanMO</span>
            </div>
            <div className="home-hero-greeting">
              {getGreeting()}, <span className="home-hero-name">{firstName}!</span>
            </div>
            <div className="home-hero-date">{getFormattedDate()}</div>
            {currentUserEmail && (
              <div className="home-hero-email">{currentUserEmail}</div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="home-scan-cta"
          onClick={onOpenCameraScan}
        >
          <div className="home-scan-cta-left">
            <div className="home-scan-cta-icon">
              <Camera size={26} />
            </div>
            <div>
              <div className="home-scan-cta-title">Start Camera Check</div>
              <div className="home-scan-cta-sub">Scan answer sheets live with your camera</div>
            </div>
          </div>
          <div className="home-scan-cta-arrow">→</div>
        </button>

        <div className="home-stats-row">
          <div className="home-stat-pill">
            <div className="home-stat-pill-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
              <FileCheck2 size={20} />
            </div>
            <div>
              <div className="home-stat-num">{papersChecked}</div>
              <div className="home-stat-lbl">Papers Checked</div>
            </div>
          </div>

          <div className="home-stat-pill">
            <div className="home-stat-pill-icon" style={{ background: '#eef2ff', color: '#3730a3' }}>
              <Layers size={20} />
            </div>
            <div>
              <div className="home-stat-num">{quizzesCount}</div>
              <div className="home-stat-lbl">Active Tests</div>
            </div>
          </div>

          <div className="home-stat-pill">
            <div
              className="home-stat-pill-icon"
              style={needsReviewCount > 0
                ? { background: '#fef3c7', color: '#b45309' }
                : { background: '#eff6ff', color: '#1d4ed8' }}
            >
              <AlertCircle size={20} />
            </div>
            <div>
              <div className="home-stat-num">{needsReviewCount}</div>
              <div className="home-stat-lbl">Need Review</div>
            </div>
          </div>
        </div>

        <h2 className="home-menu-heading">Menu</h2>

        <div className="home-menu-grid">
          <button
            type="button"
            className="home-menu-card"
            onClick={() => onSelectTab('quizzes')}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <ClipboardList size={24} />
              </span>
              {quizzesCount > 0 && <span className="home-menu-badge">{quizzesCount}</span>}
            </div>
            <div className="home-menu-title">Tests</div>
            <div className="home-menu-sub">Create &amp; manage answer keys</div>
          </button>

          <button
            type="button"
            className="home-menu-card"
            onClick={() => onSelectTab('classes')}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <FolderOpen size={24} />
              </span>
            </div>
            <div className="home-menu-title">Classes</div>
            <div className="home-menu-sub">Learners &amp; class reports</div>
          </button>

          <button
            type="button"
            className="home-menu-card"
            onClick={() => onSelectTab('sheets')}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <Printer size={24} />
              </span>
            </div>
            <div className="home-menu-title">Print Sheets</div>
            <div className="home-menu-sub">20, 25, or 50 items</div>
          </button>

          <button
            type="button"
            className="home-menu-card"
            onClick={() => onSelectTab('students')}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <Users size={24} />
              </span>
              {studentsCount > 0 && <span className="home-menu-badge">{studentsCount}</span>}
            </div>
            <div className="home-menu-title">Students</div>
            <div className="home-menu-sub">Roster &amp; ScanMO IDs</div>
          </button>

          <button
            type="button"
            className="home-menu-card home-menu-card-camera"
            onClick={onOpenCameraScan}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <Camera size={24} />
              </span>
            </div>
            <div className="home-menu-title">Camera Check</div>
            <div className="home-menu-sub">Scan answer sheets live</div>
          </button>

          <button
            type="button"
            className="home-menu-card"
            onClick={() => onSelectTab('account')}
          >
            <div className="home-menu-card-top">
              <span className="home-menu-icon">
                <User size={24} />
              </span>
            </div>
            <div className="home-menu-title">My Account</div>
            <div className="home-menu-sub">Profile &amp; permissions</div>
          </button>
        </div>
      </section>
    </>
  );
}
