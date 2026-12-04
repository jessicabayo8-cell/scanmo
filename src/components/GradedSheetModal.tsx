import { CheckCircle2, Edit3, FileImage, HelpCircle, Save, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AnswerOption, MarkStatus, SavedScanResult } from '../types';

interface GradedSheetModalProps {
  result: SavedScanResult;
  onClose: () => void;
  onSaveResult?: (updated: SavedScanResult) => void;
}

const CHOICE_OPTIONS: AnswerOption[] = ['A', 'B', 'C', 'D', 'E'];

export function GradedSheetModal({ result, onClose, onSaveResult }: GradedSheetModalProps) {
  const [editing, setEditing] = useState(false);
  const [draftReadouts, setDraftReadouts] = useState(result.readouts);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraftReadouts(result.readouts);
    setEditing(false);
    setSavedNotice(false);
  }, [result]);

  const activeReadouts = editing ? draftReadouts : result.readouts;
  const correctCount = activeReadouts.filter((r) => r.status === 'correct').length;
  const wrongCount = activeReadouts.filter((r) => r.status === 'incorrect').length;
  const blankCount = activeReadouts.filter((r) => r.status === 'blank').length;
  const ambiguousCount = activeReadouts.filter((r) => r.status === 'ambiguous').length;
  const liveScore = correctCount;
  const liveTotal = result.total || activeReadouts.length;
  const livePct = liveTotal > 0 ? Number(((liveScore / liveTotal) * 100).toFixed(1)) : 0;

  const updateQuestionAnswer = (questionNum: number, nextChoice: AnswerOption | null) => {
    setDraftReadouts((prev) =>
      prev.map((item) => {
        if (item.question !== questionNum) return item;
        let nextStatus: MarkStatus = 'blank';
        if (nextChoice !== null) {
          nextStatus = item.correct && nextChoice === item.correct ? 'correct' : 'incorrect';
        }
        return {
          ...item,
          selected: nextChoice,
          status: nextStatus,
        };
      }),
    );
  };

  const handleSave = () => {
    if (!onSaveResult) return;
    const updated: SavedScanResult = {
      ...result,
      readouts: draftReadouts,
      score: liveScore,
      total: liveTotal,
      percentage: livePct,
    };
    onSaveResult(updated);
    setEditing(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Graded Answer Sheet for ${result.fullName}`}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          maxWidth: 880,
          width: '95%',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.25rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileImage size={20} style={{ color: '#15803d' }} />
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
              Graded Answer Sheet — {result.fullName}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Student & Score Summary */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: '0.55rem',
            background: '#f8fafc',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '0.85rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              STUDENT
            </div>
            <strong style={{ fontSize: '0.92rem' }}>{result.fullName}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              KEYPOP ID / LRN
            </div>
            <strong className="mono-num" style={{ fontSize: '0.9rem' }}>
              {result.scanmoId} {result.lrn && result.lrn !== '—' ? `• ${result.lrn}` : ''}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              GRADE &amp; SECTION
            </div>
            <strong style={{ fontSize: '0.9rem' }}>
              {result.quizClass || result.section || 'Unassigned'}
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              QUIZ / EXAM
            </div>
            <strong style={{ fontSize: '0.9rem' }}>{result.testTitle}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 800 }}>SCORE</div>
            <strong style={{ fontSize: '1.1rem', color: '#15803d' }}>
              {liveScore} / {liveTotal} ({livePct.toFixed(1)}%)
            </strong>
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700 }}>
              BREAKDOWN
            </div>
            <span style={{ fontSize: '0.8rem', fontWeight: 700 }}>
              {correctCount}✓ • {wrongCount}✗
              {blankCount > 0 ? ` • ${blankCount} blank` : ''}
              {ambiguousCount > 0 ? ` • ${ambiguousCount} multi` : ''}
            </span>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '1rem',
            alignItems: 'start',
          }}
        >
          {/* Left: Captured Sheet Image */}
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 12,
              padding: '0.75rem',
              background: '#ffffff',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: '0.82rem',
                fontWeight: 800,
                color: 'var(--text-primary)',
                marginBottom: '0.5rem',
                textAlign: 'left',
              }}
            >
              Captured Answer Sheet
            </div>
            {result.capturedImageUrl ? (
              <img
                src={result.capturedImageUrl}
                alt={`Captured sheet for ${result.fullName}`}
                style={{
                  width: '100%',
                  maxHeight: 520,
                  objectFit: 'contain',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                }}
              />
            ) : (
              <div
                style={{
                  padding: '2rem 1rem',
                  background: '#f8fafc',
                  borderRadius: 8,
                  fontSize: '0.84rem',
                  color: 'var(--text-muted)',
                }}
              >
                {result.lrn === 'Online'
                  ? 'Submitted via Student Online Answer Sheet (no paper scan image).'
                  : 'Captured image not available for this earlier scan. New scans automatically save the captured sheet image.'}
              </div>
            )}
          </div>

          {/* Right: Item-by-Item Readout */}
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 12,
              overflow: 'hidden',
              background: '#fff',
            }}
          >
            <div
              style={{
                padding: '0.65rem 0.85rem',
                borderBottom: '1px solid var(--border)',
                fontSize: '0.82rem',
                fontWeight: 800,
                background: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexWrap: 'wrap',
              }}
            >
              <span>Item-by-Item Responses ({activeReadouts.length} Items)</span>
              {onSaveResult && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  {savedNotice && (
                    <span className="badge badge-green" style={{ fontSize: '0.72rem' }}>
                      Saved &amp; Synced!
                    </span>
                  )}
                  {editing ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => {
                          setDraftReadouts(result.readouts);
                          setEditing(false);
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={handleSave}
                      >
                        <Save size={12} />
                        <span>Save Changes</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() => setEditing(true)}
                      title="Edit student answers manually"
                    >
                      <Edit3 size={12} />
                      <span>Edit Answers</span>
                    </button>
                  )}
                </div>
              )}
            </div>
            <div style={{ maxHeight: 480, overflowY: 'auto' }}>
              <table className="web-data-table" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Student</th>
                    <th>Key</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {activeReadouts.map((ro) => (
                    <tr key={ro.question}>
                      <td className="mono-num">
                        <strong>{ro.question}</strong>
                      </td>
                      <td className="mono-num">
                        {editing ? (
                          <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                            {CHOICE_OPTIONS.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => updateQuestionAnswer(ro.question, opt)}
                                style={{
                                  minWidth: 24,
                                  height: 24,
                                  borderRadius: 6,
                                  border: '1px solid',
                                  borderColor:
                                    ro.selected === opt ? '#15803d' : '#cbd5e1',
                                  background:
                                    ro.selected === opt ? '#15803d' : '#ffffff',
                                  color: ro.selected === opt ? '#ffffff' : '#334155',
                                  fontWeight: 700,
                                  fontSize: '0.74rem',
                                  cursor: 'pointer',
                                  padding: '0 4px',
                                }}
                              >
                                {opt}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => updateQuestionAnswer(ro.question, null)}
                              title="Clear / Blank"
                              style={{
                                minWidth: 24,
                                height: 24,
                                borderRadius: 6,
                                border: '1px solid',
                                borderColor: ro.selected === null ? '#d97706' : '#cbd5e1',
                                background: ro.selected === null ? '#fef3c7' : '#ffffff',
                                color: '#92400e',
                                fontWeight: 700,
                                fontSize: '0.74rem',
                                cursor: 'pointer',
                                padding: '0 4px',
                              }}
                            >
                              —
                            </button>
                          </div>
                        ) : ro.status === 'ambiguous' ? (
                          'MULTI'
                        ) : ro.status === 'blank' ? (
                          '—'
                        ) : (
                          ro.selected ?? '—'
                        )}
                      </td>
                      <td className="mono-num">{ro.correct ?? '—'}</td>
                      <td>
                        {ro.status === 'correct' ? (
                          <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <CheckCircle2 size={12} /> Correct
                          </span>
                        ) : ro.status === 'incorrect' ? (
                          <span className="badge badge-red" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <XCircle size={12} /> Wrong
                          </span>
                        ) : (
                          <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <HelpCircle size={12} /> {ro.status === 'ambiguous' ? 'Multi' : 'Blank'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
