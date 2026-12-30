import {
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  Pencil,
  Plus,
  Printer,
  ScanLine,
  Smartphone,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { NavTab, Quiz, SavedScanResult, StudentRecord } from '../types';
import {
  buildRemediationPlanDocxBlob,
  buildResearchChapter4DocxBlob,
  buildSectionScoresDocxBlob,
  buildSubjectDataStatisticsDocxBlob,
  DocxImageAsset,
  SectionScoreDocxRow,
} from '../utils/docxExport';
import {
  computeAtRiskWatchlist,
  computeCompetencyHeatmap,
  computeDistractorAnalysis,
  computeKR20Reliability,
  computePairedResearchStats,
  computePrePostGain,
  computeProficiencyDistribution,
} from '../utils/yieldAnalytics';
import { exportZipGradeCsv } from '../utils/zipgradeExport';

interface HomeDashboardProps {
  papersChecked: number;
  quizzesCount: number;
  classesCount: number;
  studentsCount: number;
  needsReviewCount: number;
  quizzes: Quiz[];
  results?: SavedScanResult[];
  students?: StudentRecord[];
  userId?: string;
  schoolName?: string;
  department?: string;
  gradeLevel?: string;
  currentUserName?: string;
  currentUserEmail?: string;
  onSelectTab: (tab: NavTab) => void;
  onOpenCameraScan: () => void;
  onScanQuiz: (quizId: string) => void;
  onDownloadQuizSheet: (quizId: string) => void;
  onSyncQuizToEcr?: (quizId: string) => void;
  onOpenQuizDocx?: (quizId: string) => void;
  onCopyStudentLink?: (quizId: string) => void;
  onEditQuizKey: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onCreateQuiz: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeDashboard({
  papersChecked,
  quizzesCount,
  classesCount,
  studentsCount,
  needsReviewCount: _needsReviewCount,
  quizzes,
  results = [],
  students = [],
  userId = 'default',
  schoolName,
  department,
  gradeLevel,
  currentUserName = 'Teacher',
  currentUserEmail: _currentUserEmail = '',
  onSelectTab,
  onOpenCameraScan: _onOpenCameraScan,
  onScanQuiz,
  onDownloadQuizSheet,
  onSyncQuizToEcr,
  onOpenQuizDocx,
  onCopyStudentLink,
  onEditQuizKey,
  onDeleteQuiz,
  onCreateQuiz,
}: HomeDashboardProps) {
  const [actionQuiz, setActionQuiz] = useState<Quiz | null>(null);
  const [exportQuizId, setExportQuizId] = useState<string>(() => quizzes[0]?.id ?? '');
  const [exportSection, setExportSection] = useState<string>('ALL');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const headerKey = `keypop.docxHeaderFooter.${userId || 'default'}`;
  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const ftrInputRef = useRef<HTMLInputElement | null>(null);
  const [localHf, setLocalHf] = useState<{
    headerImage?: DocxImageAsset | null;
    footerImage?: DocxImageAsset | null;
  }>(() => {
    try {
      const raw = localStorage.getItem(headerKey);
      return raw ? (JSON.parse(raw) as { headerImage?: DocxImageAsset | null; footerImage?: DocxImageAsset | null }) : {};
    } catch {
      return {};
    }
  });

  const activeExportQuiz = useMemo(
    () => quizzes.find((q) => q.id === exportQuizId) ?? quizzes[0] ?? null,
    [quizzes, exportQuizId],
  );

  const exportSectionOptions = useMemo(() => {
    const s = new Set<string>();
    for (const st of students) if (st.quizClass || st.section) s.add(st.quizClass || st.section);
    for (const r of results) if (r.quizClass || r.section) s.add(r.quizClass || r.section);
    return Array.from(s).sort();
  }, [students, results]);

  const exportQuizResults = useMemo(() => {
    if (!activeExportQuiz) return [];
    return results.filter((r) => {
      if (r.testTitle !== activeExportQuiz.name) return false;
      if (exportSection !== 'ALL' && (r.quizClass || r.section) !== exportSection) return false;
      return true;
    });
  }, [results, activeExportQuiz, exportSection]);

  const exportFilteredStudents = useMemo(() => {
    if (exportSection === 'ALL') return students;
    return students.filter((s) => (s.quizClass || s.section) === exportSection);
  }, [students, exportSection]);

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const saveLocalHeaderFooterImages = (
    nextHeader: DocxImageAsset | null,
    nextFooter: DocxImageAsset | null,
  ) => {
    setLocalHf({ headerImage: nextHeader, footerImage: nextFooter });
    try {
      const raw = localStorage.getItem(headerKey);
      const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      localStorage.setItem(headerKey, JSON.stringify({ ...prev, headerImage: nextHeader, footerImage: nextFooter }));
    } catch {
      // ignore
    }
  };

  const handleLocalImageUpload = (e: ChangeEvent<HTMLInputElement>, kind: 'header' | 'footer') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onload = () => {
        const asset: DocxImageAsset = {
          dataUrl,
          width: img.naturalWidth || 900,
          height: img.naturalHeight || 160,
        };
        if (kind === 'header') {
          saveLocalHeaderFooterImages(asset, localHf.footerImage ?? null);
          setExportNotice('Header image saved locally on this PC (not uploaded to database).');
        } else {
          saveLocalHeaderFooterImages(localHf.headerImage ?? null, asset);
          setExportNotice('Footer image saved locally on this PC (not uploaded to database).');
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleDirectScoresDocx = () => {
    if (!activeExportQuiz) return;
    const byId = new Map<string, SavedScanResult>();
    for (const r of exportQuizResults) if (r.scanmoId) byId.set(r.scanmoId.trim(), r);
    const rows: SectionScoreDocxRow[] = exportFilteredStudents.map((s) => {
      const m = s.scanmoId ? byId.get(s.scanmoId.trim()) : undefined;
      return {
        scanmoId: s.scanmoId || '—',
        lrn: s.lrn || '—',
        fullName: s.fullName,
        score: m ? m.score : null,
        total: m ? m.total : activeExportQuiz.questionCount,
        percentage: m ? m.percentage : null,
        status: m ? m.status : 'Not Yet Scanned',
      };
    });
    if (rows.length === 0 && exportQuizResults.length === 0) {
      setExportNotice('No scores or students found for this selection.');
      return;
    }
    const finalRows =
      rows.length > 0
        ? rows
        : exportQuizResults.map((r) => ({
            scanmoId: r.scanmoId || '—',
            lrn: r.lrn || '—',
            fullName: r.fullName,
            score: r.score,
            total: r.total,
            percentage: r.percentage,
            status: r.status,
          }));
    const secLabel = exportSection === 'ALL' ? 'All Sections' : exportSection;
    const blob = buildSectionScoresDocxBlob({
      quizTitle: activeExportQuiz.name,
      sectionName: secLabel,
      gradeLevel: activeExportQuiz.gradeLevel || gradeLevel,
      subject: activeExportQuiz.subject || activeExportQuiz.department || department,
      teacherName: currentUserName,
      schoolName,
      totalItems: activeExportQuiz.questionCount,
      rows: finalRows,
    });
    triggerDownload(blob, `${activeExportQuiz.name.replace(/[^a-z0-9._-]+/gi, '_')}_Scores_A4.docx`);
    setExportNotice(`Downloaded Student Scores (A4 DOCX) for ${activeExportQuiz.name}.`);
  };

  const handleDirectRemediationDocx = () => {
    if (!activeExportQuiz || exportQuizResults.length === 0) {
      setExportNotice('No graded papers found for the selected quiz and section.');
      return;
    }
    const dist = computeDistractorAnalysis(
      exportQuizResults,
      activeExportQuiz.questionCount,
      activeExportQuiz.answerKey,
      Boolean(activeExportQuiz.includeOptionE),
      activeExportQuiz.itemCompetencies,
    );
    const mps = exportQuizResults.reduce((a, r) => a + r.percentage, 0) / exportQuizResults.length;
    const blob = buildRemediationPlanDocxBlob({
      quizName: activeExportQuiz.name,
      assessmentLabel: activeExportQuiz.assessmentType || 'Assessment',
      sectionName: exportSection === 'ALL' ? 'All Sections' : exportSection,
      schoolName,
      teacherName: currentUserName,
      mps,
      studentCount: exportQuizResults.length,
      heatmapRows: computeCompetencyHeatmap(dist),
      atRiskLearners: computeAtRiskWatchlist(exportQuizResults, 75),
    });
    triggerDownload(blob, `${activeExportQuiz.name.replace(/[^a-z0-9._-]+/gi, '_')}_Remediation_Plan.docx`);
    setExportNotice(`Downloaded Remediation Plan (A4 DOCX) for ${activeExportQuiz.name}.`);
  };

  const handleDirectResearchDocx = () => {
    if (!activeExportQuiz || exportQuizResults.length === 0) {
      setExportNotice('No graded papers found for the selected quiz and section.');
      return;
    }
    const mps = exportQuizResults.reduce((a, r) => a + r.percentage, 0) / exportQuizResults.length;
    const kr20 = computeKR20Reliability(exportQuizResults, activeExportQuiz.questionCount, activeExportQuiz.answerKey);
    const proficiency = computeProficiencyDistribution(exportQuizResults);
    const preQuiz = activeExportQuiz.pairedPreTestId
      ? quizzes.find((q) => q.id === activeExportQuiz.pairedPreTestId)
      : quizzes.find((q) => q.id !== activeExportQuiz.id && (q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name)));
    const isPost = activeExportQuiz.assessmentType === 'post_test' || /post[- ]?test/i.test(activeExportQuiz.name);
    const prePost =
      preQuiz && isPost
        ? computePrePostGain(
            preQuiz.name,
            activeExportQuiz.name,
            results.filter((r) => r.testTitle === preQuiz.name),
            exportQuizResults,
          )
        : null;
    const blob = buildResearchChapter4DocxBlob({
      quizName: activeExportQuiz.name,
      sectionName: exportSection === 'ALL' ? 'All Sections' : exportSection,
      schoolName,
      teacherName: currentUserName,
      mps,
      studentCount: exportQuizResults.length,
      kr20,
      proficiency,
      pairedStats: computePairedResearchStats(prePost),
      preQuizName: preQuiz?.name,
    });
    triggerDownload(blob, `${activeExportQuiz.name.replace(/[^a-z0-9._-]+/gi, '_')}_Research_Chapter4.docx`);
    setExportNotice(`Downloaded Statistical Report (Chapter IV A4 DOCX) for ${activeExportQuiz.name}.`);
  };

  const handleDirectDataStatsDocx = () => {
    if (!activeExportQuiz || exportQuizResults.length === 0) {
      setExportNotice('No graded papers found for the selected quiz and section.');
      return;
    }
    const calc = (arr: SavedScanResult[]) => {
      const n = arr.length;
      if (!n) return { examinees: 0, meanScore: 0, mps: 0, stdDevScore: 0 };
      const meanScore = arr.reduce((a, r) => a + r.score, 0) / n;
      const mps = arr.reduce((a, r) => a + r.percentage, 0) / n;
      const v = n > 1 ? arr.reduce((a, r) => a + (r.score - meanScore) ** 2, 0) / n : 0;
      return { examinees: n, meanScore, mps, stdDevScore: Math.sqrt(v) };
    };
    const byGrade = new Map<string, SavedScanResult[]>();
    const bySec = new Map<string, { gradeLevel: string; section: string; items: SavedScanResult[] }>();
    for (const r of exportQuizResults) {
      const g = r.gradeLevel || activeExportQuiz.gradeLevel || 'Unassigned';
      const sec = r.quizClass || r.section || 'Unassigned';
      byGrade.set(g, [...(byGrade.get(g) ?? []), r]);
      const k = `${g}::${sec}`;
      const e = bySec.get(k) ?? { gradeLevel: g, section: sec, items: [] };
      e.items.push(r);
      bySec.set(k, e);
    }
    const overall = calc(exportQuizResults);
    const grades = Array.from(byGrade.entries()).map(([gl, arr]) => ({
      gradeLevel: gl,
      ...calc(arr),
      rank: null as number | null,
      deviationFromOverallMean: null as number | null,
    }));
    [...grades].sort((a, b) => b.mps - a.mps).forEach((g, i) => {
      g.rank = i + 1;
      g.deviationFromOverallMean = g.meanScore - overall.meanScore;
    });
    const sectionRows = Array.from(bySec.values())
      .map((e) => ({
        gradeLevel: e.gradeLevel,
        section: e.section,
        ...calc(e.items),
        rankGradewide: null as number | null,
        rankSchoolwide: null as number | null,
      }))
      .sort((a, b) => b.mps - a.mps);
    sectionRows.forEach((s, i) => {
      s.rankSchoolwide = i + 1;
      s.rankGradewide = sectionRows.filter((x) => x.gradeLevel === s.gradeLevel && x.mps > s.mps).length + 1;
    });
    const blob = buildSubjectDataStatisticsDocxBlob({
      subject: activeExportQuiz.subject || activeExportQuiz.department || department || 'General',
      schoolName,
      grades,
      overall: { gradeLevel: 'Overall', ...overall, rank: null, deviationFromOverallMean: null },
      sectionRows,
    });
    triggerDownload(blob, `${activeExportQuiz.name.replace(/[^a-z0-9._-]+/gi, '_')}_Data_Statistics_A4.docx`);
    setExportNotice(`Downloaded Data & Statistics Rankings (A4 DOCX) for ${activeExportQuiz.name}.`);
  };

  const handleDirectCsv = (format: 'full' | 'standard') => {
    if (!activeExportQuiz || exportQuizResults.length === 0) {
      setExportNotice('No graded papers found for the selected quiz and section.');
      return;
    }
    exportZipGradeCsv(
      format,
      exportQuizResults,
      exportSection === 'ALL' ? activeExportQuiz.name : `${activeExportQuiz.name}-${exportSection}`,
      activeExportQuiz.questionCount,
      activeExportQuiz.answerKey,
      activeExportQuiz.createdAt,
    );
    setExportNotice(`Downloaded ${format === 'full' ? 'Full' : 'Standard'} CSV (${exportQuizResults.length} papers).`);
  };

  const handleDirectRosterCsv = () => {
    if (exportFilteredStudents.length === 0) {
      setExportNotice('No students found for the selected section.');
      return;
    }
    const esc = (v: string) => {
      const s = String(v ?? '');
      return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      'Full Name,Student ID,LRN,Grade Level,Section',
      ...exportFilteredStudents.map((s) =>
        [s.fullName, s.scanmoId, s.lrn || '', s.gradeLevel || '', s.quizClass || s.section || ''].map(esc).join(','),
      ),
    ];
    triggerDownload(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' }), 'keypop-student-roster.csv');
    setExportNotice(`Downloaded Student Roster CSV (${exportFilteredStudents.length} students).`);
  };

  const handleDirectTemplateCsv = () => {
    const csv = [
      'Full Name,Student ID,LRN,Grade Level,Section',
      'Dela Cruz, Juan M.,10000,123456789012,Grade 9,Rizal',
      'Santos, Maria Clara,10001,123456789013,Grade 9,Rizal',
    ].join('\r\n');
    triggerDownload(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), 'keypop-roster-template.csv');
    setExportNotice('Downloaded Blank Roster Template CSV.');
  };

  return (
    <>
      {/* ══════════════════════════════════════════════════════════════════
          DESKTOP / LAPTOP: LIGHT, MODERN, LARGE-FONT PORTAL (>= 769px)
      ══════════════════════════════════════════════════════════════════ */}
      <div className="web-home-portal" style={{ maxWidth: 1240, margin: '0 auto', padding: '1.5rem 1.75rem 3rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* 1. Light, Spacious Hero + 4 KPI Cards */}
        <section
          className="card"
          style={{
            padding: '2rem 2.25rem',
            borderRadius: 20,
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1.5rem' }}>
            <div style={{ flex: '1 1 540px' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', background: 'var(--accent-soft)', color: 'var(--accent)', border: '1px solid var(--accent-border)', borderRadius: 999, padding: '0.32rem 0.9rem', fontSize: '0.88rem', fontWeight: 800, marginBottom: '0.85rem' }}>
                <ScanLine size={16} />
                <span>Project KEYPOP &bull; {getGreeting()}, {currentUserName}</span>
              </div>
              <h1 style={{ margin: '0 0 0.65rem', fontSize: '2.2rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1.18, letterSpacing: '-0.025em' }}>
                Knowledge Evaluation &amp; Yield Profiling for Optimized Pedagogy
              </h1>
              <p style={{ margin: '0 0 1.35rem', fontSize: '1.06rem', color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: 680 }}>
                Create quizzes and answer keys, print OMR sheets, import student rosters, and download DepEd MPS, Item Analysis, Remediation Plans, and Research reports directly from this workspace.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.7rem' }}>
                <button type="button" className="btn btn-primary" style={{ fontSize: '1rem', padding: '0.7rem 1.25rem' }} onClick={onCreateQuiz}>
                  <Plus size={18} />
                  <span>New Quiz / Exam</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '1rem', padding: '0.7rem 1.2rem' }} onClick={() => onSelectTab('sheets')}>
                  <Printer size={18} />
                  <span>Answer Sheets</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '1rem', padding: '0.7rem 1.2rem' }} onClick={() => onSelectTab('students')}>
                  <Upload size={18} />
                  <span>Students &amp; Import</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '1rem', padding: '0.7rem 1.2rem' }} onClick={() => onSelectTab('classes')}>
                  <BarChart3 size={18} />
                  <span>Classes &amp; Reports</span>
                </button>
              </div>
            </div>

            <div style={{ flex: '1 1 380px', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
              <div style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', borderRadius: 16, padding: '1.15rem 1.35rem' }}>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>
                  Our Vision
                </div>
                <p style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-primary)', lineHeight: 1.55 }}>
                  Every Filipino classroom empowered by instant, data-driven assessment insights so no learner is left behind.
                </p>
              </div>
              <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 16, padding: '1.15rem 1.35rem' }}>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 4 }}>
                  Our Mission
                </div>
                <p style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  To automate paper checking, uncover Least Mastered Skills and distractor misconceptions, and equip teachers with actionable remediation strategies.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Direct Reports & File Exports (Right on Home — Easy to Find) */}
        <section className="card" style={{ padding: '1.65rem 1.85rem', borderRadius: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.1rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 900, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Download size={20} style={{ color: 'var(--accent)' }} />
                <span>Reports &amp; Printable Downloads</span>
              </h2>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.98rem', color: 'var(--text-secondary)' }}>
                Select an assessment and section below to download any DOCX report, CSV spreadsheet, or Answer Sheet.
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
              <select
                className="input"
                style={{ minWidth: 220, fontSize: '0.98rem' }}
                value={activeExportQuiz?.id ?? ''}
                onChange={(e) => setExportQuizId(e.target.value)}
                aria-label="Select Assessment for Export"
              >
                {quizzes.length === 0 && <option value="">No quizzes yet</option>}
                {quizzes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name} ({q.questionCount} items)
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ minWidth: 180, fontSize: '0.98rem' }}
                value={exportSection}
                onChange={(e) => setExportSection(e.target.value)}
                aria-label="Select Section for Export"
              >
                <option value="ALL">All Sections</option>
                {exportSectionOptions.map((sec) => (
                  <option key={sec} value={sec}>{sec}</option>
                ))}
              </select>
            </div>
          </div>

          {exportNotice && (
            <div style={{ marginBottom: '1rem', padding: '0.75rem 1rem', borderRadius: 10, background: 'var(--accent-soft)', border: '1px solid var(--accent-border)', color: 'var(--accent)', fontSize: '0.96rem', fontWeight: 700 }}>
              {exportNotice}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
            <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 14, padding: '1.15rem 1.25rem' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.7rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} style={{ color: 'var(--accent)' }} />
                <span>A4 Word Reports (.DOCX)</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                <button type="button" className="btn btn-primary" style={{ fontSize: '0.95rem' }} onClick={handleDirectScoresDocx}>
                  <FileText size={15} />
                  <span>Student Scores (A4 DOCX)</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.95rem' }}
                  onClick={() => activeExportQuiz && onOpenQuizDocx?.(activeExportQuiz.id)}
                >
                  <FileText size={15} />
                  <span>MPS, Item Analysis &amp; SMART LMS</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '0.95rem' }} onClick={handleDirectDataStatsDocx}>
                  <BarChart3 size={15} />
                  <span>Data &amp; Statistics Rankings</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '0.95rem' }} onClick={handleDirectRemediationDocx}>
                  <FileText size={15} />
                  <span>Remediation Plan</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '0.95rem' }} onClick={handleDirectResearchDocx}>
                  <Award size={15} />
                  <span>Statistical Report (Chapter IV)</span>
                </button>
              </div>
            </div>

            <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 14, padding: '1.15rem 1.25rem' }}>
              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.7rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileSpreadsheet size={18} style={{ color: 'var(--accent)' }} />
                <span>Spreadsheets (.CSV) &amp; Answer Sheets</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
                <button type="button" className="btn btn-secondary" style={{ fontSize: '0.95rem' }} onClick={() => handleDirectCsv('full')}>
                  <FileSpreadsheet size={15} />
                  <span>Exam Results (Full CSV)</span>
                </button>
                <button type="button" className="btn btn-outline" style={{ fontSize: '0.95rem' }} onClick={() => handleDirectCsv('standard')}>
                  <FileSpreadsheet size={15} />
                  <span>Standard CSV</span>
                </button>
                <button type="button" className="btn btn-outline" style={{ fontSize: '0.95rem' }} onClick={handleDirectRosterCsv}>
                  <Users size={15} />
                  <span>Student Roster CSV</span>
                </button>
                <button type="button" className="btn btn-outline" style={{ fontSize: '0.95rem' }} onClick={handleDirectTemplateCsv}>
                  <Download size={15} />
                  <span>Blank Roster Template</span>
                </button>
                <button type="button" className="btn btn-soft" style={{ fontSize: '0.95rem' }} onClick={() => onSelectTab('sheets')}>
                  <Printer size={15} />
                  <span>4-Up Answer Sheets (DOCX / PDF / PNG)</span>
                </button>
              </div>
            </div>
          </div>

          {/* Local-Only School Header & Footer Banners */}
          <div style={{ marginTop: '1rem', padding: '1rem 1.2rem', borderRadius: 14, background: 'var(--bg-subtle)', border: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
            <div>
              <strong style={{ fontSize: '1rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <ImageIcon size={17} style={{ color: 'var(--accent)' }} />
                <span>School Header &amp; Footer Banners (Saved Locally on This PC Only)</span>
              </strong>
              <span style={{ fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
                Used in A4 DOCX reports — stored on your computer only so your cloud database stays fast.
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.92rem' }} onClick={() => hdrInputRef.current?.click()}>
                <ImageIcon size={15} />
                <span>{localHf.headerImage ? 'Change Header Banner' : 'Upload Header Banner'}</span>
              </button>
              {localHf.headerImage && (
                <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => saveLocalHeaderFooterImages(null, localHf.footerImage ?? null)}>
                  <Trash2 size={14} />
                </button>
              )}
              <button type="button" className="btn btn-secondary" style={{ fontSize: '0.92rem' }} onClick={() => ftrInputRef.current?.click()}>
                <ImageIcon size={15} />
                <span>{localHf.footerImage ? 'Change Footer Banner' : 'Upload Footer Banner'}</span>
              </button>
              {localHf.footerImage && (
                <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => saveLocalHeaderFooterImages(localHf.headerImage ?? null, null)}>
                  <Trash2 size={14} />
                </button>
              )}
              <input ref={hdrInputRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" style={{ display: 'none' }} onChange={(e) => handleLocalImageUpload(e, 'header')} />
              <input ref={ftrInputRef} type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" style={{ display: 'none' }} onChange={(e) => handleLocalImageUpload(e, 'footer')} />
            </div>
          </div>
        </section>

        {/* 3. Recent Assessments Grid */}
        <section className="card" style={{ padding: '1.65rem 1.85rem', borderRadius: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                Recent Assessments
              </h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.96rem', color: 'var(--text-secondary)' }}>
                Open any test to edit the answer key, inspect DepEd Item Analysis, or copy student quiz links.
              </p>
            </div>
            <button type="button" className="btn btn-secondary" style={{ fontSize: '0.95rem' }} onClick={() => onSelectTab('quizzes')}>
              <span>All Quizzes ({quizzesCount})</span>
              <ArrowRight size={16} />
            </button>
          </div>

          {quizzes.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.75rem 1rem', background: 'var(--bg-subtle)', borderRadius: 12, border: '1px dashed var(--border-strong)' }}>
              <p style={{ margin: '0 0 0.85rem', fontSize: '1rem', color: 'var(--text-secondary)' }}>
                No assessments created yet. Click below to create your first Pre-Test, Post-Test, Summative Test, or Term Exam.
              </p>
              <button type="button" className="btn btn-primary" onClick={onCreateQuiz}>
                <Plus size={16} />
                <span>Create First Assessment</span>
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.95rem' }}>
              {quizzes.slice(0, 6).map((q) => (
                <div key={q.id} style={{ border: '1px solid var(--border)', borderRadius: 14, padding: '1.1rem 1.2rem', background: 'var(--bg-subtle)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.8rem' }}>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <strong style={{ fontSize: '1.08rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>{q.name}</strong>
                      <span className="badge badge-neutral" style={{ flexShrink: 0, fontSize: '0.84rem' }}>{q.questionCount}Q</span>
                    </div>
                    <div style={{ fontSize: '0.92rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      {[q.department, q.gradeLevel].filter(Boolean).join(' • ') || 'General'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                    <button type="button" className="btn btn-primary btn-sm" style={{ fontSize: '0.9rem' }} onClick={() => onEditQuizKey(q.id)}>
                      <ClipboardList size={14} />
                      <span>Open</span>
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: '0.9rem' }} onClick={() => onDownloadQuizSheet(q.id)}>
                      <Printer size={14} />
                      <span>Sheets</span>
                    </button>
                    {onCopyStudentLink && (
                      <button type="button" className="btn btn-outline btn-sm" style={{ fontSize: '0.9rem' }} onClick={() => onCopyStudentLink(q.id)}>
                        <Link2 size={14} />
                        <span>Quiz Link</span>
                      </button>
                    )}
                    {onOpenQuizDocx && (
                      <button type="button" className="btn btn-outline btn-sm" style={{ fontSize: '0.9rem' }} onClick={() => onOpenQuizDocx(q.id)}>
                        <FileText size={14} />
                        <span>DOCX</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 4. Mobile App Download (Android HD QR + iOS Safari) */}
        <section
          className="card"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: 18,
            padding: '1.5rem 1.85rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1.5rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ flex: '1 1 340px', minWidth: 0 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: 'var(--accent)', color: '#FFFFFF', fontSize: '0.8rem', fontWeight: 800, padding: '0.26rem 0.75rem', borderRadius: 999, marginBottom: '0.6rem', textTransform: 'uppercase' }}>
              <Smartphone size={14} />
              <span>Android Devices Only</span>
            </div>
            <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.3rem', fontWeight: 900, color: 'var(--text-primary)' }}>
              Scan Answer Sheets with KeyPop Mobile App
            </h3>
            <p style={{ margin: '0 0 0.75rem', fontSize: '1rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Scan this HD QR code with your <strong>Android phone camera</strong> to download the KeyPop Android APK.
            </p>
            <div style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)', borderRadius: 12, padding: '0.75rem 1rem', fontSize: '0.94rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
              <strong>Using iPhone / iOS?</strong> The QR download is for <strong>Android only</strong>. On iOS, simply open this website link in <strong>Safari</strong>!
            </div>
          </div>

          <div style={{ background: '#ffffff', border: '2px solid var(--accent)', borderRadius: 16, padding: '0.7rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.18)', flexShrink: 0 }}>
            <img
              src="/keypop-android-qr.png?v=4"
              alt="Scan QR Code to Download KeyPop Android App"
              style={{ width: 160, height: 160, display: 'block', imageRendering: 'crisp-edges', borderRadius: 8 }}
            />
            <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--accent)' }}>
              Scan with Android Camera
            </span>
          </div>
        </section>

        {/* 5. Clean Minimal Footer */}
        <footer className="web-footer" style={{ borderRadius: 18 }}>
          <div className="web-footer-inner">
            <div className="web-footer-col">
              <div className="web-footer-brand">
                <ScanLine size={20} />
                <span>PROJECT KEYPOP</span>
              </div>
              <p className="web-footer-desc" style={{ fontSize: '0.94rem' }}>
                Knowledge Evaluation and Yield Profiling for Optimized Pedagogy.
              </p>
            </div>

            <div className="web-footer-col">
              <h5>PORTAL</h5>
              <button type="button" onClick={() => onSelectTab('quizzes')}>Quizzes</button>
              <button type="button" onClick={() => onSelectTab('classes')}>Classes &amp; Reports</button>
              <button type="button" onClick={() => onSelectTab('students')}>Students &amp; Import</button>
              <button type="button" onClick={() => onSelectTab('sheets')}>Printable Answer Sheets</button>
            </div>

            <div className="web-footer-col">
              <h5>ACCOUNT &amp; INFO</h5>
              <button type="button" onClick={() => onSelectTab('account')}>My Account</button>
              <button type="button" onClick={() => onSelectTab('about')}>About Project KEYPOP</button>
              <span className="web-footer-credit">Developer: Randy A. de Guzman, Teacher II</span>
            </div>
          </div>
          <div className="web-footer-bottom">
            <span>&copy; 2026 Project KEYPOP. Para sa Bata, Para sa Paaralan.</span>
          </div>
        </footer>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          MOBILE / PHONE APP VIEW (<= 768px) — QUIZNAP-STYLE SIMPLE EXAMS
      ══════════════════════════════════════════════════════════════════ */}
      <section className="mobile-home-portal">
        {/* Summary Banner Card */}
        <div className="kp-summary-card">
          <div className="kp-summary-greeting">
            <span aria-hidden="true">👋</span>
            <span>
              {getGreeting()}
              {(() => {
                const raw = (currentUserName || '').trim();
                if (!raw) return '';
                const part = raw.includes(',') ? (raw.split(',')[1] ?? '').trim() : raw;
                const first = part.split(/\s+/)[0] ?? '';
                return first ? `, ${first}` : '';
              })()}
              !
            </span>
          </div>
          <p className="kp-summary-sub">Here&apos;s your app summary for today</p>

          <div className="kp-summary-stats">
            <div className="kp-stat-col">
              <strong>{papersChecked}</strong>
              <span>SCANS</span>
            </div>
            <div className="kp-stat-col">
              <strong>{quizzesCount}</strong>
              <span>EXAMS</span>
            </div>
            <div className="kp-stat-col">
              <strong>{classesCount}</strong>
              <span>CLASSES</span>
            </div>
            <div className="kp-stat-col">
              <strong>{studentsCount}</strong>
              <span>STUDENTS</span>
            </div>
          </div>
        </div>

        {/* Exams Card */}
        <div className="kp-exams-card">
          <div className="kp-exams-header">
            <h2>Exams ({quizzes.length})</h2>
            <button
              type="button"
              className="kp-create-btn"
              onClick={onCreateQuiz}
            >
              <Plus size={15} />
              <span>CREATE</span>
            </button>
          </div>

          {quizzes.length === 0 ? (
            <div className="kp-exams-empty">
              <p>No exams yet. Tap <strong>+ CREATE</strong> to set up your first answer key.</p>
            </div>
          ) : (
            <div className="kp-exams-list">
              {quizzes.map((q) => (
                <div
                  key={q.id}
                  className="kp-exam-row"
                  onClick={() => setActionQuiz(q)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActionQuiz(q);
                    }
                  }}
                >
                  <div className="kp-exam-row-left">
                    <div className="kp-exam-icon" aria-hidden="true">
                      <LayoutGrid size={18} />
                    </div>
                    <div className="kp-exam-meta">
                      <strong>{q.name}</strong>
                      <span>{q.subject || q.gradeLevel || 'General Class'}</span>
                    </div>
                  </div>

                  <div className="kp-exam-row-right">
                    <span className="kp-exam-items">{q.questionCount} items</span>
                    <button
                      type="button"
                      className="kp-scan-pill-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onScanQuiz(q.id);
                      }}
                    >
                      SCAN
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* QuiZnap-Style Exam Bottom Action Sheet */}
        {actionQuiz && (
          <div
            className="kp-sheet-backdrop no-print"
            role="dialog"
            aria-modal="true"
            aria-label={actionQuiz.name}
            onClick={() => setActionQuiz(null)}
          >
            <div className="kp-action-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="kp-sheet-handle" aria-hidden="true" />
              <div className="kp-action-sheet-head">
                <span className="kp-action-eyebrow">Quick Actions</span>
                <h3>{actionQuiz.name}</h3>
                <p>Choose what you want to do with this exam</p>
              </div>

              <div className="kp-action-sheet-list">
                <button
                  type="button"
                  className="kp-action-item kp-action-primary"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onScanQuiz(id);
                  }}
                >
                  <span className="kp-action-icon-box"><CheckCircle2 size={18} /></span>
                  <span>Scan Paper</span>
                </button>

                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onDownloadQuizSheet(id);
                  }}
                >
                  <span className="kp-action-icon-box"><FileText size={18} /></span>
                  <span>Download Answer Sheet</span>
                </button>

                {onSyncQuizToEcr && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onSyncQuizToEcr(id);
                    }}
                  >
                    <span className="kp-action-icon-box"><FileSpreadsheet size={18} /></span>
                    <span>Sync to eCR (Google Sheets)</span>
                  </button>
                )}

                {onOpenQuizDocx && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onOpenQuizDocx(id);
                    }}
                  >
                    <span className="kp-action-icon-box"><FileText size={18} /></span>
                    <span>MPS / LMS Report (A4 DOCX)</span>
                  </button>
                )}

                {onCopyStudentLink && (
                  <button
                    type="button"
                    className="kp-action-item"
                    onClick={() => {
                      const id = actionQuiz.id;
                      setActionQuiz(null);
                      onCopyStudentLink(id);
                    }}
                  >
                    <span className="kp-action-icon-box"><Link2 size={18} /></span>
                    <span>Share Online Link (Students)</span>
                  </button>
                )}

                <button
                  type="button"
                  className="kp-action-item"
                  onClick={() => {
                    const id = actionQuiz.id;
                    setActionQuiz(null);
                    onEditQuizKey(id);
                  }}
                >
                  <span className="kp-action-icon-box"><Pencil size={18} /></span>
                  <span>Edit Answer Key</span>
                </button>

                <button
                  type="button"
                  className="kp-action-item kp-action-danger"
                  onClick={() => {
                    const q = actionQuiz;
                    setActionQuiz(null);
                    if (window.confirm(`Remove "${q.name}"?`)) {
                      onDeleteQuiz(q.id);
                    }
                  }}
                >
                  <span className="kp-action-icon-box"><Trash2 size={18} /></span>
                  <span>Remove Exam</span>
                </button>

                <button
                  type="button"
                  className="kp-action-cancel"
                  onClick={() => setActionQuiz(null)}
                >
                  <X size={16} />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
