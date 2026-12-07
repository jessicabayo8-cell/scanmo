import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  FileUp,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnswerKey,
  CurriculumLawBank,
  MappedItemCompetency,
  QuestionCount,
  Quiz,
  SavedScanResult,
} from '../types';
import {
  extractCompetenciesFromLawText,
  extractQuestionsFromExamText,
  extractTextFromDocument,
  matchQuestionsToCompetencies,
} from '../utils/documentParser';
import { buildMpsLmsDocxBlob, DocxImageAsset } from '../utils/docxExport';
import { buildAllSectionsMpsLms, buildLeastMasteredInterventionRows } from '../utils/mpsLmsReport';

interface DocxReportModalProps {
  quiz?: Quiz;
  quizName: string;
  subject?: string;
  gradeLevel?: string;
  defaultDepartment?: string;
  defaultTeacherName?: string;
  defaultSchoolName?: string;
  questionCount: QuestionCount;
  answerKey: AnswerKey;
  results: SavedScanResult[];
  initialSection?: string;
  teacherId?: string;
  onSaveQuizCurriculum?: (quizId: string, patch: Partial<Quiz>) => void;
  onClose: () => void;
}

const TERM_OPTIONS = [
  'Term 1',
  'Term 2',
  'Term 3',
];

function normalizeTermOption(raw?: string): string {
  const s = String(raw ?? '').trim();
  if (/2/.test(s)) return 'Term 2';
  if (/3/.test(s)) return 'Term 3';
  return 'Term 1';
}

async function readBannerImageFile(file: File): Promise<DocxImageAsset> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawUrl;
  });

  const maxW = 1400;
  const scale = img.width > maxW ? maxW / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: rawUrl, width: img.width, height: img.height };

  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  if (!isPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
  return { dataUrl, width: w, height: h };
}

