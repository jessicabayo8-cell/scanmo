import {
  AlertTriangle,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { StudentRecord } from '../types';
import { extractRosterRowsFromDocx, readFileTextSmart } from '../utils/documentParser';
import { canManageSchoolRoster } from '../config/accounts';

export const SAMPLE_STUDENT_ROSTER: readonly StudentRecord[] = [
  {
    id: 'stu-90098',
    scanmoId: '90098',
    lrn: '109482150098',
    firstName: 'CHRYZANDER REI',
    lastName: 'ABAD',
    fullName: 'ABAD, CHRYZANDER REI',
    gradeLevel: 'Grade 9',
    section: 'Diplomacy',
    quizClass: '9-Diplomacy',
  },
  {
    id: 'stu-90418',
    scanmoId: '90418',
    lrn: '109482150418',
    firstName: 'CHLOE MAE',
    lastName: 'ABALOS',
    fullName: 'ABALOS, CHLOE MAE',
    gradeLevel: 'Grade 9',
    section: 'Enthusiastic',
    quizClass: '9-Enthusiastic',
  },
  {
    id: 'stu-90317',
    scanmoId: '90317',
    lrn: '109482150317',
    firstName: 'KYLIE',
    lastName: 'ABANES',
    fullName: 'ABANES, KYLIE',
    gradeLevel: 'Grade 9',
    section: 'Effulgence',
    quizClass: '9-Effulgence',
  },
  {
    id: 'stu-90099',
    scanmoId: '90099',
    lrn: '109482150099',
    firstName: 'KHEN JOEVHER ZYRAPYO',
    lastName: 'ABAYON',
    fullName: 'ABAYON, KHEN JOEVHER ZYRAPYO',
    gradeLevel: 'Grade 9',
    section: 'Diplomacy',
    quizClass: '9-Diplomacy',
  },
  {
    id: 'stu-90072',
    scanmoId: '90072',
    lrn: '109482150072',
    firstName: 'SHARJAH MAE',
    lastName: 'ABELLON',
    fullName: 'ABELLON, SHARJAH MAE',
    gradeLevel: 'Grade 9',
    section: 'Diligence',
    quizClass: '9-Diligence',
  },
  {
    id: 'stu-90419',
    scanmoId: '90419',
    lrn: '109482150419',
    firstName: 'GWENDOLYN EURIKA',
    lastName: 'ABIZAR',
    fullName: 'ABIZAR, GWENDOLYN EURIKA',
    gradeLevel: 'Grade 9',
    section: 'Enthusiastic',
    quizClass: '9-Enthusiastic',
  },
];

function parseDelimitedLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function splitFullName(full: string): { firstName: string; lastName: string; fullName: string } {
  const trimmed = full.trim();
  if (trimmed.includes(',')) {
    const [last, first] = trimmed.split(',').map((s) => s.trim());
    return {
      firstName: first || trimmed,
      lastName: last || '',
      fullName: trimmed,
    };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '', fullName: trimmed };
  }
  const lastName = parts[parts.length - 1];
  const firstName = parts.slice(0, -1).join(' ');
  return { firstName, lastName, fullName: trimmed };
}

function inferGradeFromSection(sectionOrClass: string): string {
  const m = sectionOrClass.match(/^(?:Grade\s*)?(\d{1,2})\s*[-–]/i);
  if (m) return `Grade ${m[1]}`;
  return 'Unassigned';
}

function inferFallbackSectionFromFilename(filename: string): string {
  const base = filename.replace(/\.(xlsx|xls|csv|tsv|docx|txt)$/i, '').trim();
  if (!base || /^(students|roster|template|list|classlist|keypop.*)$/i.test(base)) {
    return '';
  }
  return base;
}

/**
 * Merges incoming students into existing roster WITHOUT EVER overwriting students
 * from other classes or with different names (assigns a fresh 5-digit ScanMO ID on collision).
 */
