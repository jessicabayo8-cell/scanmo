import {
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HelpCircle,
  LayoutGrid,
  LogOut,
  Mail,
  MessageCircle,
  Printer,
  Settings,
  TrendingUp,
  User,
  Users,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { NavTab, QuestionCount } from '../types';
import { HelpModal } from './HelpModal';
import { KeyPopLogo } from './KeyPopLogo';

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
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const mobileTitle =
    activeTab === 'classes' || activeTab === 'students'
      ? 'Classes'
      : activeTab === 'reports'
        ? 'Reports'
        : activeTab === 'sheets'
          ? 'Answer Sheets'
          : activeTab === 'account'
            ? 'Account'
            : 'KeyPop';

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
              title="KeyPop Home"
            >
              <div className="web-brand-badge" aria-hidden="true" style={{ background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)', color: '#ffffff' }}>
                <KeyPopLogo size={24} variant="solid" />
              </div>
              <span className="web-brand-wordmark">KEYPOP</span>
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

      {/* ── MOBILE QUIZNAP-STYLE HEADER (<= 768px) ── */}
      <header className="kp-mobile-header no-print">
        <div className="kp-mobile-header-inner">
          <button
            type="button"
            className="kp-mobile-brand"
            onClick={() => onSelectTab('home')}
            title="KeyPop Home"
          >
            <div className="kp-mobile-logo" aria-hidden="true">
              <KeyPopLogo size={22} variant="solid" />
            </div>
            <span className="kp-mobile-title">{mobileTitle}</span>
          </button>

          <button
            type="button"
            className="kp-mobile-settings-btn"
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            aria-label="Open Settings"
          >
            <Settings size={19} />
          </button>
        </div>
      </header>

      {/* ── MOBILE BOTTOM NAVIGATION WITH CENTER CAMERA CHECK FAB (<= 768px) ── */}
      <nav className="kp-mobile-bottom-nav no-print" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'home' || activeTab === 'quizzes' ? 'active' : ''}`}
          onClick={() => onSelectTab('home')}
        >
          <LayoutGrid size={20} />
          <span>Exams</span>
        </button>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'classes' || activeTab === 'students' ? 'active' : ''}`}
          onClick={() => onSelectTab('classes')}
        >
          <GraduationCap size={21} />
          <span>Classes</span>
        </button>

        <div className="kp-nav-center-slot">
          <button
            type="button"
            className="kp-camera-fab"
            onClick={onOpenCameraScan}
            aria-label="Camera Check"
          >
            <Camera size={24} />
          </button>
          <span className="kp-camera-label">Check</span>
        </div>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'reports' ? 'active' : ''}`}
          onClick={() => onSelectTab('reports')}
        >
          <TrendingUp size={20} />
          <span>Reports</span>
        </button>

        <button
          type="button"
          className={`kp-nav-tab ${activeTab === 'sheets' ? 'active' : ''}`}
          onClick={() => onSelectTab('sheets')}
        >
          <Printer size={20} />
          <span>Sheets</span>
        </button>
      </nav>

      {/* ── MOBILE SETTINGS BOTTOM SHEET ── */}
      {settingsOpen && (
        <div
          className="kp-sheet-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div className="kp-settings-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="kp-settings-header">
              <button
                type="button"
                className="kp-sheet-close"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close Settings"
              >
                <X size={20} />
              </button>
              <h3>Settings</h3>
              <span style={{ width: 32 }} />
            </div>

            <div className="kp-settings-list">
              <button
                type="button"
                className="kp-settings-row"
                onClick={() => {
                  setSettingsOpen(false);
                  onSelectTab('account');
                }}
              >
                <div>
                  <strong>eCR Google Sheet Link</strong>
                  <span>Add or update your eCR spreadsheet URL</span>
                </div>
                <FileSpreadsheet size={19} style={{ color: '#15803d' }} />
              </button>

              <button
                type="button"
                className="kp-settings-row"
                onClick={() => {
                  setSettingsOpen(false);
                  onSelectTab('account');
                }}
              >
                <div>
                  <strong>My Account &amp; License</strong>
                  <span>{currentUserName || currentUserEmail}</span>
                </div>
                <User size={19} />
              </button>

              <button
                type="button"
                className="kp-settings-row"
                onClick={() => {
                  setSettingsOpen(false);
                  onSelectTab('students');
                }}
              >
                <div>
                  <strong>Students &amp; Import CSV</strong>
                  <span>Add students or upload class roster ({studentsCount})</span>
                </div>
                <Users size={19} />
              </button>

              <button
                type="button"
                className="kp-settings-row"
                onClick={() => {
                  setSettingsOpen(false);
                  onSelectTab('sheets');
                }}
              >
                <div>
                  <strong>Answer Sheets</strong>
                  <span>Download 4-up A4 PDF, PNG, or JPEG</span>
                </div>
                <FileText size={19} />
              </button>

              <button
                type="button"
                className="kp-settings-row"
                onClick={() => {
                  setSettingsOpen(false);
                  setHelpOpen(true);
                }}
              >
                <div>
                  <strong>Help &amp; Install App</strong>
                  <span>Offline scanning &amp; quick guide</span>
                </div>
                <HelpCircle size={19} />
              </button>

              <button
                type="button"
                className="kp-settings-row kp-settings-danger"
                onClick={() => {
                  setSettingsOpen(false);
                  onLogout();
                }}
              >
                <div>
                  <strong>Sign Out</strong>
                  <span>{currentUserEmail}</span>
                </div>
                <LogOut size={19} />
              </button>
            </div>

            <div className="kp-settings-footer">
              <p className="kp-made-with">
                Made with <span aria-label="love">❤️</span> by <strong>Sir Randy</strong>
              </p>
              <div className="kp-contact-links">
                <a
                  href="mailto:teachertechsolution@gmail.com"
                  className="kp-contact-link"
                >
                  <Mail size={14} />
                  <span>teachertechsolution@gmail.com</span>
                </a>
                <a
                  href="https://messenger.com/t/ramdy0922"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kp-contact-link"
                >
                  <MessageCircle size={14} />
                  <span>Messenger</span>
                </a>
              </div>
              <p className="kp-version-tag">Version 1.5.0</p>
            </div>
          </div>
        </div>
      )}

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
}
