import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
import { AnswerKey, AnswerOption, CompetencyEntry, MappedItemCompetency } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was', 'were',
  'will', 'would', 'could', 'should', 'have', 'has', 'had', 'not', 'but',
  'you', 'your', 'they', 'their', 'them', 'she', 'her', 'his', 'him', 'its',
  'which', 'what', 'when', 'where', 'who', 'whom', 'whose', 'why', 'how',
  'following', 'statement', 'statements', 'sentence', 'sentences', 'passage',
  'question', 'answer', 'choose', 'best', 'correct', 'incorrect', 'true',
  'false', 'none', 'above', 'below', 'given', 'read', 'item', 'test', 'quiz',
  'grade', 'quarter', 'term', 'week', 'module', 'activity', 'worksheet',
  'learning', 'competency', 'competencies', 'melc', 'objective', 'objectives',
  'about', 'into', 'onto', 'upon', 'over', 'under', 'after', 'before', 'between',
  'through', 'during', 'using', 'used', 'based', 'among', 'such', 'than', 'then',
  'also', 'only', 'most', 'more', 'some', 'each', 'every', 'other', 'another',
  'can', 'may', 'might', 'must', 'shall', 'does', 'did', 'doing', 'done',
  'ang', 'mga', 'ng', 'sa', 'na', 'at', 'ay', 'ito', 'iyon', 'kung', 'para',
  'mula', 'dahil', 'upang', 'nang', 'may', 'wala', 'hindi', 'oo', 'ba',
]);

export function tokenizeKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return Array.from(new Set(words));
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream for .docx reading.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  // Pipe through Blob.stream() so reading & writing run concurrently (prevents >64KB stream deadlock)
  const decompressedStream = new Blob([copy])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(decompressedStream).arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Reads a ZIP archive (.docx) via Central Directory and extracts target XML entry bytes.
 */
async function readZipEntryText(buffer: ArrayBuffer, targetPath: string): Promise<string | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (EOCD: 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid .docx file (missing ZIP central directory).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > bytes.length) break;
    const sig = view.getUint32(cdOffset, true);
    if (sig !== 0x02014b50) break;

    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const entryName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (entryName !== targetPath) continue;

    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      return decoder.decode(compData);
    }
    if (method === 8) {
      const raw = await inflateRawBytes(compData);
      return decoder.decode(raw);
    }
    throw new Error(`Unsupported .docx compression method (${method}).`);
  }

  return null;
}

export async function extractTextFromDocx(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const xml = await readZipEntryText(buffer, 'word/document.xml');
  if (!xml) {
    throw new Error('Could not find word/document.xml inside this .docx file.');
  }

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('w:p'));
  const lines: string[] = [];

  for (const p of paragraphs) {
    const texts = Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent ?? '');
    const joined = texts.join('').replace(/\s+/g, ' ').trim();
    if (joined) lines.push(joined);
  }

  return lines.join('\n');
}

/**
 * Extracts table rows (<w:tbl> -> <w:tr> -> <w:tc>) from a .docx file for bulk student/class import,
 * falling back to non-empty paragraphs split as single-column or delimited rows.
 */
