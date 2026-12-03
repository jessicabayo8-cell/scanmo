import { AnswerKey, QuestionCount, SavedScanResult } from '../types';

export interface ItemMasteryStat {
  question: number;
  correctOption: string;
  correctCount: number;
  totalCount: number;
  masteryPercent: number;
  isLeastMastered: boolean;
  remark: 'Mastered' | 'Nearly Mastered' | 'Least Mastered';
}

export interface SectionMpsLmsReport {
  sectionName: string;
  studentCount: number;
  meanScore: number;
  mps: number; // Mean Percentage Score (%)
  highestScore: number;
  lowestScore: number;
  passingCount: number;
  passingRate: number;
  items: ItemMasteryStat[];
  leastMasteredItems: ItemMasteryStat[];
  results: SavedScanResult[];
}

export function classifyMastery(pct: number): 'Mastered' | 'Nearly Mastered' | 'Least Mastered' {
  if (pct >= 75) return 'Mastered';
  if (pct >= 50) return 'Nearly Mastered';
  return 'Least Mastered';
}

export function computeGroupMpsLms(
  sectionName: string,
  groupResults: SavedScanResult[],
  questionCount: QuestionCount,
  answerKey: AnswerKey,
): SectionMpsLmsReport {
  const n = groupResults.length;
  const scores = groupResults.map((r) => r.score);
  const sum = scores.reduce((acc, s) => acc + s, 0);
  const meanScore = n > 0 ? sum / n : 0;
  const mps = questionCount > 0 ? (meanScore / questionCount) * 100 : 0;
  const highestScore = n > 0 ? Math.max(...scores) : 0;
  const lowestScore = n > 0 ? Math.min(...scores) : 0;
  const passingCount = groupResults.filter((r) => r.percentage >= 75).length;
  const passingRate = n > 0 ? (passingCount / n) * 100 : 0;

  const items: ItemMasteryStat[] = [];
  for (let q = 1; q <= questionCount; q++) {
    let correctCount = 0;
    for (const r of groupResults) {
      const ro = r.readouts.find((item) => item.question === q);
      if (ro?.status === 'correct') {
        correctCount++;
      }
    }
    const masteryPercent = n > 0 ? (correctCount / n) * 100 : 0;
    const remark = classifyMastery(masteryPercent);
    items.push({
      question: q,
      correctOption: answerKey[q] ?? '—',
      correctCount,
      totalCount: n,
      masteryPercent,
      isLeastMastered: masteryPercent < 50,
      remark,
    });
  }

  // Auto-detect Least Mastered Skills (all items < 50%, or bottom 5 lowest mastery if >= 50%)
  const sortedAsc = [...items].sort((a, b) => a.masteryPercent - b.masteryPercent || a.question - b.question);
  const belowHalf = sortedAsc.filter((i) => i.masteryPercent < 50);
  const leastMasteredItems = (belowHalf.length > 0 ? belowHalf : sortedAsc.slice(0, 5)).map((item) => ({
    ...item,
    isLeastMastered: true,
  }));

  return {
    sectionName,
    studentCount: n,
    meanScore,
    mps,
    highestScore,
    lowestScore,
    passingCount,
    passingRate,
    items,
    leastMasteredItems,
    results: [...groupResults].sort((a, b) =>
      (a.lastName || a.fullName).localeCompare(b.lastName || b.fullName),
    ),
  };
}

export function buildAllSectionsMpsLms(
  results: SavedScanResult[],
  questionCount: QuestionCount,
  answerKey: AnswerKey,
): { overall: SectionMpsLmsReport; sections: SectionMpsLmsReport[] } {
  const bySection = new Map<string, SavedScanResult[]>();
  for (const r of results) {
    const sec = (r.quizClass || r.section || 'General').trim() || 'General';
    const arr = bySection.get(sec) ?? [];
    arr.push(r);
    bySection.set(sec, arr);
  }

  const sections = Array.from(bySection.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([secName, list]) => computeGroupMpsLms(secName, list, questionCount, answerKey));

  const overall = computeGroupMpsLms('All Sections (Overall)', results, questionCount, answerKey);
  return { overall, sections };
}
