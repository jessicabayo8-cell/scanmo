import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { getOptionsForQuestion } from '../config/testSections';
import { AnswerOption, QuestionCount, TestSection } from '../types';
import { KeyPopLogo } from './KeyPopLogo';

interface StudentOnlineSheetProps {
  teacherId: string;
  quizId: string;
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

export function StudentOnlineSheet({ teacherId, quizId }: StudentOnlineSheetProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [quiz, setQuiz] = useState<PublicQuizInfo | null>(null);
  const [teacherName, setTeacherName] = useState('');
  const [schoolName, setSchoolName] = useState('');

  const [fullName, setFullName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [section, setSection] = useState('');
  const [answers, setAnswers] = useState<Record<number, AnswerOption | null>>({});

  const [confirmBlank, setConfirmBlank] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmitReceipt | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/student-quiz?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          quiz?: PublicQuizInfo;
          teacherName?: string;
          schoolName?: string;
          error?: string;
        };
        if (!res.ok || !data.quiz) {
          throw new Error(data.error || 'Could not load this answer sheet.');
        }
        if (!cancelled) {
          setQuiz(data.quiz);
          setTeacherName(data.teacherName || 'Teacher');
          setSchoolName(data.schoolName || '');
          if (data.quiz.gradeLevel) setGradeLevel(data.quiz.gradeLevel);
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
  }, [teacherId, quizId]);

  const toggleBubble = (q: number, opt: AnswerOption) => {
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

  const performSubmit = async () => {
    if (!quiz) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(
        `/api/student-submit?t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quizId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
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
      setReceipt(data);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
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
        <div className="kp-student-card" style={{ textAlign: 'center', padding: '2.5rem 1.25rem' }}>
          <Loader2 size={32} className="spin-icon" style={{ color: '#15803d', marginBottom: 10 }} />
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>Loading Answer Sheet…</div>
        </div>
      </div>
    );
  }

  if (loadError || !quiz) {
    return (
      <div className="kp-student-shell">
        <div className="kp-student-card" style={{ textAlign: 'center', padding: '2rem 1.25rem' }}>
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
          <span className="badge badge-blue">{quiz.questionCount} Items</span>
        </div>
      </header>

      <main className="kp-student-main">
        <form onSubmit={handleSubmit}>
          {/* Quiz Info + Live Progress */}
          <div className="kp-student-card" style={{ marginBottom: '0.9rem' }}>
            <h1 style={{ margin: '0 0 0.2rem', fontSize: '1.25rem', color: '#14532d' }}>
              {quiz.name}
            </h1>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.88rem', color: '#475569' }}>
              {[quiz.subject, quiz.gradeLevel].filter(Boolean).join(' • ') ||
                'Tap a circle to shade your answer. Tap again to clear.'}
            </p>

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

          {/* Student Details */}
          <div className="kp-student-card" style={{ marginBottom: '0.9rem' }}>
            <h2 className="card-title" style={{ marginBottom: '0.75rem' }}>
              Student Information
            </h2>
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
                const opts = getOptionsForQuestion(q, quiz.includeOptionE, quiz.sections);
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
      </main>
    </div>
  );
}
