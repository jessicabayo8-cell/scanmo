import { AnswerKey, MappedItemCompetency, QuestionCount, SavedScanResult } from '../types';

export interface ItemMasteryStat {
  question: number;
  correctOption: string;
  learningCompetency: string;
  questionText?: string;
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

export interface LeastMasteredPlanRow {
  learningCompetency: string;
  itemNumbers: number[];
  questionSamples: Array<{ question: number; text: string }>;
  percentCorrect: number;
  possibleReason: string;
  intervention: string;
  date: string;
  remarks: string;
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
  if (mps >= 35) return 'Average Mastery';
  if (mps >= 15) return 'Low Mastery';
  if (mps >= 5) return 'Very Low Mastery';
  return 'Absolutely No Mastery';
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
  itemCompetencies?: Record<number, MappedItemCompetency>,
  subject?: string,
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
    const keyRecord = answerKey as unknown as Record<string, string | undefined>;
    const readoutCorrect = groupResults
      .map((r) => r.readouts.find((ro) => ro.question === q)?.correct)
      .find((c): c is NonNullable<typeof c> => Boolean(c));
    const resolvedKey =
      (answerKey[q] ?? keyRecord[String(q)] ?? readoutCorrect ?? '').toString().trim() || '—';

    const mapped = itemCompetencies?.[q];
    const cleanSubject = subject?.trim();
    const learningCompetency =
      mapped?.competency?.trim() ||
      (cleanSubject
        ? `${cleanSubject} Competency — Item #${q} (Key: ${resolvedKey})`
        : `Assessment Competency — Item #${q} (Key: ${resolvedKey})`);

    items.push({
      question: q,
      correctOption: resolvedKey,
      learningCompetency,
      questionText: mapped?.questionText,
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
      isLeastMastered: masteryPercent < 75,
      remark,
    });
  }

  // Auto-detect Least Mastered Skills (all items below 75% mastery, or bottom 5 lowest if all >= 75%)
  const sortedAsc = [...items].sort((a, b) => a.masteryPercent - b.masteryPercent || a.question - b.question);
  const belowMastery = sortedAsc.filter((i) => i.masteryPercent < 75);
  const leastMasteredItems = (belowMastery.length > 0 ? belowMastery : sortedAsc.slice(0, 5)).map((item) => ({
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
  itemCompetencies?: Record<number, MappedItemCompetency>,
  subject?: string,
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
    .map(([secName, list]) =>
      computeGroupMpsLms(secName, list, questionCount, answerKey, itemCompetencies, subject),
    );

  const overall = computeGroupMpsLms(
    'All Sections (Overall)',
    results,
    questionCount,
    answerKey,
    itemCompetencies,
    subject,
  );
  return { overall, sections };
}

function buildSmartReasonAndIntervention(
  competency: string,
  pct: number,
  itemNums: number[],
): { possibleReason: string; intervention: string; date: string; remarks: string } {
  const cleanComp = competency.replace(/\s*\(Key:\s*[A-E—]+\)\s*/gi, '').trim();
  const shortComp = cleanComp.length > 110 ? `${cleanComp.slice(0, 107)}...` : cleanComp;
  const itemLabel = itemNums.length === 1 ? `Item #${itemNums[0]}` : `Items #${itemNums.join(', #')}`;

  if (pct < 35) {
    return {
      possibleReason: `Low mastery (${pct.toFixed(1)}% in ${itemLabel}) on "${shortComp}" due to weak foundational recall and difficulty applying the concept in test items.`,
      intervention: `Conduct a 30-min explicit reteach on "${shortComp}" using graphic organizers and 5 guided practice items within 3 school days (Target: >=75% post-test).`,
      date: 'Within 3 school days',
      remarks: 'Needs more time (Reteach)',
    };
  }
  if (pct < 55) {
    return {
      possibleReason: `Partial understanding (${pct.toFixed(1)}% in ${itemLabel}) on "${shortComp}"; learners recognized basic terms but chose distractors in application questions.`,
      intervention: `Facilitate a 20-min small-group error analysis and 5-item scaffolded drill on "${shortComp}" within 3 school days (Target: >=75% mastery).`,
      date: 'Within 3 school days',
      remarks: 'Needs remediation',
    };
  }
  return {
    possibleReason: `Approaching mastery (${pct.toFixed(1)}% in ${itemLabel}) on "${shortComp}"; minor misconceptions remain on higher-order items.`,
    intervention: `Run a 15-min peer-assisted review and 3-item formative quick-check on "${shortComp}" within 2 school days to reach >=75% mastery.`,
    date: 'Within 2 school days',
    remarks: 'For follow-up',
  };
}

/**
 * Aggregates below-mastery (<75%) items by Learning Competency and generates
 * SMART Possible Reasons, Interventions/Remediations, Target Dates, and Remarks.
 */
export function buildLeastMasteredInterventionRows(
  items: ItemMasteryStat[],
  masteryThreshold = 75,
): LeastMasteredPlanRow[] {
  const below = items.filter((it) => it.masteryPercent < masteryThreshold);
  const source =
    below.length > 0
      ? below
      : [...items].sort((a, b) => a.masteryPercent - b.masteryPercent).slice(0, 5);

  const grouped = new Map<string, ItemMasteryStat[]>();
  for (const it of source) {
    const key = it.learningCompetency;
    const arr = grouped.get(key) ?? [];
    arr.push(it);
    grouped.set(key, arr);
  }

  return Array.from(grouped.entries())
    .map(([comp, list]) => {
      const avgPct = list.reduce((acc, x) => acc + x.masteryPercent, 0) / list.length;
      const itemNumbers = list.map((x) => x.question).sort((a, b) => a - b);
      const questionSamples = list
        .filter((x) => Boolean(x.questionText?.trim()))
        .sort((a, b) => a.question - b.question)
        .map((x) => ({
          question: x.question,
          text: (x.questionText ?? '').trim(),
        }));
      const smart = buildSmartReasonAndIntervention(comp, avgPct, itemNumbers);
      const displayComp =
        comp.startsWith('Item #') || itemNumbers.length === 0
          ? comp
          : `${comp} (Item${itemNumbers.length > 1 ? 's' : ''} #${itemNumbers.join(', #')})`;

      return {
        learningCompetency: displayComp,
        itemNumbers,
        questionSamples,
        percentCorrect: avgPct,
        possibleReason: smart.possibleReason,
        intervention: smart.intervention,
        date: smart.date,
        remarks: smart.remarks,
      };
    })
    .sort((a, b) => a.percentCorrect - b.percentCorrect);
}