export async function extractRosterRowsFromDocx(
  file: File,
): Promise<{ rows: string[][]; inferredSection: string }> {
  const buffer = await file.arrayBuffer();
  const xml = await readZipEntryText(buffer, 'word/document.xml');
  if (!xml) {
    throw new Error('Could not find word/document.xml inside this .docx file.');
  }

  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const tables = Array.from(doc.getElementsByTagName('w:tbl'));
  const rows: string[][] = [];

  for (const tbl of tables) {
    const trs = Array.from(tbl.getElementsByTagName('w:tr'));
    for (const tr of trs) {
      const tcs = Array.from(tr.getElementsByTagName('w:tc'));
      const cells = tcs.map((tc) => {
        const ps = Array.from(tc.getElementsByTagName('w:p'));
        return ps
          .map((p) =>
            Array.from(p.getElementsByTagName('w:t'))
              .map((t) => t.textContent ?? '')
              .join(''),
          )
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
      });
      if (cells.some((c) => c.length > 0)) {
        rows.push(cells);
      }
    }
  }

  // Extract paragraphs to infer section/grade header or fallback list rows
  const allParagraphs = Array.from(doc.getElementsByTagName('w:p'))
    .map((p) =>
      Array.from(p.getElementsByTagName('w:t'))
        .map((t) => t.textContent ?? '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean);

  let inferredSection = '';
  for (const line of allParagraphs.slice(0, 12)) {
    const secMatch = line.match(/(?:grade\s*(?:&|and)?\s*section|section|class)\s*[:\-–]\s*(.+)$/i);
    if (secMatch && secMatch[1].trim().length <= 40) {
      inferredSection = secMatch[1].trim();
      break;
    }
  }
  if (!inferredSection) {
    inferredSection = file.name.replace(/\.(docx|xlsx|xls|csv)$/i, '').trim();
  }

  if (rows.length === 0) {
    for (const line of allParagraphs) {
      if (/^(?:grade|section|class|school|teacher|list\s+of)\b/i.test(line) && line.includes(':')) {
        continue;
      }
      if (line.includes('\t')) {
        rows.push(line.split('\t').map((c) => c.trim()));
      } else if (line.includes('|')) {
        rows.push(line.split('|').map((c) => c.trim()));
      } else {
        // e.g. "1. ABAD, CHRYZANDER REI - 109482150098" or "1. Juan Dela Cruz"
        const numbered = line.replace(/^\d+[.)]\s*/, '').trim();
        if (numbered.length >= 3) {
          rows.push([numbered]);
        }
      }
    }
  }

  return { rows, inferredSection };
}

export async function extractTextFromPdf(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const data = new Uint8Array(buffer);
  let pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
  try {
    const loadingTask = pdfjsLib.getDocument({ data });
    pdf = await Promise.race([
      loadingTask.promise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('PDF worker timeout')), 4000),
      ),
    ]);
  } catch {
    // Fallback without worker if worker URL fails or times out
    const fallbackTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      disableAutoFetch: true,
      disableStream: true,
      useWorkerFetch: false,
    } as Parameters<typeof pdfjsLib.getDocument>[0]);
    pdf = await fallbackTask.promise;
  }
  const pageTexts: string[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
    pageTexts.push(lines.join('\n'));
  }

  return pageTexts.join('\n');
}

/**
 * Decodes a text/CSV file as UTF-8 first, automatically falling back to Windows-1252
 * (ANSI) when invalid UTF-8 bytes are detected (e.g. Excel CSVs containing Ñ / ñ).
 */
export async function readFileTextSmart(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes).replace(/^\uFEFF/, '');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes).replace(/^\uFEFF/, '');
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

export async function extractTextFromDocument(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.docx') || file.type.includes('wordprocessingml')) {
    return extractTextFromDocx(file);
  }
  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    return extractTextFromPdf(file);
  }
  if (lower.endsWith('.txt')) {
    return readFileTextSmart(file);
  }
  throw new Error('Unsupported file format. Please upload a .docx or .pdf file.');
}

const DEPED_CODE_RE = /\b([A-Z]{1,4}\d{1,2}[A-Z]{1,4}-[IVX\da-z]+-[a-z\d-]+)\b/i;
const COMPETENCY_LABEL_RE =
  /^(?:most\s+essential\s+learning\s+competenc(?:y|ies)|learning\s+competenc(?:y|ies)|kasanayang\s+pampagkatuto|competenc(?:y|ies)|melcs?|learning\s+targets?|objectives?)\s*[:\-–]?\s*(.*)$/i;
const TOPIC_LABEL_RE = /^(?:topic|lesson|subject\s+matter|content|sub-?topic|focus)\s*[:\-–]\s*(.+)$/i;
const BLOOM_VERB_RE =
  /^(?:[-•*]|\d+[.)])?\s*(?:analyze|apply|assess|classify|compare|compose|construct|contrast|create|define|demonstrate|describe|determine|differentiate|discuss|distinguish|evaluate|explain|express|formulate|identify|illustrate|infer|interpret|justify|list|locate|make|measure|predict|recognize|relate|solve|summarize|support|synthesize|use|utilize|write)\b/i;

