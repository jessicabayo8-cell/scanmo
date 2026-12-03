import { buildLeastMasteredInterventionRows, SectionMpsLmsReport } from './mpsLmsReport';

export interface DocxImageAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export interface DocxHeaderFooterConfig {
  headerLine1: string;
  headerLine2: string;
  footerText: string;
  headerImage?: DocxImageAsset | null;
  footerImage?: DocxImageAsset | null;
}

function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wParagraph(
  text: string,
  opts?: {
    bold?: boolean;
    sizeHalfPt?: number;
    color?: string;
    align?: 'left' | 'center' | 'right';
    spaceAfter?: number;
  },
): string {
  const alignXml = opts?.align ? `<w:jc w:val="${opts.align}"/>` : '';
  const spacingXml =
    opts?.spaceAfter !== undefined
      ? `<w:spacing w:after="${opts.spaceAfter}"/>`
      : '<w:spacing w:after="100"/>';
  const rPr = [
    opts?.bold ? '<w:b/>' : '',
    opts?.sizeHalfPt
      ? `<w:sz w:val="${opts.sizeHalfPt}"/><w:szCs w:val="${opts.sizeHalfPt}"/>`
      : '<w:sz w:val="20"/><w:szCs w:val="20"/>',
    opts?.color ? `<w:color w:val="${opts.color}"/>` : '',
  ].join('');
  return `<w:p><w:pPr>${alignXml}${spacingXml}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}

function dataUrlToBytes(dataUrl: string): { ext: 'png' | 'jpg'; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'png' ? 'png' : 'jpg';
  const bin = atob(match[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return { ext, bytes };
}

function wDrawingParagraph(
  rId: string,
  docPrId: number,
  name: string,
  imgW: number,
  imgH: number,
): string {
  // Full A4 printable width (~6.77 in = 6187440 EMU), max height ~1.35 in (1234440 EMU)
  const maxW = 6187440;
  const maxH = 1234440;
  const aspect = imgH / Math.max(1, imgW);
  let cx = maxW;
  let cy = Math.round(cx * aspect);
  if (cy > maxH) {
    cy = maxH;
    cx = Math.round(cy / Math.max(0.01, aspect));
  }

  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="40"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="${escapeXml(name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escapeXml(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function wTable(
  headers: string[],
  rows: string[][],
  colWidthsTwips?: number[],
  opts?: {
    headerFill?: string;
    lastRowDark?: boolean;
    centerCols?: number[];
    fontSizeHalfPt?: number;
  },
): string {
  const totalW = 9746; // A4 width (11906) - 2*1080 margins
  const widths =
    colWidthsTwips && colWidthsTwips.length === headers.length
      ? colWidthsTwips
      : headers.map(() => Math.floor(totalW / headers.length));
  const headerFill = opts?.headerFill ?? '16365D';
  const bodySize = opts?.fontSizeHalfPt ?? 17;
  const centerSet = new Set(opts?.centerCols ?? []);

  const tblPr = `<w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
  </w:tblBorders></w:tblPr>`;

  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const makeRow = (cells: string[], isHeader: boolean, zebra: boolean, isDarkTotal = false) => {
    const shd = isHeader || isDarkTotal
      ? `<w:shd w:val="clear" w:color="auto" w:fill="${headerFill}"/>`
      : zebra
        ? '<w:shd w:val="clear" w:color="auto" w:fill="F4F7FA"/>'
        : '';
    const color = isHeader || isDarkTotal ? 'FFFFFF' : '0F172A';
    const tds = cells
      .map((val, idx) => {
        const w = widths[idx] ?? 1500;
        const align = isHeader || centerSet.has(idx) ? 'center' : 'left';
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="center"/>${shd}<w:tcMar><w:top w:w="75" w:type="dxa"/><w:bottom w:w="75" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(val, { bold: isHeader || isDarkTotal, sizeHalfPt: isHeader ? 18 : bodySize, color, align, spaceAfter: 0 })}</w:tc>`;
      })
      .join('');
    return `<w:tr>${tds}</w:tr>`;
  };

  const headRow = makeRow(headers, true, false);
  const bodyRows = rows
    .map((r, i) => makeRow(r, false, i % 2 === 1, Boolean(opts?.lastRowDark && i === rows.length - 1)))
    .join('');

  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${headRow}${bodyRows}</w:tbl>`;
}

function wBanner(title: string, subtitle?: string): string {
  const totalW = 9746;
  const subXml = subtitle
    ? wParagraph(subtitle, { bold: true, sizeHalfPt: 18, color: 'E2E8F0', align: 'center', spaceAfter: 0 })
    : '';
  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders>
    <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
    <w:insideH w:val="none"/><w:insideV w:val="none"/>
  </w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="${totalW}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="${totalW}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="16365D"/><w:tcMar><w:top w:w="140" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:left w:w="160" w:type="dxa"/><w:right w:w="160" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(title, { bold: true, sizeHalfPt: 30, color: 'FFFFFF', align: 'center', spaceAfter: subtitle ? 30 : 0 })}${subXml}</w:tc></w:tr></w:tbl>`;
}

