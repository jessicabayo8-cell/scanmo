import { Download, Eye, FileSpreadsheet, Search, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { Quiz, SavedScanResult, StudentRecord } from '../types';
import { AssignStudentModal } from './AssignStudentModal';
import { GradedSheetModal } from './GradedSheetModal';
import { SubjectGradeSummaryCard } from './SubjectGradeSummaryCard';

interface MobileReportsViewProps {
  results: SavedScanResult[];
  students?: StudentRecord[];
  quizzes?: Quiz[];
  isAdmin?: boolean;
  defaultSubject?: string;
  schoolName?: string;
  defaultTeacherName?: string;
  defaultGradeLevel?: string;
  onOpenQuizResults: (testTitle: string) => void;
  onUpdateResult?: (updated: SavedScanResult) => void;
  onOpenDownloadsHub?: () => void;
  onSyncQuizToEcr?: (testTitle: string) => void;
}

export function MobileReportsView({
  results,
  students = [],
  quizzes = [],
  isAdmin = false,
  defaultSubject,
  schoolName,
  defaultTeacherName,
  defaultGradeLevel,
  onOpenQuizResults,
  onUpdateResult,
  onOpenDownloadsHub,
  onSyncQuizToEcr,
}: MobileReportsViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [viewingSheet, setViewingSheet] = useState<SavedScanResult | null>(null);
  const [assigningResult, setAssigningResult] = useState<SavedScanResult | null>(null);

  const unassignedCount = results.filter(
    (r) =>
      (r.quizClass || r.section || 'Unassigned') === 'Unassigned' ||
      (r.fullName || '').startsWith('Scanned Sheet #'),
  ).length;

  const q = appliedQuery;
  const filteredResults = q
    ? results.filter(
        (r) =>
          (r.fullName || '').toLowerCase().includes(q) ||
          (r.scanmoId || '').toLowerCase().includes(q) ||
          (r.testTitle || '').toLowerCase().includes(q) ||
          (r.quizClass || r.section || '').toLowerCase().includes(q),
      )
    : results;

  const recentScans = q ? filteredResults.slice(0, 25) : filteredResults.slice(0, 8);

  // Group results by exam title
  const examGroups = new Map<
    string,
    { title: string; count: number; totalPct: number; totalScore: number; totalItems: number }
  >();
  for (const r of results) {
    const existing = examGroups.get(r.testTitle) ?? {
      title: r.testTitle,
      count: 0,
      totalPct: 0,
      totalScore: 0,
      totalItems: r.total,
    };
    existing.count += 1;
    existing.totalPct += r.percentage;
    existing.totalScore += r.score;
    examGroups.set(r.testTitle, existing);
  }
  const examSummaryList = Array.from(examGroups.values());

  // Compute most missed items across all saved scans
  const itemMissMap = new Map<number, { questionNumber: number; wrong: number; total: number }>();
  for (const r of results) {
    for (const item of r.readouts) {
      const entry = itemMissMap.get(item.question) ?? {
        questionNumber: item.question,
        wrong: 0,
        total: 0,
      };
      entry.total += 1;
      if (item.status !== 'correct') {
        entry.wrong += 1;
      }
      itemMissMap.set(item.question, entry);
    }
  }
  const mostMissed = Array.from(itemMissMap.values())
    .filter((x) => x.total > 0 && x.wrong > 0)
    .sort((a, b) => b.wrong / b.total - a.wrong / a.total)
    .slice(0, 6);

  return (
    <section className="kp-reports-page" aria-label="Reports">
      {/* Search Bar + Search Button */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAppliedQuery(searchInput.trim().toLowerCase());
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          marginBottom: '0.75rem',
        }}
      >
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: '0.7rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setAppliedQuery(e.target.value.trim().toLowerCase());
            }}
            placeholder="Search student, ID, section, or exam..."
            style={{ width: '100%', paddingLeft: '2.1rem', height: 38, fontSize: '0.88rem' }}
          />
        </div>
        <button type="submit" className="btn btn-primary btn-sm" style={{ height: 38 }}>
          <Search size={14} />
          <span>Search</span>
        </button>
        {(searchInput || appliedQuery) && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ height: 38 }}
            onClick={() => {
              setSearchInput('');
              setAppliedQuery('');
            }}
          >
            Clear
          </button>
        )}
      </form>

      {/* Unified Downloads Center Card */}
      {onOpenDownloadsHub && (
        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '0.65rem 0.85rem',
            marginBottom: '0.65rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: 'block', fontSize: '0.86rem', color: '#14532d' }}>
              All Downloads in One Place
            </strong>
            <span style={{ display: 'block', fontSize: '0.75rem', color: '#166534' }}>
              Scores DOCX, MPS/LMS, CSV, Answer Sheets &amp; Backups
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-xs"
            style={{ flexShrink: 0 }}
            onClick={onOpenDownloadsHub}
          >
            <Download size={13} />
            <span>Downloads</span>
          </button>
        </div>
      )}

      {/* Unassigned Papers Alert Banner */}
      {unassignedCount > 0 && (
        <div
          style={{
            background: '#fef3c7',
            border: '1px solid #fcd34d',
            borderRadius: 12,
            padding: '0.65rem 0.85rem',
            marginBottom: '0.65rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#92400e' }}>
            {unassignedCount} Unassigned Answer Sheet{unassignedCount === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => {
              setSearchInput('Unassigned');
              setAppliedQuery('unassigned');
            }}
          >
            <UserCheck size={13} />
            <span>Show Unassigned</span>
          </button>
        </div>
      )}

      {/* Card 1: Recent scans */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">
          {q ? `Matching scans (${filteredResults.length})` : 'Recent scans'}
        </h2>
        {recentScans.length === 0 ? (
          <p className="kp-report-empty">
            {q
              ? `No scans matching "${searchInput}".`
              : 'No scans yet. Scores you save after scanning show up here.'}
          </p>
        ) : (
          <div className="kp-report-list">
            {recentScans.map((r) => (
              <div key={r.id} className="kp-report-row" style={{ gap: '0.5rem' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong>{r.fullName || `ID ${r.scanmoId || 'Unknown'}`}</strong>
                  <span>
                    {r.testTitle}
                    {r.quizClass || r.section ? ` · ${r.quizClass || r.section}` : ''}
                    {' • '}
                    {new Date(r.timestamp).toLocaleDateString()}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <div className="kp-report-score-pill">
                    {r.score}/{r.total} ({Math.round(r.percentage)}%)
                  </div>
                  {onUpdateResult && (
                    <button
                      type="button"
                      className={`btn btn-xs ${
                        (r.quizClass || r.section || 'Unassigned') === 'Unassigned' ||
                        (r.fullName || '').startsWith('Scanned Sheet #')
                          ? 'btn-primary'
                          : 'btn-outline'
                      }`}
                      onClick={() => setAssigningResult(r)}
                      title="Assign student to this answer sheet"
                      style={{ padding: '0.3rem 0.45rem' }}
                    >
                      <UserCheck size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-soft btn-xs"
                    onClick={() => setViewingSheet(r)}
                    title="View captured answer sheet"
                    style={{ padding: '0.3rem 0.45rem' }}
                  >
                    <Eye size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Card 2: Exam results */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">Exam results ({examSummaryList.length})</h2>
        {examSummaryList.length === 0 ? (
          <p className="kp-report-empty">
            No scores yet. Scan an exam to see its results here.
          </p>
        ) : (
          <div className="kp-report-list">
            {examSummaryList.map((g) => (
              <div
                key={g.title}
                className="kp-report-row"
                style={{ gap: '0.5rem', alignItems: 'center' }}
              >
                <button
                  type="button"
                  onClick={() => onOpenQuizResults(g.title)}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    textAlign: 'left',
                    cursor: 'pointer',
                    color: 'inherit',
                  }}
                >
                  <strong style={{ display: 'block' }}>{g.title}</strong>
                  <span>{g.count} paper{g.count === 1 ? '' : 's'} scanned · Avg {Math.round(g.totalPct / g.count)}%</span>
                </button>
                {onSyncQuizToEcr && (
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => onSyncQuizToEcr(g.title)}
                    title="Sync scores to Google Sheets eCR"
                    style={{ flexShrink: 0 }}
                  >
                    <FileSpreadsheet size={13} />
                    <span>Sync eCR</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Card 3: Most missed items */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">Most missed items</h2>
        {mostMissed.length === 0 ? (
          <p className="kp-report-empty">
            Shows the items fewest students got right, once scores are saved.
          </p>
        ) : (
          <div className="kp-missed-grid">
            {mostMissed.map((m) => {
              const missPct = Math.round((m.wrong / m.total) * 100);
              return (
                <div key={m.questionNumber} className="kp-missed-chip">
                  <span className="kp-missed-q">Item #{m.questionNumber}</span>
                  <span className="kp-missed-pct">{missPct}% missed</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* Card 4: Subject Area Grade 7-10 Summary (Mean, Median, Mode, Std Dev, MPS) */}
      <SubjectGradeSummaryCard
        compact
        isAdmin={isAdmin}
        defaultSubject={defaultSubject}
        schoolName={schoolName}
        defaultTeacherName={defaultTeacherName}
        defaultGradeLevel={defaultGradeLevel}
        localQuizzes={quizzes}
        localResults={results}
        localStudents={students}
      />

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
    </section>
  );
}
