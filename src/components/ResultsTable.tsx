import { Eye, FileSpreadsheet, Trash2, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AnswerKey, QuestionCount, SavedScanResult, StudentRecord } from '../types';
import { AssignStudentModal } from './AssignStudentModal';
import { GradedSheetModal } from './GradedSheetModal';
import { QuizStatisticsCard } from './QuizStatisticsCard';

interface ResultsTableProps {
  results: SavedScanResult[];
  students?: StudentRecord[];
  questionCount: QuestionCount;
  quizName: string;
  answerKey: AnswerKey;
  onDeleteResult: (id: string) => void;
  onClearAll: () => void;
  onGoToScanner?: () => void;
  onUpdateResult?: (updated: SavedScanResult) => void;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ResultsTable({
  results,
  students = [],
  questionCount,
  quizName,
  answerKey,
  onDeleteResult,
  onClearAll,
  onGoToScanner,
  onUpdateResult,
}: ResultsTableProps) {
  const [classFilter, setClassFilter] = useState('ALL');
  const [viewingSheet, setViewingSheet] = useState<SavedScanResult | null>(null);
  const [assigningResult, setAssigningResult] = useState<SavedScanResult | null>(null);

  const classes = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      const cls = r.quizClass || r.section;
      if (cls) set.add(cls);
    }
    return Array.from(set).sort();
  }, [results]);

  const filteredResults = useMemo(() => {
    const base =
      classFilter === 'ALL'
        ? results
        : results.filter((r) => (r.quizClass || r.section) === classFilter);
    return [...base].sort((a, b) =>
      (a.fullName || `${a.firstName} ${a.lastName}` || '').localeCompare(
        b.fullName || `${b.firstName} ${b.lastName}` || '',
        undefined,
        { sensitivity: 'base' },
      ),
    );
  }, [results, classFilter]);

  return (
    <div style={{ marginTop: '1.5rem' }}>
      <div className="section-header" style={{ marginBottom: '0.9rem' }}>
        <div>
          <h2 className="section-title" style={{ fontSize: '1.15rem' }}>
            Quiz Statistics &amp; Graded Papers
          </h2>
          <p className="section-desc">
            Export in ZipGrade CSV formats (<code>quiz-{quizName || 'KeyPop-Quiz'}-full.csv</code>)
            or filter by Class / Section.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {classes.length > 0 && (
            <select
              className="input"
              aria-label="Filter results by class"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              style={{ width: 'auto', minHeight: 38 }}
            >
              <option value="ALL">All Classes ({results.length})</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          )}
          {results.length > 0 && (
            <button type="button" className="btn btn-secondary" onClick={onClearAll}>
              <Trash2 size={15} />
              <span>Clear Papers</span>
            </button>
          )}
        </div>
      </div>

      <div className="quiz-stats-layout">
        <QuizStatisticsCard
          results={filteredResults}
          questionCount={questionCount}
          quizName={quizName}
          answerKey={answerKey}
        />

        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {filteredResults.length === 0 ? (
            <div className="empty-state">
              <FileSpreadsheet size={36} style={{ color: '#94a3b8', marginBottom: 8 }} />
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                No graded papers yet
              </div>
              <p style={{ margin: '0 0 1rem', fontSize: '0.88rem' }}>
                Tap <strong>Camera Scan</strong> above or upload a sample sheet to see live
                statistics and ZipGrade CSV exports.
              </p>
              {onGoToScanner && (
                <button type="button" className="btn btn-primary" onClick={onGoToScanner}>
                  Scan a Paper
                </button>
              )}
            </div>
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th>StudentID</th>
                    <th>QuizClass</th>
                    <th>FirstName</th>
                    <th>LastName</th>
                    <th>Earned</th>
                    <th>Possible</th>
                    <th>Percent</th>
                    <th>Timestamp</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResults.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <span className="badge badge-blue mono-num">{r.scanmoId}</span>
                      </td>
                      <td>
                        <span className="badge badge-neutral">{r.quizClass || r.section}</span>
                      </td>
                      <td style={{ fontWeight: 700 }}>{r.firstName || r.fullName}</td>
                      <td style={{ fontWeight: 700 }}>{r.lastName || '—'}</td>
                      <td className="mono-num">{r.score}</td>
                      <td className="mono-num">{r.total}</td>
                      <td className="mono-num">{r.percentage.toFixed(1)}%</td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                        {formatTimestamp(r.timestamp)}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            r.status === 'Scanned' ? 'badge-green' : 'badge-amber'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {onUpdateResult && (
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              (r.quizClass || r.section || 'Unassigned') === 'Unassigned' ||
                              (r.fullName || '').startsWith('Scanned Sheet #')
                                ? 'btn-primary'
                                : 'btn-outline'
                            }`}
                            style={{ marginRight: 4 }}
                            title="Assign student to this answer sheet"
                            onClick={() => setAssigningResult(r)}
                          >
                            <UserCheck size={14} />
                            <span>Assign</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          style={{ marginRight: 4 }}
                          title="View captured answer sheet & details"
                          onClick={() => setViewingSheet(r)}
                        >
                          <Eye size={14} />
                          <span>View Sheet</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-ghost"
                          aria-label={`Delete ${r.fullName}`}
                          onClick={() => onDeleteResult(r.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {viewingSheet && (
        <GradedSheetModal
          result={viewingSheet}
          onClose={() => setViewingSheet(null)}
          onSaveResult={
            onUpdateResult
              ? (updated) => {
                  onUpdateResult(updated);
                  setViewingSheet(updated);
                }
              : undefined
          }
        />
      )}
      {assigningResult && onUpdateResult && (
        <AssignStudentModal
          result={assigningResult}
          students={students}
          onAssign={(updated) => onUpdateResult(updated)}
          onClose={() => setAssigningResult(null)}
        />
      )}
    </div>
  );
}
