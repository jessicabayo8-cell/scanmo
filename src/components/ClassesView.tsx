import { Download, Eye, FileText, FolderOpen, GraduationCap, Search, Trash2, Upload, UserPlus, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AnswerKey, QuestionCount, SavedScanResult, StudentRecord } from '../types';
import { computeQuizStatistics, exportZipGradeCsv } from '../utils/zipgradeExport';
import { DocxReportModal } from './DocxReportModal';
import { GradedSheetModal } from './GradedSheetModal';

interface ClassesViewProps {
  students: StudentRecord[];
  results: SavedScanResult[];
  questionCount: QuestionCount;
  quizName: string;
  answerKey: AnswerKey;
  onGoToStudents: () => void;
  onOpenCameraScan: () => void;
  onDeleteClass: (quizClass: string) => void;
}

export function ClassesView({
  students,
  results,
  questionCount,
  quizName,
  answerKey,
  onGoToStudents,
  onOpenCameraScan,
  onDeleteClass,
}: ClassesViewProps) {
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [classSearch, setClassSearch] = useState('');
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<{
    quizClass: string;
    studentCount: number;
    resultCount: number;
  } | null>(null);
  const [docxOpen, setDocxOpen] = useState(false);
  const [viewingSheet, setViewingSheet] = useState<SavedScanResult | null>(null);

  const classGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        quizClass: string;
        gradeLevel: string;
        section: string;
        students: StudentRecord[];
        results: SavedScanResult[];
      }
    >();

    const ensure = (quizClass: string, gradeLevel: string, section: string) => {
      const key = quizClass || 'Unassigned';
      if (!map.has(key)) {
        map.set(key, {
          quizClass: key,
          gradeLevel: gradeLevel || 'Unassigned',
          section: section || key,
          students: [],
          results: [],
        });
      }
      return map.get(key)!;
    };

    for (const s of students) {
      ensure(s.quizClass || s.section, s.gradeLevel, s.section).students.push(s);
    }
    for (const r of results) {
      ensure(r.quizClass || r.section, r.gradeLevel, r.section).results.push(r);
    }

    return Array.from(map.values()).sort((a, b) => a.quizClass.localeCompare(b.quizClass));
  }, [results, students]);

  const gradeLevels = useMemo(() => {
    const set = new Set<string>();
    for (const g of classGroups) {
      if (g.gradeLevel) set.add(g.gradeLevel);
    }
    return Array.from(set).sort();
  }, [classGroups]);

  const visibleGroups = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    return classGroups.filter((g) => {
      if (selectedGrade !== 'ALL' && g.gradeLevel !== selectedGrade) return false;
      if (q && !g.quizClass.toLowerCase().includes(q) && !g.gradeLevel.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [classGroups, classSearch, selectedGrade]);

  const activeGroup =
    visibleGroups.find((g) => g.quizClass === selectedClass) ?? visibleGroups[0] ?? null;

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Classes (Grade Level &amp; Section)</h1>
          <p className="section-desc">
            Every scanned paper is automatically routed to its student&apos;s Grade Level and
            Section using their StudentID.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary" onClick={onGoToStudents}>
            <UserPlus size={16} />
            <span>Add Student</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={onGoToStudents}>
            <Upload size={16} />
            <span>Import XLSX / CSV / DOCX</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={onOpenCameraScan}>
            <span>Scan Paper to Class</span>
          </button>
        </div>
      </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
          {gradeLevels.length > 0 ? (
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${selectedGrade === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedGrade('ALL')}
              >
                All Grade Levels ({classGroups.length})
              </button>
              {gradeLevels.map((gl) => (
                <button
                  key={gl}
                  type="button"
                  className={`btn btn-sm ${selectedGrade === gl ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSelectedGrade(gl)}
                >
                  <GraduationCap size={14} />
                  <span>{gl}</span>
                </button>
              ))}
            </div>
          ) : <div />}

          {classGroups.length > 0 && (
            <div className="quiz-search-wrap" style={{ maxWidth: 260 }}>
              <Search size={15} className="quiz-search-icon" />
              <input
                className="input quiz-search-input"
                type="search"
                placeholder="Search classes…"
                value={classSearch}
                onChange={(e) => setClassSearch(e.target.value)}
              />
            </div>
          )}
        </div>

      {visibleGroups.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <Users size={38} style={{ color: '#94a3b8', marginBottom: 8 }} />
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
              No Classes or Sections yet
            </div>
            <p style={{ margin: '0 0 1rem', fontSize: '0.9rem' }}>
              Import your Student Roster (with Grade Level &amp; Section) so scanned papers route
              straight into each class automatically.
            </p>
            <button type="button" className="btn btn-primary" onClick={onGoToStudents}>
              Go to Students Roster
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop ZipGrade-style All Classes Table */}
          <div className="web-classes-table-wrap card" style={{ marginBottom: '1.15rem' }}>
            <table className="web-data-table">
              <thead>
                <tr>
                  <th>Class / Section</th>
                  <th>Grade Level</th>
                  <th>Student Count</th>
                  <th>Scanned Papers</th>
                  <th>Edit Roster</th>
                  <th>Grade Book Report</th>
                </tr>
              </thead>
              <tbody>
                {visibleGroups.map((g) => {
                  const isSelected = activeGroup?.quizClass === g.quizClass;
                  return (
                    <tr key={`tbl-${g.quizClass}`} className={isSelected ? 'web-row-active' : ''}>
                      <td>
                        <button
                          type="button"
                          className="web-table-link-btn"
                          onClick={() => setSelectedClass(g.quizClass)}
                        >
                          {g.quizClass}
                        </button>
                      </td>
                      <td>{g.gradeLevel}</td>
                      <td><strong>{g.students.length}</strong></td>
                      <td>{g.results.length}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={onGoToStudents}
                          title="Edit Student Roster"
                        >
                          <Users size={13} />
                          <span>Roster</span>
                        </button>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          disabled={g.results.length === 0}
                          onClick={() => {
                            exportZipGradeCsv('full', g.results, quizName || g.quizClass, questionCount, answerKey);
                          }}
                        >
                          <Download size={13} />
                          <span>CSV</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="split-layout">
          <aside style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {visibleGroups.map((g) => {
              const stats = computeQuizStatistics(g.results, questionCount);
              const isSelected = activeGroup?.quizClass === g.quizClass;
              return (
                <button
                  key={g.quizClass}
                  type="button"
                  className={`class-select-card ${isSelected ? 'active' : ''}`}
                  onClick={() => setSelectedClass(g.quizClass)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.98rem' }}>{g.quizClass}</strong>
                    <span className="badge badge-neutral">{g.gradeLevel}</span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.5rem',
                      marginTop: '0.45rem',
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>{g.students.length} students</span>
                    <span>•</span>
                    <span>{g.results.length} scanned</span>
                    {g.results.length > 0 && (
                      <>
                        <span>•</span>
                        <strong style={{ color: 'var(--accent)' }}>
                          Avg {stats.avgPercent.toFixed(1)}%
                        </strong>
                      </>
                    )}
                  </div>
                </button>
              );
            })}
          </aside>

          {activeGroup && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '1rem 1.15rem',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <h2 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
                    <FolderOpen
                      size={17}
                      style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--accent)' }}
                    />
                    {activeGroup.quizClass}
                  </h2>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {activeGroup.gradeLevel} · {activeGroup.results.length} graded paper(s)
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    disabled={activeGroup.results.length === 0}
                    onClick={() => setDocxOpen(true)}
                  >
                    <FileText size={14} />
                    <span>MPS / LMS (DOCX)</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={activeGroup.results.length === 0}
                    onClick={() =>
                      exportZipGradeCsv(
                        'full',
                        activeGroup.results,
                        `${quizName}-${activeGroup.quizClass}`,
                        questionCount,
                        answerKey,
                      )
                    }
                  >
                    <Download size={14} />
                    <span>Export CSV</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      setConfirmDeleteClass({
                        quizClass: activeGroup.quizClass,
                        studentCount: activeGroup.students.length,
                        resultCount: activeGroup.results.length,
                      })
                    }
                  >
                    <Trash2 size={14} />
                    <span>Delete Class</span>
                  </button>
                </div>
              </div>

              {activeGroup.results.length === 0 ? (
                <div style={{ padding: '1.1rem' }}>
                  <div className="empty-state" style={{ padding: '1rem 0.5rem' }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                      No papers scanned for {activeGroup.quizClass} yet
                    </div>
                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.85rem' }}>
                      Scan a student&apos;s sheet with their KeyPop ID and it will appear here
                      automatically.
                    </p>
                  </div>
                  {activeGroup.students.length > 0 && (
                    <div style={{ marginTop: '0.75rem', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                        Enrolled Students ({activeGroup.students.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        {activeGroup.students.slice(0, 12).map((s) => (
                          <div
                            key={s.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.45rem 0.65rem',
                              background: 'var(--bg-subtle)',
                              borderRadius: 8,
                              fontSize: '0.85rem',
                            }}
                          >
                            <span style={{ fontWeight: 600 }}>{s.fullName}</span>
                            <span className="badge badge-blue mono-num">{s.scanmoId}</span>
                          </div>
                        ))}
                        {activeGroup.students.length > 12 && (
                          <button type="button" className="btn btn-soft btn-sm" onClick={onGoToStudents}>
                            View all {activeGroup.students.length} students
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="results-table">
                    <thead>
                      <tr>
                        <th>StudentID</th>
                        <th>CustomID / LRN</th>
                        <th>FirstName</th>
                        <th>LastName</th>
                        <th>Earned</th>
                        <th>Percent</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Sheet</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeGroup.results.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <span className="badge badge-blue mono-num">{r.scanmoId}</span>
                          </td>
                          <td className="mono-num" style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                            {r.lrn}
                          </td>
                          <td style={{ fontWeight: 700 }}>{r.firstName || r.fullName}</td>
                          <td style={{ fontWeight: 700 }}>{r.lastName || '—'}</td>
                          <td className="mono-num">
                            {r.score}/{r.total}
                          </td>
                          <td className="mono-num">{r.percentage}%</td>
                          <td>
                            <span
                              className={`badge ${
                                r.status === 'Scanned' ? 'badge-blue' : 'badge-amber'
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm"
                              onClick={() => setViewingSheet(r)}
                              title="View captured answer sheet & details"
                            >
                              <Eye size={13} />
                              <span>View Sheet</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
        </>
      )}

      {/* Confirmation Modal before deleting a Class / Section */}
      {confirmDeleteClass && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Class"
          onClick={() => setConfirmDeleteClass(null)}
        >
          <div
            className="card"
            style={{ maxWidth: 420, width: '92%', padding: '1.25rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: '#b91c1c' }}>
                Delete Class / Section?
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ padding: '0.25rem 0.4rem' }}
                onClick={() => setConfirmDeleteClass(null)}
                aria-label="Cancel"
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ margin: '0 0 1rem', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to delete <strong>{confirmDeleteClass.quizClass}</strong>? This will
              remove <strong>{confirmDeleteClass.studentCount}</strong> student(s) and{' '}
              <strong>{confirmDeleteClass.resultCount}</strong> scanned paper(s) in this section.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteClass(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  const target = confirmDeleteClass.quizClass;
                  setConfirmDeleteClass(null);
                  setSelectedClass(null);
                  onDeleteClass(target);
                }}
              >
                <Trash2 size={15} />
                <span>Yes, Delete Class</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {docxOpen && activeGroup && (
        <DocxReportModal
          quizName={quizName || activeGroup.quizClass}
          questionCount={questionCount}
          answerKey={answerKey}
          results={activeGroup.results}
          initialSection={activeGroup.quizClass}
          onClose={() => setDocxOpen(false)}
        />
      )}
      {viewingSheet && (
        <GradedSheetModal result={viewingSheet} onClose={() => setViewingSheet(null)} />
      )}
    </section>
  );
}
