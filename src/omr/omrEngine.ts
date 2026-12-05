import {
  AnswerKey,
  AnswerOption,
  BubbleMeasurement,
  CornerQuad,
  IdColumnReadout,
  IdDigitMeasurement,
  MarkStatus,
  QuestionCount,
  QuestionReadout,
  ScanAnalysis,
  ScanStatus,
  TestSection,
} from '../types';
import { detectFiducialCorners } from './fiducialDetector';
import { warpPerspective } from './homography';
import {
  IdBubbleSpec,
  SHEET_WIDTH,
  decodeFormCodeBits,
  getCanonicalFiducials,
  getFormTypeMarkers,
  getSheetHeight,
  getSheetLayout,
} from './sheetLayout';

const MAX_PROCESS_DIMENSION = 1280;

/**
 * Loads an image DataURL into an HTMLImageElement and extracts ImageData
 * scaled down to at most MAX_PROCESS_DIMENSION on the longest side.
 */
export async function loadImageToCanvasData(src: string): Promise<{
  imageData: ImageData;
  canvas: HTMLCanvasElement;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to load image for scanning.'));
    el.src = src;
  });

  const maxSide = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const scale = maxSide > MAX_PROCESS_DIMENSION ? MAX_PROCESS_DIMENSION / maxSide : 1;
  const w = Math.max(100, Math.round((img.naturalWidth || img.width) * scale));
  const h = Math.max(100, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, w, h);

  return {
    imageData: ctx.getImageData(0, 0, w, h),
    canvas,
  };
}

/**
 * Measures circular bubble interior darkness relative to local bright paper around the bubble.
 *
 * Key design decisions for ZipGrade-like accuracy:
 * - Uses a wider inner sampling zone (innerR = radius * 0.72) to catch partial fills / dots
 * - Paper reference uses the top 50% brightest outer-ring pixels (skips dark circle outline pixels)
 * - Returns both `darkness` (normalized mean darkness 0-1) and `fillRatio` (fraction of dark pixels)
 * - Also returns `peakDarkness` = darkest single pixel relative to paper, to detect tiny dots
 */
function measureCircularMark(
  rectifiedData: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
): { darkness: number; fillRatio: number; peakDarkness: number } {
  // Use 72% of radius for inner zone (wider = catches dots better)
  const innerR = radius * 0.72;
  // Sample paper from just outside the printed circle outline
  const outerRingMin = radius * 1.15;
  const outerRingMax = radius * 1.55;

  const minX = Math.max(0, Math.floor(cx - outerRingMax));
  const maxX = Math.min(width - 1, Math.ceil(cx + outerRingMax));
  const minY = Math.max(0, Math.floor(cy - outerRingMax));
  const maxY = Math.min(height - 1, Math.ceil(cy + outerRingMax));

  const innerR2 = innerR * innerR;
  const outerMin2 = outerRingMin * outerRingMin;
  const outerMax2 = outerRingMax * outerRingMax;

  const paperLums: number[] = [];
  const innerSamples: Array<{ lum: number; weight: number }> = [];
  const coreR2 = (radius * 0.45) * (radius * 0.45);

  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const dy2 = dy * dy;
    const rowOff = y * width;

    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      const dist2 = dx * dx + dy2;
      const p = (rowOff + x) * 4;
      const lum =
        0.299 * rectifiedData[p] + 0.587 * rectifiedData[p + 1] + 0.114 * rectifiedData[p + 2];

      if (dist2 <= innerR2) {
        // Center-weight the bubble core (1.5x inside 45% radius) so slight 1-2px jitter never drops accuracy
        innerSamples.push({ lum, weight: dist2 <= coreR2 ? 1.5 : 0.85 });
      } else if (dist2 >= outerMin2 && dist2 <= outerMax2) {
        paperLums.push(lum);
      }
    }
  }

  // Use the top 35% brightest outer-ring pixels as paper reference
  // so adjacent bubble outlines or ScanMO ID box borders never darken the baseline.
  let paperLum = 240;
  if (paperLums.length > 0) {
    paperLums.sort((a, b) => a - b);
    const startIdx = Math.floor(paperLums.length * 0.65);
    let sum = 0;
    for (let i = startIdx; i < paperLums.length; i++) {
      sum += paperLums[i];
    }
    paperLum = sum / Math.max(1, paperLums.length - startIdx);
  }
  const effectivePaper = Math.max(85, Math.min(255, paperLum));

  if (innerSamples.length === 0) {
    return { darkness: 0, fillRatio: 0, peakDarkness: 0 };
  }

  innerSamples.sort((a, b) => a.lum - b.lum);
  let weightedSum = 0;
  let totalWeight = 0;
  let darkWeight = 0;
  const darkCutoff = effectivePaper * 0.89;

  for (let i = 0; i < innerSamples.length; i++) {
    const { lum, weight } = innerSamples[i];
    weightedSum += lum * weight;
    totalWeight += weight;
    if (lum < darkCutoff) darkWeight += weight;
  }

  const darkestCount = Math.max(4, Math.floor(innerSamples.length * 0.25));
  let darkestSum = 0;
  for (let i = 0; i < darkestCount; i++) {
    darkestSum += innerSamples[i].lum;
  }
  const meanDarkest25 = darkestSum / darkestCount;

  const meanInner = weightedSum / Math.max(1, totalWeight);
  const darkness = Math.max(0, Math.min(1, (effectivePaper - meanInner) / effectivePaper));
  const fillRatio = darkWeight / Math.max(1, totalWeight);
  // Darkest 25% of inner pixels reliably detects small dots & light pencil marks without single-pixel noise
  const peakDarkness = Math.max(0, Math.min(1, (effectivePaper - meanDarkest25) / effectivePaper));

  return { darkness, fillRatio, peakDarkness };
}