export function mergeStudentRecords(
  existing: StudentRecord[],
  incoming: StudentRecord[],
): StudentRecord[] {
  const byIdentity = new Map<string, StudentRecord>();
  const usedIds = new Set<string>();
  let maxAutoId = 90000;

  const trackId = (idStr: string) => {
    const norm = idStr.trim().toUpperCase();
    if (norm) usedIds.add(norm);
    const num = Number(norm);
    if (Number.isInteger(num) && num >= maxAutoId && num < 99999) {
      maxAutoId = num;
    }
  };

  const identityKey = (s: StudentRecord): string => {
    const lrn = s.lrn.trim();
    if (lrn && lrn !== '—' && lrn.length >= 6) {
      return `lrn:${lrn.toLowerCase()}`;
    }
    return `${(s.quizClass || s.section || 'unassigned').trim().toLowerCase()}::${s.fullName.trim().toLowerCase()}`;
  };

  for (const s of existing) {
    byIdentity.set(identityKey(s), s);
    trackId(s.scanmoId);
  }

  const nextFreeId = (): string => {
    do {
      maxAutoId += 1;
    } while (usedIds.has(String(maxAutoId).padStart(5, '0')));
    const id = String(maxAutoId).padStart(5, '0');
    usedIds.add(id);
    return id;
  };

  for (const raw of incoming) {
    const key = identityKey(raw);
    const existingMatch = byIdentity.get(key);
    if (existingMatch) {
      // Update same student in place, preserving their existing scanmoId if incoming has none
      const merged: StudentRecord = {
        ...existingMatch,
        ...raw,
        id: existingMatch.id,
        scanmoId: raw.scanmoId || existingMatch.scanmoId,
      };
      byIdentity.set(key, merged);
      trackId(merged.scanmoId);
      continue;
    }

    const candidateId = raw.scanmoId.trim().toUpperCase();
    const safeScanmoId = !candidateId || usedIds.has(candidateId) ? nextFreeId() : raw.scanmoId.trim();
    trackId(safeScanmoId);
    byIdentity.set(key, {
      ...raw,
      scanmoId: safeScanmoId,
    });
  }

  return Array.from(byIdentity.values()).sort((a, b) => a.scanmoId.localeCompare(b.scanmoId));
}

