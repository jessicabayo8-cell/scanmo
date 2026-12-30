import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Lock,
  Mail,
  Printer,
  Smartphone,
  User,
  UserPlus,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  DEPARTMENT_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  normalizeSchoolName,
  SchoolRecord,
  TeacherAccount,
} from '../config/accounts';
import { KeyPopLogo } from './KeyPopLogo';
import { PublicLandingPage } from './PublicLandingPage';
import { getBackgroundTurnstileToken, mountInlineTurnstile } from '../utils/turnstile';

export type PublicUser = Omit<TeacherAccount, 'password'>;

interface LoginPageProps {
  onLoginSuccess: (user: PublicUser) => void;
}

async function parseApiResponse<T>(res: Response): Promise<T & { error?: string }> {
  const raw = await res.text();
  if (!raw) return {} as T & { error?: string };
  try {
    return JSON.parse(raw) as T & { error?: string };
  } catch {
    return {
      error: `Server returned HTTP ${res.status} (${res.statusText || 'Unexpected response'}).`,
    } as T & { error?: string };
  }
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [schoolSuggestions, setSchoolSuggestions] = useState<SchoolRecord[]>([]);
  const [showSchoolDropdown, setShowSchoolDropdown] = useState(false);
  const [selectedSchoolRecord, setSelectedSchoolRecord] = useState<SchoolRecord | null>(null);
  const [department, setDepartment] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [referralCode, setReferralCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const sp = new URLSearchParams(window.location.search);
    const refParam = (sp.get('ref') ?? '').trim().toUpperCase();
    if (refParam) {
      try {
        localStorage.setItem('keypop.pendingReferralCode', refParam);
      } catch {
        // ignore
      }
      return refParam;
    }
    try {
      return localStorage.getItem('keypop.pendingReferralCode') || '';
    } catch {
      return '';
    }
  });
  const [referrerName, setReferrerName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (document.documentElement.classList.contains('kp-mobile-device')) return false;
    if (window.matchMedia?.('(max-width: 768px)').matches) return false;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('ref')) return false;
    return true;
  });
  const turnstileSlotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showLanding || !turnstileSlotRef.current) return;
    return mountInlineTurnstile(turnstileSlotRef.current);
  }, [showLanding, mode]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('ref')) {
        setMode('signup');
      }
    }
  }, []);

  useEffect(() => {
    const code = referralCode.trim().toUpperCase();
    if (!code) {
      setReferrerName(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/referral-info?code=${encodeURIComponent(code)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { valid?: boolean; referrerName?: string };
        if (!cancelled) {
          setReferrerName(data.valid && data.referrerName ? data.referrerName : null);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [referralCode]);

  useEffect(() => {
    if (mode !== 'signup') return;
    const q = schoolName.trim();
    if (!q) {
      setSchoolSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/schools?q=${encodeURIComponent(q)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { schools?: SchoolRecord[] };
        if (!cancelled) {
          setSchoolSuggestions(Array.isArray(data.schools) ? data.schools : []);
        }
      } catch {
        // ignore
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [schoolName, mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError('Please enter both your email/username and password.');
      return;
    }

    if (mode === 'reset') {
      if (!schoolName.trim()) {
        setError('Please enter your registered School Name to verify your account.');
        return;
      }
      if (password.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!schoolName.trim()) {
        setError('Please enter your school name.');
        return;
      }
      if (!department) {
        setError('Please select your department.');
        return;
      }
      if (!gradeLevel) {
        setError('Please select your grade level.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const turnstileToken = await getBackgroundTurnstileToken();
      if (mode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password, turnstileToken }),
        });
        const data = await parseApiResponse<{ user?: PublicUser }>(res);
        if (!res.ok || !data.user) {
          setError(data.error || 'Invalid email/username or password.');
          return;
        }
        onLoginSuccess(data.user);
        return;
      }

      if (mode === 'reset') {
        const res = await fetch('/api/auth/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: normalizedEmail,
            schoolName: schoolName.trim(),
            newPassword: password,
            turnstileToken,
          }),
        });
        const data = await parseApiResponse<{ ok?: boolean; message?: string }>(res);
        if (!res.ok) {
          setError(data.error || 'Could not reset password.');
          return;
        }
        setNotice(data.message || 'Password updated! You can now sign in with your new password.');
        setMode('login');
        setPassword('');
        setConfirmPassword('');
        return;
      }

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
          fullName: fullName.trim(),
          role: 'teacher',
          schoolName: schoolName.trim(),
          department,
          gradeLevel,
          referralCode: referralCode.trim().toUpperCase() || undefined,
          turnstileToken,
        }),
      });
      const data = await parseApiResponse<{ user?: PublicUser }>(res);
      if (!res.ok) {
        setError(data.error || 'Could not create account.');
        return;
      }

      try {
        localStorage.removeItem('keypop.pendingReferralCode');
      } catch {
        // ignore
      }
      setNotice(
        'Account created and saved! You can now log in from this device or any other device.',
      );
      setMode('login');
      setPassword('');
      setConfirmPassword('');
    } catch {
      setError('Cannot reach the KeyPop server. Please check your internet connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (showLanding) {
    return (
      <PublicLandingPage
        onOpenLogin={() => {
          setMode('login');
          setError(null);
          setShowLanding(false);
        }}
        onOpenSignup={() => {
          setMode('signup');
          setError(null);
          setNotice(null);
          setShowLanding(false);
        }}
      />
    );
  }

  return (
    <div className="login-page-shell">
      <header className="login-topbar">
        <div className="login-topbar-inner">
          <div className="brand">
            <div className="brand-icon" aria-hidden="true" style={{ background: 'linear-gradient(135deg, #C81E2B 0%, #991B1B 100%)', color: '#ffffff' }}>
              <KeyPopLogo size={22} variant="solid" />
            </div>
            <div>
              <span className="brand-title">KeyPop</span>
              <span className="brand-sub">Classroom OMR Grading &amp; Scanner</span>
            </div>
          </div>

          <div className="login-topbar-actions">
            <button
              type="button"
              className="login-mode-pill web-only-section"
              onClick={() => setShowLanding(true)}
            >
              Home
            </button>
            <button
              type="button"
              className={`login-mode-pill ${mode === 'login' ? 'active' : ''}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={`login-mode-pill ${mode === 'signup' ? 'active' : ''}`}
              onClick={() => {
                setMode('signup');
                setError(null);
                setNotice(null);
              }}
            >
              New User?
            </button>
          </div>
        </div>
      </header>

      <main className="login-main">
        <div className="login-split-container">
          {/* Left Hero Showcase (Website / Desktop Only) */}
          <section className="login-hero-panel web-only-section" aria-label="KeyPop Overview">
            <div className="login-hero-glow" aria-hidden="true" />
            <div className="login-hero-inner">
              <span className="login-hero-badge">
                <KeyPopLogo size={16} variant="solid" />
                Classroom OMR System
              </span>
              <h2 className="login-hero-title">
                Check answer sheets in seconds, not hours.
              </h2>
              <p className="login-hero-desc">
                Print 20, 25, 50, or 60-item sheets, scan papers live with your phone or laptop camera,
                and review class scores automatically.
              </p>

              <div className="login-feature-list">
                <div className="login-feature-item">
                  <div className="login-feature-icon">
                    <Camera size={18} />
                  </div>
                  <div>
                    <div className="login-feature-title">Live Camera Check</div>
                    <div className="login-feature-sub">Fast &amp; accurate bubble detection</div>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon">
                    <Printer size={18} />
                  </div>
                  <div>
                    <div className="login-feature-title">Flexible Answer Sheets</div>
                    <div className="login-feature-sub">Multiple Choice, True/False &amp; Matching</div>
                  </div>
                </div>

                <div className="login-feature-item">
                  <div className="login-feature-icon">
                    <FileSpreadsheet size={18} />
                  </div>
                  <div>
                    <div className="login-feature-title">Instant Class Reports</div>
                    <div className="login-feature-sub">Item analysis &amp; score exports</div>
                  </div>
                </div>
              </div>

              {/* Android App HD QR Card on Public Sign-In Homepage */}
              <div
                style={{
                  marginTop: '1.25rem',
                  background: 'rgba(255, 255, 255, 0.12)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  borderRadius: 16,
                  padding: '0.9rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  flexWrap: 'wrap',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <div
                  style={{
                    background: '#ffffff',
                    padding: '0.45rem',
                    borderRadius: 12,
                    flexShrink: 0,
                    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.22)',
                  }}
                >
                  <img
                    src="/keypop-android-qr.png"
                    alt="Scan QR Code to Download KeyPop Android App"
                    style={{
                      width: 120,
                      height: 120,
                      display: 'block',
                      imageRendering: 'crisp-edges',
                      borderRadius: 6,
                    }}
                  />
                </div>
                <div style={{ flex: '1 1 200px', minWidth: 0, color: '#ffffff' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', background: 'rgba(34, 197, 94, 0.28)', border: '1px solid rgba(134, 239, 172, 0.5)', color: '#dcfce7', padding: '0.16rem 0.5rem', borderRadius: 999, marginBottom: '0.35rem' }}>
                    <Smartphone size={12} />
                    <span>Android Only</span>
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '0.96rem', marginBottom: '0.2rem' }}>
                    Get KeyPop on Android
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#dcfce7', lineHeight: 1.45 }}>
                    Scan this HD QR code with your Android camera to download the app.
                    <br />
                    <strong>iPhone / iOS:</strong> No download needed — just open this link directly in Safari!
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Right Auth Card */}
          <div className="login-card">
            <div className="login-card-header">
              <h1 className="login-heading">
                {mode === 'login'
                  ? 'Welcome back, Teacher'
                  : mode === 'reset'
                    ? 'Reset Password'
                    : 'Create Teacher Account'}
              </h1>
              <p className="login-sub">
                {mode === 'login'
                  ? 'Sign in with your KeyPop account to access your quizzes, classes, and scanner.'
                  : mode === 'reset'
                    ? 'Enter your email/username and registered School Name to set a new password.'
                    : 'Fill in your details below. Your account will sync across all your devices.'}
              </p>
            </div>

            {error && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--red-bg)',
                  color: 'var(--red-text)',
                  border: '1px solid var(--red-border)',
                  marginBottom: '1rem',
                }}
              >
                <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{error}</span>
              </div>
            )}

            {notice && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                  marginBottom: '1rem',
                }}
              >
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)}>
              {mode === 'reset' && (
                <div className="field">
                  <label htmlFor="reset-school">Registered School Name (Verification)</label>
                  <div className="input-icon-wrap">
                    <User size={17} />
                    <input
                      id="reset-school"
                      className="input"
                      type="text"
                      placeholder="Enter your registered school name"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <>
                  <div className="field">
                    <label htmlFor="login-fullname">Full Name</label>
                    <div className="input-icon-wrap">
                      <User size={17} />
                      <input
                        id="login-fullname"
                        className="input"
                        type="text"
                        placeholder="e.g. Dela Cruz, Juan"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div className="field" style={{ position: 'relative' }}>
                    <label htmlFor="login-school">School Name *</label>
                    <input
                      id="login-school"
                      className="input"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. Las Pinas CAA National High School"
                      value={schoolName}
                      onFocus={() => setShowSchoolDropdown(true)}
                      onBlur={() => window.setTimeout(() => setShowSchoolDropdown(false), 180)}
                      onChange={(e) => {
                        setSchoolName(e.target.value);
                        setSelectedSchoolRecord(null);
                        setShowSchoolDropdown(true);
                      }}
                      required
                    />
                    {selectedSchoolRecord && (
                      <div style={{ marginTop: 4, fontSize: '0.75rem', fontWeight: 700, color: '#15803d', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <CheckCircle2 size={13} />
                        <span>Linked to existing school: {selectedSchoolRecord.displayName}</span>
                      </div>
                    )}
                    {!selectedSchoolRecord &&
                      schoolSuggestions.some(
                        (s) => s.normalizedName === normalizeSchoolName(schoolName),
                      ) && (
                        <div style={{ marginTop: 4, fontSize: '0.75rem', fontWeight: 700, color: '#15803d' }}>
                          ✓ Existing school auto-detected (case-insensitive match).
                        </div>
                      )}
                    {showSchoolDropdown && schoolSuggestions.length > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          zIndex: 40,
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 10,
                          boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                          marginTop: 4,
                          maxHeight: 200,
                          overflowY: 'auto',
                        }}
                      >
                        <div style={{ padding: '0.35rem 0.65rem', fontSize: '0.71rem', fontWeight: 700, color: '#475569', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          Existing schools — click to link to the exact same school:
                        </div>
                        {schoolSuggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              setSchoolName(s.displayName);
                              setSelectedSchoolRecord(s);
                              setShowSchoolDropdown(false);
                            }}
                            style={{
                              display: 'block',
                              width: '100%',
                              textAlign: 'left',
                              padding: '0.5rem 0.7rem',
                              border: 'none',
                              borderBottom: '1px solid #f1f5f9',
                              background: 'transparent',
                              cursor: 'pointer',
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              color: '#0f172a',
                            }}
                          >
                            {s.displayName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="two-col-grid">
                    <div className="field">
                      <label htmlFor="login-department">Department</label>
                      <select
                        id="login-department"
                        className="input"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        required
                      >
                        <option value="">Select department…</option>
                        {DEPARTMENT_OPTIONS.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field">
                      <label htmlFor="login-grade">Grade Level</label>
                      <select
                        id="login-grade"
                        className="input"
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        required
                      >
                        <option value="">Select grade…</option>
                        {GRADE_LEVEL_OPTIONS.map((gl) => (
                          <option key={gl} value={gl}>
                            {gl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="login-referral">
                      Referral Code <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>(Optional)</span>
                    </label>
                    <input
                      id="login-referral"
                      className="input"
                      type="text"
                      placeholder="e.g. KP-ABC123"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    />
                    {referrerName && (
                      <div
                        style={{
                          marginTop: '0.35rem',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          color: '#15803d',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <CheckCircle2 size={14} />
                        <span>Referred by {referrerName}</span>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="field">
                <label htmlFor="login-email">Email / Username</label>
                <div className="input-icon-wrap">
                  <Mail size={17} />
                  <input
                    id="login-email"
                    className="input"
                    type="text"
                    autoComplete="username"
                    placeholder="Email or assigned username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="login-password">
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      className="link-btn"
                      style={{ fontSize: '0.8rem' }}
                      onClick={() => {
                        setMode('reset');
                        setPassword('');
                        setConfirmPassword('');
                        setError(null);
                        setNotice(null);
                      }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="input-icon-wrap input-password-wrap">
                  <Lock size={17} />
                  <input
                    id="login-password"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    placeholder={mode === 'reset' ? 'Enter new password (min 6 chars)' : 'Enter your password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {(mode === 'signup' || mode === 'reset') && (
                <div className="field">
                  <label htmlFor="login-confirm">
                    {mode === 'reset' ? 'Confirm New Password' : 'Confirm Password'}
                  </label>
                  <div className="input-icon-wrap">
                    <Lock size={17} />
                    <input
                      id="login-confirm"
                      className="input"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  margin: '0.35rem 0 0.25rem',
                  minHeight: 65,
                }}
              >
                <div ref={turnstileSlotRef} />
              </div>

              <button
                type="submit"
                className="btn btn-primary login-submit-btn"
                disabled={submitting}
              >
                {mode === 'login' ? (
                  <span>{submitting ? 'Signing in…' : 'Sign In to KeyPop'}</span>
                ) : mode === 'reset' ? (
                  <span>{submitting ? 'Resetting…' : 'Reset Password'}</span>
                ) : (
                  <>
                    <UserPlus size={18} />
                    <span>{submitting ? 'Creating Account…' : 'Create Teacher Account'}</span>
                  </>
                )}
              </button>
            </form>

            <div className="login-switch">
              {mode === 'login' ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                >
                  Don&apos;t have an account yet? Create one here.
                </button>
              ) : (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                >
                  Already have an account? Back to Login.
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