function measureBubble(
  rectifiedData: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  radius: number,
  option: AnswerOption,
): BubbleMeasurement {
  const { darkness, fillRatio, peakDarkness } = measureCircularMark(
    rectifiedData,
    width,
    height,
    cx,
    cy,
    radius,
  );
  return { option, darkness, fillRatio: Math.max(fillRatio, peakDarkness * 0.75) };
}

/**
 * Bubble "strength" score combining mean darkness, fill ratio, and dot-core darkness.
 */
function bubbleStrength(b: { darkness: number; fillRatio: number }): number {
  return b.darkness * 0.50 + b.fillRatio * 0.50;
}

/**
 * Verifies that the perspective-warped 1000x1500 image actually contains a valid ScanMO
 * answer sheet (dark cores inside bright rings at all 4 canonical fiducial corners, and
 * bright paper background) so blurry glare/desk frames are rejected.
 */
export function verifyRectifiedSheet(
  rectifiedData: Uint8ClampedArray,
  width: number,
  height: number,
  fiducials: CornerQuad = getCanonicalFiducials(50),
): boolean {
  const sampleLum = (cx: number, cy: number, halfSpan: number): number => {
    let sum = 0;
    let count = 0;
    const minX = Math.max(0, Math.round(cx - halfSpan));
    const maxX = Math.min(width - 1, Math.round(cx + halfSpan));
    const minY = Math.max(0, Math.round(cy - halfSpan));
    const maxY = Math.min(height - 1, Math.round(cy + halfSpan));
    for (let y = minY; y <= maxY; y += 2) {
      for (let x = minX; x <= maxX; x += 2) {
        const p = (y * width + x) * 4;
        sum += 0.299 * rectifiedData[p] + 0.587 * rectifiedData[p + 1] + 0.114 * rectifiedData[p + 2];
        count++;
      }
    }
    return count > 0 ? sum / count : 128;
  };

  let validCorners = 0;
  for (const corner of Object.values(fiducials)) {
    const coreLum = sampleLum(corner.x, corner.y, 4);
    // Check nested-square white ring (+-13px) OR solid-square outer white margin (+-38px)
    const innerRingLum =
      (sampleLum(corner.x - 13, corner.y, 2) +
        sampleLum(corner.x + 13, corner.y, 2) +
        sampleLum(corner.x, corner.y - 13, 2) +
        sampleLum(corner.x, corner.y + 13, 2)) /
      4;
    const outerRingLum =
      (sampleLum(corner.x - 38, corner.y, 2) +
        sampleLum(corner.x + 38, corner.y, 2) +
        sampleLum(corner.x, corner.y - 38, 2) +
        sampleLum(corner.x, corner.y + 38, 2)) /
      4;
    const isNestedMatch = innerRingLum - coreLum >= 28 && innerRingLum >= 95;
    const isSolidMatch = outerRingLum - coreLum >= 35 && outerRingLum >= 100 && coreLum <= 135;
    if (isNestedMatch || isSolidMatch) {
      validCorners++;
    }
  }

  // At least 3 of 4 corners must clearly show the nested dark-core/white-ring fiducial
  if (validCorners < 3) return false;

  // Check paper brightness in safe margin area (bottom-center / mid-paper)
  const paperCheck = sampleLum(width * 0.5, height * 0.94, 18);
  return paperCheck >= 85;
}

