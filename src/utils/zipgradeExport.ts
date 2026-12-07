import { AnswerKey, QuestionCount, SavedScanResult } from '../types';

export type ZipGradeCsvFormat = 'full' | 'standard' | 'item-analysis' | 'class-summary';

export interface QuizStatistics {
  paperCount: number;
  questionCount: number;
  possiblePoints: number;
  minScore: number;
  maxScore: number;
  avgScore: number;
  medianScore: number;
  modeLabel: string;
  stdDevScore: number;
  mps: number;
  minPercent: number;
  maxPercent: number;
  avgPercent: number;
  medianPercent: number;
  modePercentLabel: string;
  stdDevPercent: number;
}

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function stdDev(values: number[], mean: number): number {
  if (values.length === 0) return 0;
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / values.length;
  return Math.sqrt(variance);
}

function computeModeLabel(values: number[], decimals = 0): string {
  if (values.length === 0) return '—';
  const freq = new Map<number, number>();
  let maxFreq = 0;
  for (const raw of values) {
    const v = decimals > 0 ? Number(raw.toFixed(decimals)) : raw;
    const c = (freq.get(v) ?? 0) + 1;
    freq.set(v, c);
    if (c > maxFreq) maxFreq = c;
  }
  if (maxFreq <= 1) return 'No Mode';
  const modes = Array.from(freq.entries())
    .filter(([, c]) => c === maxFreq)
    .map(([v]) => v)
    .sort((a, b) => a - b);
  return modes.length <= 3
    ? modes.map((m) => (decimals > 0 ? m.toFixed(decimals) : String(m))).join(', ')
    : `${modes.slice(0, 3).map((m) => (decimals > 0 ? m.toFixed(decimals) : String(m))).join(', ')} (+${modes.length - 3})`;
}

