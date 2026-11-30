import {
  Camera,
  CheckCircle2,
  ClipboardList,
  FolderOpen,
  Home,
  Info,
  LogOut,
  Printer,
  ScanLine,
  Users,
} from 'lucide-react';
import { NavTab, QuestionCount } from '../types';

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

  return (
    <>
      <header className="app-header no-print">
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

          {/* Desktop / Laptop Top Navigation */}
          <nav className="nav-tabs desktop-nav" aria-label="Primary Navigation">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => onSelectTab('home')}
            >
              <Home size={16} />
              <span className="nav-label">Home</span>
            </button>

            <button
              type="button"
              className="nav-tab nav-tab-camera"
              onClick={onOpenCameraScan}
            >
              <Camera size={16} />
              <span className="nav-label">Camera Check</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'quizzes' ? 'active' : ''}`}
              onClick={() => onSelectTab('quizzes')}
            >
              <ClipboardList size={16} />
              <span className="nav-label">Tests</span>
              {resultsCount > 0 && <span className="nav-count">{resultsCount}</span>}
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'classes' ? 'active' : ''}`}
              onClick={() => onSelectTab('classes')}
            >
              <FolderOpen size={16} />
              <span className="nav-label">Classes</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'students' ? 'active' : ''}`}
              onClick={() => onSelectTab('students')}
            >
              <Users size={16} />
              <span className="nav-label">Students</span>
              {studentsCount > 0 && <span className="nav-count">{studentsCount}</span>}
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'sheets' ? 'active' : ''}`}
              onClick={() => onSelectTab('sheets')}
            >
              <Printer size={16} />
              <span className="nav-label">Sheets</span>
            </button>

            <button
              type="button"
              className={`nav-tab ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => onSelectTab('about')}
            >
              <Info size={16} />
              <span className="nav-label">About</span>
            </button>
          </nav>

          <div className="header-status">
            {isKeyReady ? (
              <span className="badge badge-blue header-key-badge">
                <CheckCircle2 size={13} />
                Key {questionCount}/{questionCount}
              </span>
            ) : (
              <span className="badge badge-amber header-key-badge">
                Key {keyReadyCount}/{questionCount}
              </span>
            )}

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

      {/* Mobile Bottom Navigation with Floating Center Camera Check Button */}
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
    </>
  );
}
