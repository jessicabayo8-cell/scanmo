import { getQuestionOptions } from '../config/testSections';
import {
  AnswerOption,
  CornerQuad,
  Point2D,
  QuestionCount,
  TestSection,
  getAnswerOptions,
} from '../types';

/** Canonical coordinate width (1000) and per-form heights (compact for 20Q/25Q, 4R 1500 for 50Q). */
export const SHEET_WIDTH = 1000;
export const SHEET_HEIGHT = 1500;

export function getSheetHeight(questionCount: QuestionCount): number {
  if (questionCount === 20) return 1080;
  if (questionCount === 25) return 1200;
  return 1360;
}

/** Outer size & ring dimensions of each nested square fiducial marker in canonical units. */
export const FIDUCIAL_OUTER_SIZE = 60;
export const FIDUCIAL_WHITE_SIZE = 36;
export const FIDUCIAL_CORE_SIZE = 16;

export function getCanonicalFiducials(questionCount: QuestionCount): CornerQuad {
  const h = getSheetHeight(questionCount);
  return {
    tl: { x: 64, y: 64 },
    tr: { x: 936, y: 64 },
    bl: { x: 64, y: h - 64 },
    br: { x: 936, y: h - 64 },
  };
}

/** Canonical centers of the 4 corner fiducial markers (default 4R 50Q). */
export const CANONICAL_FIDUCIALS: CornerQuad = getCanonicalFiducials(50);

export interface BubbleSpec {
  question: number;
  option: AnswerOption;
  cx: number;
  cy: number;
  radius: number;
}

export interface RowSectionHeaderSpec {
  title?: string;
  titleY: number;
  headerY: number;
  options: readonly AnswerOption[];
  bubbleXs: readonly number[];
}

export interface QuestionRowSpec {
  question: number;
  labelX: number;
  y: number;
  colIndex: number;
  options: readonly AnswerOption[];
  bubbles: BubbleSpec[];
  sectionHeader?: RowSectionHeaderSpec;
}

export interface ColumnFrameSpec {
  x: number;
  y: number;
  width: number;
  height: number;
  headerY: number;
  sectionTitle?: string;
  sectionTitleY?: number;
  options: readonly AnswerOption[];
  firstRowIndex: number;
  rowCount: number;
  bubbleXs: readonly number[];
}

export interface IdBubbleSpec {
  columnIndex: number;
  digit: number;
  cx: number;
  cy: number;
  radius: number;
}

export interface SheetLayoutSpec {
  questionCount: QuestionCount;
  sheetHeight: number;
  includeOptionE: boolean;
  options: readonly AnswerOption[];
  bubbleRadius: number;
  rowHeight: number;
  labelFontSize: number;
  headerFontSize: number;
  columns: ColumnFrameSpec[];
  rows: QuestionRowSpec[];
  // Per-form Student ScanMO ID grid placement
  idPlacement: 'top-right' | 'grid-top-left';
  idColXs: readonly number[];
  idGrid: IdBubbleSpec[][];
  idBubbleRadius: number;
  idTitleY: number;
  idBoxY: number;
  idBoxHeight: number;
  idCenterX: number;
  idLabelX: number;
  idLabelFontSize: number;
}

export const SCANMO_ID_DIGITS = 5;

function buildIdGrid(
  colXs: readonly number[],
  firstY: number,
  stepY: number,
  radius: number,
): IdBubbleSpec[][] {
  return Array.from({ length: SCANMO_ID_DIGITS }, (_, colIdx) =>
    Array.from({ length: 10 }, (__, digit) => ({
      columnIndex: colIdx,
      digit,
      cx: colXs[colIdx],
      cy: firstY + digit * stepY,
      radius,
    })),
  );
}

