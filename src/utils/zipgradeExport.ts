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
  stdDevScore: number;
  minPercent: number;
  maxPercent: number;
  avgPercent: number;
  medianPercent: number;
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
      stdDevScore: 0,
      minPercent: 0,
      maxPercent: 0,
      avgPercent: 0,
      medianPercent: 0,
      stdDevPercent: 0,
    };
  }

  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const percents = results
    .map((r) => (r.total > 0 ? (r.score / r.total) * 100 : r.percentage))
    .sort((a, b) => a - b);

  const sumS = scores.reduce((a, b) => a + b, 0);
  const sumP = percents.reduce((a, b) => a + b, 0);
  const avgScore = sumS / scores.length;
  const avgPercent = sumP / percents.length;

  return {
    paperCount: results.length,
    questionCount,
    possiblePoints: questionCount,
    minScore: scores[0],
    maxScore: scores[scores.length - 1],
    avgScore,
    medianScore: median(scores),
    stdDevScore: stdDev(scores, avgScore),
    minPercent: percents[0],
    maxPercent: percents[percents.length - 1],
    avgPercent,
    medianPercent: median(percents),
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
  return cleaned || 'ScanMO-Quiz';
}

function triggerCsvDownload(filename: string, rows: Array<Array<string | number>>) {
  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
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
 * StudentID, CustomID, Earned Points, Possible Points, PercentCorrect, Q1..QN).
 */
export function exportZipGradeCsv(
  format: ZipGradeCsvFormat,
  results: SavedScanResult[],
  quizName: string,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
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

    const headers =
      format === 'full'
        ? [...baseHeaders, ...Array.from({ length: maxQ }, (_, i) => `Q${i + 1}`)]
        : [...baseHeaders, 'Timestamp', 'Status'];

    const rows = results.map((r) => {
      const pct = r.total > 0 ? ((r.score / r.total) * 100).toFixed(1) : '0.0';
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
      ];

      if (format === 'standard') {
        return [...base, r.timestamp, r.status];
      }

      const qCells = Array.from({ length: maxQ }, (_, idx) => {
        const qNum = idx + 1;
        if (qNum > r.total) return '';
        const item = r.readouts.find((ro) => ro.question === qNum);
        if (!item) return '';
        if (item.status === 'blank') return '';
        if (item.status === 'ambiguous') return 'MULTI';
        return item.selected ?? '';
      });

      return [...base, ...qCells];
    });

    triggerCsvDownload(`quiz-${safeQuiz}-${format}.csv`, [headers, ...rows]);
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
