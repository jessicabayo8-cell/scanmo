import { AnswerKey, QuestionCount, SavedScanResult } from '../types';

export interface ItemMasteryStat {
  question: number;
  correctOption: string;
  correctCount: number;
  totalCount: number;
  upperCorrect: number;
  lowerCorrect: number;
  groupSize27: number;
  difficultyIndex: number;
  difficultyInterpretation: 'Easy' | 'Average' | 'Difficult';
  discriminationIndex: number;
  discriminationInterpretation: 'Very Good' | 'Good Item' | 'Marginal Question' | 'Poor Question';
  recommendation: 'Accept the Item' | 'Revise the Item' | 'Reject the Item';
  masteryPercent: number;
  isLeastMastered: boolean;
  remark: 'Mastered' | 'Nearly Mastered' | 'Least Mastered';
}

export interface SectionMpsLmsReport {
  sectionName: string;
  studentCount: number;
  meanScore: number;
  stdDev: number;
  mps: number; // Mean Percentage Score (%)
  mpsDescriptive: string;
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

export function describeMps(mps: number): string {
  if (mps >= 96) return 'Mastered';
  if (mps >= 86) return 'Closely Approximating Mastery';
  if (mps >= 66) return 'Moving Towards Mastery';
  if (mps >= 35) return 'Average';
  if (mps >= 15) return 'Low';
  return 'Very Low';
}

export function interpretDifficulty(p: number): 'Easy' | 'Average' | 'Difficult' {
  if (p >= 0.76) return 'Easy';
  if (p >= 0.26) return 'Average';
  return 'Difficult';
}

export function interpretDiscrimination(
  d: number,
): 'Very Good' | 'Good Item' | 'Marginal Question' | 'Poor Question' {
  if (d >= 0.35) return 'Very Good';
  if (d >= 0.25) return 'Good Item';
  if (d >= 0.15) return 'Marginal Question';
  return 'Poor Question';
}

export function evaluateItemRecommendation(
  p: number,
  d: number,
): 'Accept the Item' | 'Revise the Item' | 'Reject the Item' {
  if (d >= 0.25 && p >= 0.20 && p <= 0.85) return 'Accept the Item';
  if (d >= 0.15 || (d >= 0.25 && (p < 0.20 || p > 0.85))) return 'Revise the Item';
  return 'Reject the Item';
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
  const variance =
    n > 0 ? scores.reduce((acc, s) => acc + Math.pow(s - meanScore, 2), 0) / n : 0;
  const stdDev = Math.sqrt(variance);
  const mps = questionCount > 0 ? (meanScore / questionCount) * 100 : 0;
  const highestScore = n > 0 ? Math.max(...scores) : 0;
  const lowestScore = n > 0 ? Math.min(...scores) : 0;
  const passingCount = groupResults.filter((r) => r.percentage >= 75).length;
  const passingRate = n > 0 ? (passingCount / n) * 100 : 0;

  // Kelley 27% Upper & Lower Groups sorted by total score descending
  const sortedByScore = [...groupResults].sort((a, b) => b.score - a.score);
  const groupSize27 = n >= 4 ? Math.max(1, Math.round(n * 0.27)) : Math.max(1, Math.floor(n / 2));
  const upperGroup = n >= 2 ? sortedByScore.slice(0, groupSize27) : sortedByScore;
  const lowerGroup = n >= 2 ? sortedByScore.slice(Math.max(0, n - groupSize27)) : [];

  const items: ItemMasteryStat[] = [];
  for (let q = 1; q <= questionCount; q++) {
    let correctCount = 0;
    for (const r of groupResults) {
      const ro = r.readouts.find((item) => item.question === q);
      if (ro?.status === 'correct') correctCount++;
    }

    let upperCorrect = 0;
    for (const r of upperGroup) {
      const ro = r.readouts.find((item) => item.question === q);
      if (ro?.status === 'correct') upperCorrect++;
    }

    let lowerCorrect = 0;
    for (const r of lowerGroup) {
      const ro = r.readouts.find((item) => item.question === q);
      if (ro?.status === 'correct') lowerCorrect++;
    }

    const denom27 = Math.max(1, upperGroup.length);
    const difficultyIndex =
      n >= 4 && lowerGroup.length > 0
        ? (upperCorrect + lowerCorrect) / (upperGroup.length + lowerGroup.length)
        : n > 0
          ? correctCount / n
          : 0;
    const discriminationIndex =
      n >= 2 && lowerGroup.length > 0 ? (upperCorrect - lowerCorrect) / denom27 : 0;

    const masteryPercent = n > 0 ? (correctCount / n) * 100 : 0;
    const remark = classifyMastery(masteryPercent);

    items.push({
      question: q,
      correctOption: answerKey[q] ?? '—',
      correctCount,
      totalCount: n,
      upperCorrect,
      lowerCorrect,
      groupSize27: denom27,
      difficultyIndex,
      difficultyInterpretation: interpretDifficulty(difficultyIndex),
      discriminationIndex,
      discriminationInterpretation: interpretDiscrimination(discriminationIndex),
      recommendation: evaluateItemRecommendation(difficultyIndex, discriminationIndex),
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
    stdDev,
    mps,
    mpsDescriptive: describeMps(mps),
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