/**
 * Parses Learning Activity Worksheets (LAW / LAS) text into structured Learning Competencies
 * with topic keywords attached for accurate exam question matching.
 */
export function extractCompetenciesFromLawText(
  rawText: string,
  term: string,
  sourceFile: string,
): CompetencyEntry[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 4);

  const entries: CompetencyEntry[] = [];
  const seen = new Set<string>();
  let activeTopicContext = '';
  let inCompetencySection = false;

  const pushCompetency = (rawLine: string, extraContext = '') => {
    const codeMatch = rawLine.match(DEPED_CODE_RE);
    const code = codeMatch ? codeMatch[1].toUpperCase() : undefined;
    let cleaned = rawLine
      .replace(/^[-•*\d.)]+\s*/, '')
      .replace(/^(?:most\s+essential\s+learning\s+competenc(?:y|ies)|learning\s+competenc(?:y|ies)|kasanayang\s+pampagkatuto|competenc(?:y|ies)|melcs?|learning\s+targets?|objectives?)\s*[:\-–]?\s*/i, '')
      .trim();

    if (cleaned.length < 12) return;
    if (cleaned.length > 260) cleaned = `${cleaned.slice(0, 257)}...`;

    const dedupKey = cleaned.toLowerCase();
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    const keywords = tokenizeKeywords(`${cleaned} ${extraContext} ${activeTopicContext} ${code ?? ''}`);
    entries.push({
      id: `comp-${Date.now()}-${entries.length + 1}`,
      code,
      competency: cleaned,
      keywords,
      term,
      sourceFile,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const topicMatch = line.match(TOPIC_LABEL_RE);
    if (topicMatch) {
      activeTopicContext = topicMatch[1].trim();
      inCompetencySection = false;
      continue;
    }

    const labelMatch = line.match(COMPETENCY_LABEL_RE);
    if (labelMatch) {
      inCompetencySection = true;
      const inlineText = labelMatch[1]?.trim() ?? '';
      if (inlineText.length >= 12) {
        const nextLine = lines[i + 1] ?? '';
        const combined =
          inlineText.length < 45 && nextLine && !COMPETENCY_LABEL_RE.test(nextLine)
            ? `${inlineText} ${nextLine}`
            : inlineText;
        pushCompetency(combined, nextLine);
      } else if (lines[i + 1]) {
        pushCompetency(lines[i + 1], lines[i + 2] ?? '');
      }
      continue;
    }

    if (/^(?:directions?|instructions?|activity\s+\d+|exercise|assessment|references?|answer\s+key)\b/i.test(line)) {
      inCompetencySection = false;
      continue;
    }

    if (DEPED_CODE_RE.test(line)) {
      pushCompetency(line, lines[i + 1] ?? '');
      continue;
    }

    if (inCompetencySection && line.length >= 15 && line.length <= 240) {
      pushCompetency(line, activeTopicContext);
      continue;
    }

    if (BLOOM_VERB_RE.test(line) && line.length >= 20 && line.length <= 220) {
      pushCompetency(line, activeTopicContext);
    }
  }

  // Fallback: if nothing matched explicit patterns, extract informative sentences/headings
  if (entries.length === 0) {
    for (const line of lines) {
      if (line.length >= 20 && line.length <= 200 && tokenizeKeywords(line).length >= 3) {
        pushCompetency(line, activeTopicContext);
        if (entries.length >= 25) break;
      }
    }
  }

  return entries;
}

export interface ParsedExamQuestion {
  question: number;
  text: string;
}

/**
 * Extracts numbered test questions (1..maxQuestions) from a Term Exam / Summative Test / Long Quiz.
 */
