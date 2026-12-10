import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Lock, RefreshCw, Send, ShieldAlert } from 'lucide-react';
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { getQuestionOptions } from '../config/testSections';
import { AnswerOption, QuestionCount, TestSection } from '../types';
import { KeyPopLogo } from './KeyPopLogo';

interface StudentOnlineSheetProps {
  teacherId: string;
  quizId: string;
  prefilledStudentKey?: string;
}

interface PublicQuizInfo {
  id: string;
  name: string;
  subject: string;
  gradeLevel: string;
  questionCount: QuestionCount;
  includeOptionE: boolean;
  sections?: TestSection[];
}

interface SubmitReceipt {
  score: number;
  total: number;
  percentage: number;
  fullName: string;
  submittedAt: string;
}

function getOrCreateSessionId(teacherId: string, quizId: string): string {
  const key = `keypop.studentSession.${teacherId}.${quizId}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created = `stu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `stu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

export function StudentOnlineSheet({ teacherId, quizId, prefilledStudentKey }: StudentOnlineSheetProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<PublicQuizInfo | null>(null);
  const [teacherName, setTeacherName] = useState('');
  const [schoolName, setSchoolName] = useState('');

  const [sessionId] = useState(() => getOrCreateSessionId(teacherId, quizId));
  const [examStarted, setExamStarted] = useState(false);

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [section, setSection] = useState('');
  const [answers, setAnswers] = useState<Record<number, AnswerOption | null>>({});

  // Anti-tab-switch / exit-screen proctoring state
  const [warningsCount, setWarningsCount] = useState(0);
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [unlockToast, setUnlockToast] = useState<string | null>(null);
  const lastViolationAtRef = useRef(0);

  const [confirmBlank, setConfirmBlank] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmitReceipt | null>(() => {
    try {
      const saved = localStorage.getItem(`keypop.studentSubmitted.${teacherId}.${quizId}`);
      return saved ? (JSON.parse(saved) as SubmitReceipt) : null;
    } catch {
      return null;
    }
  });

  // Load quiz metadata + check if this student session is currently locked
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);

    Promise.all([
      fetch(
        `/api/student-quiz?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}${
          prefilledStudentKey ? `&stu=${encodeURIComponent(prefilledStudentKey)}` : ''
        }`,
      ).then(
        async (res) => {
          const data = (await res.json()) as {
            quiz?: PublicQuizInfo;
            teacherName?: string;
            schoolName?: string;
            prefilledStudent?: {
              id: string;
              scanmoId: string;
              fullName: string;
              gradeLevel: string;
              section: string;
            };
            error?: string;
          };
          if (!res.ok || !data.quiz) {
            throw new Error(data.error || 'Could not load this answer sheet.');
          }
          return data;
        },
      ),
      fetch(
        `/api/student-lock-status?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}&sid=${encodeURIComponent(sessionId)}`,
      )
        .then((r) => r.json() as Promise<{ status?: string }>)
        .catch(() => ({ status: 'none' })),
    ])
      .then(([data, lockRes]) => {
        if (cancelled) return;
        if (data.quiz) {
          setQuiz(data.quiz);
          setTeacherName(data.teacherName || 'Teacher');
          setSchoolName(data.schoolName || '');
          if (data.quiz.gradeLevel) setGradeLevel(data.quiz.gradeLevel);
        }
        if (data.prefilledStudent) {
          if (data.prefilledStudent.fullName) setFullName(data.prefilledStudent.fullName);
          if (data.prefilledStudent.scanmoId) setStudentId(data.prefilledStudent.scanmoId);
          if (data.prefilledStudent.gradeLevel) setGradeLevel(data.prefilledStudent.gradeLevel);
          if (data.prefilledStudent.section) setSection(data.prefilledStudent.section);
        }
        if (lockRes.status === 'locked') {
          setIsLocked(true);
          setExamStarted(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to connect to KeyPop.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [teacherId, quizId, prefilledStudentKey, sessionId]);

  const notifyServerLocked = useCallback(async () => {
    try {
      await fetch(
        `/api/student-lock?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            studentId: studentId.trim(),
            fullName: fullName.trim() || 'Student',
            gradeLevel: gradeLevel.trim(),
            section: section.trim(),
            warningsCount: 3,
            reason: 'Switched tab or exited exam screen 3 times',
          }),
        },
      );
    } catch {
      // keep local lock enforced
    }
  }, [fullName, gradeLevel, quizId, section, sessionId, studentId, teacherId]);

  // Anti-tab-switch & window-blur listener while exam is active
  useEffect(() => {
    if (!examStarted || isLocked || receipt !== null) return;

    const handleViolation = () => {
      const now = Date.now();
      // Debounce simultaneous visibilitychange + blur events from the same switch
      if (now - lastViolationAtRef.current < 900) return;
      lastViolationAtRef.current = now;

      setWarningsCount((prev) => {
        const next = prev + 1;
        if (next >= 3) {
          setWarningModalOpen(false);
          setIsLocked(true);
          void notifyServerLocked();
        } else {
          setWarningModalOpen(true);
        }
        return next;
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) handleViolation();
    };
    const onWindowBlur = () => {
      handleViolation();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [examStarted, isLocked, notifyServerLocked, receipt]);

  const checkUnlockStatus = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/student-lock-status?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}&sid=${encodeURIComponent(sessionId)}`,
      );
      const data = (await res.json()) as { status?: string };
      if (data.status === 'unlocked') {
        setIsLocked(false);
        setWarningsCount(0);
        setWarningModalOpen(false);
        setUnlockToast('Your teacher unlocked your exam. You may continue!');
        window.setTimeout(() => setUnlockToast(null), 4000);
      }
    } catch {
      // ignore network error
    }
  }, [quizId, sessionId, teacherId]);

  // Poll every 4 seconds while locked so teacher unlock takes effect automatically
  useEffect(() => {
    if (!isLocked) return;
    const id = window.setInterval(() => {
      void checkUnlockStatus();
    }, 4000);
    return () => window.clearInterval(id);
  }, [checkUnlockStatus, isLocked]);

  const toggleBubble = (q: number, opt: AnswerOption) => {
    if (isLocked) return;
    setConfirmBlank(false);
    setAnswers((prev) => ({
      ...prev,
      [q]: prev[q] === opt ? null : opt,
    }));
  };

  const totalItems = quiz?.questionCount ?? 0;
  const answeredCount = Array.from({ length: totalItems }, (_, i) => i + 1).filter(
    (q) => Boolean(answers[q]),
  ).length;
  const blankCount = Math.max(0, totalItems - answeredCount);

  const handleStartExam = (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    if (!fullName.trim() && !studentId.trim()) {
      setSubmitError('Please enter your Full Name (or KeyPop ID) to start the exam.');
      return;
    }
    setExamStarted(true);
  };

  const performSubmit = async () => {
    if (!quiz || isLocked) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(
        `/api/student-submit?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            fullName: fullName.trim(),
            studentId: studentId.trim(),
            gradeLevel: gradeLevel.trim(),
            section: section.trim(),
            answers,
          }),
        },
      );
      const data = (await res.json()) as SubmitReceipt & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Failed to turn in answer sheet.');
      }
      try {
        localStorage.setItem(
          `keypop.studentSubmitted.${teacherId}.${quizId}`,
          JSON.stringify(data),
        );
      } catch {
        // ignore
      }
      setReceipt(data);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setSubmitError(null);
    if (!fullName.trim() && !studentId.trim()) {
      setSubmitError('Please enter your Full Name (or KeyPop ID) before turning in.');
      return;
    }
    if (blankCount > 0 && !confirmBlank) {
      setConfirmBlank(true);
      return;
    }
    void performSubmit();
  };

  if (loading) {
    return (
      <div className="kp-student-shell">
        <div className="kp-student-card" style={{ textAlign: 'center', padding: '2.5rem 1.25rem', margin: '2rem auto', maxWidth: 460 }}>
          <Loader2 size={32} className="spin-icon" style={{ color: '#15803d', marginBottom: 10 }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>Loading Answer Sheet…</div>
        </div>
      </div>
    );
  }

  if (loadError || !quiz) {
    return (
      <div className="kp-student-shell">
        <div className="kp-student-card" style={{ textAlign: 'center', padding: '2rem 1.25rem', margin: '2rem auto', maxWidth: 460 }}>
          <AlertCircle size={36} style={{ color: '#dc2626', marginBottom: 10 }} />
          <h2 style={{ margin: '0 0 0.4rem', fontSize: '1.15rem' }}>Answer Sheet Unavailable</h2>
          <p style={{ margin: 0, color: '#475569', fontSize: '0.92rem' }}>
            {loadError || 'This link may be expired or invalid.'}
          </p>
        </div>
      </div>
    );
  }

  if (receipt) {
    return (
      <div className="kp-student-shell">
        <div className="kp-student-card kp-student-receipt">
          <div className="kp-receipt-icon">
            <CheckCircle2 size={46} />
          </div>
          <h1 style={{ margin: '0.5rem 0 0.25rem', fontSize: '1.45rem', color: '#14532d' }}>
            Answer Sheet Turned In!
          </h1>
          <p style={{ margin: '0 0 1.2rem', color: '#475569', fontSize: '0.95rem' }}>
            Your answers for <strong>{quiz.name}</strong> have been submitted to{' '}
            <strong>{teacherName}</strong>.
          </p>

          <div className="kp-receipt-score-box">
            <div className="kp-receipt-score-num">
              {receipt.score} / {receipt.total}
            </div>
            <div className="kp-receipt-score-pct">{receipt.percentage}%</div>
          </div>

          <div className="kp-receipt-meta">
            <div>
              <span>Student</span>
              <strong>{receipt.fullName}</strong>
            </div>
            <div>
              <span>Submitted</span>
              <strong>{new Date(receipt.submittedAt).toLocaleString()}</strong>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (isLocked) {
    return (
      <div className="kp-student-shell">
        <div className="kp-student-card kp-student-locked-card">
          <div className="kp-locked-icon">
            <Lock size={44} />
          </div>
          <h1 style={{ margin: '0.6rem 0 0.35rem', fontSize: '1.4rem', color: '#b91c1c' }}>
            Exam Locked (3/3 Warnings)
          </h1>
          <p style={{ margin: '0 0 1rem', color: '#475569', fontSize: '0.95rem', lineHeight: 1.5 }}>
            You switched tabs or left the exam screen 3 times during <strong>{quiz.name}</strong>.
            Your teacher (<strong>{teacherName}</strong>) has been notified.
          </p>
          <div className="kp-locked-wait-box">
            <ShieldAlert size={18} />
            <span>
              Please wait for your teacher to unlock your session. This screen will reopen
              automatically once unlocked.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginTop: '1rem' }}
            onClick={() => void checkUnlockStatus()}
          >
            <RefreshCw size={15} />
            <span>Check Unlock Status</span>
          </button>
        </div>
      </div>
    );
  }

  const pctDone = totalItems > 0 ? Math.round((answeredCount / totalItems) * 100) : 0;

  return (
    <div className="kp-student-shell">
      <header className="kp-student-topbar">
        <div className="kp-student-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div className="kp-mobile-logo" aria-hidden="true">
              <KeyPopLogo size={22} variant="solid" />
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: '1.05rem', color: '#0f172a' }}>
                KeyPop Online Sheet
              </strong>
              <span style={{ fontSize: '0.78rem', color: '#475569' }}>
                {schoolName ? `${schoolName} • ` : ''}
                {teacherName}
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {examStarted && warningsCount > 0 && (
              <span className="badge badge-amber">
                Warnings: {warningsCount}/3
              </span>
            )}
            <span className="badge badge-blue">{quiz.questionCount} Items</span>
          </div>
        </div>
      </header>

      <main className="kp-student-main">
        {unlockToast && (
          <div
            className="alert-box"
            style={{
              background: '#dcfce7',
              color: '#15803d',
              border: '1px solid #86efac',
              marginBottom: '0.85rem',
            }}
          >
            <CheckCircle2 size={16} />
            <span>{unlockToast}</span>
          </div>
        )}

        {!examStarted ? (
          <form onSubmit={handleStartExam}>
            <div className="kp-student-card" style={{ marginBottom: '0.9rem' }}>
              <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.3rem', color: '#14532d' }}>
                {quiz.name}
              </h1>
              <p style={{ margin: '0 0 0.9rem', fontSize: '0.9rem', color: '#475569' }}>
                {[quiz.subject, quiz.gradeLevel, `${quiz.questionCount} Items`]
                  .filter(Boolean)
                  .join(' • ')}
              </p>

              <div
                className="alert-box"
                style={{
                  background: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fcd34d',
                  marginBottom: '1rem',
                }}
              >
                <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  <strong>Exam Rules:</strong> Do not switch tabs, minimize, or leave this screen.
                  You will receive <strong>3 warnings</strong>; on the 3rd warning your exam locks
                  and your teacher is notified.
                </span>
              </div>

              <div className="kp-student-info-grid">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="stu-online-name">Full Name *</label>
                  <input
                    id="stu-online-name"
                    className="input"
                    type="text"
                    placeholder="e.g., Juan Dela Cruz"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="stu-online-id">KeyPop ID (Optional)</label>
                  <input
                    id="stu-online-id"
                    className="input mono-num"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="e.g., 90098"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="stu-online-grade">Grade Level</label>
                  <input
                    id="stu-online-grade"
                    className="input"
                    type="text"
                    placeholder="e.g., Grade 9"
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label htmlFor="stu-online-section">Section</label>
                  <input
                    id="stu-online-section"
                    className="input"
                    type="text"
                    placeholder="e.g., Acacia"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                  />
                </div>
              </div>

              {submitError && (
                <div className="alert-box alert-error" style={{ marginTop: '0.85rem' }}>
                  <AlertCircle size={16} />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary kp-student-submit-btn"
                style={{ marginTop: '1rem' }}
              >
                <span>Start Answer Sheet</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmit}>
            {/* Quiz Info + Live Progress */}
            <div className="kp-student-card" style={{ marginBottom: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <h1 style={{ margin: '0 0 0.2rem', fontSize: '1.22rem', color: '#14532d' }}>
                    {quiz.name}
                  </h1>
                  <p style={{ margin: '0 0 0.75rem', fontSize: '0.85rem', color: '#475569' }}>
                    Student: <strong>{fullName || `ID ${studentId}`}</strong>
                    {section ? ` • ${gradeLevel} ${section}` : ''}
                  </p>
                </div>
              </div>

              <div className="kp-student-progress-row">
                <span>
                  Answered: <strong>{answeredCount}</strong> / {totalItems}
                </span>
                <span>{pctDone}%</span>
              </div>
              <div className="kp-student-progress-track">
                <div className="kp-student-progress-fill" style={{ width: `${pctDone}%` }} />
              </div>
            </div>

            {/* Interactive Bubble Sheet */}
            <div className="kp-student-card" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
                <h2 className="card-title" style={{ margin: 0 }}>
                  Shade Your Answers
                </h2>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Tap bubble to shade
                </span>
              </div>

              <div className="kp-bubble-grid">
                {Array.from({ length: totalItems }, (_, idx) => {
                  const q = idx + 1;
                  const opts = getQuestionOptions(q, quiz.includeOptionE, quiz.sections);
                  const selected = answers[q] ?? null;

                  return (
                    <div key={q} className={`kp-bubble-row ${selected ? 'is-answered' : ''}`}>
                      <span className="kp-bubble-qnum">{q}.</span>
                      <div className="kp-bubble-choices" role="radiogroup" aria-label={`Question ${q}`}>
                        {opts.map((opt) => {
                          const active = selected === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              className={`kp-bubble-circle ${active ? 'shaded' : ''}`}
                              onClick={() => toggleBubble(q, opt)}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {submitError && (
              <div className="alert-box alert-error" style={{ marginBottom: '0.85rem' }}>
                <AlertCircle size={16} />
                <span>{submitError}</span>
              </div>
            )}

            {confirmBlank && blankCount > 0 && (
              <div
                className="alert-box"
                style={{
                  background: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fcd34d',
                  marginBottom: '0.85rem',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                }}
              >
                <span>
                  You still have <strong>{blankCount}</strong> blank item{blankCount === 1 ? '' : 's'}.
                  Tap <strong>Confirm Turn In</strong> to submit anyway.
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setConfirmBlank(false)}
                >
                  Review Blanks
                </button>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary kp-student-submit-btn"
              disabled={submitting}
            >
              <Send size={17} />
              <span>
                {submitting
                  ? 'Turning In…'
                  : confirmBlank
                    ? 'Confirm Turn In'
                    : 'Turn In Answer Sheet'}
              </span>
            </button>
          </form>
        )}
      </main>

      {/* Warning Modal (1 or 2 of 3) */}
      {warningModalOpen && !isLocked && (
        <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-label="Exam Warning">
          <div className="card" style={{ maxWidth: 400, width: '92%', padding: '1.35rem', textAlign: 'center' }}>
            <AlertTriangle size={40} style={{ color: '#d97706', marginBottom: 8 }} />
            <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.15rem', color: '#92400e' }}>
              Warning {warningsCount} of 3
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.92rem', color: '#475569', lineHeight: 1.5 }}>
              {warningsCount === 2
                ? 'Final warning! Switching tabs or leaving the exam screen one more time will lock your exam and notify your teacher.'
                : 'You left the exam screen. Please stay on this page until you turn in your answer sheet.'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => setWarningModalOpen(false)}
            >
              I Understand — Return to Exam
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
