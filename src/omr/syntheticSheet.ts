import { AnswerKey, AnswerOption, QuestionCount } from '../types';
import {
  FIDUCIAL_CORE_SIZE,
  FIDUCIAL_OUTER_SIZE,
  FIDUCIAL_WHITE_SIZE,
  SHEET_WIDTH,
  getCanonicalFiducials,
  getFormCodeBits,
  getFormTypeMarkers,
  getSheetLayout,
} from './sheetLayout';

export type SyntheticPresetId = 'clean-high' | 'skewed-review';

export interface SyntheticPresetInfo {
  id: SyntheticPresetId;
  label: string;
  description: string;
  defaultScanmoId: string;
  defaultFullName: string;
  defaultSection: string;
  defaultLrn: string;
}

export const SYNTHETIC_PRESETS: readonly SyntheticPresetInfo[] = [
  {
    id: 'clean-high',
    label: 'Sample 1 — Clean Sheet (ID 90098)',
    description: 'Crisp filled sheet with bubbled StudentID 90098 (9-Diplomacy) and ~90% score.',
    defaultScanmoId: '90098',
    defaultFullName: 'ABAD, CHRYZANDER REI',
    defaultSection: '9-Diplomacy',
    defaultLrn: '109482150098',
  },
  {
    id: 'skewed-review',
    label: 'Sample 2 — Tilted + Shadowed (ID 90418)',
    description:
      'Rotated & shadowed camera photo with StudentID 90418 (9-Enthusiastic), 1 blank, and 1 multi mark.',
    defaultScanmoId: '90418',
    defaultFullName: 'ABALOS, CHLOE MAE',
    defaultSection: '9-Enthusiastic',
    defaultLrn: '109482150418',
  },
];

function drawNestedFiducial(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  const halfO = FIDUCIAL_OUTER_SIZE / 2;
  const halfW = FIDUCIAL_WHITE_SIZE / 2;
  const halfC = FIDUCIAL_CORE_SIZE / 2;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - halfO, cy - halfO, FIDUCIAL_OUTER_SIZE, FIDUCIAL_OUTER_SIZE);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - halfW, cy - halfW, FIDUCIAL_WHITE_SIZE, FIDUCIAL_WHITE_SIZE);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(cx - halfC, cy - halfC, FIDUCIAL_CORE_SIZE, FIDUCIAL_CORE_SIZE);
}

function nextOption(opt: AnswerOption): AnswerOption {
  const order: AnswerOption[] = ['A', 'B', 'C', 'D'];
  return order[(order.indexOf(opt) + 1) % order.length];
}

function buildResponsesForPreset(
  presetId: SyntheticPresetId,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
): Map<number, AnswerOption[]> {
  const fallbackPattern: AnswerOption[] = ['A', 'C', 'B', 'D'];
  const responses = new Map<number, AnswerOption[]>();

  const wrongQuestions =
    questionCount === 20
      ? new Set([6, 15])
      : questionCount === 25
        ? new Set([6, 15, 22])
        : new Set([6, 15, 24, 35, 44]);

  const blankQ = 8;
  const multiQ = 14;

  for (let q = 1; q <= questionCount; q++) {
    const keyOpt = answerKey[q] ?? fallbackPattern[(q - 1) % 4];

    if (presetId === 'clean-high') {
      responses.set(q, wrongQuestions.has(q) ? [nextOption(keyOpt)] : [keyOpt]);
    } else {
      if (q === blankQ) {
        responses.set(q, []);
      } else if (q === multiQ) {
        responses.set(q, [keyOpt, nextOption(keyOpt)]);
      } else if (wrongQuestions.has(q)) {
        responses.set(q, [nextOption(keyOpt)]);
      } else {
        responses.set(q, [keyOpt]);
      }
    }
  }

  return responses;
}

/**
 * Generates a synthetic filled answer sheet image matching the active 20/25/50 template,
 * including shaded 4-digit ScanMO ID bubbles for automatic roster matching.
 */