export function extractQuestionsFromExamText(
  rawText: string,
  maxQuestions: number,
): ParsedExamQuestion[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const qStartRe = /^(?:item\s*#?\s*|q\s*#?\s*)?(\d{1,3})\s*[.):\-]\s*(.+)$/i;
  const map = new Map<number, string>();
  let currentQ: number | null = null;

  for (const line of lines) {
    const match = line.match(qStartRe);
    if (match) {
      const num = Number(match[1]);
      if (num >= 1 && num <= maxQuestions) {
        currentQ = num;
        const body = match[2].trim();
        map.set(num, body);
        continue;
      }
    }
    if (currentQ !== null) {
      // Stop appending if a new major section header appears
      if (/^(?:part\s+[ivx\d]+|test\s+[ivx\d]+|answer\s+key)\b/i.test(line)) {
        currentQ = null;
        continue;
      }
      const prev = map.get(currentQ) ?? '';
      if (prev.length < 450) {
        map.set(currentQ, `${prev} ${line}`.trim());
      }
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a - b)
    .map(([question, text]) => ({ question, text }));
}

/**
 * Automatically maps each extracted exam question to the best-matching Learning Competency
 * from the uploaded Learning Activity Worksheets (LAW).
 */
export function matchQuestionsToCompetencies(
  questions: ParsedExamQuestion[],
  competencies: CompetencyEntry[],
): Record<number, MappedItemCompetency> {
  const mapped: Record<number, MappedItemCompetency> = {};
  if (questions.length === 0 || competencies.length === 0) return mapped;

  // Build IDF weights so specific curriculum words (e.g. ethos, pathos, logos) rank highest
  const docFreq = new Map<string, number>();
  for (const c of competencies) {
    for (const kw of c.keywords) {
      docFreq.set(kw, (docFreq.get(kw) ?? 0) + 1);
    }
  }

  for (const q of questions) {
    const qLower = q.text.toLowerCase();
    const qTokens = tokenizeKeywords(q.text);
    const qSet = new Set(qTokens);

    let best: CompetencyEntry | null = null;
    let bestScore = 0;

    for (const c of competencies) {
      let score = 0;

      // Direct DepEd code match
      if (c.code && qLower.includes(c.code.toLowerCase())) {
        score += 10;
      }

      for (const kw of c.keywords) {
        if (qSet.has(kw)) {
          const df = docFreq.get(kw) ?? 1;
          const idf = Math.log(1 + competencies.length / df) + 1;
          score += idf * 2;
        } else if (kw.length >= 5 && qLower.includes(kw)) {
          score += 1.25;
        }
      }

      // Bonus for matching multi-word phrases inside the competency
      const compWords = c.competency
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOPWORDS.has(w));
      for (let i = 0; i < compWords.length - 1; i++) {
        const bigram = `${compWords[i]} ${compWords[i + 1]}`;
        if (qLower.includes(bigram)) score += 3.5;
      }

      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }

    if (best && bestScore >= 1.5) {
      mapped[q.question] = {
        competency: best.code ? `${best.code}: ${best.competency}` : best.competency,
        code: best.code,
        questionText: q.text.slice(0, 180),
        sourceFile: best.sourceFile,
        confidence: Math.min(0.99, Number((bestScore / 12).toFixed(2))),
      };
    } else {
      // Even if weak overlap, keep questionText so teacher sees what item it is
      mapped[q.question] = {
        competency: best ? (best.code ? `${best.code}: ${best.competency}` : best.competency) : '',
        code: best?.code,
        questionText: q.text.slice(0, 180),
        sourceFile: best?.sourceFile,
        confidence: 0,
      };
    }
  }

  return mapped;
}

function normalizeAnswerToken(raw: string, includeOptionE: boolean): AnswerOption | null {
  const up = raw.trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!up) return null;
  if (up === 'TRUE' || up === 'T') return 'A';
  if (up === 'FALSE' || up === 'F') return 'B';
  if (up === 'A' || up === 'B' || up === 'C' || up === 'D') return up;
  if (up === 'E' && includeOptionE) return 'E';
  return null;
}

/**
 * Parses numbered or tabular answer keys from text, supporting formats like:
 *   1. A  2. B  3. C
 *   1) A, 2) B
 *   1 - A | 1: B | 1 = C
 *   Question 1: A / Item #2: B / No. 3. C
 *   1. True / 2. False (mapped to A / B)
 */