function wMetaGrid(pairs: Array<[string, string, string, string]>): string {
  const totalW = 9746;
  const widths = [1700, 3173, 1700, 3173];
  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');
  const rows = pairs
    .map(([l1, v1, l2, v2]) => {
      const cells = [
        { text: l1, bold: true, borderBottom: false, align: 'right' as const },
        { text: v1 || ' ', bold: false, borderBottom: true, align: 'left' as const },
        { text: l2, bold: true, borderBottom: false, align: 'right' as const },
        { text: v2 || ' ', bold: false, borderBottom: true, align: 'left' as const },
      ];
      return `<w:tr>${cells
        .map((c, idx) => {
          const bdr = c.borderBottom
            ? '<w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/></w:tcBorders>'
            : '<w:tcBorders><w:bottom w:val="none"/></w:tcBorders>';
          return `<w:tc><w:tcPr><w:tcW w:w="${widths[idx]}" w:type="dxa"/>${bdr}<w:tcMar><w:top w:w="50" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(c.text, { bold: c.bold, sizeHalfPt: 18, color: '0F172A', align: c.align, spaceAfter: 0 })}</w:tc>`;
        })
        .join('')}</w:tr>`;
    })
    .join('');

  return `<w:tbl><w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders></w:tblPr><w:tblGrid>${gridCols}</w:tblGrid>${rows}</w:tbl>`;
}

function wSignatureBlock(teacherName?: string): string {
  const todayStr = new Date().toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  return wMetaGrid([
    ['Prepared by:', teacherName || '__________________________', 'Date:', todayStr],
    ['Noted by:', '______________________ (Principal / Dept. Head)', 'Date:', '__________________'],
  ]);
}

function wPageBreak(): string {
  return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
}