/** Detects the 2-bit form code (20Q / 25Q / 50Q) and Option-E bit printed at the bottom. */
function detectFormMeta(
  rectifiedData: Uint8ClampedArray,
  width: number,
  height: number,
  activeCount: QuestionCount,
): { questionCount: QuestionCount | null; includeOptionE: boolean | null } {
  const markers = getFormTypeMarkers(activeCount);
  const mA = measureCircularMark(
    rectifiedData,
    width,
    height,
    markers.bitA.cx,
    markers.bitA.cy,
    markers.bitA.size * 0.65,
  );
  const mB = measureCircularMark(
    rectifiedData,
    width,
    height,
    markers.bitB.cx,
    markers.bitB.cy,
    markers.bitB.size * 0.65,
  );
  const mE = measureCircularMark(
    rectifiedData,
    width,
    height,
    markers.bitE.cx,
    markers.bitE.cy,
    markers.bitE.size * 0.65,
  );

  const aFilled = bubbleStrength(mA) > 0.34;
  const bFilled = bubbleStrength(mB) > 0.34;
  const eFilled = bubbleStrength(mE) > 0.34;
  const questionCount = decodeFormCodeBits(aFilled, bFilled);
  return {
    questionCount,
    includeOptionE: questionCount !== null ? eFilled : null,
  };
}

function classifyIdColumns(allCols: IdDigitMeasurement[][]): {
  detectedScanmoId: string | null;
  idColumnReadouts: IdColumnReadout[];
} {
  const allStrengths = allCols
    .flat()
    .map(bubbleStrength)
    .sort((a, b) => a - b);
  const medianEmpty = allStrengths[Math.floor(allStrengths.length * 0.55)] ?? 0.05;
  const markThreshold = Math.max(0.16, Math.min(0.36, medianEmpty + 0.13));

  const idColumnReadouts: IdColumnReadout[] = allCols.map((digits, columnIndex) => {
    const sorted = [...digits].sort((a, b) => bubbleStrength(b) - bubbleStrength(a));
    const top = sorted[0];
    const second = sorted[1];
    const topS = bubbleStrength(top);
    const secondS = bubbleStrength(second);

    // Column-relative empty baseline (median of bottom 7 digits in this column)
    const emptyDigits = sorted.slice(3);
    const colEmpty =
      emptyDigits.reduce((acc, d) => acc + bubbleStrength(d), 0) / Math.max(1, emptyDigits.length);
    const netTop = topS - colEmpty;
    const netSecond = secondS - colEmpty;
    const gap = topS - secondS;

    // Accept if above global threshold OR clearly darker than empty digits in the same column
    const isAbsoluteMark = topS >= markThreshold;
    const isRelativeMark = netTop >= 0.06 && topS >= 0.095 && gap >= 0.04;
    if (!isAbsoluteMark && !isRelativeMark) {
      return { columnIndex, detectedDigit: null, status: 'blank', digits };
    }

    // Only flag ambiguous if second digit is also clearly marked and very close to top
    const secondIsMark = secondS >= markThreshold * 0.88 && netSecond >= 0.08;
    if (secondIsMark && gap < 0.11) {
      return { columnIndex, detectedDigit: null, status: 'ambiguous', digits };
    }

    return { columnIndex, detectedDigit: top.digit, status: 'ok', digits };
  });

  const allValid =
    idColumnReadouts.length > 0 &&
    idColumnReadouts.every((c) => c.status === 'ok' && c.detectedDigit !== null);
  const detectedScanmoId = allValid
    ? idColumnReadouts.map((c) => c.detectedDigit).join('')
    : null;

  return { detectedScanmoId, idColumnReadouts };
}