function parseRowsToStudents(
  rows: string[][],
  fallbackSection = '',
): { records: StudentRecord[]; skipped: number } {
  const cleanRows = rows
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (cleanRows.length === 0) return { records: [], skipped: 0 };

  const firstRow = cleanRows[0];
  const normHeaders = firstRow.map(normalizeHeader);

  const hasHeader = normHeaders.some(
    (h) =>
      h.includes('studentid') ||
      h.includes('scanmo') ||
      h.includes('keypop') ||
      h === 'id' ||
      h === 'lrn' ||
      h.includes('name') ||
      h.includes('section') ||
      h.includes('class'),
  );

  let idxId = normHeaders.findIndex(
    (h) => h === 'scanmoid' || h === 'keypopid' || h === 'studentid' || h === 'id',
  );
  let idxLrn = normHeaders.findIndex(
    (h) => h.includes('lrn') || h === 'customid' || h.includes('reference'),
  );
  let idxFirst = normHeaders.findIndex((h) => h === 'firstname');
  let idxLast = normHeaders.findIndex((h) => h === 'lastname');
  let idxFull = normHeaders.findIndex(
    (h) => h === 'fullname' || h === 'name' || h === 'studentname' || h === 'learnername',
  );
  let idxGrade = normHeaders.findIndex((h) => h === 'grade' || h === 'gradelevel');
  let idxSection = normHeaders.findIndex(
    (h) => h === 'section' || h === 'quizclass' || h === 'class',
  );

  if (!hasHeader) {
    if (firstRow.length === 1) {
      idxId = -1;
      idxFull = 0;
    } else if (firstRow.length === 2) {
      idxId = -1;
      idxFull = 0;
      idxSection = 1;
    } else if (firstRow.length === 3) {
      idxLrn = /^\d{8,}$/.test(firstRow[0]) ? 0 : -1;
      idxId = /^\d{4,5}$/.test(firstRow[0]) ? 0 : -1;
      idxFull = idxId === 0 || idxLrn === 0 ? 1 : 0;
      idxSection = idxId === 0 || idxLrn === 0 ? 2 : 1;
    } else {
      idxId = 0;
      idxLrn = 1;
      idxFull = 2;
      idxSection = 3;
    }
  }

  const startRow = hasHeader ? 1 : 0;
  const records: StudentRecord[] = [];
  let skipped = 0;

  for (let i = startRow; i < cleanRows.length; i++) {
    const cols = cleanRows[i];
    const rawId = idxId >= 0 ? (cols[idxId] ?? '').trim() : '';
    const lrn = idxLrn >= 0 ? (cols[idxLrn] ?? '').trim() : '';

    let firstName = idxFirst >= 0 ? (cols[idxFirst] ?? '').trim() : '';
    let lastName = idxLast >= 0 ? (cols[idxLast] ?? '').trim() : '';
    let fullName = idxFull >= 0 ? (cols[idxFull] ?? '').trim() : '';

    if (firstName || lastName) {
      fullName = lastName ? `${lastName}, ${firstName}` : firstName;
    } else if (fullName) {
      const split = splitFullName(fullName);
      firstName = split.firstName;
      lastName = split.lastName;
    }

    const rawSection = (idxSection >= 0 ? (cols[idxSection] ?? '').trim() : '') || fallbackSection;
    const rawGrade = idxGrade >= 0 ? (cols[idxGrade] ?? '').trim() : '';

    if (!rawId && !fullName) {
      skipped++;
      continue;
    }

    const scanmoId = rawId
      ? /^\d{1,5}$/.test(rawId)
        ? rawId.padStart(5, '0')
        : rawId
      : '';
    const gradeLevel = rawGrade || inferGradeFromSection(rawSection);
    const section = rawSection || 'Unassigned';
    const quizClass =
      rawGrade && rawSection && !rawSection.includes('-')
        ? `${rawGrade.replace(/^Grade\s*/i, '')}-${rawSection}`
        : rawSection || 'Unassigned';

    records.push({
      id: `stu-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      scanmoId,
      lrn,
      firstName: firstName || fullName,
      lastName,
      fullName: fullName || `Student ${scanmoId}`,
      gradeLevel,
      section,
      quizClass,
    });
  }

  return { records, skipped };
}

function parseStudentsCsv(
  text: string,
  fallbackSection = '',
): { records: StudentRecord[]; skipped: number } {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) return { records: [], skipped: 0 };

  const delimiter = lines[0].includes('\t') && !lines[0].includes(',') ? '\t' : ',';
  const rows = lines.map((line) => parseDelimitedLine(line, delimiter));
  return parseRowsToStudents(rows, fallbackSection);
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

interface StudentRosterProps {
  students: StudentRecord[];
  onChangeStudents: (next: StudentRecord[]) => void;
  onMergeStudents?: (incoming: StudentRecord[]) => void;
  onDeleteStudent?: (studentId: string) => void;
  userId?: string;
  userRole?: string;
  schoolName?: string;
  department?: string;
  nextKeyPopId?: string;
  onSchoolRosterSynced?: (students: StudentRecord[], nextKeyPopId?: string) => void;
}

export function StudentRoster({
  students,
  onChangeStudents,
  onMergeStudents,
  onDeleteStudent,
  userId,
  userRole,
  schoolName,
  department,
  nextKeyPopId,
  onSchoolRosterSynced,
}: StudentRosterProps) {
  const canManage = canManageSchoolRoster(userRole ?? 'developer');
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [duplicatePopupMsg, setDuplicatePopupMsg] = useState<string | null>(null);
  const [confirmDeleteStudent, setConfirmDeleteStudent] = useState<StudentRecord | null>(null);
  const [savingRoster, setSavingRoster] = useState(false);
  const [showAddStudent, setShowAddStudent] = useState(true);
  const [hideStudentsList, setHideStudentsList] = useState(false);

  const [newScanmoId, setNewScanmoId] = useState('');
  const [newLrn, setNewLrn] = useState('');
  const [newFirstName, setNewFirstName] = useState('');
  const [newLastName, setNewLastName] = useState('');
  const [newGradeLevel, setNewGradeLevel] = useState('Grade 9');
  const [newSection, setNewSection] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const classes = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      if (s.quizClass.trim()) set.add(s.quizClass.trim());
    }
    return Array.from(set).sort();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students
      .filter((s) => {
        if (classFilter !== 'ALL' && s.quizClass !== classFilter) return false;
        if (!q) return true;
        return (
          s.scanmoId.toLowerCase().includes(q) ||
          s.lrn.toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          s.quizClass.toLowerCase().includes(q) ||
          s.gradeLevel.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        (a.fullName || '').localeCompare(b.fullName || '', undefined, { sensitivity: 'base' }),
      );
  }, [students, searchQuery, classFilter]);

  const syncIncomingToSchoolRoster = async (incoming: StudentRecord[]): Promise<{
    ok: boolean;
    addedCount?: number;
    updatedCount?: number;
    nextId?: string;
    error?: string;
  }> => {
    setImportError(null);
    setDuplicatePopupMsg(null);

    // Local strict pre-check for duplicate KeyPop ID, LRN, or Student Name within this school
    const normLrn = (v: string) => v.replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase();
    const getNameKeys = (full: string, first: string, last: string): string[] => {
      const keys = new Set<string>();
      const nf = full.trim().replace(/\s+/g, ' ').toLowerCase();
      if (nf) keys.add(nf);
      const f = first.trim().replace(/\s+/g, ' ').toLowerCase();
      const l = last.trim().replace(/\s+/g, ' ').toLowerCase();
      if (f && l) {
        keys.add(`${l}, ${f}`);
        keys.add(`${f} ${l}`);
      } else if (nf.includes(',')) {
        const [pL, pF] = nf.split(',').map((p) => p.trim());
        if (pL && pF) keys.add(`${pF} ${pL}`);
      }
      return Array.from(keys);
    };

    const existingById = new Map<string, StudentRecord>();
    const existingByLrn = new Map<string, StudentRecord>();
    const existingByName = new Map<string, StudentRecord>();
    for (const s of students) {
      if (s.scanmoId?.trim()) existingById.set(s.scanmoId.trim(), s);
      const lk = normLrn(s.lrn || '');
      if (lk) existingByLrn.set(lk, s);
      for (const nk of getNameKeys(s.fullName || '', s.firstName || '', s.lastName || '')) {
        existingByName.set(nk, s);
      }
    }
    const batchIds = new Set<string>();
    const batchLrns = new Set<string>();
    const batchNames = new Set<string>();

    for (const row of incoming) {
      const rid = (row.scanmoId || '').trim();
      const lk = normLrn(row.lrn || '');
      const nks = getNameKeys(row.fullName || '', row.firstName || '', row.lastName || '');
      if (rid) {
        const owner = existingById.get(rid);
        if (owner || batchIds.has(rid)) {
          const msg = owner
            ? `Duplicate KeyPop ID "${rid}"! Already assigned to ${owner.fullName}.${nextKeyPopId ? ` Next available KeyPop ID: ${nextKeyPopId}` : ''}`
            : `Duplicate KeyPop ID "${rid}" found in your upload.`;
          setImportError(msg);
          setDuplicatePopupMsg(msg);
          return { ok: false, error: msg };
        }
        batchIds.add(rid);
      }
      if (lk) {
        const owner = existingByLrn.get(lk);
        if (owner || batchLrns.has(lk)) {
          const msg = owner
            ? `Duplicate LRN "${row.lrn}"! Student ${owner.fullName} (KeyPop ID: ${owner.scanmoId}) already exists in this school.`
            : `Duplicate LRN "${row.lrn}" found in your upload.`;
          setImportError(msg);
          setDuplicatePopupMsg(msg);
          return { ok: false, error: msg };
        }
        batchLrns.add(lk);
      }
      const dupNameOwner = nks.map((nk) => existingByName.get(nk)).find(Boolean);
      if (dupNameOwner || nks.some((nk) => batchNames.has(nk))) {
        const msg = dupNameOwner
          ? `Duplicate Student Name "${row.fullName}"! Already registered as ${dupNameOwner.fullName} (KeyPop ID: ${dupNameOwner.scanmoId}${dupNameOwner.lrn ? `, LRN: ${dupNameOwner.lrn}` : ''}) in this school.`
          : `Duplicate Student Name "${row.fullName}" found in your upload.`;
        setImportError(msg);
        setDuplicatePopupMsg(msg);
        return { ok: false, error: msg };
      }
      for (const nk of nks) batchNames.add(nk);
    }

    if (userId && schoolName?.trim()) {
      setSavingRoster(true);
      try {
        const res = await fetch('/api/school-roster/upsert', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId,
            department,
            students: incoming,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          duplicateField?: string;
          students?: StudentRecord[];
          addedCount?: number;
          updatedCount?: number;
          nextKeyPopId?: string;
        };
        if (!res.ok || !data.ok) {
          const errMsg = data.error || 'Could not update school roster.';
          setImportError(errMsg);
          if (res.status === 409 || data.duplicateField) {
            setDuplicatePopupMsg(errMsg);
          }
          return { ok: false, error: errMsg };
        }
        if (Array.isArray(data.students)) {
          onSchoolRosterSynced?.(data.students, data.nextKeyPopId);
          onChangeStudents(data.students);
        }
        return {
          ok: true,
          addedCount: data.addedCount,
          updatedCount: data.updatedCount,
          nextId: data.nextKeyPopId,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error updating school roster.';
        setImportError(msg);
        return { ok: false, error: msg };
      } finally {
        setSavingRoster(false);
      }
    }

    if (onMergeStudents) {
      onMergeStudents(incoming);
    } else {
      onChangeStudents(mergeStudentRecords(students, incoming));
    }
    return { ok: true, addedCount: incoming.length, updatedCount: 0 };
  };

  const mergeIncomingStudents = (incoming: StudentRecord[]) => {
    void syncIncomingToSchoolRoster(incoming);
  };

  const handleBulkRosterUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const allRecords: StudentRecord[] = [];
    let totalSkipped = 0;
    const failedFiles: string[] = [];

    for (const file of files) {
      const lower = file.name.toLowerCase();
      const fileFallbackSec = inferFallbackSectionFromFilename(file.name);
      try {
        if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
          const buf = await file.arrayBuffer();
          const wb = XLSX.read(buf, { type: 'array' });
          for (const sheetName of wb.SheetNames) {
            const ws = wb.Sheets[sheetName];
            if (!ws) continue;
            const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
            const stringRows = rawRows.map((r) =>
              Array.isArray(r) ? r.map((cell) => String(cell ?? '').trim()) : [],
            );
            const sheetFallback =
              wb.SheetNames.length > 1 || !/^(sheet\d+|table\d+)$/i.test(sheetName)
                ? sheetName.trim()
                : fileFallbackSec;
            const { records, skipped } = parseRowsToStudents(stringRows, sheetFallback);
            allRecords.push(...records);
            totalSkipped += skipped;
          }
        } else if (lower.endsWith('.docx')) {
          const { rows, inferredSection } = await extractRosterRowsFromDocx(file);
          const { records, skipped } = parseRowsToStudents(
            rows,
            inferredSection || fileFallbackSec,
          );
          allRecords.push(...records);
          totalSkipped += skipped;
        } else {
          const text = await readFileTextSmart(file);
          const { records, skipped } = parseStudentsCsv(text, fileFallbackSec);
          allRecords.push(...records);
          totalSkipped += skipped;
        }
      } catch {
        failedFiles.push(file.name);
      }
    }

    if (allRecords.length === 0) {
      setImportMessage(
        failedFiles.length > 0
          ? `Could not read valid student rows from: ${failedFiles.join(', ')}.`
          : 'No valid student rows found in the uploaded file(s).',
      );
      return;
    }

    const res = await syncIncomingToSchoolRoster(allRecords);
    if (!res.ok) {
      return;
    }
    const classesAdded = new Set(allRecords.map((r) => r.quizClass)).size;
    const summaryParts =
      res.addedCount !== undefined
        ? `Added ${res.addedCount} new student(s), updated ${res.updatedCount ?? 0} existing (by LRN) across ${classesAdded} class(es)${res.nextId ? ` · Next KeyPop ID: ${res.nextId}` : ''}`
        : `Added/updated ${allRecords.length} student(s) across ${classesAdded} class(es) — all previous classes preserved!`;
    setImportMessage(
      `${summaryParts}${totalSkipped > 0 ? ` (${totalSkipped} blank row(s) skipped)` : ''}${failedFiles.length > 0 ? ` • Failed: ${failedFiles.join(', ')}` : ''}`,
    );
  };

  const handleDownloadTemplate = () => {
    const templateRows = [
      ['StudentID', 'CustomID', 'FirstName', 'LastName', 'GradeLevel', 'Section'],
      ['90098', '109482150098', 'CHRYZANDER REI', 'ABAD', 'Grade 9', 'Diplomacy'],
      ['90418', '109482150418', 'CHLOE MAE', 'ABALOS', 'Grade 9', 'Enthusiastic'],
    ];
    const csv = '\uFEFF' + templateRows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'keypop-students-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportRoster = () => {
    if (students.length === 0) return;
    const rows = [
      ['StudentID', 'CustomID', 'FirstName', 'LastName', 'GradeLevel', 'QuizClass'],
      ...students.map((s) => [
        s.scanmoId,
        s.lrn,
        s.firstName,
        s.lastName,
        s.gradeLevel,
        s.quizClass,
      ]),
    ];
    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'keypop-students-roster.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAddStudent = async (e: FormEvent) => {
    e.preventDefault();
    const rawId = newScanmoId.trim();
    const first = newFirstName.trim();
    const last = newLastName.trim();
    if (!first && !last) return;

    const scanmoId = rawId
      ? /^\d{1,5}$/.test(rawId)
        ? rawId.padStart(5, '0')
        : rawId
      : '';
    const gradeNum = newGradeLevel.replace(/^Grade\s*/i, '').trim();
    const sec = newSection.trim() || 'Unassigned';
    const quizClass = gradeNum && sec !== 'Unassigned' ? `${gradeNum}-${sec}` : sec;

    const record: StudentRecord = {
      id: `stu-${Date.now()}`,
      scanmoId,
      lrn: newLrn.trim(),
      firstName: first,
      lastName: last,
      fullName: last ? `${last}, ${first}` : first,
      gradeLevel: newGradeLevel.trim() || 'Unassigned',
      section: sec,
      quizClass,
    };
    const res = await syncIncomingToSchoolRoster([record]);
    if (!res.ok) return;
    setNewScanmoId('');
    setNewLrn('');
    setNewFirstName('');
    setNewLastName('');
    setNewSection('');
    setImportMessage(
      `Added ${record.fullName} (${record.scanmoId ? `ID: ${record.scanmoId}` : 'Auto KeyPop ID assigned'} · ${record.quizClass}).`,
    );
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">
            {schoolName ? `${schoolName} — Master Student Roster` : 'Students & Roster Upload'}
          </h1>
          <p className="section-desc">
            {`Centralized school roster (shared across all departments). Admins & Teachers can add students — duplicate LRN, Student Name, or KeyPop ID is strictly blocked. Leave KeyPop ID blank to auto-assign sequentially starting at 10000.${nextKeyPopId ? ` Next available KeyPop ID: ${nextKeyPopId}.` : ''}`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" onClick={handleDownloadTemplate}>
                <Download size={15} />
                <span>CSV Template</span>
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={() => {
                  mergeIncomingStudents([...SAMPLE_STUDENT_ROSTER]);
                  setImportMessage('Loaded 6 sample Grade 9 students (IDs 90072–90419).');
                }}
              >
                <Sparkles size={15} />
                <span>Load Sample Roster</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingRoster}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>{savingRoster ? 'Uploading…' : 'Upload XLSX / CSV / DOCX'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".xlsx,.xls,.csv,.tsv,.docx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                style={{ display: 'none' }}
                onChange={(e) => void handleBulkRosterUpload(e)}
              />
        </div>
      </div>

      {importError && (
        <div className="alert-box alert-error" style={{ marginBottom: '0.75rem' }}>
          <span>{importError}</span>
        </div>
      )}

      {importMessage && (
        <div
          className="alert-box"
          style={{
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            border: '1px solid var(--accent-border)',
          }}
        >
          <Users size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{importMessage}</span>
        </div>
      )}

      <div className={showAddStudent ? 'split-layout' : undefined}>
        <aside className="card" style={!showAddStudent ? { marginBottom: '0.85rem', padding: '0.75rem 1rem' } : undefined}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: showAddStudent ? '0.75rem' : 0 }}>
            <h2 className="card-title" style={{ margin: 0 }}>Add Student</h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setShowAddStudent((v) => !v)}
              title={showAddStudent ? 'Hide Add Student form' : 'Show Add Student form'}
            >
              {showAddStudent ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{showAddStudent ? 'Hide' : 'Show'}</span>
            </button>
          </div>
          {showAddStudent && (
          <form onSubmit={(e) => void handleAddStudent(e)}>
            <div className="field">
              <label htmlFor="stu-scanmo-id">KeyPop ID (Leave blank for auto {nextKeyPopId || '10000+'})</label>
              <input
                id="stu-scanmo-id"
                className="input"
                type="text"
                maxLength={12}
                placeholder={`Auto: ${nextKeyPopId || '10000'}`}
                value={newScanmoId}
                onChange={(e) => setNewScanmoId(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="stu-lrn">LRN / CustomID</label>
              <input
                id="stu-lrn"
                className="input"
                type="text"
                maxLength={20}
                placeholder="e.g. 109482150098"
                value={newLrn}
                onChange={(e) => setNewLrn(e.target.value)}
              />
            </div>

            <div className="student-mini-grid">
              <div className="field">
                <label htmlFor="stu-first">FirstName</label>
                <input
                  id="stu-first"
                  className="input"
                  type="text"
                  placeholder="CHRYZANDER REI"
                  value={newFirstName}
                  onChange={(e) => setNewFirstName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="stu-last">LastName</label>
                <input
                  id="stu-last"
                  className="input"
                  type="text"
                  placeholder="ABAD"
                  value={newLastName}
                  onChange={(e) => setNewLastName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="stu-grade">Grade Level</label>
                <input
                  id="stu-grade"
                  className="input"
                  type="text"
                  placeholder="Grade 9"
                  value={newGradeLevel}
                  onChange={(e) => setNewGradeLevel(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="stu-section">Section</label>
                <input
                  id="stu-section"
                  className="input"
                  type="text"
                  placeholder="Diplomacy"
                  value={newSection}
                  onChange={(e) => setNewSection(e.target.value)}
                />
              </div>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
              <Plus size={16} />
              <span>Add to Roster</span>
            </button>
          </form>
          )}
        </aside>

        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              padding: '1rem 1.15rem',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 200 }}>
              <Search size={16} style={{ color: 'var(--text-muted)' }} />
              <input
                className="input"
                type="search"
                placeholder="Search by StudentID, LRN, name, or section..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ padding: '0.42rem 0.65rem' }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <select
                className="input"
                aria-label="Filter by class"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                style={{ width: 'auto', padding: '0.42rem 0.65rem' }}
              >
                <option value="ALL">All Classes ({students.length})</option>
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>

              {students.length > 0 && (
                <>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setHideStudentsList((v) => !v)}
                    title={hideStudentsList ? 'Show students list' : 'Hide students list'}
                  >
                    {hideStudentsList ? <Eye size={14} /> : <EyeOff size={14} />}
                    <span>{hideStudentsList ? `Show (${filteredStudents.length})` : 'Hide List'}</span>
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportRoster}>
                    <Download size={14} />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => {
                      onChangeStudents([]);
                      setImportMessage('Cleared student roster.');
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Clear</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {hideStudentsList ? (
            <div className="empty-state" style={{ padding: '1.5rem 1rem' }}>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                Students list hidden ({filteredStudents.length} student{filteredStudents.length === 1 ? '' : 's'})
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ marginTop: '0.6rem' }}
                onClick={() => setHideStudentsList(false)}
              >
                <Eye size={14} />
                <span>Show Students</span>
              </button>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="empty-state">
              <FileSpreadsheet size={36} style={{ color: '#94a3b8', marginBottom: 8 }} />
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                {students.length === 0 ? 'No students in roster yet' : 'No matching students'}
              </div>
              <p style={{ margin: '0 0 1rem', fontSize: '0.88rem' }}>
                Upload a CSV roster or click <strong>Load Sample Roster</strong> to test automatic
                5-digit StudentID matching and class routing.
              </p>
            </div>
          ) : (
            <div className="table-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="results-table">
                <thead>
                  <tr>
                    <th>StudentID</th>
                    <th>LRN / CustomID</th>
                    <th>Full Name</th>
                    <th>Grade Level</th>
                    <th>Class / Section</th>
                    {canManage && <th style={{ textAlign: 'right' }}>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <span className="badge badge-blue mono-num">{s.scanmoId}</span>
                      </td>
                      <td className="mono-num" style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                        {s.lrn || '—'}
                      </td>
                      <td style={{ fontWeight: 700 }}>{s.fullName}</td>
                      <td>{s.gradeLevel}</td>
                      <td>
                        <span className="badge badge-neutral">{s.quizClass}</span>
                      </td>
                      {canManage && (
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-danger-ghost"
                            aria-label={`Remove ${s.fullName}`}
                            onClick={() => setConfirmDeleteStudent(s)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {confirmDeleteStudent && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Student"
          style={{ zIndex: 280 }}
          onClick={() => setConfirmDeleteStudent(null)}
        >
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.08rem', fontWeight: 800 }}>
              Delete Student?
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Are you sure you want to remove <strong>{confirmDeleteStudent.fullName}</strong> (KeyPop ID:{' '}
              <strong>{confirmDeleteStudent.scanmoId}</strong>) from the roster?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setConfirmDeleteStudent(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  const target = confirmDeleteStudent;
                  setConfirmDeleteStudent(null);
                  if (onDeleteStudent) {
                    onDeleteStudent(target.id);
                  } else {
                    onChangeStudents(students.filter((item) => item.id !== target.id));
                  }
                }}
              >
                <Trash2 size={14} />
                <span>Yes, Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {duplicatePopupMsg && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Duplicate Student Blocked"
          style={{ zIndex: 280 }}
          onClick={() => setDuplicatePopupMsg(null)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 440, border: '2px solid #ef4444', padding: '1.25rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: '#b91c1c', marginBottom: '0.5rem' }}>
              <AlertTriangle size={22} style={{ flexShrink: 0 }} />
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                Duplicate Student Blocked!
              </h3>
            </div>
            <p style={{ margin: '0 0 1rem', fontSize: '0.88rem', color: '#0f172a', lineHeight: 1.5 }}>
              {duplicatePopupMsg}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setDuplicatePopupMsg(null)}
              >
                OK, Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