export function computeQuizStatistics(
  results: SavedScanResult[],
  questionCount: QuestionCount,
): QuizStatistics {
  if (results.length === 0) {
    return {
      paperCount: 0,
      questionCount,
      possiblePoints: questionCount,
      minScore: 0,
      maxScore: 0,
      avgScore: 0,
      medianScore: 0,
      modeLabel: '—',
      stdDevScore: 0,
      mps: 0,
      minPercent: 0,
      maxPercent: 0,
      avgPercent: 0,
      medianPercent: 0,
      modePercentLabel: '—',
      stdDevPercent: 0,
    };
  }

  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const percents = results
    .map((r) => (r.total > 0 ? (r.score / r.total) * 100 : r.percentage))
    .sort((a, b) => a - b);

  const sumS = scores.reduce((a, b) => a + b, 0);
  const sumTotals = results.reduce((a, r) => a + (r.total > 0 ? r.total : questionCount), 0);
  const sumP = percents.reduce((a, b) => a + b, 0);
  const avgScore = sumS / scores.length;
  const avgPercent = sumP / percents.length;
  const mps = sumTotals > 0 ? (sumS / sumTotals) * 100 : 0;

  return {
    paperCount: results.length,
    questionCount,
    possiblePoints: questionCount,
    minScore: scores[0],
    maxScore: scores[scores.length - 1],
    avgScore,
    medianScore: median(scores),
    modeLabel: computeModeLabel(scores, 0),
    stdDevScore: stdDev(scores, avgScore),
    mps,
    minPercent: percents[0],
    maxPercent: percents[percents.length - 1],
    avgPercent,
    medianPercent: median(percents),
    modePercentLabel: computeModeLabel(percents, 1),
    stdDevPercent: stdDev(percents, avgPercent),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeQuizFilename(quizName: string): string {
  const cleaned = quizName.trim().replace(/[<>:"/\\|?*]+/g, '_');
  return cleaned || 'KeyPop-Quiz';
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateYmd(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function formatDateTimeYmdHms(date: Date): string {
  return `${formatDateYmd(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function resolveQuizCreatedDate(quizCreated: string | undefined, results: SavedScanResult[]): string {
  if (quizCreated) {
    const parsed = Date.parse(quizCreated);
    if (!Number.isNaN(parsed)) return formatDateYmd(new Date(parsed));
  }
  const timestamps = results
    .map((r) => Date.parse(r.timestamp))
    .filter((ms) => !Number.isNaN(ms));
  if (timestamps.length > 0) {
    return formatDateYmd(new Date(Math.min(...timestamps)));
  }
  return formatDateYmd(new Date());
}

function triggerCsvDownload(filename: string, rows: Array<Array<string | number>>) {
  const csv = '\uFEFF' + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports graded results in exact ZipGrade CSV formats & filenames
 * (e.g. `quiz-{QuizName}-full.csv` with QuizName, QuizClass, FirstName, LastName,
 * StudentID, CustomID, Earned Points, Possible Points, PercentCorrect,
 * QuizCreated, DataExported, Key Version, Stu1, PriKey1, Points1, Mark1, ...).
 */
export function exportZipGradeCsv(
  format: ZipGradeCsvFormat,
  results: SavedScanResult[],
  quizName: string,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  quizCreated?: string,
  keyVersion = 'A',
) {
  if (results.length === 0) return;
  const safeQuiz = sanitizeQuizFilename(quizName);

  if (format === 'full' || format === 'standard') {
    const maxQ = Math.max(questionCount, ...results.map((r) => r.questionCount || r.total));
    const baseHeaders = [
      'QuizName',
      'QuizClass',
      'FirstName',
      'LastName',
      'StudentID',
      'CustomID',
      'Earned Points',
      'Possible Points',
      'PercentCorrect',
    ];

    if (format === 'standard') {
      const headers = [...baseHeaders, 'Timestamp', 'Status'];
      const rows = results.map((r) => {
        const pct = r.total > 0 ? Number(((r.score / r.total) * 100).toFixed(1)) : 0;
        return [
          r.testTitle || quizName,
          r.quizClass || r.section || 'Unassigned',
          r.firstName || r.fullName,
          r.lastName || '',
          r.scanmoId === '—' ? '' : r.scanmoId,
          r.lrn === '—' ? '' : r.lrn,
          r.score,
          r.total,
          pct,
          r.timestamp,
          r.status,
        ];
      });
      triggerCsvDownload(`quiz-${safeQuiz}-standard.csv`, [headers, ...rows]);
      return;
    }

    const itemHeaders = Array.from({ length: maxQ }, (_, i) => {
      const q = i + 1;
      return [`Stu${q}`, `PriKey${q}`, `Points${q}`, `Mark${q}`];
    }).flat();

    const headers = [
      ...baseHeaders,
      'QuizCreated',
      'DataExported',
      'Key Version',
      ...itemHeaders,
    ];

    const createdDate = resolveQuizCreatedDate(quizCreated, results);
    const exportedAt = formatDateTimeYmdHms(new Date());
    const version = keyVersion || 'A';

    const rows = results.map((r) => {
      const pct = r.total > 0 ? Number(((r.score / r.total) * 100).toFixed(1)) : 0;
      const base = [
        r.testTitle || quizName,
        r.quizClass || r.section || 'Unassigned',
        r.firstName || r.fullName,
        r.lastName || '',
        r.scanmoId === '—' ? '' : r.scanmoId,
        r.lrn === '—' ? '' : r.lrn,
        r.score,
        r.total,
        pct,
        createdDate,
        exportedAt,
        version,
      ];

      const qCells = Array.from({ length: maxQ }, (_, idx) => {
        const qNum = idx + 1;
        const item = r.readouts.find((ro) => ro.question === qNum);
        const priKey = answerKey[qNum] ?? item?.correct ?? '';
        if (qNum > r.total) return ['', priKey, '', ''];

        let stu = '';
        if (item) {
          if (item.status === 'ambiguous') stu = 'MULTI';
          else if (item.status !== 'blank') stu = item.selected ?? '';
        }
        const isCorrect =
          item?.status === 'correct' ||
          (Boolean(stu) && Boolean(priKey) && stu === priKey);
        return [stu, priKey, isCorrect ? 1 : 0, isCorrect ? 'C' : 'X'];
      }).flat();

      return [...base, ...qCells];
    });

    triggerCsvDownload(`quiz-${safeQuiz}-full.csv`, [headers, ...rows]);
    return;
  }

  if (format === 'item-analysis') {
    const headers = [
      'Question',
      'CorrectAnswer',
      'TotalPapers',
      'CorrectCount',
      'PercentCorrect',
      'A_Count',
      'B_Count',
      'C_Count',
      'D_Count',
      'Blank_Count',
      'Multi_Count',
    ];

    const rows = Array.from({ length: questionCount }, (_, idx) => {
      const q = idx + 1;
      let correct = 0;
      let a = 0;
      let b = 0;
      let c = 0;
      let d = 0;
      let blank = 0;
      let multi = 0;

      for (const r of results) {
        const item = r.readouts.find((ro) => ro.question === q);
        if (!item) continue;
        if (item.status === 'correct') correct++;
        if (item.status === 'blank') blank++;
        else if (item.status === 'ambiguous') multi++;
        else if (item.selected === 'A') a++;
        else if (item.selected === 'B') b++;
        else if (item.selected === 'C') c++;
        else if (item.selected === 'D') d++;
      }

      const pct = ((correct / results.length) * 100).toFixed(1);
      return [q, answerKey[q] ?? '', results.length, correct, pct, a, b, c, d, blank, multi];
    });

    triggerCsvDownload(`quiz-${safeQuiz}-item-analysis.csv`, [headers, ...rows]);
    return;
  }

  // class-summary
  const byClass = new Map<string, SavedScanResult[]>();
  for (const r of results) {
    const cls = r.quizClass || r.section || 'Unassigned';
    const arr = byClass.get(cls) ?? [];
    arr.push(r);
    byClass.set(cls, arr);
  }

  const headers = [
    'QuizClass',
    'GradeLevel',
    'Section',
    'Papers',
    'MinScore',
    'MaxScore',
    'AverageScore',
    'AveragePercent',
    'MedianScore',
  ];

  const rows = Array.from(byClass.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cls, list]) => {
      const stats = computeQuizStatistics(list, questionCount);
      return [
        cls,
        list[0]?.gradeLevel || '',
        list[0]?.section || cls,
        list.length,
        stats.minScore,
        stats.maxScore,
        stats.avgScore.toFixed(1),
        stats.avgPercent.toFixed(1),
        stats.medianScore.toFixed(1),
      ];
    });

  triggerCsvDownload(`quiz-${safeQuiz}-class-summary.csv`, [headers, ...rows]);
}
