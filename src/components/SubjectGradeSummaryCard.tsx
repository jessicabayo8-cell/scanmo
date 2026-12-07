import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { Quiz, SavedScanResult, StudentRecord } from '../types';
import { describeMps } from '../utils/mpsLmsReport';

export interface GradeSummaryRow {
  gradeLevel: string;
  examinees: number;
  meanScore: number;
  medianScore: number;
  modeLabel: string;
  stdDevScore: number;
  mps: number;
  minScore: number;
  maxScore: number;
  passingCount: number;
  passingRate: number;
  meanTotal: number;
  teachers: string[];
  sections: string[];
  quizCount: number;
}

interface SubjectAnalyticsResponse {
  subject: string;
  schoolName?: string;
  availableSubjects: string[];
  grades: GradeSummaryRow[];
  overall: GradeSummaryRow;
  updatedAt?: string;
}

interface SubjectGradeSummaryCardProps {
  defaultSubject?: string;
  schoolName?: string;
  defaultTeacherName?: string;
  defaultGradeLevel?: string;
  localQuizzes?: Quiz[];
  localResults?: SavedScanResult[];
  localStudents?: StudentRecord[];
  compact?: boolean;
}

const COMMON_SUBJECTS = [
  'English',
  'Mathematics',
  'Science',
  'Filipino',
  'Araling Panlipunan',
  'TLE',
  'MAPEH',
  'EsP',
];

function normalizeGradeLevel(raw?: string): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (/\b10\b|grade\s*10|gr\.?\s*10|\bg10\b/.test(s)) return 'Grade 10';
  if (/\b9\b|grade\s*9|gr\.?\s*9|\bg9\b/.test(s)) return 'Grade 9';
  if (/\b8\b|grade\s*8|gr\.?\s*8|\bg8\b/.test(s)) return 'Grade 8';
  if (/\b7\b|grade\s*7|gr\.?\s*7|\bg7\b/.test(s)) return 'Grade 7';
  return '';
}

function computeLocalRow(
  gradeLevel: string,
  entries: Array<{
    score: number;
    total: number;
    pct: number;
    section: string;
    teacherName: string;
    quizName: string;
  }>,
): GradeSummaryRow {
  const n = entries.length;
  const teachers = Array.from(new Set(entries.map((e) => e.teacherName).filter(Boolean)));
  const sections = Array.from(
    new Set(entries.map((e) => e.section).filter((s) => s && s !== 'Unassigned')),
  );
  const quizCount = new Set(entries.map((e) => e.quizName).filter(Boolean)).size;

  if (n === 0) {
    return {
      gradeLevel,
      examinees: 0,
      meanScore: 0,
      medianScore: 0,
      modeLabel: '—',
      stdDevScore: 0,
      mps: 0,
      minScore: 0,
      maxScore: 0,
      passingCount: 0,
      passingRate: 0,
      meanTotal: 0,
      teachers,
      sections,
      quizCount,
    };
  }

  const scores = entries.map((e) => e.score).sort((a, b) => a - b);
  const sumScores = scores.reduce((a, b) => a + b, 0);
  const sumTotals = entries.reduce((a, e) => a + e.total, 0);
  const meanScore = sumScores / n;
  const meanTotal = sumTotals / n;
  const mid = Math.floor(n / 2);
  const medianScore = n % 2 !== 0 ? scores[mid] : (scores[mid - 1] + scores[mid]) / 2;

  const freq = new Map<number, number>();
  let maxFreq = 0;
  for (const s of scores) {
    const c = (freq.get(s) ?? 0) + 1;
    freq.set(s, c);
    if (c > maxFreq) maxFreq = c;
  }
  let modeLabel = 'No Mode';
  if (maxFreq > 1) {
    const modes = Array.from(freq.entries())
      .filter(([, c]) => c === maxFreq)
      .map(([v]) => v)
      .sort((a, b) => a - b);
    modeLabel =
      modes.length <= 3
        ? modes.join(', ')
        : `${modes.slice(0, 3).join(', ')} (+${modes.length - 3})`;
  }

  const variance = scores.reduce((acc, s) => acc + (s - meanScore) ** 2, 0) / n;
  const stdDevScore = Math.sqrt(variance);
  const mps = sumTotals > 0 ? (sumScores / sumTotals) * 100 : 0;
  const passingCount = entries.filter((e) => e.pct >= 75).length;
  const passingRate = (passingCount / n) * 100;

  return {
    gradeLevel,
    examinees: n,
    meanScore,
    medianScore,
    modeLabel,
    stdDevScore,
    mps,
    minScore: scores[0],
    maxScore: scores[scores.length - 1],
    passingCount,
    passingRate,
    meanTotal,
    teachers,
    sections,
    quizCount,
  };
}