export function generateSyntheticSheetImage(
  presetId: SyntheticPresetId,
  questionCount: QuestionCount,
  answerKey: AnswerKey,
  testTitle: string,
  includeOptionE = false,
): string {
  const layout = getSheetLayout(questionCount, includeOptionE);
  const fiducials = getCanonicalFiducials(questionCount);
  const formMarkers = getFormTypeMarkers(questionCount);
  const sheetCanvas = document.createElement('canvas');
  sheetCanvas.width = SHEET_WIDTH;
  sheetCanvas.height = layout.sheetHeight;
  const ctx = sheetCanvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SHEET_WIDTH, layout.sheetHeight);

  drawNestedFiducial(ctx, fiducials.tl.x, fiducials.tl.y);
  drawNestedFiducial(ctx, fiducials.tr.x, fiducials.tr.y);
  drawNestedFiducial(ctx, fiducials.bl.x, fiducials.bl.y);
  drawNestedFiducial(ctx, fiducials.br.x, fiducials.br.y);

  // 2-bit Form Type markers
  const [bitA, bitB] = getFormCodeBits(questionCount);
  const drawBit = (cx: number, cy: number, size: number, filled: boolean) => {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
    if (filled) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - size / 2, cy - size / 2, size, size);
    }
  };
  drawBit(
    formMarkers.bitA.cx,
    formMarkers.bitA.cy,
    formMarkers.bitA.size,
    bitA,
  );
  drawBit(
    formMarkers.bitB.cx,
    formMarkers.bitB.cy,
    formMarkers.bitB.size,
    bitB,
  );
  drawBit(
    formMarkers.bitE.cx,
    formMarkers.bitE.cy,
    formMarkers.bitE.size,
    includeOptionE,
  );

  const responses = buildResponsesForPreset(presetId, questionCount, answerKey);
  const preset = SYNTHETIC_PRESETS.find((p) => p.id === presetId) ?? SYNTHETIC_PRESETS[0];

  // ZipGrade-style Rounded Pill Header (matches AnswerSheetGenerator.tsx)
  ctx.save();
  if (questionCount !== 50 && questionCount !== 60) {
    // 20Q/25Q: full-width 2-row pill (Name + Date|Period)
    const hx = 108, hy = 50, hw = 784, hh = 118, hrx = 16;
    const divY = hy + 59;
    const lblW = 82;
    ctx.beginPath();
    ctx.roundRect(hx, hy, hw, hh, hrx);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(hx + 2, hy + 2, lblW, 56);
    ctx.fillRect(hx + 2, divY + 2, lblW, hh - 61);
    ctx.fillRect(hx + hw - 260, divY + 2, 86, hh - 61);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx, divY); ctx.lineTo(hx + hw, divY);
    ctx.moveTo(hx + lblW, hy); ctx.lineTo(hx + lblW, hy + hh);
    ctx.moveTo(hx + hw - 260, divY); ctx.lineTo(hx + hw - 260, hy + hh);
    ctx.moveTo(hx + hw - 174, divY); ctx.lineTo(hx + hw - 174, hy + hh);
    ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 19px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Name', hx + 2 + lblW / 2, hy + 37);
    ctx.fillText('Date', hx + 2 + lblW / 2, divY + 37);
    ctx.fillText('Period', hx + hw - 217, divY + 37);
    ctx.font = 'italic 18px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(preset.defaultFullName, hx + lblW + 10, hy + 37);
    ctx.fillText(preset.defaultSection, hx + lblW + 10, divY + 37);
  } else {
    // 50Q: wide 2-row pill (Name|Date / Class|Quiz)
    const hx = 108, hy = 50, hw = 784, hh = 118, hrx = 16;
    const divY = hy + 59;
    const lbl1W = 74;
    ctx.beginPath();
    ctx.roundRect(hx, hy, hw, hh, hrx);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#d0d0d0';
    ctx.fillRect(hx + 2, hy + 2, lbl1W, 56);
    ctx.fillRect(hx + 2, divY + 2, lbl1W, 55);
    ctx.fillRect(hx + hw - 190, hy + 2, 62, 56);
    ctx.fillRect(hx + hw - 340, divY + 2, 58, 55);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx, divY); ctx.lineTo(hx + hw, divY);
    ctx.moveTo(hx + lbl1W, hy); ctx.lineTo(hx + lbl1W, hy + hh);
    ctx.moveTo(hx + hw - 190, hy); ctx.lineTo(hx + hw - 190, divY);
    ctx.moveTo(hx + hw - 128, hy); ctx.lineTo(hx + hw - 128, divY);
    ctx.moveTo(hx + hw - 340, divY); ctx.lineTo(hx + hw - 340, hy + hh);
    ctx.moveTo(hx + hw - 282, divY); ctx.lineTo(hx + hw - 282, hy + hh);
    ctx.stroke();
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Name', hx + 2 + lbl1W / 2, hy + 37);
    ctx.fillText('Date', hx + hw - 159, hy + 37);
    ctx.fillText('Class', hx + 2 + lbl1W / 2, divY + 37);
    ctx.fillText('Quiz', hx + hw - 311, divY + 37);
    ctx.font = 'italic 17px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(preset.defaultFullName, hx + lbl1W + 8, hy + 37);
    ctx.fillText(preset.defaultSection, hx + lbl1W + 8, divY + 37);
    ctx.fillText(testTitle || `${questionCount}Q`, hx + hw - 268, divY + 37);
  }
  ctx.restore();

  // 5-Digit Student ScanMO ID Bubble Grid
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 13.5px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Student ScanMO ID', layout.idCenterX, layout.idTitleY);

  const idDigits = preset.defaultScanmoId.split('').map((d) => Number(d));
  for (let c = 0; c < layout.idColXs.length; c++) {
    const x = layout.idColXs[c];
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x - 14, layout.idBoxY, 28, layout.idBoxHeight);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(String(idDigits[c] ?? 0), x, layout.idBoxY + layout.idBoxHeight / 2 + 1);
  }

  for (const col of layout.idGrid) {
    for (const cell of col) {
      ctx.beginPath();
      ctx.arc(cell.cx, cell.cy, layout.idBubbleRadius, 0, Math.PI * 2);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (idDigits[cell.columnIndex] === cell.digit) {
        ctx.beginPath();
        ctx.arc(cell.cx, cell.cy, layout.idBubbleRadius - 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#111827';
        ctx.fill();
      }
    }
  }

  // Question grid (ZipGrade borderless style)
  for (const col of layout.columns) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${layout.headerFontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    col.bubbleXs.forEach((bx, idx) => {
      ctx.fillText(layout.options[idx], bx, col.headerY);
    });
  }

  for (const row of layout.rows) {
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${layout.labelFontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${row.question}`, row.labelX, row.y);

    const chosen = responses.get(row.question) ?? [];
    for (const b of row.bubbles) {
      ctx.beginPath();
      ctx.arc(b.cx, b.cy, layout.bubbleRadius, 0, Math.PI * 2);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.1;
      ctx.stroke();

      if (chosen.includes(b.option)) {
        ctx.beginPath();
        ctx.arc(b.cx, b.cy, layout.bubbleRadius - 2, 0, Math.PI * 2);
        ctx.fillStyle = '#111827';
        ctx.fill();
      }
    }
  }

  if (presetId === 'clean-high') {
    return sheetCanvas.toDataURL('image/png');
  }

  // Simulated tilted & shadowed camera capture
  const scene = document.createElement('canvas');
  scene.width = 1180;
  scene.height = 1560;
  const sCtx = scene.getContext('2d');
  if (!sCtx) return sheetCanvas.toDataURL('image/png');

  sCtx.fillStyle = '#cbd5e1';
  sCtx.fillRect(0, 0, scene.width, scene.height);

  sCtx.save();
  sCtx.translate(scene.width / 2, scene.height / 2);
  sCtx.rotate((-6.0 * Math.PI) / 180);
  sCtx.transform(1, 0.022, -0.018, 0.98, 0, 0);
  sCtx.shadowColor = 'rgba(15, 23, 42, 0.28)';
  sCtx.shadowBlur = 24;
  sCtx.drawImage(sheetCanvas, -SHEET_WIDTH / 2, -layout.sheetHeight / 2);
  sCtx.restore();

  const grad = sCtx.createLinearGradient(0, 0, scene.width, scene.height);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.08)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.2)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, scene.width, scene.height);

  return scene.toDataURL('image/jpeg', 0.92);
}
