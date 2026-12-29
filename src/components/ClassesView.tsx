import { Download, Eye, EyeOff, FileText, FolderOpen, GraduationCap, Search, Trash2, Upload, UserCheck, UserPlus, Users, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AnswerKey, QuestionCount, SavedScanResult, StudentRecord } from '../types';
import { buildSectionScoresDocxBlob } from '../utils/docxExport';
import { computeQuizStatistics, exportZipGradeCsv } from '../utils/zipgradeExport';
import { AssignStudentModal } from './AssignStudentModal';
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
  onOpenDownloadsHub?: (section?: string) => void;
  onDeleteClass: (quizClass: string) => void;
  onDeleteStudent: (studentId: string) => void;
  onUpdateResult?: (updated: SavedScanResult) => void;
}

export function ClassesView({
  students,
  results,
  questionCount,
  quizName,
  answerKey,
  onGoToStudents,
  onOpenCameraScan,
  onOpenDownloadsHub,
  onDeleteClass,
  onDeleteStudent,
  onUpdateResult,
}: ClassesViewProps) {
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [selectedClass, setSelectedClass] = useState<string | null>(null);
  const [classSearch, setClassSearch] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [appliedStudentQuery, setAppliedStudentQuery] = useState('');
  const [sectionTab, setSectionTab] = useState<'papers' | 'students'>('students');
  const [hideStudents, setHideStudents] = useState(false);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState<{
    quizClass: string;
    studentCount: number;
    resultCount: number;
  } | null>(null);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [docxOpen, setDocxOpen] = useState(false);
  const [viewingSheet, setViewingSheet] = useState<SavedScanResult | null>(null);
  const [assigningResult, setAssigningResult] = useState<SavedScanResult | null>(null);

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
          <button type="button" className="btn btn-primary mobile-only-section" onClick={onOpenCameraScan}>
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
                          onClick={() => {
                            if (onOpenDownloadsHub) {
                              onOpenDownloadsHub(g.quizClass);
                            } else {
                              exportZipGradeCsv('full', g.results, quizName || g.quizClass, questionCount, answerKey);
                            }
                          }}
                        >
                          <Download size={13} />
                          <span>Downloads</span>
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
                  {onOpenDownloadsHub ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onOpenDownloadsHub(activeGroup.quizClass)}
                      title="Open Downloads Center for this class"
                    >
                      <Download size={14} />
                      <span>Downloads</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        disabled={activeGroup.results.length === 0 && activeGroup.students.length === 0}
                        onClick={() => {
                          const resultById = new Map<string, SavedScanResult>();
                          const resultByName = new Map<string, SavedScanResult>();
                          for (const r of activeGroup.results) {
                            if (r.scanmoId) resultById.set(r.scanmoId, r);
                            if (r.fullName) resultByName.set(r.fullName.trim().toLowerCase(), r);
                          }
                          const usedResultIds = new Set<string>();
                          const rows = activeGroup.students.map((s) => {
                            const match =
                              (s.scanmoId ? resultById.get(s.scanmoId) : undefined) ??
                              resultByName.get(s.fullName.trim().toLowerCase());
                            if (match) usedResultIds.add(match.id);
                            return {
                              scanmoId: s.scanmoId,
                              lrn: s.lrn || '—',
                              fullName: s.fullName,
                              score: match ? match.score : null,
                              total: match ? match.total : questionCount,
                              percentage: match ? match.percentage : null,
                              status: match ? match.status : 'Not Scanned',
                            };
                          });
                          for (const r of activeGroup.results) {
                            if (usedResultIds.has(r.id)) continue;
                            rows.push({
                              scanmoId: r.scanmoId || '—',
                              lrn: r.lrn || '—',
                              fullName: r.fullName || `ID ${r.scanmoId}`,
                              score: r.score,
                              total: r.total || questionCount,
                              percentage: r.percentage,
                              status: r.status,
                            });
                          }
                          const blob = buildSectionScoresDocxBlob({
                            quizTitle: quizName || activeGroup.quizClass,
                            sectionName: activeGroup.quizClass,
                            gradeLevel: activeGroup.gradeLevel,
                            totalItems: questionCount,
                            rows,
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${(quizName || 'KeyPop').replace(/[^a-zA-Z0-9._-]+/g, '_')}_${activeGroup.quizClass.replace(/[^a-zA-Z0-9._-]+/g, '_')}_Scores_A4.docx`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(url);
                        }}
                        title="Download Student Scores A4 DOCX for this section"
                      >
                        <Download size={14} />
                        <span>Scores A4 DOCX</span>
                      </button>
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
                    </>
                  )}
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

              {/* Section Tabs (Graded Papers vs Enrolled Students) + Student Search Bar */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderBottom: '1px solid var(--border)',
                  background: 'var(--bg-subtle)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${sectionTab === 'students' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setSectionTab('students')}
                  >
                    <Users size={14} />
                    <span>Students ({activeGroup.students.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${sectionTab === 'papers' ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setSectionTab('papers')}
                  >
                    <FileText size={14} />
                    <span>Graded Papers ({activeGroup.results.length})</span>
                  </button>
                  {sectionTab === 'students' && activeGroup.students.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setHideStudents((v) => !v)}
                      title={hideStudents ? 'Show students' : 'Hide students list'}
                    >
                      {hideStudents ? <Eye size={14} /> : <EyeOff size={14} />}
                      <span>{hideStudents ? 'Show Students' : 'Hide Students'}</span>
                    </button>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setAppliedStudentQuery(studentQuery.trim().toLowerCase());
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: '1 1 240px', maxWidth: 380 }}
                >
                  <div style={{ position: 'relative', flex: 1 }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: '0.65rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                      }}
                    />
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => {
                        setStudentQuery(e.target.value);
                        setAppliedStudentQuery(e.target.value.trim().toLowerCase());
                      }}
                      placeholder="Search student name or ID..."
                      style={{ width: '100%', paddingLeft: '2rem', height: 34, fontSize: '0.84rem' }}
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary btn-sm" style={{ height: 34 }}>
                    <Search size={13} />
                    <span>Search</span>
                  </button>
                  {(studentQuery || appliedStudentQuery) && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ height: 34 }}
                      onClick={() => {
                        setStudentQuery('');
                        setAppliedStudentQuery('');
                      }}
                    >
                      Clear
                    </button>
                  )}
                </form>
              </div>

              {sectionTab === 'students' ? (
                <div style={{ padding: '1rem' }}>
                  {hideStudents ? (
                    <div className="empty-state" style={{ padding: '1.25rem 0.5rem' }}>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                        Students hidden ({activeGroup.students.length} in {activeGroup.quizClass})
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ marginTop: '0.6rem' }}
                        onClick={() => setHideStudents(false)}
                      >
                        <Eye size={14} />
                        <span>Show Students</span>
                      </button>
                    </div>
                  ) : (() => {
                    const filteredStudents = activeGroup.students
                      .filter((s) => {
                        if (!appliedStudentQuery) return true;
                        return (
                          s.fullName.toLowerCase().includes(appliedStudentQuery) ||
                          s.scanmoId.toLowerCase().includes(appliedStudentQuery) ||
                          (s.lrn || '').toLowerCase().includes(appliedStudentQuery)
                        );
                      })
                      .sort((a, b) =>
                        (a.fullName || '').localeCompare(b.fullName || '', undefined, {
                          sensitivity: 'base',
                        }),
                      );
                    if (filteredStudents.length === 0) {
                      return (
                        <div className="empty-state" style={{ padding: '1.25rem 0.5rem' }}>
                          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                            {appliedStudentQuery
                              ? `No student matching "${studentQuery}" in ${activeGroup.quizClass}`
                              : `No students enrolled in ${activeGroup.quizClass} yet`}
                          </div>
                          <p style={{ margin: '0.3rem 0 0', fontSize: '0.84rem' }}>
                            Use Students &amp; Import CSV to add students to this section.
                          </p>
                        </div>
                      );
                    }
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        {filteredStudents.map((s) => (
                          <div
                            key={s.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.5rem',
                              padding: '0.55rem 0.75rem',
                              background: 'var(--bg-subtle)',
                              border: '1px solid var(--border)',
                              borderRadius: 10,
                              fontSize: '0.86rem',
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                                {s.fullName}
                              </div>
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                ID: <span className="mono-num">{s.scanmoId}</span>
                                {s.lrn ? ` · LRN: ${s.lrn}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => setConfirmDeleteStudent(s)}
                              title={`Delete ${s.fullName}`}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              ) : activeGroup.results.length === 0 ? (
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
                      {activeGroup.results
                        .filter((r) => {
                          if (!appliedStudentQuery) return true;
                          return (
                            (r.fullName || '').toLowerCase().includes(appliedStudentQuery) ||
                            (r.firstName || '').toLowerCase().includes(appliedStudentQuery) ||
                            (r.lastName || '').toLowerCase().includes(appliedStudentQuery) ||
                            (r.scanmoId || '').toLowerCase().includes(appliedStudentQuery) ||
                            (r.lrn || '').toLowerCase().includes(appliedStudentQuery)
                          );
                        })
                        .sort((a, b) =>
                          (a.fullName || `${a.firstName} ${a.lastName}` || '').localeCompare(
                            b.fullName || `${b.firstName} ${b.lastName}` || '',
                            undefined,
                            { sensitivity: 'base' },
                          ),
                        )
                        .map((r) => (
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
                            <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                              {onUpdateResult && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${
                                    (r.quizClass || r.section || 'Unassigned') === 'Unassigned' ||
                                    (r.fullName || '').startsWith('Scanned Sheet #')
                                      ? 'btn-primary'
                                      : 'btn-outline'
                                  }`}
                                  onClick={() => setAssigningResult(r)}
                                  title="Assign or reassign student to this answer sheet"
                                >
                                  <UserCheck size={13} />
                                  <span>Assign</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => setViewingSheet(r)}
                                title="View captured answer sheet & details"
                              >
                                <Eye size={13} />
                                <span>View Sheet</span>
                              </button>
                            </div>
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

      {/* Confirmation Modal before deleting an individual Student */}
      {confirmDeleteStudent && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Student"
          onClick={() => setConfirmDeleteStudent(null)}
        >
          <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Remove Student</h3>
                <p>This removes the student from the class roster.</p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setConfirmDeleteStudent(null)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
                Remove <strong>{confirmDeleteStudent.fullName}</strong> (ID:{' '}
                <span className="mono-num">{confirmDeleteStudent.scanmoId}</span>)?
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setConfirmDeleteStudent(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    onDeleteStudent(confirmDeleteStudent.id);
                    setConfirmDeleteStudent(null);
                  }}
                >
                  <Trash2 size={14} />
                  <span>Delete Student</span>
                </button>
              </div>
            </div>
          </div>
        </div>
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