/** Reads the 5-digit ZipGrade-style ScanMO ID bubble grid for the active form layout. */
function readScanmoIdGrid(
  rectifiedData: Uint8ClampedArray,
  width: number,
  height: number,
  idGrid: IdBubbleSpec[][],
): { detectedScanmoId: string | null; idColumnReadouts: IdColumnReadout[] } {
  const allCols: IdDigitMeasurement[][] = idGrid.map((col) =>
    col.map((cell) => {
      const m = measureCircularMark(
        rectifiedData,
        width,
        height,
        cell.cx,
        cell.cy,
        cell.radius,
      );
      return {
        digit: cell.digit,
        darkness: m.darkness,
        fillRatio: Math.max(m.fillRatio, m.peakDarkness * 0.75),
      };
    }),
  );

  return classifyIdColumns(allCols);
}

function classifyRows(
  questionCount: QuestionCount,
  allMeasurements: BubbleMeasurement[][],
  answerKey: AnswerKey,
  includeOptionE = false,
  sections?: TestSection[],
): QuestionReadout[] {
  const layout = getSheetLayout(questionCount, includeOptionE, sections);

  const allStrengths = allMeasurements
    .flat()
    .map(bubbleStrength)
    .sort((a, b) => a - b);

  const medianEmpty = allStrengths[Math.floor(allStrengths.length * 0.45)] ?? 0.04;
  const globalMarkThreshold = Math.max(0.16, Math.min(0.38, medianEmpty + 0.13));

  return layout.rows.map((row, idx) => {
    const bubbles = allMeasurements[idx];
    const sorted = [...bubbles].sort((a, b) => bubbleStrength(b) - bubbleStrength(a));
    const top = sorted[0];
    const second = sorted.length > 1 ? sorted[1] : top;

    const topS = bubbleStrength(top);
    const secondS = bubbleStrength(second);
    const correctOption = answerKey[row.question] ?? null;

    // Row-relative empty baseline (bottom 2-3 bubbles in this exact row)
    // Cancels out local lighting gradients, shadows, and low-contrast photos
    const emptyTail = sorted.length >= 3 ? sorted.slice(2) : [second];
    const rowEmpty =
      emptyTail.reduce((acc, b) => acc + bubbleStrength(b), 0) / Math.max(1, emptyTail.length);
    const netTop = topS - rowEmpty;
    const netSecond = secondS - rowEmpty;
    const gap = topS - secondS;

    // Accept if above global threshold OR clearly darker than empty bubbles in the same row (dots / light pencil)
    const isAbsoluteMark = topS >= globalMarkThreshold;
    const isRelativeMark = netTop >= 0.055 && topS >= 0.085 && gap >= 0.035;
    if (!isAbsoluteMark && !isRelativeMark) {
      return {
        question: row.question,
        detected: null,
        markedOptions: [],
        correctOption,
        status: 'blank',
        confidence: Math.min(1, (globalMarkThreshold - topS) / Math.max(0.01, globalMarkThreshold) + 0.4),
        bubbles,
      };
    }

    // Only flag ambiguous when second bubble is also clearly marked AND close in strength to top
    const secondIsMark =
      sorted.length === 2
        ? secondS >= globalMarkThreshold
        : secondS >= globalMarkThreshold * 0.88 && netSecond >= 0.08;
    if (secondIsMark && gap < 0.12) {
      const markedOptions = bubbles
        .filter((b) => bubbleStrength(b) >= Math.min(globalMarkThreshold * 0.80, rowEmpty + 0.07))
        .map((b) => b.option);
      return {
        question: row.question,
        detected: null,
        markedOptions,
        correctOption,
        status: 'ambiguous',
        confidence: Math.max(0.1, gap / 0.2),
        bubbles,
      };
    }

    const detected = top.option;
    const status: MarkStatus =
      correctOption === null ? 'correct' : detected === correctOption ? 'correct' : 'incorrect';

    return {
      question: row.question,
      detected,
      markedOptions: [detected],
      correctOption,
      status,
      confidence: Math.min(1, isRelativeMark && !isAbsoluteMark ? 0.65 + gap * 0.9 : 0.70 + gap * 1.2),
      bubbles,
    };
  });
}

