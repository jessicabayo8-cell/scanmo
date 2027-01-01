import { Download, FileText, Plus, Printer, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  createAllTrueFalsePreset,
  createMixedSectionPreset,
} from '../config/testSections';
import { buildMultiPageImageDocxBlob } from '../utils/docxExport';
import { embedDpiMetadata } from '../utils/imageDpi';
import { buildMultiPageA4PdfBlob } from '../utils/pdfExport';
import {
  FIDUCIAL_OUTER_SIZE,
  SHEET_WIDTH,
  getCanonicalFiducials,
  getFormCodeBits,
  getFormTypeMarkers,
  getSheetLayout,
} from '../omr/sheetLayout';
import {
  QUESTION_COUNT_OPTIONS,
  QuestionCount,
  SheetMetadata,
  StudentRecord,
  TestSection,
  TestSectionType,
} from '../types';

interface AnswerSheetGeneratorProps {
  metadata: SheetMetadata;
  availableSections?: string[];
  students?: StudentRecord[];
  onChangeMetadata: (next: SheetMetadata) => void;
}

/** Clean solid-black-square corner fiducial marker (fast & accurate OMR lock) */
function FiducialMarkerSvg({ cx, cy }: { cx: number; cy: number }) {
  return (
    <rect
      x={cx - FIDUCIAL_OUTER_SIZE / 2}
      y={cy - FIDUCIAL_OUTER_SIZE / 2}
      width={FIDUCIAL_OUTER_SIZE}
      height={FIDUCIAL_OUTER_SIZE}
      fill="#000000"
    />
  );
}