export function SubjectGradeSummaryCard({
  defaultSubject,
  schoolName = '',
  defaultTeacherName = 'Teacher',
  defaultGradeLevel = '',
  localQuizzes = [],
  localResults = [],
  localStudents = [],
  compact = false,
}: SubjectGradeSummaryCardProps) {
  const [selectedSubject, setSelectedSubject] = useState<string>(
    defaultSubject?.trim() || 'English',
  );
  const [remoteData, setRemoteData] = useState<SubjectAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultSubject?.trim()) {
      setSelectedSubject(defaultSubject.trim());
    }
  }, [defaultSubject]);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (selectedSubject.trim()) qs.set('subject', selectedSubject.trim());
      if (schoolName.trim()) qs.set('schoolName', schoolName.trim());
      const res = await fetch(`/api/subject-analytics?${qs.toString()}`);
      if (!res.ok) throw new Error('Unable to load subject summary');
      const data = (await res.json()) as SubjectAnalyticsResponse;
      setRemoteData(data);
    } catch {
      setErrorMsg('Showing offline/local subject summary (cloud sync unavailable).');
    } finally {
      setLoading(false);
    }
  }, [selectedSubject, schoolName]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>(COMMON_SUBJECTS);
    if (defaultSubject?.trim()) set.add(defaultSubject.trim());
    for (const q of localQuizzes) {
      if (q.subject?.trim()) set.add(q.subject.trim());
      if (q.department?.trim()) set.add(q.department.trim());
    }
    for (const s of remoteData?.availableSubjects ?? []) {
      if (s.trim()) set.add(s.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [defaultSubject, localQuizzes, remoteData]);

  // Local fallback computation if offline or remote has 0 examinees while local has data
  const localFallback = useMemo(() => {
    const targetSubj = selectedSubject.trim().toLowerCase();
    const quizMap = new Map<string, Quiz>();
    for (const q of localQuizzes) quizMap.set(q.name, q);

    const stGradeById = new Map<string, string>();
    const stGradeByName = new Map<string, string>();
    for (const st of localStudents) {
      if (st.gradeLevel) {
        if (st.scanmoId) stGradeById.set(st.scanmoId.trim(), st.gradeLevel);
        if (st.fullName) stGradeByName.set(st.fullName.trim().toLowerCase(), st.gradeLevel);
      }
    }

    const buckets = new Map<
      string,
      Array<{
        score: number;
        total: number;
        pct: number;
        section: string;
        teacherName: string;
        quizName: string;
      }>
    >([
      ['Grade 7', []],
      ['Grade 8', []],
      ['Grade 9', []],
      ['Grade 10', []],
    ]);

    for (const r of localResults) {
      const qMeta = quizMap.get(r.testTitle);
      const subj = (qMeta?.subject || qMeta?.department || defaultSubject || '').trim().toLowerCase();
      if (targetSubj && subj && subj !== targetSubj) continue;

      const grade = normalizeGradeLevel(
        qMeta?.gradeLevel ||
          (r.scanmoId ? stGradeById.get(r.scanmoId.trim()) : undefined) ||
          (r.fullName ? stGradeByName.get(r.fullName.trim().toLowerCase()) : undefined) ||
          defaultGradeLevel,
      );
      if (!buckets.has(grade)) continue;

      const total = Math.max(1, Number(r.total || r.questionCount || 20));
      const score = Number(r.score || 0);
      const pct = Number.isFinite(r.percentage) ? Number(r.percentage) : (score / total) * 100;
      buckets.get(grade)!.push({
        score,
        total,
        pct,
        section: r.quizClass || r.section || 'Unassigned',
        teacherName: defaultTeacherName,
        quizName: r.testTitle,
      });
    }

    const grades = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'].map((g) =>
      computeLocalRow(g, buckets.get(g) ?? []),
    );
    const all = [
      ...(buckets.get('Grade 7') ?? []),
      ...(buckets.get('Grade 8') ?? []),
      ...(buckets.get('Grade 9') ?? []),
      ...(buckets.get('Grade 10') ?? []),
    ];
    return {
      grades,
      overall: computeLocalRow('Overall (Grade 7–10)', all),
    };
  }, [
    selectedSubject,
    localQuizzes,
    localResults,
    localStudents,
    defaultSubject,
    defaultGradeLevel,
    defaultTeacherName,
  ]);

  const useRemote =
    remoteData &&
    (remoteData.overall.examinees > 0 || localFallback.overall.examinees === 0);
  const grades = useRemote ? remoteData!.grades : localFallback.grades;
  const overall = useRemote ? remoteData!.overall : localFallback.overall;

  const handleExportCsv = () => {
    const headers = [
      'Subject Area',
      'Grade Level',
      'Teachers',
      'Sections',
      'Examinees (N)',
      'Mean Score',
      'Median Score',
      'Mode',
      'Std Dev (SD)',
      'MPS (%)',
      'Lowest',
      'Highest',
      'Passing Count (>=75%)',
      'Passing Rate (%)',
      'Mastery Level',
    ];
    const allRows = [...grades, overall];
    const escape = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      headers.map(escape).join(','),
      ...allRows.map((row) =>
        [
          selectedSubject,
          row.gradeLevel,
          row.teachers.join(' | ') || '—',
          row.sections.join(' | ') || '—',
          row.examinees,
          row.examinees > 0 ? row.meanScore.toFixed(2) : '—',
          row.examinees > 0 ? row.medianScore.toFixed(2) : '—',
          row.modeLabel,
          row.examinees > 0 ? row.stdDevScore.toFixed(2) : '—',
          row.examinees > 0 ? row.mps.toFixed(2) : '—',
          row.examinees > 0 ? row.minScore : '—',
          row.examinees > 0 ? row.maxScore : '—',
          row.passingCount,
          row.examinees > 0 ? row.passingRate.toFixed(1) : '—',
          row.examinees > 0 ? describeMps(row.mps) : 'No Data',
        ]
          .map(escape)
          .join(','),
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedSubject.replace(/[^a-z0-9_-]+/gi, '_')}_Grade7-10_Summary.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div className="card" style={{ marginBottom: '1rem', padding: compact ? '0.9rem' : '1.1rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.6rem',
          marginBottom: '0.75rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <BarChart3 size={18} style={{ color: '#14532d' }} />
            <h2 style={{ margin: 0, fontSize: compact ? '0.98rem' : '1.08rem', fontWeight: 800, color: '#0f172a' }}>
              {selectedSubject.toUpperCase()} — Grade 7–10 Summary (Shared by Subject Area)
            </h2>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.79rem', color: '#475569' }}>
            Combined Mean, Median, Mode, Std. Dev. &amp; MPS across all teachers in{' '}
            <strong>{selectedSubject}</strong>
            {schoolName ? ` (${schoolName})` : ''}.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <select
            className="input"
            aria-label="Subject Area"
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            style={{ width: 'auto', minWidth: 145, height: 34, fontSize: '0.84rem', fontWeight: 700 }}
          >
            {subjectOptions.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => void fetchAnalytics()}
            disabled={loading}
            title="Refresh latest scores from all teachers in this subject area"
          >
            <RefreshCw size={13} className={loading ? 'spin-icon' : ''} />
            <span>{loading ? 'Syncing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={overall.examinees === 0}
            onClick={handleExportCsv}
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <p style={{ margin: '0 0 0.6rem', fontSize: '0.78rem', color: '#b45309' }}>
          {errorMsg}
        </p>
      )}

      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th>Grade Level</th>
              <th>N</th>
              <th>Mean</th>
              <th>Median</th>
              <th>Mode</th>
              <th>Std. Dev.</th>
              <th>MPS (%)</th>
              <th>Min – Max</th>
              <th>Passing (&ge;75%)</th>
              <th>Mastery Level</th>
            </tr>
          </thead>
          <tbody>
            {grades.map((row) => (
              <tr key={row.gradeLevel}>
                <td>
                  <strong>{row.gradeLevel}</strong>
                  {row.sections.length > 0 && (
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      {row.sections.length} section{row.sections.length === 1 ? '' : 's'}
                      {row.teachers.length > 0 ? ` · ${row.teachers.length} teacher${row.teachers.length === 1 ? '' : 's'}` : ''}
                    </div>
                  )}
                </td>
                <td className="mono-num">{row.examinees}</td>
                <td className="mono-num">
                  {row.examinees > 0 ? row.meanScore.toFixed(2) : '—'}
                </td>
                <td className="mono-num">
                  {row.examinees > 0 ? row.medianScore.toFixed(2) : '—'}
                </td>
                <td className="mono-num">{row.modeLabel}</td>
                <td className="mono-num">
                  {row.examinees > 0 ? row.stdDevScore.toFixed(2) : '—'}
                </td>
                <td className="mono-num">
                  <strong>{row.examinees > 0 ? `${row.mps.toFixed(2)}%` : '—'}</strong>
                </td>
                <td className="mono-num">
                  {row.examinees > 0 ? `${row.minScore} – ${row.maxScore}` : '—'}
                </td>
                <td className="mono-num">
                  {row.examinees > 0
                    ? `${row.passingCount}/${row.examinees} (${row.passingRate.toFixed(1)}%)`
                    : '—'}
                </td>
                <td>
                  {row.examinees > 0 ? (
                    <span
                      style={{
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        padding: '0.18rem 0.5rem',
                        borderRadius: 999,
                        background:
                          row.mps >= 75
                            ? '#dcfce7'
                            : row.mps >= 50
                              ? '#fef3c7'
                              : '#fee2e2',
                        color:
                          row.mps >= 75
                            ? '#15803d'
                            : row.mps >= 50
                              ? '#92400e'
                              : '#b91c1c',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {describeMps(row.mps)}
                    </span>
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '0.78rem' }}>No scans yet</span>
                  )}
                </td>
              </tr>
            ))}

            {/* Overall Grade 7–10 Row */}
            <tr style={{ background: '#f0fdf4', fontWeight: 700, borderTop: '2px solid #86efac' }}>
              <td>
                <strong style={{ color: '#14532d' }}>{overall.gradeLevel}</strong>
              </td>
              <td className="mono-num">{overall.examinees}</td>
              <td className="mono-num">
                {overall.examinees > 0 ? overall.meanScore.toFixed(2) : '—'}
              </td>
              <td className="mono-num">
                {overall.examinees > 0 ? overall.medianScore.toFixed(2) : '—'}
              </td>
              <td className="mono-num">{overall.modeLabel}</td>
              <td className="mono-num">
                {overall.examinees > 0 ? overall.stdDevScore.toFixed(2) : '—'}
              </td>
              <td className="mono-num" style={{ color: '#14532d' }}>
                {overall.examinees > 0 ? `${overall.mps.toFixed(2)}%` : '—'}
              </td>
              <td className="mono-num">
                {overall.examinees > 0 ? `${overall.minScore} – ${overall.maxScore}` : '—'}
              </td>
              <td className="mono-num">
                {overall.examinees > 0
                  ? `${overall.passingCount}/${overall.examinees} (${overall.passingRate.toFixed(1)}%)`
                  : '—'}
              </td>
              <td>
                {overall.examinees > 0 ? describeMps(overall.mps) : 'No Data'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