export function DocxReportModal({
  quiz,
  quizName,
  subject,
  gradeLevel,
  defaultDepartment,
  defaultTeacherName,
  defaultSchoolName,
  questionCount,
  answerKey,
  results,
  initialSection = 'ALL',
  teacherId = 'default',
  onSaveQuizCurriculum,
  onClose,
}: DocxReportModalProps) {
  const headerKey = `keypop.docxHeaderFooter.${teacherId}`;
  const bankKey = `keypop.curriculumBanks.${teacherId}`;

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = () => setIsMobileViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const savedCfg = (() => {
    try {
      const raw = localStorage.getItem(headerKey);
      return raw
        ? (JSON.parse(raw) as {
            headerLine1?: string;
            headerLine2?: string;
            footerText?: string;
            teacherPosition?: string;
            principalName?: string;
            principalPosition?: string;
            headerImage?: DocxImageAsset | null;
            footerImage?: DocxImageAsset | null;
          })
        : {};
    } catch {
      return {};
    }
  })();

  const [curriculumBanks, setCurriculumBanks] = useState<CurriculumLawBank[]>(() => {
    try {
      const raw = localStorage.getItem(bankKey);
      return raw ? (JSON.parse(raw) as CurriculumLawBank[]) : [];
    } catch {
      return [];
    }
  });

  const [selectedSection, setSelectedSection] = useState<string>(initialSection);
  const [learningArea, setLearningArea] = useState<string>(
    subject?.trim() || quiz?.department?.trim() || defaultDepartment?.trim() || '',
  );
  const [gradeLevelText, setGradeLevelText] = useState<string>(
    gradeLevel?.trim() ||
      quiz?.gradeLevel?.trim() ||
      results.find((r) => r.gradeLevel && r.gradeLevel !== 'Unassigned')?.gradeLevel ||
      '',
  );
  const [term, setTerm] = useState<string>(() => normalizeTermOption(quiz?.term));
  const [schoolYear, setSchoolYear] = useState<string>(quiz?.schoolYear || '2026–2027');
  const [schoolName, setSchoolName] = useState<string>(
    quiz?.schoolName || defaultSchoolName || '',
  );
  const [subjectTeacher, setSubjectTeacher] = useState<string>(
    quiz?.subjectTeacher || defaultTeacherName || '',
  );
  const [teacherPosition, setTeacherPosition] = useState<string>(
    savedCfg.teacherPosition ?? 'Subject Teacher',
  );
  const [principalName, setPrincipalName] = useState<string>(savedCfg.principalName ?? '');
  const [principalPosition, setPrincipalPosition] = useState<string>(
    savedCfg.principalPosition ?? 'Principal I',
  );
  const [itemCompetencies, setItemCompetencies] = useState<Record<number, MappedItemCompetency>>(
    () => quiz?.itemCompetencies ?? {},
  );
  const [lawFileName, setLawFileName] = useState<string>(quiz?.lawFileName || '');
  const [assessmentFileName, setAssessmentFileName] = useState<string>(
    quiz?.assessmentFileName || '',
  );

  const [headerLine1, setHeaderLine1] = useState<string>(
    savedCfg.headerLine1 ?? 'Department of Education',
  );
  const [headerLine2, setHeaderLine2] = useState<string>(savedCfg.headerLine2 ?? '');
  const [footerText, setFooterText] = useState<string>(
    savedCfg.footerText ?? 'Prepared via KeyPop • Assessment & Item Analysis Report',
  );
  const [headerImage, setHeaderImage] = useState<DocxImageAsset | null>(
    savedCfg.headerImage ?? null,
  );
  const [footerImage, setFooterImage] = useState<DocxImageAsset | null>(
    savedCfg.footerImage ?? null,
  );

  const [lawBusy, setLawBusy] = useState(false);
  const [examBusy, setExamBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showMappingEditor, setShowMappingEditor] = useState(false);

  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const ftrInputRef = useRef<HTMLInputElement | null>(null);
  const lawInputRef = useRef<HTMLInputElement | null>(null);
  const examInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!teacherId || teacherId === 'default') return;
    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.curriculumBanks)) {
          setCurriculumBanks(data.curriculumBanks);
          try {
            localStorage.setItem(bankKey, JSON.stringify(data.curriculumBanks));
          } catch {
            // ignore
          }
        }
        if (data.docxHeaderFooter) {
          const cfg = data.docxHeaderFooter;
          if (cfg.headerLine1 !== undefined) setHeaderLine1(cfg.headerLine1);
          if (cfg.headerLine2 !== undefined) setHeaderLine2(cfg.headerLine2);
          if (cfg.footerText !== undefined) setFooterText(cfg.footerText);
          if (cfg.teacherPosition !== undefined) setTeacherPosition(cfg.teacherPosition);
          if (cfg.principalName !== undefined) setPrincipalName(cfg.principalName);
          if (cfg.principalPosition !== undefined) setPrincipalPosition(cfg.principalPosition);
          if (cfg.headerImage !== undefined) setHeaderImage(cfg.headerImage);
          if (cfg.footerImage !== undefined) setFooterImage(cfg.footerImage);
        }
        if (quiz?.id && Array.isArray(data.quizzes)) {
          const remoteQuiz = (data.quizzes as Quiz[]).find((q) => q.id === quiz.id);
          if (remoteQuiz) {
            if (remoteQuiz.itemCompetencies) setItemCompetencies(remoteQuiz.itemCompetencies);
            if (remoteQuiz.term) setTerm(normalizeTermOption(remoteQuiz.term));
            if (remoteQuiz.schoolYear) setSchoolYear(remoteQuiz.schoolYear);
            if (remoteQuiz.schoolName) setSchoolName(remoteQuiz.schoolName);
            if (remoteQuiz.subjectTeacher) setSubjectTeacher(remoteQuiz.subjectTeacher);
            if (remoteQuiz.lawFileName) setLawFileName(remoteQuiz.lawFileName);
            if (remoteQuiz.assessmentFileName) setAssessmentFileName(remoteQuiz.assessmentFileName);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [teacherId, bankKey, quiz?.id]);

  const { overall, sections } = useMemo(
    () =>
      buildAllSectionsMpsLms(
        results,
        questionCount,
        answerKey,
        itemCompetencies,
        learningArea.trim() || subject || quiz?.department || defaultDepartment,
      ),
    [results, questionCount, answerKey, itemCompetencies, learningArea, subject, quiz?.department, defaultDepartment],
  );

  const exportSections =
    selectedSection === 'ALL'
      ? sections
      : sections.filter((s) => s.sectionName === selectedSection);

  const activePreview =
    selectedSection === 'ALL'
      ? overall
      : sections.find((s) => s.sectionName === selectedSection) ?? overall;

  const lmsPreviewRows = useMemo(
    () => buildLeastMasteredInterventionRows(activePreview.items, 75),
    [activePreview.items],
  );

  const activeTermCompetencies = useMemo(() => {
    const matching = curriculumBanks.filter((b) => b.term === term);
    const source = matching.length > 0 ? matching : curriculumBanks;
    return source.flatMap((b) => b.competencies);
  }, [curriculumBanks, term]);

  const mappedCount = useMemo(
    () => Object.values(itemCompetencies).filter((m) => Boolean(m?.competency?.trim())).length,
    [itemCompetencies],
  );

  const persistQuizMeta = (patch: Partial<Quiz>) => {
    if (quiz?.id && onSaveQuizCurriculum) {
      onSaveQuizCurriculum(quiz.id, patch);
    }
  };

  const persistBanks = (nextBanks: CurriculumLawBank[]) => {
    setCurriculumBanks(nextBanks);
    try {
      localStorage.setItem(bankKey, JSON.stringify(nextBanks));
    } catch {
      // ignore storage quota
    }
    if (teacherId && teacherId !== 'default') {
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ curriculumBanks: nextBanks }),
      }).catch(() => {});
    }
  };

  const persistConfig = (
    nextHdrImg: DocxImageAsset | null,
    nextFtrImg: DocxImageAsset | null,
  ) => {
    const payload = {
      headerLine1: headerLine1.trim(),
      headerLine2: headerLine2.trim(),
      footerText: footerText.trim(),
      teacherPosition: teacherPosition.trim(),
      principalName: principalName.trim(),
      principalPosition: principalPosition.trim(),
      headerImage: nextHdrImg,
      footerImage: nextFtrImg,
    };
    try {
      localStorage.setItem(headerKey, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
    if (teacherId && teacherId !== 'default') {
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docxHeaderFooter: payload }),
      }).catch(() => {});
    }
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'header' | 'footer',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await readBannerImageFile(file);
      if (target === 'header') {
        setHeaderImage(asset);
        persistConfig(asset, footerImage);
      } else {
        setFooterImage(asset);
        persistConfig(headerImage, asset);
      }
    } catch {
      // ignore invalid file
    }
  };

  const extractWithTimeout = (file: File) =>
    Promise.race([
      extractTextFromDocument(file),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('File reading timed out. Please try a .docx or smaller .pdf file.')), 15000),
      ),
    ]);

  const handleLawUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLawBusy(true);
    setUploadError(null);
    setUploadStatus(null);
    try {
      const text = await extractWithTimeout(file);
      const competencies = extractCompetenciesFromLawText(text, term, file.name);
      if (competencies.length === 0) {
        throw new Error(
          'No learning competencies detected in this file. Check that it contains readable text.',
        );
      }
      const newBank: CurriculumLawBank = {
        id: `law-${Date.now()}`,
        term,
        subject,
        fileName: file.name,
        uploadedAt: new Date().toISOString(),
        competencies,
      };
      const nextBanks = [
        ...curriculumBanks.filter((b) => !(b.term === term && b.fileName === file.name)),
        newBank,
      ];
      persistBanks(nextBanks);
      setLawFileName(file.name);
      persistQuizMeta({ term, schoolYear, schoolName, subjectTeacher, lawFileName: file.name });

      const existingQs = Object.entries(itemCompetencies)
        .filter(([, v]) => Boolean(v.questionText))
        .map(([qNum, v]) => ({ question: Number(qNum), text: v.questionText ?? '' }));
      if (existingQs.length > 0) {
        const allComps = nextBanks
          .filter((b) => b.term === term)
          .flatMap((b) => b.competencies);
        const remapped = matchQuestionsToCompetencies(existingQs, allComps);
        setItemCompetencies(remapped);
        persistQuizMeta({ itemCompetencies: remapped, lawFileName: file.name });
      }

      setUploadStatus(
        `Extracted ${competencies.length} Learning Competenc${competencies.length === 1 ? 'y' : 'ies'} from "${file.name}" (${term}) & synced to mobile.`,
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse worksheet.');
    } finally {
      setLawBusy(false);
    }
  };

  const handleAssessmentUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExamBusy(true);
    setUploadError(null);
    setUploadStatus(null);
    try {
      const text = await extractWithTimeout(file);
      const questions = extractQuestionsFromExamText(text, questionCount);
      if (questions.length === 0) {
        throw new Error(
          'No numbered questions (e.g., 1. ..., 2. ...) were found in this file.',
        );
      }
      if (activeTermCompetencies.length === 0) {
        throw new Error(
          'Please upload your Learning Activity Worksheet (.docx or .pdf) first so KeyPop can match each question to its Learning Competency.',
        );
      }

      const mapped = matchQuestionsToCompetencies(questions, activeTermCompetencies);
      setItemCompetencies(mapped);
      setAssessmentFileName(file.name);
      persistQuizMeta({
        term,
        schoolYear,
        schoolName,
        subjectTeacher,
        assessmentFileName: file.name,
        itemCompetencies: mapped,
      });

      const matchedTotal = Object.values(mapped).filter((m) => Boolean(m.competency)).length;
      setUploadStatus(
        `Parsed ${questions.length} items from "${file.name}" and matched ${matchedTotal} items to Learning Competencies! Synced to mobile.`,
      );
      setShowMappingEditor(true);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to parse assessment file.');
    } finally {
      setExamBusy(false);
    }
  };

  const handleManualCompetencyEdit = (qNum: number, nextComp: string) => {
    const next: Record<number, MappedItemCompetency> = {
      ...itemCompetencies,
      [qNum]: {
        ...(itemCompetencies[qNum] ?? {}),
        competency: nextComp,
      },
    };
    setItemCompetencies(next);
    persistQuizMeta({ itemCompetencies: next });
  };

  const handleDownloadDocx = () => {
    persistConfig(headerImage, footerImage);
    persistQuizMeta({
      subject: learningArea.trim() || undefined,
      gradeLevel: gradeLevelText.trim() || undefined,
      term,
      schoolYear,
      schoolName,
      subjectTeacher,
    });

    const blob = buildMpsLmsDocxBlob({
      quizName,
      subject: learningArea.trim() || subject || quiz?.department || defaultDepartment,
      gradeLevel: gradeLevelText.trim() || gradeLevel,
      term,
      schoolName: schoolName.trim(),
      schoolYear: schoolYear.trim(),
      subjectTeacher: subjectTeacher.trim(),
      teacherPosition: teacherPosition.trim(),
      principalName: principalName.trim(),
      principalPosition: principalPosition.trim(),
      questionCount,
      sections: exportSections.length > 0 ? exportSections : [overall],
      overall: selectedSection === 'ALL' ? overall : undefined,
      headerFooter: {
        headerLine1: headerLine1.trim(),
        headerLine2: headerLine2.trim(),
        footerText: footerText.trim(),
        headerImage,
        footerImage,
      },
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = `${quizName}-${selectedSection === 'ALL' ? 'All-Sections' : selectedSection}`
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-');
    link.href = url;
    link.download = `${safeName}-MPS-LMS-A4.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="MPS, Item Analysis & Least Mastered Competencies A4 DOCX Report"
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          maxWidth: isMobileViewport ? '100%' : 'min(1080px, 95vw)',
          width: isMobileViewport ? '100%' : '95%',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '1.25rem 1.4rem',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={20} style={{ color: '#16365d' }} />
            <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
              MPS, Item Analysis &amp; LMS Report (A4 DOCX)
            </h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="field">
          <label htmlFor="docx-sec">Section Scope</label>
          <select
            id="docx-sec"
            className="input"
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
          >
            <option value="ALL">All Sections ({sections.length}) — Full Breakdown</option>
            {sections.map((s) => (
              <option key={s.sectionName} value={s.sectionName}>
                {s.sectionName} (MPS: {s.mps.toFixed(2)}% • N={s.studentCount})
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.6rem',
            marginBottom: '0.65rem',
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-area">Learning Area (Department)</label>
            <input
              id="docx-area"
              className="input"
              type="text"
              value={learningArea}
              onChange={(e) => setLearningArea(e.target.value)}
              onBlur={() => persistQuizMeta({ subject: learningArea.trim() || undefined })}
              placeholder="e.g., English, Mathematics, Science"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-grade">Grade Level</label>
            <input
              id="docx-grade"
              className="input"
              type="text"
              value={gradeLevelText}
              onChange={(e) => setGradeLevelText(e.target.value)}
              onBlur={() => persistQuizMeta({ gradeLevel: gradeLevelText.trim() || undefined })}
              placeholder="e.g., Grade 7, Grade 9"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-term">Term</label>
            <select
              id="docx-term"
              className="input"
              value={term}
              onChange={(e) => {
                setTerm(e.target.value);
                persistQuizMeta({ term: e.target.value });
              }}
            >
              {TERM_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-sy">School Year</label>
            <input
              id="docx-sy"
              className="input"
              type="text"
              value={schoolYear}
              onChange={(e) => setSchoolYear(e.target.value)}
              onBlur={() => persistQuizMeta({ schoolYear })}
              placeholder="2026–2027"
            />
          </div>
        </div>

        <div className="field" style={{ marginBottom: '0.65rem' }}>
          <label htmlFor="docx-school">School Name</label>
          <input
            id="docx-school"
            className="input"
            type="text"
            value={schoolName}
            onChange={(e) => setSchoolName(e.target.value)}
            onBlur={() => persistQuizMeta({ schoolName })}
            placeholder="e.g., Las Piñas CAA National High School"
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '0.6rem',
            marginBottom: '0.85rem',
          }}
        >
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-teacher">Subject Teacher</label>
            <input
              id="docx-teacher"
              className="input"
              type="text"
              value={subjectTeacher}
              onChange={(e) => setSubjectTeacher(e.target.value)}
              onBlur={() => persistQuizMeta({ subjectTeacher })}
              placeholder="e.g., Randy A. de Guzman"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-tpos">Teacher Position</label>
            <input
              id="docx-tpos"
              className="input"
              type="text"
              value={teacherPosition}
              onChange={(e) => setTeacherPosition(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Teacher I / Teacher III"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-principal">Principal / School Head</label>
            <input
              id="docx-principal"
              className="input"
              type="text"
              value={principalName}
              onChange={(e) => setPrincipalName(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Dr. Juan A. Dela Cruz"
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-ppos">Principal Position</label>
            <input
              id="docx-ppos"
              className="input"
              type="text"
              value={principalPosition}
              onChange={(e) => setPrincipalPosition(e.target.value)}
              onBlur={() => persistConfig(headerImage, footerImage)}
              placeholder="e.g., Principal II"
            />
          </div>
        </div>

        {/* WEBSITE-ONLY UPLOAD: Learning Activity Worksheets + Term Exam / Summative / Long Quiz */}
        {!isMobileViewport ? (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: 12,
              padding: '0.85rem',
              marginBottom: '0.9rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 800, fontSize: '0.9rem', color: '#16365d' }}>
                <Sparkles size={16} />
                <span>Auto-Detect Learning Competencies (Website Upload)</span>
              </div>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#15803d', background: '#dcfce7', padding: '0.15rem 0.45rem', borderRadius: 6 }}>
                Syncs to Mobile
              </span>
            </div>
            <p style={{ margin: '0 0 0.65rem', fontSize: '0.79rem', color: '#475569' }}>
              Upload your <strong>Learning Activity Worksheets (.docx / .pdf)</strong> for {term}, then upload your <strong>Term Exam / Summative Test / Long Quiz (.docx / .pdf)</strong>. KeyPop automatically matches each item to its Learning Competency and generates SMART LMS interventions.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '0.6rem' }}>
              <div style={{ background: '#fff', border: '1px dashed #94a3b8', borderRadius: 10, padding: '0.65rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
                  1. Learning Activity Worksheet (.docx / .pdf)
                </div>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={lawBusy}
                  onClick={() => lawInputRef.current?.click()}
                >
                  <BookOpen size={14} />
                  <span>{lawBusy ? 'Reading LAW...' : 'Upload Worksheet'}</span>
                </button>
                <input
                  ref={lawInputRef}
                  type="file"
                  accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleLawUpload(e)}
                />
                <div style={{ fontSize: '0.74rem', color: activeTermCompetencies.length > 0 ? '#15803d' : '#64748b', marginTop: '0.35rem', fontWeight: 600 }}>
                  {activeTermCompetencies.length > 0
                    ? `${activeTermCompetencies.length} competencies loaded${lawFileName ? ` (${lawFileName})` : ''}`
                    : 'No worksheet uploaded yet for this term'}
                </div>
              </div>

              <div style={{ background: '#fff', border: '1px dashed #94a3b8', borderRadius: 10, padding: '0.65rem' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.35rem' }}>
                  2. Term Exam / Summative / Quiz (.docx / .pdf)
                </div>
                <button
                  type="button"
                  className="btn btn-soft btn-sm"
                  disabled={examBusy}
                  onClick={() => examInputRef.current?.click()}
                >
                  <FileUp size={14} />
                  <span>{examBusy ? 'Matching items...' : 'Upload Exam / Quiz'}</span>
                </button>
                <input
                  ref={examInputRef}
                  type="file"
                  accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleAssessmentUpload(e)}
                />
                <div style={{ fontSize: '0.74rem', color: mappedCount > 0 ? '#15803d' : '#64748b', marginTop: '0.35rem', fontWeight: 600 }}>
                  {mappedCount > 0
                    ? `${mappedCount}/${questionCount} items matched${assessmentFileName ? ` (${assessmentFileName})` : ''}`
                    : 'Upload exam to auto-map each item'}
                </div>
              </div>
            </div>

            {uploadStatus && (
              <div style={{ marginTop: '0.55rem', fontSize: '0.79rem', color: '#15803d', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <CheckCircle2 size={14} />
                <span>{uploadStatus}</span>
              </div>
            )}
            {uploadError && (
              <div style={{ marginTop: '0.55rem', fontSize: '0.79rem', color: '#b91c1c', fontWeight: 700 }}>
                {uploadError}
              </div>
            )}

            {mappedCount > 0 && (
              <div style={{ marginTop: '0.6rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowMappingEditor((v) => !v)}
                >
                  {showMappingEditor ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>{showMappingEditor ? 'Hide' : 'Review / Edit'} Item Competencies ({mappedCount})</span>
                </button>
                {showMappingEditor && (
                  <div style={{ marginTop: '0.5rem', maxHeight: 200, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 8, background: '#fff', padding: '0.5rem' }}>
                    {Array.from({ length: questionCount }, (_, idx) => {
                      const qNum = idx + 1;
                      const entry = itemCompetencies[qNum];
                      return (
                        <div key={qNum} style={{ display: 'grid', gridTemplateColumns: '56px 1fr', gap: '0.4rem', alignItems: 'center', marginBottom: '0.35rem' }}>
                          <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#16365d' }}>#{qNum}</span>
                          <input
                            className="input"
                            style={{ padding: '0.25rem 0.45rem', fontSize: '0.78rem' }}
                            value={entry?.competency ?? ''}
                            placeholder={entry?.questionText ? `Question: ${entry.questionText.slice(0, 60)}...` : 'Learning competency...'}
                            onChange={(e) => handleManualCompetencyEdit(qNum, e.target.value)}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: 10,
              padding: '0.65rem 0.85rem',
              marginBottom: '0.85rem',
              fontSize: '0.8rem',
              color: '#1e3a8a',
            }}
          >
            <strong>Synced Curriculum Status:</strong>{' '}
            {mappedCount > 0
              ? `${mappedCount}/${questionCount} item competencies synced from website${lawFileName ? ` (${lawFileName})` : ''}.`
              : 'Upload Learning Activity Worksheets & Exams on the KeyPop website to auto-fill Learning Competencies.'}
          </div>
        )}

        {/* Live MPS + Auto-Detected LMS Preview */}
        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '0.85rem',
            marginBottom: '0.9rem',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.5rem', textAlign: 'center', marginBottom: '0.75rem' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>STUDENTS</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.studentCount}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>MEAN</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.meanScore.toFixed(2)}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 800 }}>MPS</div>
              <strong style={{ fontSize: '1.15rem', color: '#15803d' }}>{activePreview.mps.toFixed(2)}%</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>PASS &ge;75%</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.passingRate.toFixed(0)}%</strong>
            </div>
          </div>

          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.35rem' }}>
            Least Mastered Competencies (&lt;75% Mastery • {lmsPreviewRows.length}):
          </div>
          {activePreview.studentCount === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>No scanned papers yet.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {lmsPreviewRows.slice(0, 6).map((row, idx) => (
                <span
                  key={idx}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    borderRadius: 8,
                    padding: '0.2rem 0.5rem',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                  }}
                >
                  {row.learningCompetency.length > 52
                    ? `${row.learningCompetency.slice(0, 50)}…`
                    : row.learningCompetency}{' '}
                  ({row.percentCorrect.toFixed(0)}%)
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Custom Header & Footer Images + Text for A4 DOCX */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem', marginBottom: '0.9rem' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.6rem' }}>
            Document Header &amp; Footer (A4 Size)
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Header Image (.png / .jpg / .jpeg)
              </div>
              {headerImage ? (
                <div>
                  <img
                    src={headerImage.dataUrl}
                    alt="Header Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => hdrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setHeaderImage(null);
                        persistConfig(null, footerImage);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => hdrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Header Image</span>
                </button>
              )}
              <input
                ref={hdrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'header')}
              />
            </div>

            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Footer Image (.png / .jpg / .jpeg)
              </div>
              {footerImage ? (
                <div>
                  <img
                    src={footerImage.dataUrl}
                    alt="Footer Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => ftrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setFooterImage(null);
                        persistConfig(headerImage, null);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => ftrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Footer Image</span>
                </button>
              )}
              <input
                ref={ftrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'footer')}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="docx-h1">Header Line 1 (Optional Text)</label>
            <input
              id="docx-h1"
              className="input"
              type="text"
              placeholder="e.g., Department of Education • Sample High School"
              value={headerLine1}
              onChange={(e) => setHeaderLine1(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="docx-h2">Header Line 2 (Optional Text)</label>
            <input
              id="docx-h2"
              className="input"
              type="text"
              placeholder="e.g., English 9 • SY 2026–2027 • Randy A. de Guzman"
              value={headerLine2}
              onChange={(e) => setHeaderLine2(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-ft">Footer Text (Optional Text)</label>
            <input
              id="docx-ft"
              className="input"
              type="text"
              placeholder="e.g., Prepared by: Randy A. de Guzman"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={results.length === 0}
            onClick={handleDownloadDocx}
          >
            <Download size={16} />
            <span>Download A4 DOCX</span>
          </button>
        </div>
      </div>
    </div>
  );
}
