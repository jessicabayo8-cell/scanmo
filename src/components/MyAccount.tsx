import { Edit2, LogOut, Plus, Save, Shield, Trash2, User, X } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { DEPARTMENT_OPTIONS, GRADE_LEVEL_OPTIONS } from '../config/accounts';
import { PublicUser } from './LoginPage';

interface MyAccountProps {
  currentUser: PublicUser;
  onLogout: () => void;
}

export function MyAccount({ currentUser, onLogout }: MyAccountProps) {
  const [accounts, setAccounts] = useState<PublicUser[]>([]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'teacher' | 'developer'>('teacher');
  const [department, setDepartment] = useState<string>(DEPARTMENT_OPTIONS[0]);
  const [gradeLevel, setGradeLevel] = useState<string>(GRADE_LEVEL_OPTIONS[0]);
  const [msg, setMsg] = useState<string | null>(null);

  // Inline edit state for admin editing a teacher's role/dept/grade
  const [editId, setEditId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<'teacher' | 'developer'>('teacher');
  const [editDept, setEditDept] = useState<string>(DEPARTMENT_OPTIONS[0]);
  const [editGrade, setEditGrade] = useState<string>(GRADE_LEVEL_OPTIONS[0]);

  const isAdmin = currentUser.role === 'developer';

  const loadAccounts = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await fetch('/api/accounts');
      if (!res.ok) return;
      const data = (await res.json()) as { accounts?: PublicUser[] };
      if (data.accounts) setAccounts(data.accounts);
    } catch {
      // Ignore network error
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    const normEmail = email.trim().toLowerCase();
    if (!normEmail || !password || !fullName.trim()) return;

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: normEmail,
          password,
          fullName: fullName.trim(),
          role,
          department: role === 'teacher' ? department : undefined,
          gradeLevel: role === 'teacher' ? gradeLevel : undefined,
        }),
      });
      const data = (await res.json()) as { user?: PublicUser; error?: string };
      if (!res.ok) {
        setMsg(data.error || 'Failed to assign account.');
        return;
      }

      setEmail('');
      setFullName('');
      setPassword('');
      setMsg(`Assigned account "${normEmail}" — works on all devices immediately.`);
      await loadAccounts();
    } catch {
      setMsg('Cannot reach server to assign account.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadAccounts();
    } catch {
      // Ignore
    }
  };

  const startEdit = (acct: PublicUser) => {
    setEditId(acct.id);
    setEditRole(acct.role as 'teacher' | 'developer');
    setEditDept(acct.department ?? DEPARTMENT_OPTIONS[0]);
    setEditGrade(acct.gradeLevel ?? GRADE_LEVEL_OPTIONS[0]);
  };

  const cancelEdit = () => setEditId(null);

  const saveEdit = async (id: string) => {
    try {
      const res = await fetch(`/api/accounts/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: editRole,
          department: editRole === 'teacher' ? editDept : '',
          gradeLevel: editRole === 'teacher' ? editGrade : '',
        }),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setMsg(data.error ?? 'Failed to update account.');
        return;
      }
      setEditId(null);
      await loadAccounts();
      setMsg('Account updated successfully.');
    } catch {
      setMsg('Cannot reach server.');
    }
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">My Account</h1>
          <p className="section-desc">
            Manage your ScanMO teacher session{isAdmin ? ' and assigned login accounts' : ''}.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={onLogout}>
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </div>

      <div className="split-layout">
        <div className="card">
          <h2 className="card-title">
            <span>User Information</span>
            <span className="badge badge-blue">{isAdmin ? 'Admin' : 'Teacher'}</span>
          </h2>

          <div className="account-info-list">
            <div className="account-info-row">
              <span>Full Name</span>
              <strong>{currentUser.fullName}</strong>
            </div>
            <div className="account-info-row">
              <span>User Name / Email</span>
              <strong>{currentUser.email}</strong>
            </div>
            <div className="account-info-row">
              <span>Department</span>
              <strong>{isAdmin ? 'All Departments (Admin)' : (currentUser.department ?? '—')}</strong>
            </div>
            <div className="account-info-row">
              <span>Grade Level</span>
              <strong>{isAdmin ? 'All Grades (7–10)' : (currentUser.gradeLevel ?? '—')}</strong>
            </div>
            <div className="account-info-row">
              <span>Timezone</span>
              <strong>{Intl.DateTimeFormat().resolvedOptions().timeZone}</strong>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '1rem', width: '100%' }}
            onClick={onLogout}
          >
            <LogOut size={15} />
            <span>Logout of ScanMO</span>
          </button>
        </div>

        {isAdmin && (
          <div className="card">
            <h2 className="card-title">
              <span>
                <Shield size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                Assign Teacher Accounts (Admin Only)
              </span>
            </h2>

            <p style={{ margin: '0 0 0.9rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Accounts created here are saved to the shared ScanMO server database and work on
              every device (PC &amp; mobile).
            </p>

            {msg && (
              <div
                className="alert-box"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                }}
              >
                <User size={15} />
                <span>{msg}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleAssign(e)} className="assign-acct-form">
              <div className="student-mini-grid">
                <div className="field">
                  <label htmlFor="assign-name">Teacher Name</label>
                  <input
                    id="assign-name"
                    className="input"
                    type="text"
                    placeholder="e.g. Mr. Santos"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="assign-role">Role</label>
                  <select
                    id="assign-role"
                    className="input"
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'teacher' | 'developer')}
                  >
                    <option value="teacher">Teacher</option>
                    <option value="developer">Admin</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="assign-email">Email / Username</label>
                  <input
                    id="assign-email"
                    className="input"
                    type="text"
                    placeholder="teacher2@school.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="assign-pass">Assigned Password</label>
                  <input
                    id="assign-pass"
                    className="input"
                    type="text"
                    placeholder="Password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                {role === 'teacher' && (
                  <>
                    <div className="field">
                      <label htmlFor="assign-dept">Department</label>
                      <select
                        id="assign-dept"
                        className="input"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        required
                      >
                        {DEPARTMENT_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="assign-grade">Grade Level</label>
                      <select
                        id="assign-grade"
                        className="input"
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        required
                      >
                        {GRADE_LEVEL_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} />
                <span>Assign Account</span>
              </button>
            </form>

            <div className="table-wrap" style={{ marginTop: '1rem' }}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email / Username</th>
                    <th>Department / Grade</th>
                    <th>Role</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((acct) =>
                    editId === acct.id ? (
                      // ── Inline Edit Row ──────────────────────────────────
                      <tr key={acct.id} style={{ background: 'var(--accent-soft)' }}>
                        <td style={{ fontWeight: 700 }}>{acct.fullName}</td>
                        <td className="mono-num" style={{ fontWeight: 500 }}>
                          {acct.email}
                        </td>
                        <td colSpan={2}>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <select
                              className="input"
                              style={{ minWidth: 90, padding: '2px 6px', fontSize: '0.8rem' }}
                              value={editRole}
                              onChange={(e) => setEditRole(e.target.value as 'teacher' | 'developer')}
                            >
                              <option value="teacher">Teacher</option>
                              <option value="developer">Admin</option>
                            </select>
                            {editRole === 'teacher' && (
                              <>
                                <select
                                  className="input"
                                  style={{ minWidth: 110, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editDept}
                                  onChange={(e) => setEditDept(e.target.value)}
                                >
                                  {DEPARTMENT_OPTIONS.map((d) => (
                                    <option key={d} value={d}>{d}</option>
                                  ))}
                                </select>
                                <select
                                  className="input"
                                  style={{ minWidth: 90, padding: '2px 6px', fontSize: '0.8rem' }}
                                  value={editGrade}
                                  onChange={(e) => setEditGrade(e.target.value)}
                                >
                                  {GRADE_LEVEL_OPTIONS.map((g) => (
                                    <option key={g} value={g}>{g}</option>
                                  ))}
                                </select>
                              </>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                              onClick={() => void saveEdit(acct.id)}
                            >
                              <Save size={13} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                              onClick={cancelEdit}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      // ── Normal Row ───────────────────────────────────────
                      <tr key={acct.id}>
                        <td style={{ fontWeight: 700 }}>{acct.fullName}</td>
                        <td className="mono-num" style={{ fontWeight: 500 }}>
                          {acct.email}
                        </td>
                        <td>
                          {acct.role === 'developer' ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>All</span>
                          ) : (
                            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                              {acct.department || '—'} • {acct.gradeLevel || '—'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-neutral">
                            {acct.role === 'developer' ? 'Admin' : 'Teacher'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'flex-end' }}>
                            {acct.id !== currentUser.id && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '4px 8px' }}
                                title="Edit role / dept / grade"
                                onClick={() => startEdit(acct)}
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                            {acct.id !== currentUser.id && (
                              <button
                                type="button"
                                className="btn btn-danger-ghost"
                                onClick={() => void handleDelete(acct.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
