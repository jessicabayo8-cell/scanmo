import { SectionMpsLmsReport } from './mpsLmsReport';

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

function wTable(headers: string[], rows: string[][], colWidthsTwips?: number[]): string {
  const totalW = 9746; // A4 width (11906) - 2*1080 margins
  const widths =
    colWidthsTwips && colWidthsTwips.length === headers.length
      ? colWidthsTwips
      : headers.map(() => Math.floor(totalW / headers.length));

  const tblPr = `<w:tblPr><w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders>
    <w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>
  </w:tblBorders></w:tblPr>`;

  const gridCols = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('');

  const makeRow = (cells: string[], isHeader: boolean, zebra: boolean) => {
    const shd = isHeader
      ? '<w:shd w:val="clear" w:color="auto" w:fill="15803D"/>'
      : zebra
        ? '<w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/>'
        : '';
    const color = isHeader ? 'FFFFFF' : '0F172A';
    const tds = cells
      .map((val, idx) => {
        const w = widths[idx] ?? 1500;
        return `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shd}<w:tcMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tcMar></w:tcPr>${wParagraph(val, { bold: isHeader, sizeHalfPt: isHeader ? 18 : 17, color, spaceAfter: 0 })}</w:tc>`;
      })
      .join('');
    return `<w:tr>${tds}</w:tr>`;
  };

  const headRow = makeRow(headers, true, false);
  const bodyRows = rows.map((r, i) => makeRow(r, false, i % 2 === 1)).join('');

  return `<w:tbl>${tblPr}<w:tblGrid>${gridCols}</w:tblGrid>${headRow}${bodyRows}</w:tbl>`;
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
  questionCount: number;
  sections: SectionMpsLmsReport[];
  overall?: SectionMpsLmsReport;
  headerFooter: DocxHeaderFooterConfig;
}): Blob {
  const { quizName, subject, gradeLevel, questionCount, sections, overall, headerFooter } = params;

  const bodyParts: string[] = [];

  bodyParts.push(
    wParagraph('ASSESSMENT REPORT: MPS & LEAST MASTERED SKILLS (LMS)', {
      bold: true,
      sizeHalfPt: 28,
      color: '14532D',
      align: 'center',
      spaceAfter: 60,
    }),
  );
  bodyParts.push(
    wParagraph(
      `${quizName}${subject ? ` • ${subject}` : ''}${gradeLevel ? ` • ${gradeLevel}` : ''} (${questionCount} Items)`,
      { bold: true, sizeHalfPt: 22, color: '0F172A', align: 'center', spaceAfter: 60 },
    ),
  );
  bodyParts.push(
    wParagraph(
      `Generated via KeyPop on ${new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}`,
      { sizeHalfPt: 18, color: '64748B', align: 'center', spaceAfter: 200 },
    ),
  );

  if (sections.length > 0) {
    bodyParts.push(
      wParagraph('1. MEAN PERCENTAGE SCORE (MPS) SUMMARY BY SECTION', {
        bold: true,
        sizeHalfPt: 22,
        color: '15803D',
        spaceAfter: 80,
      }),
    );

    const summaryRows = sections.map((s) => [
      s.sectionName,
      String(s.studentCount),
      `${s.meanScore.toFixed(2)} (SD ${s.stdDev.toFixed(2)})`,
      `${s.mps.toFixed(2)}%`,
      s.mpsDescriptive,
      `${s.highestScore} / ${s.lowestScore}`,
      `${s.passingRate.toFixed(1)}%`,
    ]);
    if (overall && sections.length > 1) {
      summaryRows.push([
        'OVERALL',
        String(overall.studentCount),
        `${overall.meanScore.toFixed(2)} (SD ${overall.stdDev.toFixed(2)})`,
        `${overall.mps.toFixed(2)}%`,
        overall.mpsDescriptive,
        `${overall.highestScore} / ${overall.lowestScore}`,
        `${overall.passingRate.toFixed(1)}%`,
      ]);
    }

    bodyParts.push(
      wTable(
        ['Section', 'N', 'Mean / SD', 'MPS', 'Mastery Level', 'High / Low', 'Pass >=75%'],
        summaryRows,
        [1900, 650, 1450, 1000, 2246, 1200, 1300],
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 160 }));
  }

  // Full DepEd-style Item Analysis Table (for overall or selected single section)
  const iaSource = overall ?? sections[0];
  if (iaSource && iaSource.items.length > 0) {
    bodyParts.push(
      wParagraph(
        `2. ITEM ANALYSIS (${iaSource.sectionName.toUpperCase()} • 27% Upper/Lower Group N = ${iaSource.items[0].groupSize27})`,
        { bold: true, sizeHalfPt: 22, color: '15803D', spaceAfter: 80 },
      ),
    );

    const iaRows = iaSource.items.map((it) => [
      String(it.question),
      it.correctOption,
      String(it.upperCorrect),
      String(it.lowerCorrect),
      `${it.difficultyIndex.toFixed(2)} (${it.difficultyInterpretation})`,
      `${it.discriminationIndex.toFixed(2)} (${it.discriminationInterpretation})`,
      it.recommendation,
    ]);
    bodyParts.push(
      wTable(
        ['Item', 'Key', 'Upper', 'Lower', 'Difficulty Index', 'Discrim. Index', 'Evaluation / Recommendation'],
        iaRows,
        [750, 650, 850, 850, 1950, 2250, 2446],
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 180 }));
  }

  sections.forEach((sec, idx) => {
    bodyParts.push(
      wParagraph(
        `SECTION ${idx + 1}: ${sec.sectionName.toUpperCase()} — MPS: ${sec.mps.toFixed(2)}% (${sec.mpsDescriptive}, N = ${sec.studentCount})`,
        { bold: true, sizeHalfPt: 22, color: '14532D', spaceAfter: 80 },
      ),
    );

    bodyParts.push(
      wParagraph('Auto-Detected Least Mastered Skills / Items (LMS)', {
        bold: true,
        sizeHalfPt: 20,
        color: 'B91C1C',
        spaceAfter: 60,
      }),
    );

    const lmsRows = sec.leastMasteredItems.map((it, rIdx) => [
      String(rIdx + 1),
      `Item #${it.question} (Key: ${it.correctOption})`,
      `${it.correctCount} / ${it.totalCount}`,
      `${it.masteryPercent.toFixed(1)}%`,
      `${it.difficultyIndex.toFixed(2)} (${it.difficultyInterpretation})`,
      it.recommendation,
    ]);
    bodyParts.push(
      wTable(
        ['Rank', 'Item / Skill', 'Correct', '% Mastery', 'Difficulty', 'Evaluation'],
        lmsRows,
        [750, 2100, 1300, 1300, 1950, 2346],
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 120 }));

    bodyParts.push(
      wParagraph(`Student Scores — ${sec.sectionName}`, {
        bold: true,
        sizeHalfPt: 20,
        color: '0F172A',
        spaceAfter: 60,
      }),
    );

    const stuRows = sec.results.map((r, sIdx) => [
      String(sIdx + 1),
      r.lrn || r.scanmoId || '—',
      r.fullName,
      `${r.score} / ${r.total}`,
      `${r.percentage}%`,
    ]);
    bodyParts.push(
      wTable(
        ['#', 'LRN / ID', 'Student Name', 'Score', '%'],
        stuRows,
        [700, 2100, 4246, 1500, 1200],
      ),
    );
    bodyParts.push(wParagraph('', { spaceAfter: 200 }));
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