export function parseAnswerKeyFromText(
  text: string,
  maxQuestions: number,
  includeOptionE = false,
): { key: AnswerKey; matchedCount: number } {
  const key: AnswerKey = {};
  for (let q = 1; q <= maxQuestions; q++) {
    key[q] = null;
  }

  let matchedCount = 0;
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\u00A0/g, ' ');

  // Pass 1: Explicit numbered patterns (handles multi-column lines like "1. A   26. C")
  const numberedRe =
    /(?:^|[\s,;|])(?:Q(?:uestion)?|Item|No\.?)?\s*#?(\d{1,3})\s*(?:[.)\-:=\t]|\s)\s*\(?([A-Ea-e]|True|False|T|F)\)?(?=$|[\s.,;)|/])/gi;

  let m: RegExpExecArray | null;
  while ((m = numberedRe.exec(cleaned)) !== null) {
    const qNum = Number.parseInt(m[1], 10);
    if (!Number.isFinite(qNum) || qNum < 1 || qNum > maxQuestions) continue;
    const opt = normalizeAnswerToken(m[2], includeOptionE);
    if (!opt) continue;
    if (!key[qNum]) matchedCount++;
    key[qNum] = opt;
  }

  // Pass 2: If no numbered items were found, check for a plain list of single-letter answers (1 per line/token)
  if (matchedCount === 0) {
    const tokens = cleaned
      .split(/[\s,;|\t]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const letterTokens = tokens
      .map((t) => normalizeAnswerToken(t, includeOptionE))
      .filter((t): t is AnswerOption => t !== null);
    if (letterTokens.length >= 3 && letterTokens.length <= maxQuestions + 5) {
      const limit = Math.min(maxQuestions, letterTokens.length);
      for (let i = 0; i < limit; i++) {
        key[i + 1] = letterTokens[i];
        matchedCount++;
      }
    }
  }

  return { key, matchedCount };
}

/**
 * Extracts an AnswerKey from an uploaded .docx, .xlsx, .xls, .pdf, .csv, or .txt file.
 */
export async function extractAnswerKeyFromFile(
  file: File,
  maxQuestions: number,
  includeOptionE = false,
): Promise<{ key: AnswerKey; matchedCount: number }> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const key: AnswerKey = {};
    for (let q = 1; q <= maxQuestions; q++) key[q] = null;
    let matchedCount = 0;

    const textLines: string[] = [];
    for (const sheetName of wb.SheetNames) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      for (const row of rows) {
        if (!Array.isArray(row)) continue;
        const cells = row.map((c) => String(c ?? '').trim());
        // Handle paired columns: [1, "A", 26, "C"] or ["Item 1", "B"]
        for (let i = 0; i < cells.length - 1; i++) {
          const numMatch = cells[i].match(/^(?:Q(?:uestion)?|Item|No\.?)?\s*#?(\d{1,3})\.?$/i);
          if (numMatch) {
            const qNum = Number.parseInt(numMatch[1], 10);
            const opt = normalizeAnswerToken(cells[i + 1], includeOptionE);
            if (qNum >= 1 && qNum <= maxQuestions && opt) {
              if (!key[qNum]) matchedCount++;
              key[qNum] = opt;
              i++; // skip paired answer cell
              continue;
            }
          }
        }
        textLines.push(cells.filter(Boolean).join(' '));
      }
    }

    if (matchedCount > 0) {
      return { key, matchedCount };
    }
    return parseAnswerKeyFromText(textLines.join('\n'), maxQuestions, includeOptionE);
  }

  let rawText = '';
  if (lower.endsWith('.docx') || file.type.includes('wordprocessingml')) {
    rawText = await extractTextFromDocx(file);
  } else if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    rawText = await extractTextFromPdf(file);
  } else {
    rawText = await readFileTextSmart(file);
  }

  return parseAnswerKeyFromText(rawText, maxQuestions, includeOptionE);
}