/** Form Type markers aligned with the bottom fiducial baseline (y = sheetHeight - 64) so they are invariant to sheet height. */
export function getFormTypeMarkers(questionCount: QuestionCount) {
  const cy = getSheetHeight(questionCount) - 64;
  return {
    bitA: { cx: 690, cy, size: 13 },
    bitB: { cx: 716, cy, size: 13 },
    bitE: { cx: 742, cy, size: 13 },
  } as const;
}

export const FORM_TYPE_MARKERS = getFormTypeMarkers(50);

export function getFormCodeBits(questionCount: QuestionCount): [boolean, boolean] {
  if (questionCount === 20) return [true, false];
  if (questionCount === 25) return [false, true];
  return [true, true];
}

export function decodeFormCodeBits(bitAFilled: boolean, bitBFilled: boolean): QuestionCount | null {
  if (bitAFilled && !bitBFilled) return 20;
  if (!bitAFilled && bitBFilled) return 25;
  if (bitAFilled && bitBFilled) return 50;
  return null;
}

/**
 * Computes pixel-faithful ZipGrade-style 4R (1000 x 1500) coordinates
 * with strict non-overlapping bounding boxes for 20, 25, and 50 questions.
 */
export function getSheetLayout(
  questionCount: QuestionCount,
  includeOptionE = false,
  sections?: TestSection[],
): SheetLayoutSpec {
  const options = getAnswerOptions(includeOptionE);

  // ─────────────────────────── 20 & 25 QUESTIONS (WITH SCANMO ID + NON-OVERLAPPING 2-COL) ───────────────────────────
  if (questionCount === 20 || questionCount === 25) {
    const sheetHeight = getSheetHeight(questionCount);

    // Left column (x=112..330): 5-digit Student ScanMO ID + Directions below
    const idColXs = [150, 188, 226, 264, 302] as const;
    const idBubbleRadius = questionCount === 20 ? 12.5 : 13;
    const idStepY = questionCount === 20 ? 38 : 42;
    const idGrid = buildIdGrid(idColXs, 322, idStepY, idBubbleRadius);

    // Right area (x=354..892): 2 spacious non-overlapping question columns
    const colXs = [354, 632] as const;
    const colWidth = 258;
    const midSplit = questionCount === 20 ? 10 : 13;

    // Choose split point: if sections exist, pick section boundary closest to midSplit (within [6..16])
    let splitAfter = midSplit;
    if (sections && sections.length >= 2) {
      let bestDist = Infinity;
      for (const sec of sections) {
        if (sec.endQuestion >= 5 && sec.endQuestion <= questionCount - 4) {
          const dist = Math.abs(sec.endQuestion - midSplit);
          if (dist < bestDist) {
            bestDist = dist;
            splitAfter = sec.endQuestion;
          }
        }
      }
    }

    const colQuestionLists: number[][] = [
      Array.from({ length: splitAfter }, (_, i) => i + 1),
      Array.from({ length: questionCount - splitAfter }, (_, i) => splitAfter + i + 1),
    ];

    const getSecForQ = (q: number): TestSection | undefined =>
      sections?.find((s) => q >= s.startQuestion && q <= s.endQuestion);

    // Count mid-column section header gaps (each adds 54px before that row)
    const MID_SEC_GAP = 54;
    const countMidGaps = (qs: number[]): number => {
      let gaps = 0;
      for (let i = 1; i < qs.length; i++) {
        const prevSec = getSecForQ(qs[i - 1]);
        const curSec = getSecForQ(qs[i]);
        if (curSec && curSec.id !== prevSec?.id) gaps++;
      }
      return gaps;
    };

    const firstRowY = 306;
    const maxBottomY = sheetHeight - 98;
    const availH = maxBottomY - firstRowY;

    const maxUnits = Math.max(
      ...colQuestionLists.map((qs) => {
        const gaps = countMidGaps(qs);
        return Math.max(1, qs.length - 1) + (gaps * MID_SEC_GAP) / 44;
      }),
    );

    const rowStepY = Math.max(
      34,
      Math.min(questionCount === 20 ? 54 : 49, Math.floor((availH - Math.max(...colQuestionLists.map(countMidGaps)) * MID_SEC_GAP) / Math.max(1, Math.max(...colQuestionLists.map((q) => q.length)) - 1))),
    );
    void maxUnits;

    const maxOptInSheet = Math.max(
      4,
      ...Array.from({ length: questionCount }, (_, i) => getQuestionOptions(i + 1, includeOptionE, sections).length),
    );
    const bubbleRadius = Math.max(
      12.5,
      Math.min(maxOptInSheet >= 6 ? 15.5 : 18.5, Math.floor(rowStepY * 0.37)),
    );

    const makeColBubbleXs = (colX: number, nOpts: number): number[] => {
      const firstBx = colX + 54;
      const stepX = nOpts >= 6 ? 37 : nOpts === 5 ? 43 : nOpts === 2 ? 52 : 48;
      return Array.from({ length: nOpts }, (_, i) => firstBx + i * stepX);
    };

    const columns: ColumnFrameSpec[] = [];
    const rows: QuestionRowSpec[] = [];
    let runningIdx = 0;

    colQuestionLists.forEach((qs, colIdx) => {
      const colX = colXs[colIdx];
      const labelX = colX + 26;
      const firstQ = qs[0];
      const firstSec = getSecForQ(firstQ);
      const firstOpts = getQuestionOptions(firstQ, includeOptionE, sections);
      const firstBubbleXs = makeColBubbleXs(colX, firstOpts.length);

      columns.push({
        x: colX,
        y: 250,
        width: colWidth,
        height: availH + 40,
        headerY: 274,
        sectionTitle: firstSec?.title,
        sectionTitleY: 250,
        options: firstOpts,
        firstRowIndex: runningIdx,
        rowCount: qs.length,
        bubbleXs: firstBubbleXs,
      });

      let curY = firstRowY;
      qs.forEach((qNum, rowInCol) => {
        const qOpts = getQuestionOptions(qNum, includeOptionE, sections);
        const curSec = getSecForQ(qNum);
        const prevSec = rowInCol > 0 ? getSecForQ(qs[rowInCol - 1]) : undefined;
        const isMidNewSection = rowInCol > 0 && curSec && curSec.id !== prevSec?.id;

        if (isMidNewSection) {
          curY += MID_SEC_GAP;
        }

        const bubbleXs = makeColBubbleXs(colX, qOpts.length);
        const sectionHeader: RowSectionHeaderSpec | undefined =
          rowInCol === 0
            ? {
                title: firstSec?.title,
                titleY: 250,
                headerY: 274,
                options: firstOpts,
                bubbleXs: firstBubbleXs,
              }
            : isMidNewSection
              ? {
                  title: curSec?.title,
                  titleY: curY - 46,
                  headerY: curY - 24,
                  options: qOpts,
                  bubbleXs,
                }
              : undefined;

        rows.push({
          question: qNum,
          labelX,
          y: curY,
          colIndex: colIdx,
          options: qOpts,
          sectionHeader,
          bubbles: qOpts.map((option, optIdx) => ({
            question: qNum,
            option,
            cx: bubbleXs[optIdx] ?? bubbleXs[bubbleXs.length - 1],
            cy: curY,
            radius: bubbleRadius,
          })),
        });

        curY += rowStepY;
        runningIdx++;
      });
    });

    rows.sort((a, b) => a.question - b.question);

    return {
      questionCount,
      sheetHeight,
      includeOptionE,
      options,
      bubbleRadius,
      rowHeight: rowStepY,
      labelFontSize: maxOptInSheet >= 6 ? 19 : 21,
      headerFontSize: maxOptInSheet >= 6 ? 19 : 21,
      columns,
      rows,
      idPlacement: 'grid-top-left',
      idColXs,
      idGrid,
      idBubbleRadius,
      idTitleY: 248,
      idBoxY: 258,
      idBoxHeight: 40,
      idCenterX: 226,
      idLabelX: 118,
      idLabelFontSize: 15,
    };
  }

  // ─────────────────────────── 60 / 70 / 80 / 90 / 100 QUESTIONS ───────────────────────────
  // Compact 4-column layout inside 1000 x 1360 (exact same A4 4-Up aspect ratio as 50Q).
  //   Col 0 (x=104..344): Top = 5-digit KeyPop ID, Bottom = Q1-10
  //   Col 1 (x=360..542), Col 2 (x=554..736), Col 3 (x=748..930): remaining N-10 items
  if (questionCount >= 60) {
    const idColXs = [154, 192, 230, 268, 306] as const;
    const idBubbleRadius = 14;
    const idGrid = buildIdGrid(idColXs, 264, 42, idBubbleRadius);

    const botHeaderY = 724;
    const botFirstY = 762;
    const botRowStepY = 46;
    const col0X = 104;
    const col0Width = 240;
    const col0BubbleRadius = includeOptionE ? 15 : 16.5;
    const col0Xs = includeOptionE
      ? [col0X + 52, col0X + 95, col0X + 138, col0X + 181, col0X + 224]
      : [col0X + 58, col0X + 108, col0X + 158, col0X + 208];

    const rightStartXs = [360, 554, 748] as const;
    const rightColWidth = 182;
    const remaining = questionCount - 10;
    const basePerCol = Math.floor(remaining / 3);
    const extra = remaining % 3;
    const rightCounts = [
      basePerCol + (extra >= 1 ? 1 : 0),
      basePerCol + (extra >= 2 ? 1 : 0),
      basePerCol,
    ];
    const maxRightRows = Math.max(...rightCounts);
    const rightHeaderY = 216;
    const rightFirstY = 250;
    const rightRowStepY = Math.min(48, Math.floor(960 / Math.max(1, maxRightRows)));
    const rightBubbleRadius =
      maxRightRows >= 28
        ? includeOptionE
          ? 9.5
          : 10.5
        : maxRightRows >= 22
          ? includeOptionE
            ? 10.5
            : 11.5
          : includeOptionE
            ? 11.5
            : 12.5;

    const makeRightXs = (colX: number): number[] => {
      if (includeOptionE) {
        const gap = 27;
        return [colX + 48, colX + 48 + gap, colX + 48 + gap * 2, colX + 48 + gap * 3, colX + 48 + gap * 4];
      }
      const gap = 33;
      return [colX + 52, colX + 52 + gap, colX + 52 + gap * 2, colX + 52 + gap * 3];
    };

    const rightXsList = rightStartXs.map(makeRightXs);

    const columns: ColumnFrameSpec[] = [
      {
        x: col0X,
        y: botHeaderY - 16,
        width: col0Width,
        height: botRowStepY * 10 + 24,
        headerY: botHeaderY,
        options,
        firstRowIndex: 0,
        rowCount: 10,
        bubbleXs: col0Xs,
      },
    ];

    let runningStart = 10;
    rightCounts.forEach((cnt, rIdx) => {
      columns.push({
        x: rightStartXs[rIdx],
        y: rightHeaderY - 16,
        width: rightColWidth,
        height: rightRowStepY * cnt + 28,
        headerY: rightHeaderY,
        options,
        firstRowIndex: runningStart,
        rowCount: cnt,
        bubbleXs: rightXsList[rIdx],
      });
      runningStart += cnt;
    });

    const rows: QuestionRowSpec[] = [];
    for (let i = 0; i < 10; i++) {
      const qNum = i + 1;
      const qOpts = getQuestionOptions(qNum, includeOptionE, sections);
      const y = botFirstY + i * botRowStepY;
      rows.push({
        question: qNum,
        labelX: col0X + 30,
        y,
        colIndex: 0,
        options: qOpts,
        bubbles: qOpts.map((option, optIdx) => ({
          question: qNum,
          option,
          cx: col0Xs[optIdx] ?? col0Xs[col0Xs.length - 1],
          cy: y,
          radius: col0BubbleRadius,
        })),
      });
    }

    let qCursor = 11;
    rightCounts.forEach((cnt, rIdx) => {
      const colX = rightStartXs[rIdx];
      const xs = rightXsList[rIdx];
      for (let r = 0; r < cnt; r++) {
        const qNum = qCursor++;
        const qOpts = getQuestionOptions(qNum, includeOptionE, sections);
        const y = rightFirstY + r * rightRowStepY;
        rows.push({
          question: qNum,
          labelX: colX + 24,
          y,
          colIndex: rIdx + 1,
          options: qOpts,
          bubbles: qOpts.map((option, optIdx) => ({
            question: qNum,
            option,
            cx: xs[optIdx] ?? xs[xs.length - 1],
            cy: y,
            radius: rightBubbleRadius,
          })),
        });
      }
    });

    return {
      questionCount,
      sheetHeight: getSheetHeight(questionCount),
      includeOptionE,
      options,
      bubbleRadius: rightBubbleRadius,
      rowHeight: rightRowStepY,
      labelFontSize: maxRightRows >= 27 ? 15 : 17,
      headerFontSize: 19,
      columns,
      rows,
      idPlacement: 'grid-top-left',
      idColXs,
      idGrid,
      idBubbleRadius,
      idTitleY: 194,
      idBoxY: 204,
      idBoxHeight: 28,
      idCenterX: 230,
      idLabelX: 130,
      idLabelFontSize: 18,
    };
  }

  // ─────────────────────────── 50 QUESTIONS ───────────────────────────
  // Exact ZipGrade 50Q 3×2 grid with clean margins:
  //   Left margin (x=28..96): Key Version (top) | Teachers note (bottom)
  //   Right margin (x=924..974): Students note (top)
  //   Center columns:
  //     Col 0 (x=114..364): Top = Student ScanMO ID, Bottom = Q1-10
  //     Col 1 (x=384..636): Top = Q11-20, Bottom = Q21-30
  //     Col 2 (x=654..906): Top = Q31-40, Bottom = Q41-50

  // ID grid: title at y=196, boxes at y=206..234 (height 28), larger 14.5px bubbles
  const idColXs = [168, 208, 248, 288, 328] as const;
  const idBubbleRadius = 14.5;
  const idGrid = buildIdGrid(idColXs, 268, 43, idBubbleRadius); // digits 0..9 end at y=655 (bottom=669.5)

  const bubbleRadius = includeOptionE ? 16 : 17.5;
  const topRowStepY = 43;
  const botRowStepY = 47;

  const topHeaderY = 232;
  const topFirstY = 268; // matches ID digit 0..9

  const botHeaderY = 732;
  const botFirstY = 770; // Q10/30/50 at 770 + 9*47 = 1193 (bottom 1210.5)

  const colStarts = [114, 384, 654] as const;

  const makeBubbleXs = (colX: number): number[] => {
    if (includeOptionE) {
      const gap = 45;
      return [colX + 54, colX + 54 + gap, colX + 54 + gap * 2, colX + 54 + gap * 3, colX + 54 + gap * 4];
    }
    const gap = 52;
    return [colX + 60, colX + 60 + gap, colX + 60 + gap * 2, colX + 60 + gap * 3];
  };

  const col0Xs = makeBubbleXs(colStarts[0]);
  const col1Xs = makeBubbleXs(colStarts[1]);
  const col2Xs = makeBubbleXs(colStarts[2]);

  const colWidth = 248;

  const columns: ColumnFrameSpec[] = [
    // Q1-10 bottom-left
    {
      x: colStarts[0],
      y: botHeaderY - 16,
      width: colWidth,
      height: botRowStepY * 10 + 26,
      headerY: botHeaderY,
      options,
      firstRowIndex: 0,
      rowCount: 10,
      bubbleXs: col0Xs,
    },
    // Q11-20 top-mid
    {
      x: colStarts[1],
      y: topHeaderY - 16,
      width: colWidth,
      height: topRowStepY * 10 + 26,
      headerY: topHeaderY,
      options,
      firstRowIndex: 10,
      rowCount: 10,
      bubbleXs: col1Xs,
    },
    // Q21-30 bottom-mid
    {
      x: colStarts[1],
      y: botHeaderY - 16,
      width: colWidth,
      height: botRowStepY * 10 + 26,
      headerY: botHeaderY,
      options,
      firstRowIndex: 20,
      rowCount: 10,
      bubbleXs: col1Xs,
    },
    // Q31-40 top-right
    {
      x: colStarts[2],
      y: topHeaderY - 16,
      width: colWidth,
      height: topRowStepY * 10 + 26,
      headerY: topHeaderY,
      options,
      firstRowIndex: 30,
      rowCount: 10,
      bubbleXs: col2Xs,
    },
    // Q41-50 bottom-right
    {
      x: colStarts[2],
      y: botHeaderY - 16,
      width: colWidth,
      height: botRowStepY * 10 + 26,
      headerY: botHeaderY,
      options,
      firstRowIndex: 40,
      rowCount: 10,
      bubbleXs: col2Xs,
    },
  ];

  const rows: QuestionRowSpec[] = Array.from({ length: 50 }, (_, i) => {
    let colIndex: number;
    let rowInGroup: number;
    let xs: number[];
    let baseY: number;
    let stepY: number;
    let labelXOffset: number;

    if (i < 10) {
      colIndex = 0; rowInGroup = i; xs = col0Xs; baseY = botFirstY; stepY = botRowStepY; labelXOffset = colStarts[0] + 34;
    } else if (i < 20) {
      colIndex = 1; rowInGroup = i - 10; xs = col1Xs; baseY = topFirstY; stepY = topRowStepY; labelXOffset = colStarts[1] + 34;
    } else if (i < 30) {
      colIndex = 2; rowInGroup = i - 20; xs = col1Xs; baseY = botFirstY; stepY = botRowStepY; labelXOffset = colStarts[1] + 34;
    } else if (i < 40) {
      colIndex = 3; rowInGroup = i - 30; xs = col2Xs; baseY = topFirstY; stepY = topRowStepY; labelXOffset = colStarts[2] + 34;
    } else {
      colIndex = 4; rowInGroup = i - 40; xs = col2Xs; baseY = botFirstY; stepY = botRowStepY; labelXOffset = colStarts[2] + 34;
    }

    const qNum = i + 1;
    const qOpts = getQuestionOptions(qNum, includeOptionE, sections);
    const y = baseY + rowInGroup * stepY;
    return {
      question: qNum,
      labelX: labelXOffset,
      y,
      colIndex,
      options: qOpts,
      bubbles: qOpts.map((option, optIdx) => ({
        question: qNum,
        option,
        cx: xs[optIdx] ?? xs[xs.length - 1],
        cy: y,
        radius: bubbleRadius,
      })),
    };
  });

  return {
    questionCount,
    sheetHeight: getSheetHeight(50),
    includeOptionE,
    options,
    bubbleRadius,
    rowHeight: botRowStepY,
    labelFontSize: 23,
    headerFontSize: 26,
    columns,
    rows,
    idPlacement: 'grid-top-left',
    idColXs,
    idGrid,
    idBubbleRadius,
    idTitleY: 196,
    idBoxY: 206,
    idBoxHeight: 28,
    idCenterX: 248,
    idLabelX: 142,
    idLabelFontSize: 19,
  };
}

export function getCanonicalCornersArray(): Point2D[] {
  return [
    CANONICAL_FIDUCIALS.tl,
    CANONICAL_FIDUCIALS.tr,
    CANONICAL_FIDUCIALS.br,
    CANONICAL_FIDUCIALS.bl,
  ];
}
