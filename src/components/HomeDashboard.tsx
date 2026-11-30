import {
  ArrowRight,
  Camera,
  ClipboardList,
  FolderOpen,
  Printer,
  ScanLine,
  User,
  Users,
  FileCheck2,
  Layers,
  AlertCircle,
  Sparkles,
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
    <section className="home-dash-shell">
      {/* ── Hero Welcome Banner (Responsive: clean card on mobile, split command header on desktop) ── */}
      <div className="home-hero">
        <div className="home-hero-bg-pattern" aria-hidden="true" />
        <div className="home-hero-layout">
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

          {/* Desktop-only Hero Primary Action */}
          <div className="home-hero-desktop-actions">
            <button
              type="button"
              className="home-hero-scan-btn"
              onClick={onOpenCameraScan}
            >
              <Camera size={20} />
              <span>Start Camera Check</span>
              <ArrowRight size={18} />
            </button>
            <button
              type="button"
              className="home-hero-secondary-btn"
              onClick={() => onSelectTab('sheets')}
            >
              <Printer size={18} />
              <span>Print Sheets</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Mobile-only Quick Scan CTA (kept for phone) ── */}
      <button
        type="button"
        className="home-scan-cta home-mobile-only"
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

      {/* ── Main Content Grid (single column on mobile, 2-col modern workspace on desktop) ── */}
      <div className="home-desktop-bento">
        <div className="home-desktop-main">
          {/* ── Stats Row ── */}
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

          <h2 className="home-menu-heading">Workspace</h2>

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
        </div>

        {/* ── Desktop-only Overview Side Panel ── */}
        <aside className="home-desktop-aside" aria-label="Classroom Overview">
          <div className="home-aside-card">
            <div className="home-aside-header">
              <span className="home-aside-icon">
                <Sparkles size={18} />
              </span>
              <h3>Quick Overview</h3>
            </div>

            <div className="home-aside-metrics">
              <div className="home-aside-metric-row">
                <span>Enrolled Students</span>
                <strong>{studentsCount}</strong>
              </div>
              <div className="home-aside-metric-row">
                <span>Saved Quizzes</span>
                <strong>{quizzesCount}</strong>
              </div>
              <div className="home-aside-metric-row">
                <span>Checked Papers</span>
                <strong>{papersChecked}</strong>
              </div>
              <div className="home-aside-metric-row">
                <span>Needs Review</span>
                <strong>{needsReviewCount}</strong>
              </div>
            </div>

            <div className="home-aside-divider" />

            <div className="home-aside-tips-title">Quick Shortcuts</div>
            <div className="home-aside-links">
              <button type="button" className="home-aside-link" onClick={() => onSelectTab('quizzes')}>
                <span>Manage Answer Keys</span>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="home-aside-link" onClick={() => onSelectTab('students')}>
                <span>Update Student Roster</span>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="home-aside-link" onClick={() => onSelectTab('classes')}>
                <span>View Class Reports</span>
                <ArrowRight size={15} />
              </button>
              <button type="button" className="home-aside-link" onClick={() => onSelectTab('about')}>
                <span>About ScanMO &amp; Developer</span>
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
