import {
  Camera,
  ClipboardList,
  FolderOpen,
  Printer,
  ScanLine,
  User,
  Users,
  FileCheck2,
  TrendingUp,
  AlertCircle,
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

      {/* ── Hero Welcome Banner ── */}
      <div className="home-hero">
        <div className="home-hero-bg-pattern" aria-hidden="true" />
        <div className="home-hero-content">
          <div className="home-hero-brand">
            <div className="home-hero-logo">
              <ScanLine size={28} />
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
          <div className="home-stat-pill-icon" style={{ background: '#f0fdf4', color: '#15803d' }}>
            <TrendingUp size={20} />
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

      {/* ── Quick Scan CTA ── */}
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
          <div className="home-menu-sub">Create & manage answer keys</div>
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
          <div className="home-menu-sub">Learners & class reports</div>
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
          <div className="home-menu-sub">Roster & ScanMO IDs</div>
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
          <div className="home-menu-sub">Profile & permissions</div>
        </button>
      </div>

      {/* ── Footer tagline ── */}
      <div className="home-footer-tagline">
        ScanMO — Smart OMR Answer Sheet Scanner for Teachers 🎓
      </div>
    </section>
  );
}