// ── Minimal Pure-TS ZIP (STORE method 0 + CRC32) ─────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBlob(files: Array<{ name: string; content: string | Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const dataBytes = typeof f.content === 'string' ? enc.encode(f.content) : f.content;
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, dataBytes);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);

    centralParts.push(cd);
    offset += lh.length + dataBytes.length;
  }

  let cdSize = 0;
  for (const c of centralParts) cdSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function buildMpsLmsDocxBlob(params: {
  quizName: string;
  subject?: string;
  gradeLevel?: string;
  term?: string;
  schoolName?: string;
  schoolYear?: string;
  subjectTeacher?: string;
  questionCount: number;
  sections: SectionMpsLmsReport[];
  overall?: SectionMpsLmsReport;
  headerFooter: DocxHeaderFooterConfig;
}): Blob {
  const {
    quizName,
    subject,
    gradeLevel,
    term,
    schoolName,
    schoolYear,
    subjectTeacher,
    questionCount,
    sections,
    overall,
    headerFooter,
  } = params;

  const bodyParts: string[] = [];
  const cleanSubject = subject || '—';
  const cleanGrade = gradeLevel || '—';
  const cleanTerm = term || '—';
  const cleanSchool = schoolName || headerFooter.headerLine2 || headerFooter.headerLine1 || '—';
  const cleanSy = schoolYear || '2026–2027';
  const cleanTeacher = subjectTeacher || '—';

  // ── PAGE 1: MEAN PERCENTAGE SCORE (MPS) — Summary per Section ────────────
  bodyParts.push(wBanner('MEAN PERCENTAGE SCORE (MPS)', 'Summary per Section'));
  bodyParts.push(wParagraph('', { spaceAfter: 100 }));
  bodyParts.push(
    wMetaGrid([
      ['School:', cleanSchool, 'School year:', cleanSy],
      ['Learning area:', cleanSubject, 'Grade level:', cleanGrade],
      ['Term:', cleanTerm, 'Test:', quizName],
    ]),
  );
  bodyParts.push(wParagraph('', { spaceAfter: 120 }));

  if (sections.length > 0) {
    const mpsRows = sections.map((s) => {
      const totalScore = s.results.reduce((acc, r) => acc + r.score, 0);
      return [
        s.sectionName,
        String(s.studentCount),
        String(questionCount),
        String(totalScore),
        s.meanScore.toFixed(2),
        `${s.mps.toFixed(2)}%`,
        s.mpsDescriptive,
      ];
    });

    const agg = overall ?? sections[0];
    const totalLearners = sections.reduce((acc, s) => acc + s.studentCount, 0);
    const grandTotalScore = sections.reduce(
      (acc, s) => acc + s.results.reduce((a, r) => a + r.score, 0),
      0,
    );
    mpsRows.push([
      'Total / Average',
      String(totalLearners),
      String(questionCount),
      String(grandTotalScore),
      agg.meanScore.toFixed(2),
      `${agg.mps.toFixed(2)}%`,
      agg.mpsDescriptive,
    ]);

    bodyParts.push(
      wTable(
        [
          'Section',
          'No. of Learners',
          'No. of Items',
          'Total Score',
          'Mean',
          'MPS (%)',
          'Descriptive Equivalent',
        ],
        mpsRows,
        [1700, 1150, 1000, 1050, 950, 1050, 2846],
        { headerFill: '16365D', lastRowDark: true, centerCols: [1, 2, 3, 4, 5] },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 140 }));
  }

  // DepEd 7-band Mastery Scale Legend
  bodyParts.push(
    wTable(
      ['96-100', '86-95', '66-85', '35-65', '15-34', '5-14', '0-4'],
      [
        [
          'Mastered',
          'Closely Approximating Mastery',
          'Moving Towards Mastery',
          'Average Mastery',
          'Low Mastery',
          'Very Low Mastery',
          'Absolutely No Mastery',
        ],
      ],
      [1150, 1650, 1550, 1350, 1250, 1350, 1446],
      { headerFill: '16365D', centerCols: [0, 1, 2, 3, 4, 5, 6], fontSizeHalfPt: 15 },
    ),
  );
  bodyParts.push(
    wParagraph('MPS = total score ÷ (learners × items) × 100.', {
      sizeHalfPt: 16,
      color: '64748B',
      align: 'center',
      spaceAfter: 180,
    }),
  );
  bodyParts.push(wSignatureBlock(subjectTeacher));

  // ── PAGE 2+: ITEM ANALYSIS & LEAST MASTERED COMPETENCIES (Per Section / Overall) ─
  const reportTargets = sections.length === 1 ? sections : overall ? [overall] : sections;

  reportTargets.forEach((sec) => {
    const gradeSecLabel =
      sections.length > 1 && sec.sectionName.startsWith('All Sections')
        ? `${cleanGrade} (All Sections)`
        : `${cleanGrade !== '—' ? `${cleanGrade} - ` : ''}${sec.sectionName}`;

    // ITEM ANALYSIS PAGE
    bodyParts.push(wPageBreak());
    bodyParts.push(wBanner('ITEM ANALYSIS'));
    bodyParts.push(wParagraph('', { spaceAfter: 100 }));
    bodyParts.push(
      wMetaGrid([
        ['Learning area:', cleanSubject, 'Grade and section:', gradeSecLabel],
        ['Term:', cleanTerm, 'Test:', quizName],
        ['Subject teacher:', cleanTeacher, 'Total Items:', String(questionCount)],
      ]),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 100 }));

    bodyParts.push(
      wTable(
        ['No. of learners who took the test', String(sec.studentCount), 'Mastery level (%)', '75'],
        [],
        [3800, 1746, 2600, 1600],
        { headerFill: '16365D' },
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 80 }));

    const iaRows = sec.items.map((it) => [
      String(it.question),
      it.learningCompetency,
      String(it.correctCount),
      `${it.masteryPercent.toFixed(1)}%`,
      it.remark,
    ]);
    bodyParts.push(
      wTable(
        [
          'Item No.',
          'Learning Competency',
          'No. of Learners with Correct Answer',
          '% Correct',
          'Remarks',
        ],
        iaRows,
        [850, 4646, 1750, 1050, 1450],
        { headerFill: '16365D', centerCols: [0, 2, 3, 4], fontSizeHalfPt: 16 },
      ),
    );

    // LEAST MASTERED COMPETENCIES PAGE (Intervention Plan)
    bodyParts.push(wPageBreak());
    bodyParts.push(wBanner('LEAST MASTERED COMPETENCIES', 'Intervention Plan'));
    bodyParts.push(wParagraph('', { spaceAfter: 100 }));
    bodyParts.push(
      wMetaGrid([
        ['Learning area:', cleanSubject, 'Grade and section:', gradeSecLabel],
        ['Term:', cleanTerm, 'Test:', quizName],
        ['Subject teacher:', cleanTeacher, 'School year:', cleanSy],
      ]),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 120 }));

    const lmsPlanRows = buildLeastMasteredInterventionRows(sec.items, 75).map((row) => [
      row.learningCompetency,
      `${row.percentCorrect.toFixed(1)}%`,
      row.possibleReason,
      row.intervention,
      row.date,
      row.remarks,
    ]);

    bodyParts.push(
      wTable(
        [
          'Learning Competency',
          '% Correct',
          'Possible Reason',
          'Intervention or Remediation',
          'Date',
          'Remarks',
        ],
        lmsPlanRows,
        [2150, 850, 2000, 2446, 1150, 1150],
        { headerFill: '16365D', centerCols: [1, 4, 5], fontSizeHalfPt: 16 },
      ),
    );
    bodyParts.push(
      wParagraph(
        'List the competencies below the mastery level (<75%), with their % correct. Remarks: improved, needs more time or referred.',
        { sizeHalfPt: 16, color: '64748B', align: 'center', spaceAfter: 180 },
      ),
    );
    bodyParts.push(wSignatureBlock(subjectTeacher));
  });

  const mediaFiles: Array<{ name: string; content: string | Uint8Array }> = [];

  // Optional Header Image
  const hdrDecoded = headerFooter.headerImage
    ? dataUrlToBytes(headerFooter.headerImage.dataUrl)
    : null;
  const hdrRelXml = hdrDecoded
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/header_img.${hdrDecoded.ext}"/>
</Relationships>`
    : '';
  if (hdrDecoded) {
    mediaFiles.push({
      name: `word/media/header_img.${hdrDecoded.ext}`,
      content: hdrDecoded.bytes,
    });
    mediaFiles.push({ name: 'word/_rels/header1.xml.rels', content: hdrRelXml });
  }

  // Optional Footer Image
  const ftrDecoded = headerFooter.footerImage
    ? dataUrlToBytes(headerFooter.footerImage.dataUrl)
    : null;
  const ftrRelXml = ftrDecoded
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/footer_img.${ftrDecoded.ext}"/>
</Relationships>`
    : '';
  if (ftrDecoded) {
    mediaFiles.push({
      name: `word/media/footer_img.${ftrDecoded.ext}`,
      content: ftrDecoded.bytes,
    });
    mediaFiles.push({ name: 'word/_rels/footer1.xml.rels', content: ftrRelXml });
  }

  const topMargin = hdrDecoded ? 1800 : 1152;
  const botMargin = ftrDecoded ? 1700 : 1152;

  const sectPr = `<w:sectPr>
    <w:headerReference w:type="default" r:id="rId1"/>
    <w:footerReference w:type="default" r:id="rId2"/>
    <w:pgSz w:w="11906" w:h="16838"/>
    <w:pgMar w:top="${topMargin}" w:right="1080" w:bottom="${botMargin}" w:left="1080" w:header="432" w:footer="432" w:gutter="0"/>
  </w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:body>${bodyParts.join('')}${sectPr}</w:body>
</w:document>`;

  const hdrDrawing =
    hdrDecoded && headerFooter.headerImage
      ? wDrawingParagraph(
          'rIdImg1',
          1,
          'HeaderBanner',
          headerFooter.headerImage.width,
          headerFooter.headerImage.height,
        )
      : '';
  const headerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  ${hdrDrawing}
  ${headerFooter.headerLine1 ? wParagraph(headerFooter.headerLine1, { bold: true, sizeHalfPt: 18, color: '14532D', align: 'center', spaceAfter: 20 }) : ''}
  ${headerFooter.headerLine2 ? wParagraph(headerFooter.headerLine2, { sizeHalfPt: 16, color: '475569', align: 'center', spaceAfter: 40 }) : ''}
  ${!hdrDrawing && !headerFooter.headerLine1 && !headerFooter.headerLine2 ? wParagraph('', { spaceAfter: 0 }) : ''}
</w:hdr>`;

  const ftrDrawing =
    ftrDecoded && headerFooter.footerImage
      ? wDrawingParagraph(
          'rIdImg2',
          2,
          'FooterBanner',
          headerFooter.footerImage.width,
          headerFooter.footerImage.height,
        )
      : '';
  const footerXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  ${ftrDrawing}
  ${headerFooter.footerText ? wParagraph(headerFooter.footerText, { sizeHalfPt: 16, color: '64748B', align: 'center', spaceAfter: 0 }) : !ftrDrawing ? wParagraph('KeyPop Assessment Report • A4', { sizeHalfPt: 16, color: '64748B', align: 'center', spaceAfter: 0 }) : ''}
</w:ftr>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>
  <Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>`;

  return buildZipBlob([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'word/_rels/document.xml.rels', content: docRelsXml },
    { name: 'word/header1.xml', content: headerXml },
    { name: 'word/footer1.xml', content: footerXml },
    { name: 'word/document.xml', content: documentXml },
    ...mediaFiles,
  ]);
}
