import {
  Camera,
  CheckCircle2,
  ClipboardList,
  FolderOpen,
  HelpCircle,
  Home,
  Info,
  LogOut,
  Printer,
  ScanLine,
} from 'lucide-react';
import { useState } from 'react';
import { NavTab, QuestionCount } from '../types';
import { HelpModal } from './HelpModal';

interface HeaderNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenCameraScan: () => void;
  questionCount: QuestionCount;
  keyReadyCount: number;
  studentsCount: number;
  resultsCount: number;
  currentUserEmail: string;
  currentUserName: string;
  onLogout: () => void;
}

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/[\s,]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts.length === 1 && parts[0].length >= 2) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (email.slice(0, 2) || 'SM').toUpperCase();
}

export function HeaderNav({
  activeTab,
  onSelectTab,
  onOpenCameraScan,
  questionCount,
  keyReadyCount,
  studentsCount,
  resultsCount,
  currentUserEmail,
  currentUserName,
  onLogout,
}: HeaderNavProps) {
  const isKeyReady = keyReadyCount === questionCount;
  const initials = getInitials(currentUserName, currentUserEmail);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <>
      {/* ── DESKTOP / LAPTOP ZIPGRADE-STYLE COMPANION WEBSITE HEADER ── */}
      <header className="web-header no-print">
        {/* Top White Identity Strip */}
        <div className="web-header-top">
          <div className="web-header-top-inner">
            <button
              type="button"
              className="web-brand-btn"
              onClick={() => onSelectTab('home')}
              title="ScanMO Home"
            >
              <div className="web-brand-badge" aria-hidden="true">
                <ScanLine size={22} />
              </div>
              <span className="web-brand-wordmark">SCANMO</span>
            </button>

            <div className="web-user-meta">
              <span className="web-current-user">
                Current User: <strong>{currentUserEmail}</strong>
              </span>
              {isKeyReady ? (
                <span className="badge badge-blue">
                  <CheckCircle2 size={13} />
                  Key {questionCount}/{questionCount}
                </span>
              ) : (
                <span className="badge badge-amber">
                  Key {keyReadyCount}/{questionCount}
                </span>
              )}
              <button
                type="button"
                className="web-logout-btn"
                onClick={() => setHelpOpen(true)}
                title="Teacher Guide & Install App"
              >
                <HelpCircle size={15} />
                <span>Help</span>
              </button>
              <button
                type="button"
                className="web-logout-btn"
                onClick={onLogout}
                title="Sign Out"
              >
                <LogOut size={15} />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Deep Navy Navigation Bar */}
        <nav className="web-navbar" aria-label="Website Navigation">
          <div className="web-navbar-inner">
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => onSelectTab('home')}
            >
              Home
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'quizzes' ? 'active' : ''}`}
              onClick={() => onSelectTab('quizzes')}
            >
              Quizzes
              {resultsCount > 0 && <span className="web-nav-pill">{resultsCount}</span>}
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'classes' ? 'active' : ''}`}
              onClick={() => onSelectTab('classes')}
            >
              Classes
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'students' ? 'active' : ''}`}
              onClick={() => onSelectTab('students')}
            >
              Students
              {studentsCount > 0 && <span className="web-nav-pill">{studentsCount}</span>}
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'sheets' ? 'active' : ''}`}
              onClick={() => onSelectTab('sheets')}
            >
              Answer Sheets
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'account' ? 'active' : ''}`}
              onClick={() => onSelectTab('account')}
            >
              My Account
            </button>
            <button
              type="button"
              className={`web-nav-link ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => onSelectTab('about')}
            >
              About
            </button>
          </div>
        </nav>
      </header>

      {/* ── MOBILE HEADER (<= 768px) ── */}
      <header className="app-header mobile-only-header no-print">
        <div className="app-header-inner">
          <button
            type="button"
            className="brand brand-btn"
            onClick={() => onSelectTab('home')}
            title="Go to Home"
          >
            <div className="brand-icon" aria-hidden="true">
              <ScanLine size={20} />
            </div>
            <div style={{ textAlign: 'left' }}>
              <span className="brand-title">ScanMO</span>
              <span className="brand-sub">{currentUserEmail}</span>
            </div>
          </button>

          <div className="header-status">
            <button
              type="button"
              className="btn-icon-logout"
              onClick={() => setHelpOpen(true)}
              title="Teacher Guide & Install App"
              aria-label="Help & Install App"
            >
              <HelpCircle size={16} />
            </button>

            <button
              type="button"
              className={`btn-icon-logout mobile-about-btn ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => onSelectTab('about')}
              title="About ScanMO & Developer"
              aria-label="About ScanMO"
            >
              <Info size={16} />
            </button>

            <button
              type="button"
              className={`avatar-circle-btn ${activeTab === 'account' ? 'active' : ''}`}
              onClick={() => onSelectTab('account')}
              title={`My Account (${currentUserName})`}
            >
              {initials}
            </button>

            <button
              type="button"
              className="btn-icon-logout"
              onClick={onLogout}
              title="Logout"
              aria-label="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* ── MOBILE BOTTOM NAVIGATION WITH FLOATING CAMERA CHECK FAB (<= 768px) ── */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <Home size={20} />
          <span>Home</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'quizzes' ? 'active' : ''}`}
          onClick={() => onSelectTab('quizzes')}
        >
          <ClipboardList size={20} />
          <span>Tests</span>
        </button>

        <div className="mobile-nav-center-slot">
          <button
            type="button"
            className="mobile-camera-fab"
            onClick={onOpenCameraScan}
            aria-label="Camera Check"
          >
            <Camera size={24} />
          </button>
          <span className="mobile-camera-label">Check</span>
        </div>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'classes' ? 'active' : ''}`}
          onClick={() => onSelectTab('classes')}
        >
          <FolderOpen size={20} />
          <span>Classes</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-item ${activeTab === 'sheets' ? 'active' : ''}`}
          onClick={() => onSelectTab('sheets')}
        >
          <Printer size={20} />
          <span>Sheets</span>
        </button>
      </nav>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
}