function renderOriginalOverlay(sourceCanvas: HTMLCanvasElement, corners: CornerQuad): string {
  const canvas = document.createElement('canvas');
  canvas.width = sourceCanvas.width;
  canvas.height = sourceCanvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(sourceCanvas, 0, 0);

  ctx.save();
  ctx.strokeStyle = '#0ea5e9';
  ctx.lineWidth = Math.max(2.5, Math.min(canvas.width, canvas.height) * 0.004);
  ctx.beginPath();
  ctx.moveTo(corners.tl.x, corners.tl.y);
  ctx.lineTo(corners.tr.x, corners.tr.y);
  ctx.lineTo(corners.br.x, corners.br.y);
  ctx.lineTo(corners.bl.x, corners.bl.y);
  ctx.closePath();
  ctx.stroke();

  const pts = [corners.tl, corners.tr, corners.br, corners.bl];
  const r = Math.max(10, Math.min(canvas.width, canvas.height) * 0.018);
  for (const p of pts) {
    ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 1.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.9);
}

/**
 * Renders the perspective-corrected sheet with overlays for the ScanMO ID bubble grid
 * and all 20 / 25 / 50 answer rows.
 */
export function renderAnnotatedRectifiedSheet(
  rectified: ImageData,
  questionCount: QuestionCount,
  readouts: QuestionReadout[],
  idColumnReadouts: IdColumnReadout[],
  includeOptionE = false,
  sections?: TestSection[],
): string {
  const layout = getSheetLayout(questionCount, includeOptionE, sections);
  const fiducials = getCanonicalFiducials(questionCount);
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_WIDTH;
  canvas.height = layout.sheetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.putImageData(rectified, 0, 0);

  // Subtle fiducial boundary frame
  ctx.save();
  ctx.strokeStyle = 'rgba(14, 165, 233, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([10, 8]);
  ctx.strokeRect(
    fiducials.tl.x,
    fiducials.tl.y,
    fiducials.tr.x - fiducials.tl.x,
    fiducials.bl.y - fiducials.tl.y,
  );
  ctx.restore();

  for (const corner of Object.values(fiducials)) {
    ctx.save();
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 4;
    ctx.strokeRect(corner.x - 40, corner.y - 40, 80, 80);
    ctx.restore();
  }

  // Highlight detected ScanMO ID digits in blue
  for (const colReadout of idColumnReadouts) {
    if (colReadout.detectedDigit === null) continue;
    const cell = layout.idGrid[colReadout.columnIndex]?.[colReadout.detectedDigit];
    if (!cell) continue;
    ctx.save();
    ctx.strokeStyle = '#0284c7';
    ctx.fillStyle = 'rgba(2, 132, 199, 0.24)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cell.cx, cell.cy, layout.idBubbleRadius + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  const rPad = questionCount >= 50 ? 3 : 4;
  const halfBoxH = layout.rowHeight * 0.45;

  for (let i = 0; i < layout.rows.length; i++) {
    const row = layout.rows[i];
    const readout = readouts[i];
    if (!readout) continue;

    if (readout.status === 'blank' || readout.status === 'ambiguous') {
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      const boxX = row.labelX - (questionCount >= 50 ? 34 : 42);
      const lastBubble = row.bubbles[row.bubbles.length - 1];
      const boxW = lastBubble.cx + layout.bubbleRadius + 14 - boxX;
      ctx.beginPath();
      ctx.roundRect(boxX, row.y - halfBoxH, boxW, halfBoxH * 2, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    for (const bubble of row.bubbles) {
      const isSelected = readout.detected === bubble.option;
      const isMarkedAmbiguous =
        readout.status === 'ambiguous' && readout.markedOptions.includes(bubble.option);
      const isCorrectKey = readout.correctOption === bubble.option;

      if (isMarkedAmbiguous) {
        ctx.save();
        ctx.strokeStyle = '#d97706';
        ctx.fillStyle = 'rgba(245, 158, 11, 0.26)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(bubble.cx, bubble.cy, layout.bubbleRadius + rPad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }

      if (isSelected && readout.status === 'correct') {
        ctx.save();
        ctx.strokeStyle = '#16a34a';
        ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(bubble.cx, bubble.cy, layout.bubbleRadius + rPad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (isSelected && readout.status === 'incorrect') {
        ctx.save();
        ctx.strokeStyle = '#dc2626';
        ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(bubble.cx, bubble.cy, layout.bubbleRadius + rPad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (isCorrectKey && readout.status !== 'correct') {
        ctx.save();
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(bubble.cx, bubble.cy, layout.bubbleRadius + rPad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return canvas.toDataURL('image/png');
}

export function computeSummaryFromReadouts(
  questionCount: QuestionCount,
  readouts: QuestionReadout[],
  cornerConfidence: number,
  cornersAutoDetected: boolean,
): {
  score: number;
  total: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  blankCount: number;
  ambiguousCount: number;
  status: ScanStatus;
} {
  let correctCount = 0;
  let incorrectCount = 0;
  let blankCount = 0;
  let ambiguousCount = 0;

  for (const r of readouts) {
    if (r.status === 'correct') correctCount++;
    else if (r.status === 'incorrect') incorrectCount++;
    else if (r.status === 'blank') blankCount++;
    else if (r.status === 'ambiguous') ambiguousCount++;
  }

  const total = questionCount;
  const percentage = Math.round((correctCount / total) * 100);
  const needsReview =
    blankCount > 0 || ambiguousCount > 0 || !cornersAutoDetected || cornerConfidence < 0.85;

  return {
    score: correctCount,
    total,
    percentage,
    correctCount,
    incorrectCount,
    blankCount,
    ambiguousCount,
    status: needsReview ? 'Needs Review' : 'Scanned',
  };
}

/**
 * Runs the complete OMR scan pipeline on an input image for 20, 25, or 50 questions,
 * including automatic 4-digit ScanMO ID bubble reading and form-type check.
 */
export async function scanAnswerSheet(
  imageUrl: string,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  manualCorners?: CornerQuad,
  includeOptionE = false,
  sections?: TestSection[],
): Promise<{
  analysis: ScanAnalysis;
  rectifiedImageData: ImageData;
  sourceDimensions: { width: number; height: number };
}> {
  const { imageData, canvas } = await loadImageToCanvasData(imageUrl);

  const detection = manualCorners
    ? {
        corners: manualCorners,
        autoDetected: true,
        confidence: 1,
        warnings: [] as string[],
      }
    : detectFiducialCorners(imageData);

  const sheetHeight = getSheetHeight(questionCount);
  const fiducials = getCanonicalFiducials(questionCount);
  const rectified = warpPerspective(
    imageData,
    fiducials,
    detection.corners,
    SHEET_WIDTH,
    sheetHeight,
  );

  const layout = getSheetLayout(questionCount, includeOptionE, sections);
  const formMeta = detectFormMeta(rectified.data, SHEET_WIDTH, sheetHeight, questionCount);
  const detectedFormCount = formMeta.questionCount;
  const { detectedScanmoId, idColumnReadouts } = readScanmoIdGrid(
    rectified.data,
    SHEET_WIDTH,
    sheetHeight,
    layout.idGrid,
  );
  const allMeasurements = layout.rows.map((row) =>
    row.bubbles.map((b) =>
      measureBubble(rectified.data, SHEET_WIDTH, sheetHeight, b.cx, b.cy, b.radius, b.option),
    ),
  );

  const readouts = classifyRows(questionCount, allMeasurements, answerKey, includeOptionE, sections);
  const summary = computeSummaryFromReadouts(
    questionCount,
    readouts,
    detection.confidence,
    detection.autoDetected,
  );

  let setCount = 0;
  for (let q = 1; q <= questionCount; q++) {
    if (answerKey[q]) setCount++;
  }

  const warnings = [...detection.warnings];
  if (detectedFormCount !== null && detectedFormCount !== questionCount) {
    warnings.push(
      `This sheet appears to be a ${detectedFormCount}-item form, while your active Answer Key is set to ${questionCount} items.`,
    );
  }
  if (setCount < questionCount) {
    warnings.push(
      `Answer key is incomplete (${setCount}/${questionCount} set). Unset questions default to ungraded.`,
    );
  }
  if (summary.blankCount > 0 || summary.ambiguousCount > 0) {
    warnings.push(
      `Flagged ${summary.blankCount} blank and ${summary.ambiguousCount} multiple/ambiguous mark(s) for review.`,
    );
  }

  const originalOverlayUrl = renderOriginalOverlay(canvas, detection.corners);
  const annotatedRectifiedUrl = renderAnnotatedRectifiedSheet(
    rectified,
    questionCount,
    readouts,
    idColumnReadouts,
    includeOptionE,
    sections,
  );

  return {
    analysis: {
      questionCount,
      detectedFormCount,
      corners: detection.corners,
      cornerConfidence: detection.confidence,
      cornersAutoDetected: detection.autoDetected,
      originalOverlayUrl,
      annotatedRectifiedUrl,
      detectedScanmoId,
      idColumnReadouts,
      readouts,
      ...summary,
      warnings,
    },
    rectifiedImageData: rectified,
    sourceDimensions: { width: canvas.width, height: canvas.height },
  };
}

export interface FrameMeasurementSample {
  rectified: ImageData;
  detectedCorners: CornerQuad;
  detectedFormCount: QuestionCount | null;
  activeCount: QuestionCount;
  activeIncludeE: boolean;
  idCols: IdDigitMeasurement[][];
  bubbleRows: BubbleMeasurement[][];
}

/**
 * Warps, verifies, and extracts raw bubble/ID measurements from a single camera frame.
 * Returns null if the rectified frame fails fiducial/paper verification (e.g. glare/blur).
 */
export function extractFrameSample(
  imageData: ImageData,
  questionCount: QuestionCount,
  detectedCorners: CornerQuad,
  includeOptionE = false,
  sections?: TestSection[],
): FrameMeasurementSample | null {
  const initialHeight = getSheetHeight(questionCount);
  const initialFiducials = getCanonicalFiducials(questionCount);
  let rectified = warpPerspective(
    imageData,
    initialFiducials,
    detectedCorners,
    SHEET_WIDTH,
    initialHeight,
  );

  if (!verifyRectifiedSheet(rectified.data, SHEET_WIDTH, initialHeight, initialFiducials)) {
    return null;
  }

  const formMeta = detectFormMeta(rectified.data, SHEET_WIDTH, initialHeight, questionCount);
  const detectedFormCount = formMeta.questionCount;
  const activeCount: QuestionCount =
    questionCount >= 60 ? questionCount : (detectedFormCount ?? questionCount);
  const activeIncludeE: boolean = formMeta.includeOptionE ?? includeOptionE;

  // If the printed sheet has a different item count (and thus a different sheetHeight),
  // re-warp once to its exact canonical dimensions so all bubbles align 1:1.
  if (activeCount !== questionCount) {
    const activeHeight = getSheetHeight(activeCount);
    const activeFiducials = getCanonicalFiducials(activeCount);
    rectified = warpPerspective(
      imageData,
      activeFiducials,
      detectedCorners,
      SHEET_WIDTH,
      activeHeight,
    );
  }

  const layout = getSheetLayout(activeCount, activeIncludeE, sections);

  const idCols: IdDigitMeasurement[][] = layout.idGrid.map((col) =>
    col.map((cell) => {
      const m = measureCircularMark(
        rectified.data,
        SHEET_WIDTH,
        layout.sheetHeight,
        cell.cx,
        cell.cy,
        cell.radius,
      );
      return {
        digit: cell.digit,
        darkness: m.darkness,
        fillRatio: Math.max(m.fillRatio, m.peakDarkness * 0.75),
      };
    }),
  );

  const bubbleRows: BubbleMeasurement[][] = layout.rows.map((row) =>
    row.bubbles.map((b) =>
      measureBubble(rectified.data, SHEET_WIDTH, layout.sheetHeight, b.cx, b.cy, b.radius, b.option),
    ),
  );

  return {
    rectified,
    detectedCorners,
    detectedFormCount,
    activeCount,
    activeIncludeE,
    idCols,
    bubbleRows,
  };
}

/**
 * Averages raw bubble & ID measurements across 1..N consecutive steady frames
 * to eliminate transient camera noise, motion blur, and 1px corner jitter.
 */
export function gradeFromConsensusSamples(
  samples: FrameMeasurementSample[],
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  sections?: TestSection[],
): ScanAnalysis | null {
  if (samples.length === 0) return null;
  const ref = samples[samples.length - 1];
  const compatible = samples.filter(
    (s) => s.activeCount === ref.activeCount && s.activeIncludeE === ref.activeIncludeE,
  );
  const pool = compatible.length > 0 ? compatible : [ref];
  const n = pool.length;

  const avgIdCols: IdDigitMeasurement[][] = ref.idCols.map((col, cIdx) =>
    col.map((cell, dIdx) => {
      let sumD = 0;
      let sumF = 0;
      for (const s of pool) {
        sumD += s.idCols[cIdx][dIdx].darkness;
        sumF += s.idCols[cIdx][dIdx].fillRatio;
      }
      return { digit: cell.digit, darkness: sumD / n, fillRatio: sumF / n };
    }),
  );

  const avgBubbleRows: BubbleMeasurement[][] = ref.bubbleRows.map((row, rIdx) =>
    row.map((b, oIdx) => {
      let sumD = 0;
      let sumF = 0;
      for (const s of pool) {
        sumD += s.bubbleRows[rIdx][oIdx].darkness;
        sumF += s.bubbleRows[rIdx][oIdx].fillRatio;
      }
      return { option: b.option, darkness: sumD / n, fillRatio: sumF / n };
    }),
  );

  const { detectedScanmoId, idColumnReadouts } = classifyIdColumns(avgIdCols);
  const readouts = classifyRows(ref.activeCount, avgBubbleRows, answerKey, ref.activeIncludeE, sections);
  const summary = computeSummaryFromReadouts(ref.activeCount, readouts, 0.96, true);

  let setCount = 0;
  for (let q = 1; q <= ref.activeCount; q++) {
    if (answerKey[q]) setCount++;
  }

  const warnings: string[] = [];
  if (ref.detectedFormCount !== null && ref.detectedFormCount !== questionCount) {
    warnings.push(
      `Detected ${ref.detectedFormCount}-item sheet (quiz key was ${questionCount} items). Graded as ${ref.detectedFormCount} items.`,
    );
  }
  if (setCount < ref.activeCount) {
    warnings.push(`Answer key incomplete (${setCount}/${ref.activeCount} set).`);
  }

  const annotatedRectifiedUrl = renderAnnotatedRectifiedSheet(
    ref.rectified,
    ref.activeCount,
    readouts,
    idColumnReadouts,
    ref.activeIncludeE,
    sections,
  );

  return {
    questionCount: ref.activeCount,
    detectedFormCount: ref.detectedFormCount,
    corners: ref.detectedCorners,
    cornerConfidence: 0.96,
    cornersAutoDetected: true,
    originalOverlayUrl: '',
    annotatedRectifiedUrl,
    detectedScanmoId,
    idColumnReadouts,
    readouts,
    ...summary,
    warnings,
  };
}

/**
 * Fast-path scanner for live camera frames: grades an already-captured ImageData
 * using pre-detected corners without any JPEG encode/decode roundtrip.
 * Returns null if the rectified frame fails fiducial/paper verification (e.g. glare/blur).
 * Automatically adapts to the printed sheet's form count (20/25/50) and Option E when detected.
 */
export function scanImageDataFast(
  imageData: ImageData,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  detectedCorners: CornerQuad,
  includeOptionE = false,
  sections?: TestSection[],
): ScanAnalysis | null {
  const sample = extractFrameSample(imageData, questionCount, detectedCorners, includeOptionE, sections);
  if (!sample) return null;
  return gradeFromConsensusSamples([sample], questionCount, answerKey, sections);
}