export function AnswerSheetGenerator({
  metadata,
  availableSections = [],
  students = [],
  onChangeMetadata,
}: AnswerSheetGeneratorProps) {
  const includeE = Boolean(metadata.includeOptionE);
  const layout = getSheetLayout(metadata.questionCount, includeE, metadata.sections);
  const fiducials = getCanonicalFiducials(metadata.questionCount);
  const formMarkers = getFormTypeMarkers(metadata.questionCount);
  const [bitA, bitB] = getFormCodeBits(metadata.questionCount);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const batchSvgRef = useRef<SVGSVGElement | null>(null);
  const [downloadingFmt, setDownloadingFmt] = useState<'png' | 'jpeg' | 'pdf' | 'docx' | 'print' | null>(null);
  const [print4UpUrls, setPrint4UpUrls] = useState<string[]>([]);
  const [batchStudent, setBatchStudent] = useState<StudentRecord | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [showAdvancedSections, setShowAdvancedSections] = useState(false);

  const sectionStudents = useMemo(() => {
    const targetSec = (metadata.gradeSection ?? '').trim().toLowerCase();
    if (!targetSec) return [];
    return students
      .filter((s) => (s.quizClass || s.section || '').trim().toLowerCase() === targetSec)
      .sort((a, b) => (a.lastName || a.fullName).localeCompare(b.lastName || b.fullName));
  }, [students, metadata.gradeSection]);

  const previewStudent = sectionStudents[0] ?? null;

  /** Rasterize a given SVG element to an offscreen canvas at Super HD width */
  const rasterizeSvgElToCanvas = async (
    svgEl: SVGSVGElement | null,
    exportW: number,
  ): Promise<HTMLCanvasElement | null> => {
    if (!svgEl) return null;

    const exportH = Math.round((exportW * layout.sheetHeight) / SHEET_WIDTH);
    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('style');
    clone.removeAttribute('class');
    clone.removeAttribute('aria-hidden');
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(exportW));
    clone.setAttribute('height', String(exportH));

    const svgStr = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to render answer sheet SVG.'));
        el.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = exportW;
      canvas.height = exportH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, exportW, exportH);
      ctx.drawImage(img, 0, 0, exportW, exportH);
      return canvas;
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const rasterizeSheetCanvas = async (exportW: number): Promise<HTMLCanvasElement | null> =>
    rasterizeSvgElToCanvas(svgRef.current, exportW);

  const drawFourUpPageCanvas = (quads: Array<HTMLCanvasElement | null>): string | null => {
    const a4W = 2480; // 210mm @ 300 DPI
    const a4H = 3508; // 297mm @ 300 DPI
    const a4Canvas = document.createElement('canvas');
    a4Canvas.width = a4W;
    a4Canvas.height = a4H;
    const ctx = a4Canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, a4W, a4H);

    // Symmetrical outer margin & center gutter on all 4 sides (top, bottom, left, right)
    const outerPad = 34;
    const gutter = 42;
    const quadW = (a4W - outerPad * 2 - gutter) / 2;
    const quadH = (a4H - outerPad * 2 - gutter) / 2;

    for (let idx = 0; idx < 4; idx++) {
      const sheetCanvas = quads[idx];
      if (!sheetCanvas) continue;
      const row = Math.floor(idx / 2);
      const col = idx % 2;
      const qx = outerPad + col * (quadW + gutter);
      const qy = outerPad + row * (quadH + gutter);
      const scale = Math.min(quadW / sheetCanvas.width, quadH / sheetCanvas.height);
      const drawW = sheetCanvas.width * scale;
      const drawH = sheetCanvas.height * scale;
      const x = qx + (quadW - drawW) / 2;
      const y = qy + (quadH - drawH) / 2;
      ctx.drawImage(sheetCanvas, x, y, drawW, drawH);
    }

    ctx.save();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([18, 14]);
    ctx.beginPath();
    ctx.moveTo(a4W / 2, 24);
    ctx.lineTo(a4W / 2, a4H - 24);
    ctx.moveTo(24, a4H / 2);
    ctx.lineTo(a4W - 24, a4H / 2);
    ctx.stroke();
    ctx.restore();

    return a4Canvas.toDataURL('image/jpeg', 0.96);
  };

  /**
   * Composes 1 A4 page (for Blank Write-in) OR N A4 pages (4 pre-filled students per page)
   * when a dedicated section with uploaded students is selected.
   */
  const composeSection4UpPages = async (): Promise<string[]> => {
    if (sectionStudents.length === 0) {
      const blankCanvas = await rasterizeSheetCanvas(2200);
      const url = drawFourUpPageCanvas([blankCanvas, blankCanvas, blankCanvas, blankCanvas]);
      return url ? [url] : [];
    }

    const pages: string[] = [];
    const total = sectionStudents.length;
    try {
      for (let start = 0; start < total; start += 4) {
        const chunk = sectionStudents.slice(start, start + 4);
        const quads: Array<HTMLCanvasElement | null> = [];
        for (let j = 0; j < chunk.length; j++) {
          setBatchProgress(`${start + j + 1} / ${total}`);
          setBatchStudent(chunk[j]);
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          });
          const c = await rasterizeSvgElToCanvas(batchSvgRef.current, 1800);
          quads.push(c);
        }
        const pageUrl = drawFourUpPageCanvas(quads);
        if (pageUrl) pages.push(pageUrl);
      }
      return pages;
    } finally {
      setBatchStudent(null);
      setBatchProgress(null);
    }
  };

  const handlePrint = async () => {
    setDownloadingFmt('print');
    try {
      const urls = await composeSection4UpPages();
      if (urls.length === 0) {
        window.print();
        return;
      }
      setPrint4UpUrls(urls);
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      const printImgs = Array.from(
        document.querySelectorAll<HTMLImageElement>('.print-4up-img'),
      );
      await Promise.all(
        printImgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) {
            return typeof img.decode === 'function' ? img.decode().catch(() => {}) : Promise.resolve();
          }
          return new Promise<void>((res) => {
            img.onload = () => res();
            img.onerror = () => res();
          });
        }),
      );
      window.print();
    } finally {
      setDownloadingFmt(null);
      setBatchProgress(null);
    }
  };

  /**
   * Downloads a single-up Super HD PNG or JPEG (2400px wide, 300 DPI metadata).
   */
  const handleDownloadImage = async (format: 'png' | 'jpeg') => {
    setDownloadingFmt(format);
    try {
      const canvas = await rasterizeSheetCanvas(2400);
      if (!canvas) return;

      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const rawBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, format === 'jpeg' ? 0.96 : undefined),
      );
      if (!rawBlob) return;

      const blob = await embedDpiMetadata(rawBlob, format, 300);
      const outUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeTitle = (metadata.testTitle || 'keypop-sheet')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-');
      const secPart = metadata.gradeSection?.trim()
        ? `-${metadata.gradeSection.trim().replace(/[^a-zA-Z0-9._-]+/g, '-')}`
        : '';
      link.href = outUrl;
      link.download = `${safeTitle}${secPart}-${metadata.questionCount}Q-${includeE ? 'AE' : 'AD'}-HD.${format === 'jpeg' ? 'jpg' : 'png'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(outUrl);
    } finally {
      setDownloadingFmt(null);
    }
  };

  /**
   * Downloads a 4-Up A4 PDF (4 answer sheets arranged in a 2x2 grid on A4 bond paper;
   * 1 A4 page when Blank Write-in, or N A4 pages for all students in the selected section).
   */
  const handleDownload4UpPdf = async () => {
    setDownloadingFmt('pdf');
    try {
      const pageUrls = await composeSection4UpPages();
      if (pageUrls.length === 0) return;

      const pdfBlob = buildMultiPageA4PdfBlob(
        pageUrls.map((jpegDataUrl) => ({
          jpegDataUrl,
          pixelWidth: 2480,
          pixelHeight: 3508,
        })),
      );
      const outUrl = URL.createObjectURL(pdfBlob);
      const link = document.createElement('a');
      const safeTitle = (metadata.testTitle || 'keypop-sheet')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-');
      const secPart = metadata.gradeSection?.trim()
        ? `-${metadata.gradeSection.trim().replace(/[^a-zA-Z0-9._-]+/g, '-')}`
        : '';
      link.href = outUrl;
      link.download = `${safeTitle}${secPart}-${metadata.questionCount}Q-4up-A4.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(outUrl);
    } finally {
      setDownloadingFmt(null);
      setBatchProgress(null);
    }
  };

  /**
   * Downloads a ready-to-print A4 DOCX containing 4-Up A4 pages (1 page if Blank,
   * or all students in the selected section with pre-filled Names & KeyPop IDs).
   */
  const handleDownload4UpDocx = async () => {
    setDownloadingFmt('docx');
    try {
      const pageUrls = await composeSection4UpPages();
      if (pageUrls.length === 0) return;

      const docxBlob = buildMultiPageImageDocxBlob(
        pageUrls.map((dataUrl) => ({ dataUrl, width: 2480, height: 3508 })),
      );
      const outUrl = URL.createObjectURL(docxBlob);
      const link = document.createElement('a');
      const safeTitle = (metadata.testTitle || 'keypop-sheet')
        .trim()
        .replace(/[^a-zA-Z0-9._-]+/g, '-');
      const secPart = metadata.gradeSection?.trim()
        ? `-${metadata.gradeSection.trim().replace(/[^a-zA-Z0-9._-]+/g, '-')}`
        : '';
      link.href = outUrl;
      link.download = `${safeTitle}${secPart}-${metadata.questionCount}Q-4up-A4.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(outUrl);
    } finally {
      setDownloadingFmt(null);
      setBatchProgress(null);
    }
  };

  const handleSelectCount = (count: QuestionCount) => {
    let nextSections = metadata.sections;
    if (metadata.sections && metadata.sections.length > 0) {
      if (metadata.sections.length === 1 && metadata.sections[0].type === 'true_false') {
        nextSections = createAllTrueFalsePreset(count);
      } else if (metadata.sections.length >= 2) {
        nextSections = createMixedSectionPreset(count);
      } else {
        nextSections = undefined;
      }
    }
    onChangeMetadata({
      ...metadata,
      questionCount: count,
      sections: nextSections,
      subtitle: `${count} Questions • Multiple Choice (${includeE ? 'A–E' : 'A–D'})`,
    });
  };

  const handleToggleOptionE = (nextIncludeE: boolean) => {
    onChangeMetadata({
      ...metadata,
      includeOptionE: nextIncludeE,
      subtitle: `${metadata.questionCount} Questions • Multiple Choice (${nextIncludeE ? 'A–E' : 'A–D'})`,
    });
  };

  const updateSection = (idx: number, patch: Partial<TestSection>) => {
    const base = [...(metadata.sections ?? [])];
    base[idx] = { ...base[idx], ...patch };
    onChangeMetadata({ ...metadata, sections: base });
  };

  const addSection = () => {
    const existing = metadata.sections ?? [];
    const lastEnd = existing.length > 0 ? existing[existing.length - 1].endQuestion : 0;
    const start = Math.min(metadata.questionCount, lastEnd + 1);
    const next: TestSection = {
      id: `sec-${Date.now()}`,
      title: `PART ${existing.length + 1}`,
      type: 'multiple_choice',
      startQuestion: start,
      endQuestion: metadata.questionCount,
      optionCount: 4,
    };
    onChangeMetadata({ ...metadata, sections: [...existing, next] });
  };

  const removeSection = (idx: number) => {
    const next = (metadata.sections ?? []).filter((_, i) => i !== idx);
    onChangeMetadata({ ...metadata, sections: next.length > 0 ? next : undefined });
  };

  // ── SVG rendering helpers ──────────────────────────────────────────

  /**
   * 20Q/25Q Header matching KeyPop layout:
   *   Row1: Name: | Grade:
   *   Row2: Subject: | Exam: | Score:
   */
  const render20QHeader = (student?: StudentRecord | null) => {
    const hx = 128, hy = 92, hw = 744, hh = 120, hrx = 12;
    const row1H = 56;
    const divY = hy + row1H;
    const nameRightX = hx + 474;
    const subjRightX = hx + 260;
    const examRightX = hx + 595;
    const stuName = student?.fullName?.trim() || '';
    const displayStuName = stuName.length > 34 ? `${stuName.slice(0, 33)}…` : stuName;

    return (
      <g>
        {/* Top centered KeyPop branding */}
        <text
          x={SHEET_WIDTH / 2}
          y={46}
          textAnchor="middle"
          fill="#15803d"
          fontSize={28}
          fontWeight={900}
          fontFamily="Arial Black, Arial, sans-serif"
          letterSpacing={-0.5}
        >
          KeyPop
        </text>

        {/* Outer rounded info box */}
        <rect
          x={hx}
          y={hy}
          width={hw}
          height={hh}
          rx={hrx}
          fill="#ffffff"
          stroke="#1e293b"
          strokeWidth={2.2}
        />
        <line x1={hx} y1={divY} x2={hx + hw} y2={divY} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={nameRightX} y1={hy} x2={nameRightX} y2={divY} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={subjRightX} y1={divY} x2={subjRightX} y2={hy + hh} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={examRightX} y1={divY} x2={examRightX} y2={hy + hh} stroke="#1e293b" strokeWidth={1.6} />

        {/* Row 1: Name: | Grade & Section: */}
        <text x={hx + 14} y={hy + 22} fill="#0f172a" fontSize={14} fontWeight={800} fontFamily="Arial, sans-serif">
          Name:
        </text>
        {displayStuName && (
          <text x={hx + 14} y={hy + 47} fill="#0f172a" fontSize={15} fontWeight={700} fontFamily="Arial, sans-serif">
            {displayStuName}
          </text>
        )}
        <text x={nameRightX + 12} y={hy + 22} fill="#0f172a" fontSize={13.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Grade &amp; Section:
        </text>
        {metadata.gradeSection && (
          <text x={nameRightX + 12} y={hy + 47} fill="#0f172a" fontSize={15} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.gradeSection}
          </text>
        )}

        {/* Row 2: Subject: | Exam: | Score: */}
        <text x={hx + 14} y={divY + 21} fill="#0f172a" fontSize={13.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Subject:
        </text>
        {metadata.subject && (
          <text x={hx + 14} y={divY + 47} fill="#334155" fontSize={14.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.subject}
          </text>
        )}
        <text x={subjRightX + 12} y={divY + 21} fill="#0f172a" fontSize={13.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Exam:
        </text>
        {metadata.testTitle && (
          <text x={subjRightX + 12} y={divY + 47} fill="#0f172a" fontSize={14.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.testTitle}
          </text>
        )}
        <text x={examRightX + 12} y={divY + 21} fill="#0f172a" fontSize={13.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Score:
        </text>
      </g>
    );
  };

  /**
   * 50Q header: KeyPop brand + Name / Grade / Subject / Exam / Score box,
   * fitting inside y=24..178 so the 50Q ID grid and 3x2 bubble layout stay clean.
   */
  const render50QHeader = (student?: StudentRecord | null) => {
    const hx = 108, hy = 66, hw = 784, hh = 112, hrx = 12;
    const divY = hy + 52;
    const nameRightX = hx + 506;
    const subjRightX = hx + 278;
    const examRightX = hx + 630;
    const stuName = student?.fullName?.trim() || '';
    const displayStuName = stuName.length > 34 ? `${stuName.slice(0, 33)}…` : stuName;

    return (
      <g>
        <text
          x={SHEET_WIDTH / 2}
          y={42}
          textAnchor="middle"
          fill="#15803d"
          fontSize={24}
          fontWeight={900}
          fontFamily="Arial Black, Arial, sans-serif"
          letterSpacing={0.5}
        >
          KeyPop
        </text>
        <rect x={hx} y={hy} width={hw} height={hh} rx={hrx} fill="#ffffff" stroke="#1e293b" strokeWidth={2.4} />
        <line x1={hx} y1={divY} x2={hx + hw} y2={divY} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={nameRightX} y1={hy} x2={nameRightX} y2={divY} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={subjRightX} y1={divY} x2={subjRightX} y2={hy + hh} stroke="#1e293b" strokeWidth={1.6} />
        <line x1={examRightX} y1={divY} x2={examRightX} y2={hy + hh} stroke="#1e293b" strokeWidth={1.6} />

        <text x={hx + 14} y={hy + 22} fill="#0f172a" fontSize={15} fontWeight={800} fontFamily="Arial, sans-serif">
          Name:
        </text>
        {displayStuName && (
          <text x={hx + 14} y={hy + 45} fill="#0f172a" fontSize={15.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {displayStuName}
          </text>
        )}
        <text x={nameRightX + 12} y={hy + 22} fill="#0f172a" fontSize={14} fontWeight={800} fontFamily="Arial, sans-serif">
          Grade &amp; Section:
        </text>
        {metadata.gradeSection && (
          <text x={nameRightX + 12} y={hy + 45} fill="#0f172a" fontSize={15.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.gradeSection}
          </text>
        )}

        <text x={hx + 14} y={divY + 21} fill="#0f172a" fontSize={14.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Subject:
        </text>
        {metadata.subject && (
          <text x={hx + 14} y={divY + 47} fill="#334155" fontSize={15.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.subject}
          </text>
        )}
        <text x={subjRightX + 12} y={divY + 21} fill="#0f172a" fontSize={14.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Exam:
        </text>
        {metadata.testTitle && (
          <text x={subjRightX + 12} y={divY + 47} fill="#0f172a" fontSize={15.5} fontWeight={700} fontFamily="Arial, sans-serif">
            {metadata.testTitle}
          </text>
        )}
        <text x={examRightX + 12} y={divY + 21} fill="#0f172a" fontSize={14.5} fontWeight={800} fontFamily="Arial, sans-serif">
          Score:
        </text>
      </g>
    );
  };

  /**
   * ZipGrade 50Q "Key Version" box on the upper-left margin (cleanly separated from ID grid and Teachers note).
   */
  const render50QKeyVersion = () => {
    const keyOpts = includeE ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const boxX = 28, boxY = 210, boxW = 72, kStep = 48;
    const boxH = 58 + keyOpts.length * kStep;
    const cx = boxX + boxW / 2;
    return (
      <g>
        <rect x={boxX} y={boxY} width={boxW} height={boxH} fill="#ffffff" stroke="#cccccc" strokeWidth={1.5} />
        <text x={cx} y={boxY + 20} textAnchor="middle" fill="#000000" fontSize={14} fontWeight={700} fontFamily="Arial, sans-serif">Key</text>
        <text x={cx} y={boxY + 37} textAnchor="middle" fill="#000000" fontSize={14} fontWeight={700} fontFamily="Arial, sans-serif">Version</text>
        {keyOpts.map((opt, idx) => {
          const itemTop = boxY + 54 + idx * kStep;
          return (
            <g key={`kv-${opt}`}>
              <text x={cx} y={itemTop + 5} textAnchor="middle" fill="#000000" fontSize={14.5} fontWeight={700} fontFamily="Arial, sans-serif">{opt}</text>
              <circle cx={cx} cy={itemTop + 24} r={12} fill="#ffffff" stroke="#999999" strokeWidth={1.8} />
            </g>
          );
        })}
      </g>
    );
  };

  /**
   * ZipGrade 50Q black separator bullet (■) before column headers
   */
  const BulletSquare = ({ x, y }: { x: number; y: number }) => (
    <rect x={x - 8} y={y - 8} width={16} height={16} fill="#000000" />
  );

  /**
   * Render column header letters (A B C D [E]) above bubble columns.
   * For 50Q sections (Q11-20, Q21-30, Q31-40, Q41-50), precede with a ■ bullet.
   */
  const renderColumnHeaders = () => {
    const is50Q = layout.questionCount === 50 || layout.questionCount === 60;
    const isDense60Plus = layout.questionCount >= 60;
    if (!is50Q && !isDense60Plus) {
      // Render per-row section headers (covers both column tops and mid-column section starts)
      return layout.rows.map((row) => {
        if (!row.sectionHeader) return null;
        const sh = row.sectionHeader;
        const midX =
          sh.bubbleXs.length > 0
            ? (sh.bubbleXs[0] + sh.bubbleXs[sh.bubbleXs.length - 1]) / 2
            : row.labelX + 90;
        return (
          <g key={`sec-hdr-${row.question}`}>
            {sh.title && (
              <text
                x={midX}
                y={sh.titleY}
                textAnchor="middle"
                fill="#0f172a"
                fontSize={12.5}
                fontWeight={800}
                fontFamily="Arial, sans-serif"
              >
                {sh.title}
              </text>
            )}
            {sh.bubbleXs.slice(0, sh.options.length).map((bx, optIdx) => (
              <text
                key={`hdr-${row.question}-${optIdx}`}
                x={bx}
                y={sh.headerY}
                textAnchor="middle"
                fill="#000000"
                fontSize={layout.headerFontSize}
                fontWeight={700}
                fontFamily="Arial, sans-serif"
              >
                {sh.options[optIdx]}
              </text>
            ))}
          </g>
        );
      });
    }

    return layout.columns.map((col, idx) => {
      const hasBullet = idx >= 1;
      const firstRow = layout.rows[col.firstRowIndex];
      const hdrOptions = firstRow ? firstRow.options : col.options;

      return (
        <g key={`col-hdr-${idx}`}>
          {hasBullet && <BulletSquare x={col.x + 28} y={col.headerY - 7} />}
          {col.bubbleXs.slice(0, hdrOptions.length).map((bx, optIdx) => (
            <text
              key={`hdr-${idx}-${optIdx}`}
              x={bx}
              y={col.headerY}
              textAnchor="middle"
              fill="#000000"
              fontSize={layout.headerFontSize}
              fontWeight={700}
              fontFamily="Arial, sans-serif"
            >
              {hdrOptions[optIdx]}
            </text>
          ))}
        </g>
      );
    });
  };

  /**
   * Render all question rows: bold number + open circles.
   */
  const renderQuestionRows = () => {
    const is50Or60 = layout.questionCount === 50 || layout.questionCount === 60;
    const bulletY = layout.questionCount === 60 ? 1336 : 1232;
    const bottomBullets = is50Or60 ? (
      <g>
        <BulletSquare x={layout.columns[2].x + 28} y={bulletY} />
        <BulletSquare x={layout.columns[4].x + 28} y={bulletY} />
      </g>
    ) : null;

    return (
      <>
        {bottomBullets}
        {layout.rows.map((row) => (
          <g key={`q-${row.question}`}>
            <text
              x={row.labelX}
              y={row.y + layout.labelFontSize * 0.36}
              textAnchor="end"
              fill="#000000"
              fontSize={layout.labelFontSize}
              fontWeight={800}
              fontFamily="Arial, sans-serif"
            >
              {row.question}
            </text>
            {row.bubbles.map((bubble) => (
              <circle
                key={`q-${row.question}-${bubble.option}`}
                cx={bubble.cx}
                cy={bubble.cy}
                r={layout.bubbleRadius}
                fill="#ffffff"
                stroke="#999999"
                strokeWidth={2}
              />
            ))}
          </g>
        ))}
      </>
    );
  };

  /**
   * Render 5-digit Student ScanMO ID grid (+ Test Version & Directions below ID on 20Q/25Q).
   */
  const renderIdGrid = (student?: StudentRecord | null) => {
    if (layout.idGrid.length === 0) return null;
    const is50Q = layout.questionCount === 50 || layout.questionCount === 60;
    const boxHalfW = is50Q ? 15 : 16.5;
    const gridLeft = layout.idColXs[0] - boxHalfW - 6;
    const gridRight = layout.idColXs[layout.idColXs.length - 1] + boxHalfW + 6;
    const gridBottom = layout.idGrid[0][9].cy + layout.idBubbleRadius + 14;
    const cardW = gridRight - gridLeft;
    const rawDigits = (student?.scanmoId ?? '').replace(/\D/g, '');
    const idDigits = rawDigits.length === 5 ? rawDigits.split('').map(Number) : null;

    return (
      <g>
        {/* Title */}
        <text
          x={layout.idCenterX}
          y={layout.idTitleY}
          textAnchor="middle"
          fill="#000000"
          fontSize={is50Q ? 14 : 14.5}
          fontWeight={700}
          fontFamily="Arial, sans-serif"
        >
          KeyPop ID
        </text>

        {/* Outer light border around ID grid like ZipGrade */}
        <rect
          x={gridLeft}
          y={layout.idBoxY}
          width={cardW}
          height={gridBottom - layout.idBoxY}
          fill="none"
          stroke="#cccccc"
          strokeWidth={1.5}
        />

        {/* Write-in boxes at top */}
        {layout.idColXs.map((x, idx) => (
          <g key={`id-box-${idx}`}>
            <rect
              x={x - boxHalfW}
              y={layout.idBoxY}
              width={boxHalfW * 2}
              height={layout.idBoxHeight}
              rx={2.5}
              fill="#ffffff"
              stroke="#888888"
              strokeWidth={1.6}
            />
            {idDigits && (
              <text
                x={x}
                y={layout.idBoxY + layout.idBoxHeight - 6}
                textAnchor="middle"
                fill="#0f172a"
                fontSize={18}
                fontWeight={800}
                fontFamily="Arial, sans-serif"
              >
                {idDigits[idx]}
              </text>
            )}
          </g>
        ))}

        {/* Row digit labels (0-9) on left */}
        {Array.from({ length: 10 }, (_, digit) => (
          <text
            key={`id-lbl-${digit}`}
            x={layout.idLabelX}
            y={layout.idGrid[0][digit].cy + 5}
            textAnchor="end"
            fill="#000000"
            fontSize={layout.idLabelFontSize}
            fontWeight={700}
            fontFamily="Arial, sans-serif"
          >
            {digit}
          </text>
        ))}

        {/* Bubble circles */}
        {layout.idGrid.map((col, colIdx) =>
          col.map((cell) => {
            const isShaded = idDigits ? idDigits[colIdx] === cell.digit : false;
            return (
              <circle
                key={`id-${colIdx}-${cell.digit}`}
                cx={cell.cx}
                cy={cell.cy}
                r={layout.idBubbleRadius}
                fill={isShaded ? '#1e293b' : '#ffffff'}
                stroke={isShaded ? '#1e293b' : '#999999'}
                strokeWidth={1.8}
              />
            );
          }),
        )}

        {/* Directions below ScanMO ID on 20Q & 25Q (compact, balanced, zero overlap with bottom fiducials) */}
        {!is50Q && (() => {
          const dirY = gridBottom + 12;
          const maxDirBottom = layout.sheetHeight - 108;
          const dirH = Math.max(96, Math.min(116, maxDirBottom - dirY));
          const dirLineGap = Math.max(16, Math.min(20, (dirH - 42) / 3.4));
          const dirFirstLineY = dirY + 42;
          return (
            <g>
              {/* Organized Directions Card */}
              <rect
                x={gridLeft}
                y={dirY}
                width={cardW}
                height={dirH}
                rx={7}
                fill="#f8fafc"
                stroke="#cbd5e1"
                strokeWidth={1.5}
              />
              <text
                x={layout.idCenterX}
                y={dirY + 18}
                textAnchor="middle"
                fill="#0f172a"
                fontSize={11.5}
                fontWeight={800}
                fontFamily="Arial, sans-serif"
              >
                DIRECTIONS
              </text>
              <line
                x1={gridLeft + 10}
                y1={dirY + 25}
                x2={gridRight - 10}
                y2={dirY + 25}
                stroke="#cbd5e1"
                strokeWidth={1.2}
              />
              <text x={gridLeft + 10} y={dirFirstLineY} fill="#334155" fontSize={10.5} fontFamily="Arial, sans-serif">
                • Use dark pencil or black pen.
              </text>
              <text x={gridLeft + 10} y={dirFirstLineY + dirLineGap} fill="#334155" fontSize={10.5} fontFamily="Arial, sans-serif">
                • Shade entire circle darkly.
              </text>
              <text x={gridLeft + 10} y={dirFirstLineY + dirLineGap * 2} fill="#334155" fontSize={10.5} fontFamily="Arial, sans-serif">
                • Erase stray marks completely.
              </text>
              <text x={gridLeft + 10} y={dirFirstLineY + dirLineGap * 3} fill="#334155" fontSize={10.5} fontFamily="Arial, sans-serif">
                • Keep corner squares clear.
              </text>
            </g>
          );
        })()}
      </g>
    );
  };

  /**
   * Footer: form-type marker bits + ScanMO branding (positioned dynamically by sheetHeight).
   */
  const renderFooter = () => {
    const baseY = layout.sheetHeight - 42;
    const is50Q = layout.questionCount === 50 || layout.questionCount === 60;
    return (
      <g>
        {/* Form type detector bits */}
        <rect
          x={formMarkers.bitA.cx - formMarkers.bitA.size / 2}
          y={formMarkers.bitA.cy - formMarkers.bitA.size / 2}
          width={formMarkers.bitA.size}
          height={formMarkers.bitA.size}
          fill={bitA ? '#000000' : '#ffffff'}
          stroke="#555555"
          strokeWidth={1.5}
        />
        <rect
          x={formMarkers.bitB.cx - formMarkers.bitB.size / 2}
          y={formMarkers.bitB.cy - formMarkers.bitB.size / 2}
          width={formMarkers.bitB.size}
          height={formMarkers.bitB.size}
          fill={bitB ? '#000000' : '#ffffff'}
          stroke="#555555"
          strokeWidth={1.5}
        />
        <rect
          x={formMarkers.bitE.cx - formMarkers.bitE.size / 2}
          y={formMarkers.bitE.cy - formMarkers.bitE.size / 2}
          width={formMarkers.bitE.size}
          height={formMarkers.bitE.size}
          fill={includeE ? '#000000' : '#ffffff'}
          stroke="#555555"
          strokeWidth={1.5}
        />

        {!is50Q ? (
          <text
            x={390}
            y={layout.sheetHeight - 58}
            textAnchor="middle"
            fill="#475569"
            fontSize={12.5}
            fontWeight={600}
            fontFamily="Arial, sans-serif"
          >
            Shade the bubble fully with a dark pen or pencil. One bubble per question.
          </text>
        ) : (
          <>
            {/* "Get this form at KeyPop" branding */}
            <text x={114} y={baseY - 14} fill="#334155" fontSize={14} fontWeight={600} fontFamily="Arial, sans-serif">Get this form</text>
            <text x={114} y={baseY + 4} fill="#334155" fontSize={14} fontWeight={600} fontFamily="Arial, sans-serif">and more at:</text>
            <text
              x={330}
              y={baseY + 6}
              textAnchor="middle"
              fill="#15803d"
              fontSize={38}
              fontWeight={900}
              fontFamily="Arial Black, Arial, sans-serif"
              letterSpacing={-0.6}
            >
              KeyPop
            </text>

            {/* Copyright note */}
            <text x={456} y={baseY - 12} fill="#334155" fontSize={12.5} fontWeight={600} fontFamily="Arial, sans-serif">© KeyPop {new Date().getFullYear()}</text>
            <text x={456} y={baseY + 5} fill="#334155" fontSize={12.5} fontWeight={600} fontFamily="Arial, sans-serif">Free to print &amp; use.</text>
          </>
        )}
      </g>
    );
  };

  /**
   * 50Q side margin text (rotated, matching ZipGrade: Teachers lower-left, Students upper-right)
   */
  const render50QSideText = () => (
    <g>
      <text
        transform="rotate(-90)"
        x={-1170}
        y={44}
        fill="#334155"
        fontSize={13.5}
        fontWeight={600}
        fontFamily="Arial, sans-serif"
      >
        Teachers: Hold paper on flat surface when grading.
      </text>
      <text
        transform="rotate(-90)"
        x={-1140}
        y={62}
        fill="#334155"
        fontSize={13.5}
        fontWeight={600}
        fontFamily="Arial, sans-serif"
      >
        Be aware of bright lights and shadows.
      </text>
      <text
        transform="rotate(90)"
        x={230}
        y={-954}
        fill="#334155"
        fontSize={13.5}
        fontWeight={600}
        fontFamily="Arial, sans-serif"
      >
        Students: Fill circles completely with black ink or pencil.
      </text>
      <text
        transform="rotate(90)"
        x={260}
        y={-938}
        fill="#333333"
        fontSize={12}
        fontFamily="Arial, sans-serif"
      >
        Erase all stray marks completely.
      </text>
    </g>
  );

  return (
    <section>
      <div className="section-header no-print" style={{ marginBottom: '0.85rem' }}>
        <div>
          <h1 className="section-title">Answer Sheets</h1>
          <p className="section-desc">
            {metadata.questionCount} items ({includeE ? 'A–E' : 'A–D'}) •{' '}
            {sectionStudents.length > 0
              ? `${sectionStudents.length} dedicated sheets for ${metadata.gradeSection}`
              : 'Blank write-in sheet (4 per A4 page)'}
          </p>
        </div>
      </div>

      {/* Organized Export & Print Action Card */}
      <div
        className="card no-print"
        style={{
          marginBottom: '1rem',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.65rem',
        }}
      >
        <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#15803d', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          Download &amp; Print
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={downloadingFmt !== null}
            onClick={() => void handleDownload4UpDocx()}
            title="Download 4-up A4 DOCX (1 page if Blank, or all students in selected section)"
          >
            <FileText size={16} />
            <span>
              {downloadingFmt === 'docx'
                ? `Building${batchProgress ? ` (${batchProgress})` : '…'}`
                : sectionStudents.length > 0
                  ? `A4 DOCX (${sectionStudents.length})`
                  : 'A4 DOCX (4-Up)'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={downloadingFmt !== null}
            onClick={() => void handlePrint()}
            title="Print 4 answer sheets per A4 page (20, 25, 50, or 60 items)"
          >
            <Printer size={17} />
            <span>
              {downloadingFmt === 'print'
                ? `Preparing${batchProgress ? ` (${batchProgress})` : '…'}`
                : sectionStudents.length > 0
                  ? `Print All (${Math.ceil(sectionStudents.length / 4)} A4)`
                  : 'Print A4 (4-Up)'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-soft"
            disabled={downloadingFmt !== null}
            onClick={() => void handleDownload4UpPdf()}
            title="Download 4-up A4 PDF with dashed cut guides (300 DPI)"
          >
            <FileText size={16} />
            <span>
              {downloadingFmt === 'pdf'
                ? `Building${batchProgress ? ` (${batchProgress})` : '…'}`
                : sectionStudents.length > 0
                  ? `A4 PDF (${sectionStudents.length})`
                  : 'A4 PDF (4-Up)'}
            </span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={downloadingFmt !== null}
            onClick={() => void handleDownloadImage('png')}
            title="Download single Super HD PNG (2400px, 300 DPI)"
          >
            <Download size={16} />
            <span>{downloadingFmt === 'png' ? 'Exporting…' : 'HD PNG (1-Up)'}</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={downloadingFmt !== null}
            onClick={() => void handleDownloadImage('jpeg')}
            title="Download single Super HD JPEG (2400px, 300 DPI)"
          >
            <Download size={16} />
            <span>{downloadingFmt === 'jpeg' ? 'Exporting…' : 'HD JPEG (1-Up)'}</span>
          </button>
        </div>
      </div>

      <div className="split-layout">
        <aside className="card no-print">
          <h2 className="card-title">1. Sheet Format &amp; Items</h2>

          <div className="field">
            <label>Number of Items</label>
            <div
              className="seg-control"
              style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
              role="group"
              aria-label="Number of questions"
            >
              {QUESTION_COUNT_OPTIONS.map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`seg-btn ${metadata.questionCount === count ? 'active' : ''}`}
                  onClick={() => handleSelectCount(count)}
                >
                  {count} Items
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Answer Choices</label>
            <div
              className="seg-control"
              style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
              role="group"
              aria-label="Answer choices A to D or A to E"
            >
              <button
                type="button"
                className={`seg-btn ${!includeE ? 'active' : ''}`}
                onClick={() => handleToggleOptionE(false)}
              >
                A – D (4 choices)
              </button>
              <button
                type="button"
                className={`seg-btn ${includeE ? 'active' : ''}`}
                onClick={() => handleToggleOptionE(true)}
              >
                A – E (5 choices)
              </button>
            </div>
          </div>

          <div className="field">
            <label htmlFor="sheet-title">Test Title</label>
            <input
              id="sheet-title"
              className="input"
              type="text"
              value={metadata.testTitle}
              placeholder="e.g. VALUES EDUCATION SUMMATIVE TEST II"
              onChange={(e) => onChangeMetadata({ ...metadata, testTitle: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="sheet-subject">Subject (Optional)</label>
            <input
              id="sheet-subject"
              className="input"
              type="text"
              value={metadata.subject ?? ''}
              placeholder="e.g. Values Education"
              onChange={(e) => onChangeMetadata({ ...metadata, subject: e.target.value })}
            />
          </div>

          <div className="field">
            <label htmlFor="sheet-grade-sec">Grade &amp; Section (Dedicated Sheet)</label>
            {availableSections.length > 0 && (
              <select
                id="sheet-grade-sec"
                className="input"
                style={{ marginBottom: '0.45rem' }}
                value={
                  availableSections.includes(metadata.gradeSection ?? '')
                    ? metadata.gradeSection
                    : ''
                }
                onChange={(e) =>
                  onChangeMetadata({ ...metadata, gradeSection: e.target.value })
                }
              >
                <option value="">Blank (Write-in on paper)</option>
                {availableSections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            )}
            <input
              className="input"
              type="text"
              value={metadata.gradeSection ?? ''}
              placeholder="e.g. 9-Diplomacy (or leave blank)"
              onChange={(e) => onChangeMetadata({ ...metadata, gradeSection: e.target.value })}
            />
          </div>

          {/* Test Types / Sections Editor (Collapsible) */}
          <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: showAdvancedSections ? 8 : 0 }}>
              <label style={{ margin: 0 }}>2. Test Parts / Sections (Optional)</label>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setShowAdvancedSections((v) => !v)}
              >
                {showAdvancedSections ? 'Hide' : 'Configure'}
              </button>
            </div>
            {showAdvancedSections && (
            <>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={addSection}
              >
                <Plus size={13} />
                <span>Add Part</span>
              </button>
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onChangeMetadata({ ...metadata, sections: undefined })}
              >
                Standard MC
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onChangeMetadata({
                    ...metadata,
                    sections: createMixedSectionPreset(metadata.questionCount),
                  })
                }
              >
                3-Part Mixed
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  onChangeMetadata({
                    ...metadata,
                    sections: createAllTrueFalsePreset(metadata.questionCount),
                  })
                }
              >
                All True/False
              </button>
            </div>

            {(metadata.sections ?? []).map((sec, idx) => (
              <div
                key={sec.id}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 9,
                  padding: '0.55rem',
                  marginBottom: '0.45rem',
                  background: 'var(--bg-subtle)',
                  display: 'grid',
                  gap: '0.4rem',
                }}
              >
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                  <input
                    className="input"
                    style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem' }}
                    value={sec.title}
                    placeholder="Section Title (e.g. PART I — TRUE OR FALSE)"
                    onChange={(e) => updateSection(idx, { title: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => removeSection(idx)}
                    title="Remove section"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 0.8fr 0.8fr', gap: '0.35rem' }}>
                  <select
                    className="input"
                    style={{ padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                    value={sec.type}
                    onChange={(e) =>
                      updateSection(idx, {
                        type: e.target.value as TestSectionType,
                        optionCount:
                          e.target.value === 'matching'
                            ? 6
                            : e.target.value === 'true_false'
                              ? undefined
                              : 4,
                      })
                    }
                  >
                    <option value="multiple_choice">Multiple Choice</option>
                    <option value="true_false">True or False (T/F)</option>
                    <option value="matching">Matching (A–F)</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={metadata.questionCount}
                    className="input"
                    style={{ padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                    value={sec.startQuestion}
                    title="From item #"
                    onChange={(e) =>
                      updateSection(idx, { startQuestion: Math.max(1, Number(e.target.value) || 1) })
                    }
                  />
                  <input
                    type="number"
                    min={1}
                    max={metadata.questionCount}
                    className="input"
                    style={{ padding: '0.32rem 0.45rem', fontSize: '0.78rem' }}
                    value={sec.endQuestion}
                    title="To item #"
                    onChange={(e) =>
                      updateSection(idx, {
                        endQuestion: Math.min(metadata.questionCount, Number(e.target.value) || 1),
                      })
                    }
                  />
                </div>
              </div>
            ))}
            </>
            )}
          </div>

          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              padding: '0.85rem',
              fontSize: '0.82rem',
              color: 'var(--text-secondary)',
            }}
          >
            <strong style={{ color: 'var(--text-primary)', display: 'block', marginBottom: 4 }}>
              Print Tips
            </strong>
            <ul style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.3rem' }}>
              <li>
                4R (4&quot; × 6&quot;) at 300 DPI — fits <strong>{metadata.questionCount} items</strong> compactly.
              </li>
              <li>Keep all 4 corner squares visible when scanning.</li>
              <li>Fill bubbles darkly with black ink or pencil.</li>
              <li>Erase stray marks completely before scanning.</li>
            </ul>
          </div>
        </aside>

        <div className={`sheet-preview-stage${print4UpUrls.length > 0 ? ' no-print' : ''}`}>
          <div
            className="printable-sheet-frame"
            style={{
              aspectRatio: `1000 / ${layout.sheetHeight}`,
              maxWidth: layout.questionCount === 20 || layout.questionCount === 25 ? 490 : 600,
            }}
          >
            <svg
              ref={svgRef}
              className="printable-sheet-svg"
              viewBox={`0 0 ${SHEET_WIDTH} ${layout.sheetHeight}`}
              xmlns="http://www.w3.org/2000/svg"
              role="img"
              aria-label={`KeyPop ${metadata.questionCount}-question answer sheet`}
            >
              <rect x={0} y={0} width={SHEET_WIDTH} height={layout.sheetHeight} fill="#ffffff" />
              <FiducialMarkerSvg cx={fiducials.tl.x} cy={fiducials.tl.y} />
              <FiducialMarkerSvg cx={fiducials.tr.x} cy={fiducials.tr.y} />
              <FiducialMarkerSvg cx={fiducials.bl.x} cy={fiducials.bl.y} />
              <FiducialMarkerSvg cx={fiducials.br.x} cy={fiducials.br.y} />
              {layout.questionCount !== 50 && layout.questionCount !== 60 ? render20QHeader(previewStudent) : render50QHeader(previewStudent)}
              {(layout.questionCount === 50 || layout.questionCount === 60) && render50QKeyVersion()}
              {(layout.questionCount === 50 || layout.questionCount === 60) && render50QSideText()}
              {renderIdGrid(previewStudent)}
              {renderColumnHeaders()}
              {renderQuestionRows()}
              {renderFooter()}
            </svg>
          </div>
        </div>
      </div>

      {/* Offscreen SVG used during batch section export (renders each student's Name & KeyPop ID) */}
      <svg
        ref={batchSvgRef}
        viewBox={`0 0 ${SHEET_WIDTH} ${layout.sheetHeight}`}
        xmlns="http://www.w3.org/2000/svg"
        style={{
          position: 'fixed',
          left: -99999,
          top: 0,
          width: 1000,
          height: layout.sheetHeight,
          opacity: 0,
          pointerEvents: 'none',
        }}
        aria-hidden="true"
      >
        <rect x={0} y={0} width={SHEET_WIDTH} height={layout.sheetHeight} fill="#ffffff" />
        <FiducialMarkerSvg cx={fiducials.tl.x} cy={fiducials.tl.y} />
        <FiducialMarkerSvg cx={fiducials.tr.x} cy={fiducials.tr.y} />
        <FiducialMarkerSvg cx={fiducials.bl.x} cy={fiducials.bl.y} />
        <FiducialMarkerSvg cx={fiducials.br.x} cy={fiducials.br.y} />
        {layout.questionCount !== 50 && layout.questionCount !== 60 ? render20QHeader(batchStudent) : render50QHeader(batchStudent)}
        {(layout.questionCount === 50 || layout.questionCount === 60) && render50QKeyVersion()}
        {(layout.questionCount === 50 || layout.questionCount === 60) && render50QSideText()}
        {renderIdGrid(batchStudent)}
        {renderColumnHeaders()}
        {renderQuestionRows()}
        {renderFooter()}
      </svg>

      {print4UpUrls.length > 0 && (
        <div className="print-only-4up">
          {print4UpUrls.map((url, idx) => (
            <div key={`p4-${idx}`} className="print-4up-page">
              <img
                src={url}
                alt={`4-Up A4 Answer Sheets Page ${idx + 1}`}
                className="print-4up-img"
              />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
