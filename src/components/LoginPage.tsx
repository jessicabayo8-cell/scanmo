import { AlertCircle, CheckCircle2, Lock, Mail, ScanLine, User, UserPlus } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { DEPARTMENT_OPTIONS, GRADE_LEVEL_OPTIONS, TeacherAccount } from '../config/accounts';

export type PublicUser = Omit<TeacherAccount, 'password'>;

interface LoginPageProps {
  onLoginSuccess: (user: PublicUser) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError('Please enter both your email/username and password.');
      return;
    }

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!department) {
        setError('Please select your department.');
        return;
      }
      if (!gradeLevel) {
        setError('Please select your grade level (Grades 7–10).');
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
      if (mode === 'login') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: normalizedEmail, password }),
        });
        const data = (await res.json()) as { user?: PublicUser; error?: string };
        if (!res.ok || !data.user) {
          setError(data.error || 'Invalid email/username or password.');
          return;
        }
        onLoginSuccess(data.user);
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
          department,
          gradeLevel,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not create account.');
        return;
      }

      setNotice(
        'Account created and saved! You can now log in from this device or any other device.',
      );
      setMode('login');
      setPassword('');
      setConfirmPassword('');
    } catch {
      setError('Cannot reach the ScanMO server. Make sure the server is running.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page-shell">
      <header className="login-topbar">
        <div className="login-topbar-inner">
          <div className="brand">
            <div className="brand-icon" aria-hidden="true">
              <ScanLine size={20} />
            </div>
            <div>
              <span className="brand-title">ScanMO</span>
              <span className="brand-sub">Classroom OMR Grading &amp; Scanner</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'login' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Login
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'signup' ? 'btn-primary' : 'btn-secondary'}`}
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
        <div className="login-card">
          <h1 className="login-heading">
            {mode === 'login' ? 'Teacher Login to ScanMO' : 'Create Teacher Account'}
          </h1>
          <p className="login-sub">
            {mode === 'login'
              ? 'Sign in with your ScanMO account to access quizzes, classes, and the live camera scanner.'
              : 'Create your teacher account. Once created, you can log in from any device on your network.'}
          </p>

          {error && (
            <div
              className="alert-box"
              style={{
                background: 'var(--red-bg)',
                color: 'var(--red-text)',
                border: '1px solid var(--red-border)',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              className="alert-box"
              style={{
                background: 'var(--green-bg)',
                color: 'var(--green-text)',
                border: '1px solid var(--green-border)',
              }}
            >
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)}>
            {mode === 'signup' && (
              <>
                <div className="field">
                  <label htmlFor="login-fullname">Full Name</label>
                  <div className="input-icon-wrap">
                    <User size={16} />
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
              </>
            )}

            <div className="field">
              <label htmlFor="login-email">Email / Username</label>
              <div className="input-icon-wrap">
                <Mail size={16} />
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
              <label htmlFor="login-password">Password</label>
              <div className="input-icon-wrap">
                <Lock size={16} />
                <input
                  id="login-password"
                  className="input"
                  type="password"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div className="field">
                <label htmlFor="login-confirm">Confirm Password</label>
                <div className="input-icon-wrap">
                  <Lock size={16} />
                  <input
                    id="login-confirm"
                    className="input"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
              style={{ width: '100%', minHeight: 42, marginTop: '0.25rem' }}
            >
              {mode === 'login' ? (
                <span>{submitting ? 'Signing in…' : 'Login'}</span>
              ) : (
                <>
                  <UserPlus size={16} />
                  <span>{submitting ? 'Creating Account…' : 'Create Account'}</span>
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
                Need to create a new account? Click here.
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
      </main>
    </div>
  );
}
