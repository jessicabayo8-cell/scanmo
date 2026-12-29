import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, FileText, RefreshCw } from 'lucide-react';
import { Quiz, SavedScanResult, StudentRecord } from '../types';
import { buildSubjectDataStatisticsDocxBlob } from '../utils/docxExport';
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
  rank?: number | null;
  deviationFromOverallMean?: number | null;
}

export interface SectionRankingRow {
  gradeLevel: string;
  section: string;
  examinees: number;
  meanScore: number;
  medianScore: number;
  modeLabel: string;
  stdDevScore: number;
  mps: number;
  rankGradewide: number | null;
  rankSchoolwide: number | null;
}

interface SubjectAnalyticsResponse {
  subject: string;
  schoolName?: string;
  selectedQuestionCount?: number;
  availableQuestionCounts?: number[];
  selectedQuizName?: string;
  availableQuizNames?: string[];
  availableSubjects: string[];
  grades: GradeSummaryRow[];
  overall: GradeSummaryRow;
  sectionRows?: SectionRankingRow[];
  updatedAt?: string;
}

interface SubjectGradeSummaryCardProps {
  isAdmin?: boolean;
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

function assignAvgRanks<T extends { examinees: number; mps: number }>(
  items: T[],
): Map<T, number> {
  const active = items
    .filter((x) => x.examinees > 0)
    .sort((a, b) => Number(b.mps.toFixed(4)) - Number(a.mps.toFixed(4)));
  const rankMap = new Map<T, number>();
  let i = 0;
  while (i < active.length) {
    let j = i;
    const val = Number(active[i].mps.toFixed(2));
    while (j + 1 < active.length && Number(active[j + 1].mps.toFixed(2)) === val) {
      j += 1;
    }
    const avgRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) {
      rankMap.set(active[k], avgRank);
    }
    i = j + 1;
  }
  return rankMap;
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
  isAdmin = false,
  defaultSubject,
  schoolName = '',
  defaultTeacherName = 'Teacher',
  defaultGradeLevel = '',
  localQuizzes = [],
  localResults = [],
  localStudents = [],
  compact = false,
}: SubjectGradeSummaryCardProps) {
  const lockedSubject = defaultSubject?.trim() || 'English';
  const [selectedSubject, setSelectedSubject] = useState<string>(lockedSubject);
  const [selectedQuestionCount, setSelectedQuestionCount] = useState<number>(0);
  const [selectedQuizName, setSelectedQuizName] = useState<string>('');
  const [remoteData, setRemoteData] = useState<SubjectAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [graphGradeFilter, setGraphGradeFilter] = useState<string>('ALL');

  useEffect(() => {
    if (defaultSubject?.trim()) {
      setSelectedSubject(defaultSubject.trim());
    }
  }, [defaultSubject]);

  const activeSubject = isAdmin ? selectedSubject : lockedSubject;

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (activeSubject.trim()) qs.set('subject', activeSubject.trim());
      if (schoolName.trim()) qs.set('schoolName', schoolName.trim());
      if (selectedQuestionCount > 0) qs.set('questionCount', String(selectedQuestionCount));
      if (selectedQuizName.trim()) qs.set('quizName', selectedQuizName.trim());
      const res = await fetch(`/api/subject-analytics?${qs.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Unable to load subject summary');
      const data = (await res.json()) as SubjectAnalyticsResponse;
      setRemoteData(data);
      if (selectedQuestionCount === 0 && data.selectedQuestionCount) {
        setSelectedQuestionCount(data.selectedQuestionCount);
      }
      if (!selectedQuizName && data.selectedQuizName) {
        setSelectedQuizName(data.selectedQuizName);
      }
    } catch {
      setErrorMsg('Showing offline/local subject summary (cloud sync unavailable).');
    } finally {
      setLoading(false);
    }
  }, [activeSubject, schoolName, selectedQuestionCount, selectedQuizName]);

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

  const localAvailableCounts = useMemo(() => {
    const set = new Set<number>();
    const targetSubj = activeSubject.trim().toLowerCase();
    const quizMap = new Map<string, Quiz>();
    for (const q of localQuizzes) quizMap.set(q.name, q);
    for (const r of localResults) {
      const qMeta = quizMap.get(r.testTitle);
      const subj = (qMeta?.subject || qMeta?.department || defaultSubject || '').trim().toLowerCase();
      if (targetSubj && subj && subj !== targetSubj) continue;
      set.add(Math.max(1, Number(r.total || qMeta?.questionCount || r.questionCount || 20)));
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [activeSubject, defaultSubject, localQuizzes, localResults]);

  const itemCountOptions = useMemo(() => {
    const set = new Set<number>([20, 25, 50, 60]);
    for (const n of localAvailableCounts) set.add(n);
    for (const n of remoteData?.availableQuestionCounts ?? []) set.add(n);
    return Array.from(set).sort((a, b) => a - b);
  }, [localAvailableCounts, remoteData?.availableQuestionCounts]);

  const effectiveQuestionCount = useMemo(() => {
    if (selectedQuestionCount > 0) return selectedQuestionCount;
    if (remoteData?.selectedQuestionCount) return remoteData.selectedQuestionCount;
    if (localAvailableCounts.includes(50)) return 50;
    if (localAvailableCounts.length > 0) return localAvailableCounts[localAvailableCounts.length - 1];
    return 50;
  }, [selectedQuestionCount, remoteData?.selectedQuestionCount, localAvailableCounts]);

  const localQuizNames = useMemo(() => {
    const map = new Map<string, { display: string; latestTs: string }>();
    const targetSubj = activeSubject.trim().toLowerCase();
    const quizMap = new Map<string, Quiz>();
    for (const q of localQuizzes) quizMap.set(q.name, q);
    for (const r of localResults) {
      const qMeta = quizMap.get(r.testTitle);
      const subj = (qMeta?.subject || qMeta?.department || defaultSubject || '').trim().toLowerCase();
      if (targetSubj && subj && subj !== targetSubj) continue;
      const total = Math.max(1, Number(r.total || qMeta?.questionCount || r.questionCount || 20));
      if (total !== effectiveQuestionCount) continue;
      const display = (r.testTitle || 'Untitled Assessment').trim().replace(/\s+/g, ' ');
      const norm = display.toLowerCase();
      const ts = String(r.timestamp || '');
      const prev = map.get(norm);
      if (!prev || ts.localeCompare(prev.latestTs) > 0) {
        map.set(norm, { display: prev?.display || display, latestTs: ts });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.latestTs.localeCompare(a.latestTs));
  }, [activeSubject, defaultSubject, localQuizzes, localResults, effectiveQuestionCount]);

  const quizNameOptions = useMemo(() => {
    const set = new Set<string>();
    for (const q of remoteData?.availableQuizNames ?? []) set.add(q);
    for (const q of localQuizNames) set.add(q.display);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [remoteData?.availableQuizNames, localQuizNames]);

  const effectiveQuizName = useMemo(() => {
    if (selectedQuizName && quizNameOptions.some((q) => q.toLowerCase() === selectedQuizName.toLowerCase())) {
      return selectedQuizName;
    }
    if (remoteData?.selectedQuizName) return remoteData.selectedQuizName;
    if (localQuizNames.length > 0) return localQuizNames[0].display;
    return '';
  }, [selectedQuizName, quizNameOptions, remoteData?.selectedQuizName, localQuizNames]);

  const localFallback = useMemo(() => {
    const targetSubj = activeSubject.trim().toLowerCase();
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

      const total = Math.max(1, Number(r.total || qMeta?.questionCount || r.questionCount || 20));
      if (total !== effectiveQuestionCount) continue;
      const rQuizNorm = (r.testTitle || 'Untitled Assessment').trim().replace(/\s+/g, ' ').toLowerCase();
      if (effectiveQuizName && rQuizNorm !== effectiveQuizName.trim().toLowerCase()) continue;

      const grade = normalizeGradeLevel(
        qMeta?.gradeLevel ||
          (r.scanmoId ? stGradeById.get(r.scanmoId.trim()) : undefined) ||
          (r.fullName ? stGradeByName.get(r.fullName.trim().toLowerCase()) : undefined) ||
          defaultGradeLevel,
      );
      if (!buckets.has(grade)) continue;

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

    const rawGrades = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'].map((g) =>
      computeLocalRow(g, buckets.get(g) ?? []),
    );
    const all = [
      ...(buckets.get('Grade 7') ?? []),
      ...(buckets.get('Grade 8') ?? []),
      ...(buckets.get('Grade 9') ?? []),
      ...(buckets.get('Grade 10') ?? []),
    ];
    const overall = computeLocalRow('Overall (Grade 7–10)', all);
    const gRanks = assignAvgRanks(rawGrades);
    const grades = rawGrades.map((g) => ({
      ...g,
      rank: gRanks.get(g) ?? null,
      deviationFromOverallMean:
        g.examinees > 0 && overall.examinees > 0 ? g.meanScore - overall.meanScore : null,
    }));

    const secBuckets = new Map<string, { gradeLevel: string; section: string; entries: typeof all }>();
    for (const gLabel of ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10']) {
      for (const e of buckets.get(gLabel) ?? []) {
        const sec = (e.section || 'Unassigned').trim() || 'Unassigned';
        const k = `${gLabel}::${sec}`;
        const b = secBuckets.get(k) ?? { gradeLevel: gLabel, section: sec, entries: [] };
        b.entries.push(e);
        secBuckets.set(k, b);
      }
    }
    const rawSecs = Array.from(secBuckets.values())
      .map((b) => ({
        ...computeLocalRow(b.gradeLevel, b.entries),
        gradeLevel: b.gradeLevel,
        section: b.section,
      }))
      .sort((a, b) => {
        const ga = Number(a.gradeLevel.replace(/\D/g, '') || 99);
        const gb = Number(b.gradeLevel.replace(/\D/g, '') || 99);
        return ga !== gb ? ga - gb : a.section.localeCompare(b.section);
      });
    const schoolRanks = assignAvgRanks(rawSecs);
    const gwMaps = new Map<string, ReturnType<typeof assignAvgRanks>>();
    for (const gLabel of ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10']) {
      gwMaps.set(gLabel, assignAvgRanks(rawSecs.filter((r) => r.gradeLevel === gLabel)));
    }
    const sectionRows: SectionRankingRow[] = rawSecs.map((r) => ({
      gradeLevel: r.gradeLevel,
      section: r.section,
      examinees: r.examinees,
      meanScore: r.meanScore,
      medianScore: r.medianScore,
      modeLabel: r.modeLabel,
      stdDevScore: r.stdDevScore,
      mps: r.mps,
      rankGradewide: gwMaps.get(r.gradeLevel)?.get(r) ?? null,
      rankSchoolwide: schoolRanks.get(r) ?? null,
    }));

    return { grades, overall, sectionRows };
  }, [
    activeSubject,
    localQuizzes,
    localResults,
    localStudents,
    defaultSubject,
    defaultGradeLevel,
    defaultTeacherName,
    effectiveQuestionCount,
    effectiveQuizName,
  ]);

  const useRemote =
    remoteData &&
    (remoteData.overall.examinees > 0 || localFallback.overall.examinees === 0);
  const grades = useRemote ? remoteData!.grades : localFallback.grades;
  const overall = useRemote ? remoteData!.overall : localFallback.overall;
  const sectionRows = useRemote
    ? (remoteData!.sectionRows ?? [])
    : localFallback.sectionRows;

  const fmtRank = (r?: number | null) =>
    r === null || r === undefined ? '—' : Number.isInteger(r) ? `${r}.00` : r.toFixed(2);
  const fmtDev = (d?: number | null) =>
    d === null || d === undefined ? '—' : `${d >= 0 ? '+' : ''}${d.toFixed(2)}`;

  const handleExportCsv = () => {
    const escape = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const lines: string[] = [
      ['TERM ASSESSMENT — DATA AND STATISTICS', activeSubject, schoolName || ''].map(escape).join(','),
      '',
      ['Data and Statistics: By Grade Level'].map(escape).join(','),
      [
        'Grade Level',
        'N',
        'Mean',
        'Median',
        'Mode',
        'MPS',
        'SD',
        'RANK',
        'Deviation from Overall Mean',
      ]
        .map(escape)
        .join(','),
      ...[...grades, overall].map((row, idx) => {
        const isOverall = idx === grades.length;
        return [
          isOverall ? 'Overall' : row.gradeLevel.replace(/^Grade\s+/i, ''),
          row.examinees,
          row.examinees > 0 ? row.meanScore.toFixed(2) : '—',
          row.examinees > 0 ? row.medianScore.toFixed(2) : '—',
          row.modeLabel,
          row.examinees > 0 ? row.mps.toFixed(2) : '—',
          row.examinees > 0 ? row.stdDevScore.toFixed(2) : '—',
          isOverall ? '' : fmtRank(row.rank),
          isOverall ? '' : fmtDev(row.deviationFromOverallMean),
        ]
          .map(escape)
          .join(',');
      }),
      '',
      ['Data, Statistics and Rankings: By Section'].map(escape).join(','),
      ['Grade Level', 'Section', 'N', 'Mean', 'MPS', 'SD', 'Rank gradewide', 'Rank schoolwide']
        .map(escape)
        .join(','),
      ...sectionRows.map((s) =>
        [
          s.gradeLevel.replace(/^Grade\s+/i, ''),
          s.section,
          s.examinees,
          s.examinees > 0 ? s.meanScore.toFixed(2) : '—',
          s.examinees > 0 ? s.mps.toFixed(2) : '—',
          s.examinees > 0 ? s.stdDevScore.toFixed(2) : '—',
          s.rankGradewide ?? '—',
          s.rankSchoolwide ?? '—',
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
    a.download = `${activeSubject.replace(/[^a-z0-9_-]+/gi, '_')}_Data_and_Statistics.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleExportDocx = () => {
    const blob = buildSubjectDataStatisticsDocxBlob({
      subject: activeSubject,
      schoolName,
      grades: grades.map((g) => ({
        gradeLevel: g.gradeLevel,
        examinees: g.examinees,
        meanScore: g.meanScore,
        mps: g.mps,
        stdDevScore: g.stdDevScore,
        rank: g.rank ?? null,
        deviationFromOverallMean: g.deviationFromOverallMean ?? null,
      })),
      overall: {
        gradeLevel: 'Overall',
        examinees: overall.examinees,
        meanScore: overall.meanScore,
        mps: overall.mps,
        stdDevScore: overall.stdDevScore,
        rank: null,
        deviationFromOverallMean: null,
      },
      sectionRows: sectionRows.map((s) => ({
        gradeLevel: s.gradeLevel,
        section: s.section,
        examinees: s.examinees,
        meanScore: s.meanScore,
        mps: s.mps,
        stdDevScore: s.stdDevScore,
        rankGradewide: s.rankGradewide,
        rankSchoolwide: s.rankSchoolwide,
      })),
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeSubject.replace(/[^a-z0-9_-]+/gi, '_')}_Data_and_Statistics.docx`;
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
              {activeSubject.toUpperCase()} — Data &amp; Statistics (Grades 7–10)
            </h2>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.79rem', color: '#475569' }}>
            By Grade Level &amp; By Section Rankings across all teachers in{' '}
            <strong>{activeSubject}</strong> ({effectiveQuestionCount}-Item
            {effectiveQuizName ? ` · ${effectiveQuizName}` : ''})
            {schoolName ? ` (${schoolName})` : ''}.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', width: compact ? '100%' : 'auto' }}>
          {quizNameOptions.length > 0 && (
            <select
              className="input"
              aria-label="Assessment / Test Name"
              value={effectiveQuizName}
              onChange={(e) => setSelectedQuizName(e.target.value)}
              style={{
                width: 'auto',
                minWidth: 155,
                maxWidth: 230,
                height: 36,
                padding: '0 0.7rem',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              {quizNameOptions.map((qn) => (
                <option key={qn} value={qn}>
                  {qn}
                </option>
              ))}
            </select>
          )}
          <select
            className="input"
            aria-label="Exam Item Count"
            value={effectiveQuestionCount}
            onChange={(e) => {
              setSelectedQuestionCount(Number(e.target.value));
              setSelectedQuizName('');
            }}
            style={{
              width: 'auto',
              minWidth: 112,
              height: 36,
              padding: '0 0.7rem',
              fontSize: '0.84rem',
              fontWeight: 700,
            }}
          >
            {itemCountOptions.map((cnt) => (
              <option key={cnt} value={cnt}>
                {cnt} Items
              </option>
            ))}
          </select>
          {isAdmin ? (
            <select
              className="input"
              aria-label="Subject Area"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              style={{
                width: 'auto',
                minWidth: 140,
                height: 36,
                padding: '0 0.7rem',
                lineHeight: '34px',
                fontSize: '0.84rem',
                fontWeight: 700,
              }}
            >
              {subjectOptions.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          ) : (
            <span
              className="badge badge-blue"
              style={{
                height: 36,
                padding: '0 0.75rem',
                display: 'inline-flex',
                alignItems: 'center',
                fontSize: '0.8rem',
                fontWeight: 700,
              }}
            >
              {activeSubject} Dept.
            </span>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ height: 36 }}
            onClick={() => void fetchAnalytics()}
            disabled={loading}
            title="Refresh latest scores from all teachers in this subject area"
          >
            <RefreshCw size={13} className={loading ? 'spin-icon' : ''} />
            <span>{loading ? 'Syncing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm web-only-section"
            style={{ height: 36 }}
            disabled={overall.examinees === 0}
            onClick={handleExportDocx}
          >
            <FileText size={13} />
            <span>Export DOCX</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm web-only-section"
            style={{ height: 36 }}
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

      {/* Color-Coded Section Performance Comparison Bar Graph (Grades 7–10) */}
      {sectionRows.length > 0 && (() => {
        const gradeTabs = ['ALL', '7', '8', '9', '10'];
        const normG = (g: string) => g.replace(/^Grade\s+/i, '').trim();
        const filteredBars = sectionRows
          .filter((s) => graphGradeFilter === 'ALL' || normG(s.gradeLevel) === graphGradeFilter)
          .slice()
          .sort((a, b) => b.mps - a.mps);

        return (
          <div style={{ marginBottom: '1.15rem', padding: '1rem 1.15rem', borderRadius: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Section Performance Comparison (Bar Graph)
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', fontSize: '0.78rem', fontWeight: 700, marginTop: 4 }}>
                  <span style={{ color: 'var(--green-text)' }}>● Top Performing (MPS ≥ 75%)</span>
                  <span style={{ color: 'var(--amber-text)' }}>● Average (50% – 74.9%)</span>
                  <span style={{ color: 'var(--red-text)' }}>● Low Performing (&lt; 50%)</span>
                </div>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
                {gradeTabs.map((gt) => (
                  <button
                    key={gt}
                    type="button"
                    className={`btn btn-xs ${graphGradeFilter === gt ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setGraphGradeFilter(gt)}
                  >
                    {gt === 'ALL' ? 'All Grades' : `Grade ${gt}`}
                  </button>
                ))}
              </div>
            </div>

            {filteredBars.length === 0 ? (
              <div style={{ fontSize: '0.84rem', color: '#64748b' }}>
                No section scores recorded for Grade {graphGradeFilter} yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {filteredBars.map((s) => {
                  const barColor =
                    s.mps >= 75 ? '#16a34a' : s.mps >= 50 ? '#d97706' : '#dc2626';
                  const tierLabel =
                    s.mps >= 75 ? 'Top' : s.mps >= 50 ? 'Average' : 'Low';
                  return (
                    <div
                      key={`bar-${s.gradeLevel}-${s.section}`}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(115px, 165px) 1fr 110px',
                        alignItems: 'center',
                        gap: '0.6rem',
                      }}
                    >
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {s.section}
                      </div>
                      <div style={{ height: 18, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.max(4, Math.min(100, s.mps))}%`,
                            height: '100%',
                            background: barColor,
                            borderRadius: 999,
                            transition: 'width 0.35s ease',
                          }}
                        />
                      </div>
                      <div className="mono-num" style={{ fontSize: '0.8rem', fontWeight: 800, color: barColor, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {s.mps.toFixed(1)}% ({tierLabel})
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Table 1 (Desktop): Data and Statistics: By Grade Level */}
      <div className="web-only-section">
        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#16365d', marginBottom: '0.4rem' }}>
          Data and Statistics: By Grade Level
        </div>
        <div className="table-wrap" style={{ marginBottom: '1rem' }}>
          <table className="results-table">
            <thead>
              <tr>
                <th>Grade Level</th>
                <th>N</th>
                <th>Mean</th>
                <th>Median</th>
                <th>Mode</th>
                <th>MPS</th>
                <th>SD</th>
                <th>RANK</th>
                <th>Deviation from Overall Mean</th>
              </tr>
            </thead>
            <tbody>
              {grades.map((row) => (
                <tr key={row.gradeLevel}>
                  <td>
                    <strong>{row.gradeLevel.replace(/^Grade\s+/i, '')}</strong>
                  </td>
                  <td className="mono-num"><strong>{row.examinees}</strong></td>
                  <td className="mono-num">
                    {row.examinees > 0 ? row.meanScore.toFixed(2) : '—'}
                  </td>
                  <td className="mono-num">
                    {row.examinees > 0 ? row.medianScore.toFixed(2) : '—'}
                  </td>
                  <td className="mono-num">{row.modeLabel}</td>
                  <td className="mono-num">
                    <strong>{row.examinees > 0 ? row.mps.toFixed(2) : '—'}</strong>
                  </td>
                  <td className="mono-num">
                    {row.examinees > 0 ? row.stdDevScore.toFixed(2) : '—'}
                  </td>
                  <td className="mono-num">
                    <strong>{row.examinees > 0 ? fmtRank(row.rank) : '—'}</strong>
                  </td>
                  <td className="mono-num" style={{ color: (row.deviationFromOverallMean ?? 0) >= 0 ? '#15803d' : '#b91c1c', fontWeight: 700 }}>
                    {row.examinees > 0 ? fmtDev(row.deviationFromOverallMean) : '—'}
                  </td>
                </tr>
              ))}
              <tr style={{ background: 'var(--accent-soft)', fontWeight: 700, borderTop: '2px solid var(--accent-border)' }}>
                <td><strong style={{ color: 'var(--text-primary)' }}>Overall</strong></td>
                <td className="mono-num"><strong>{overall.examinees}</strong></td>
                <td className="mono-num">{overall.examinees > 0 ? overall.meanScore.toFixed(2) : '—'}</td>
                <td className="mono-num">{overall.examinees > 0 ? overall.medianScore.toFixed(2) : '—'}</td>
                <td className="mono-num">{overall.modeLabel}</td>
                <td className="mono-num" style={{ color: 'var(--text-primary)' }}>
                  <strong>{overall.examinees > 0 ? overall.mps.toFixed(2) : '—'}</strong>
                </td>
                <td className="mono-num">{overall.examinees > 0 ? overall.stdDevScore.toFixed(2) : '—'}</td>
                <td className="mono-num">—</td>
                <td className="mono-num">—</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Table 2 (Desktop): Data, Statistics and Rankings: By Section */}
        {sectionRows.length > 0 && (
          <>
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#16365d', marginBottom: '0.4rem' }}>
              Data, Statistics and Rankings: By Section
            </div>
            <div className="table-wrap">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Grade Level</th>
                    <th>Section</th>
                    <th>N</th>
                    <th>Mean</th>
                    <th>MPS</th>
                    <th>SD</th>
                    <th>Rank gradewide</th>
                    <th>Rank schoolwide</th>
                  </tr>
                </thead>
                <tbody>
                  {sectionRows.map((s) => (
                    <tr key={`${s.gradeLevel}-${s.section}`}>
                      <td className="mono-num">
                        <strong>{s.gradeLevel.replace(/^Grade\s+/i, '')}</strong>
                      </td>
                      <td><strong>{s.section}</strong></td>
                      <td className="mono-num">{s.examinees}</td>
                      <td className="mono-num">{s.meanScore.toFixed(2)}</td>
                      <td className="mono-num"><strong>{s.mps.toFixed(2)}</strong></td>
                      <td className="mono-num">{s.stdDevScore.toFixed(2)}</td>
                      <td className="mono-num">
                        <strong>{s.rankGradewide !== null ? (Number.isInteger(s.rankGradewide) ? s.rankGradewide : s.rankGradewide.toFixed(1)) : '—'}</strong>
                      </td>
                      <td className="mono-num">
                        <strong>{s.rankSchoolwide !== null ? (Number.isInteger(s.rankSchoolwide) ? s.rankSchoolwide : s.rankSchoolwide.toFixed(1)) : '—'}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Mobile App Responsive Fit-to-Screen Grade 7-10 Summary */}
      <div className="mobile-only-section" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {[...grades, overall].map((row, idx) => {
          const isOverall = idx === grades.length;
          return (
            <div
              key={row.gradeLevel}
              style={{
                border: isOverall ? '1.5px solid var(--accent-border)' : '1px solid var(--border)',
                background: isOverall ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                borderRadius: 10,
                padding: '0.6rem 0.7rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', gap: '0.4rem' }}>
                <div>
                  <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                    {row.gradeLevel}
                  </strong>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginLeft: '0.4rem' }}>
                    N = {row.examinees}
                  </span>
                </div>
                {row.examinees > 0 ? (
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 700,
                      padding: '0.14rem 0.45rem',
                      borderRadius: 999,
                      background:
                        row.mps >= 75
                          ? 'var(--green-bg)'
                          : row.mps >= 50
                            ? 'var(--amber-bg)'
                            : 'var(--red-bg)',
                      color:
                        row.mps >= 75
                          ? 'var(--green-text)'
                          : row.mps >= 50
                            ? 'var(--amber-text)'
                            : 'var(--red-text)',
                    }}
                  >
                    MPS {row.mps.toFixed(1)}% · {describeMps(row.mps)}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>No scans yet</span>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: '0.3rem',
                  fontSize: '0.74rem',
                }}
              >
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.28rem 0.4rem' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.66rem' }}>Mean</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{row.examinees > 0 ? row.meanScore.toFixed(2) : '—'}</strong>
                </div>
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.28rem 0.4rem' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.66rem' }}>SD</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{row.examinees > 0 ? row.stdDevScore.toFixed(2) : '—'}</strong>
                </div>
                <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 6, padding: '0.28rem 0.4rem' }}>
                  <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.66rem' }}>
                    {isOverall ? 'Mode' : 'Rank / Dev'}
                  </span>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {isOverall
                      ? row.modeLabel
                      : row.examinees > 0
                        ? `#${fmtRank(row.rank)} (${fmtDev(row.deviationFromOverallMean)})`
                        : '—'}
                  </strong>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
