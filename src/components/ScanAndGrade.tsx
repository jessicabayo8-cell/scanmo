import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Move,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { compressCapturedSheetUrl } from '../utils/imageDpi';
import { LiveCameraScanner } from './LiveCameraScanner';
import {
  computeSummaryFromReadouts,
  renderAnnotatedRectifiedSheet,
  scanAnswerSheet,
} from '../omr/omrEngine';
import { getQuestionOptions } from '../config/testSections';
import {
  SYNTHETIC_PRESETS,
  SyntheticPresetId,
  generateSyntheticSheetImage,
} from '../omr/syntheticSheet';
import {
  AnswerKey,
  AnswerOption,
  CornerQuad,
  MarkStatus,
  Point2D,
  QuestionCount,
  QuestionReadout,
  SavedScanResult,
  ScanAnalysis,
  StudentRecord,
  TestSection,
} from '../types';
import { AnswerKeyEditor } from './AnswerKeyEditor';

interface ScanAndGradeProps {
  questionCount: QuestionCount;
  includeOptionE?: boolean;
  sections?: TestSection[];
  onChangeIncludeOptionE?: (includeE: boolean) => void;
  onChangeQuestionCount: (count: QuestionCount) => void;
  answerKey: AnswerKey;
  onChangeAnswerKey: (nextKey: AnswerKey) => void;
  testTitle: string;
  students: StudentRecord[];
  onLoadSampleRoster: () => void;
  onSaveResult: (result: SavedScanResult) => void;
  onGoToResults: () => void;
}

type PreviewMode = 'annotated' | 'corners';
type CornerKey = keyof CornerQuad;

export function ScanAndGrade({
  questionCount,
  includeOptionE = false,
  sections,
  onChangeIncludeOptionE,
  onChangeQuestionCount,
  answerKey,
  onChangeAnswerKey,
  testTitle,
  students,
  onLoadSampleRoster,
  onSaveResult,
  onGoToResults,
}: ScanAndGradeProps) {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [sourceDims, setSourceDims] = useState<{ width: number; height: number } | null>(null);
  const [analysis, setAnalysis] = useState<ScanAnalysis | null>(null);
  const [rectifiedData, setRectifiedData] = useState<ImageData | null>(null);
  const [editableCorners, setEditableCorners] = useState<CornerQuad | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('annotated');

  // Student assignment metadata
  const [scanmoId, setScanmoId] = useState('');
  const [lrn, setLrn] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [fullName, setFullName] = useState('Student Sheet #1');
  const [gradeLevel, setGradeLevel] = useState('Unassigned');
  const [section, setSection] = useState('');
  const [quizClass, setQuizClass] = useState('');
  const [matchedRosterStudent, setMatchedRosterStudent] = useState<StudentRecord | null>(null);

  const [isScanning, setIsScanning] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cornerSvgRef = useRef<SVGSVGElement | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<CornerKey | null>(null);
  const scanCounterRef = useRef(1);

  const findStudentByScanmoId = (id: string | null): StudentRecord | null => {
    if (!id) return null;
    const norm = id.trim().toUpperCase();
    return students.find((s) => s.scanmoId.trim().toUpperCase() === norm) ?? null;
  };

  const applyStudentToFields = (student: StudentRecord) => {
    setMatchedRosterStudent(student);
    setScanmoId(student.scanmoId);
    setLrn(student.lrn);
    setFirstName(student.firstName);
    setLastName(student.lastName);
    setFullName(student.fullName);
    setGradeLevel(student.gradeLevel);
    setSection(student.section);
    setQuizClass(student.quizClass);
  };

  const runScan = async (
    url: string,
    targetCount: QuestionCount,
    fallbackLabel?: string,
    manualCorners?: CornerQuad,
  ) => {
    setIsScanning(true);
    setScanError(null);
    setSavedNotice(false);

    try {
      const result = await scanAnswerSheet(
        url,
        targetCount,
        answerKey,
        manualCorners,
        includeOptionE,
        sections,
      );
      setAnalysis(result.analysis);
      setRectifiedData(result.rectifiedImageData);
      setSourceDims(result.sourceDimensions);
      setEditableCorners(result.analysis.corners);
      setPreviewMode(result.analysis.cornersAutoDetected ? 'annotated' : 'corners');

      const matched = findStudentByScanmoId(result.analysis.detectedScanmoId);
      if (matched) {
        applyStudentToFields(matched);
      } else {
        setMatchedRosterStudent(null);
        setScanmoId(result.analysis.detectedScanmoId ?? '');
        setLrn('');
        setFirstName(fallbackLabel || '');
        setLastName('');
        setGradeLevel('Unassigned');
        setSection('');
        setQuizClass('');
        if (fallbackLabel) setFullName(fallbackLabel);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan this image.');
    } finally {
      setIsScanning(false);
    }
  };

  // Re-check roster match if user loads roster after scanning
  useEffect(() => {
    if (!analysis?.detectedScanmoId) return;
    const matched = findStudentByScanmoId(analysis.detectedScanmoId);
    if (matched) {
      applyStudentToFields(matched);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students]);

  // Re-grade live when teacher edits Answer Key while a scan is visible
  useEffect(() => {
    if (!analysis || !rectifiedData) return;

    const updatedReadouts: QuestionReadout[] = analysis.readouts.map((r) => {
      const correctOption = answerKey[r.question] ?? null;
      let status: MarkStatus = r.status;
      if (r.status === 'correct' || r.status === 'incorrect') {
        status =
          correctOption === null
            ? 'correct'
            : r.detected === correctOption
              ? 'correct'
              : 'incorrect';
      }
      return { ...r, correctOption, status };
    });

    const summary = computeSummaryFromReadouts(
      analysis.questionCount,
      updatedReadouts,
      analysis.cornerConfidence,
      analysis.cornersAutoDetected,
    );
    const annotatedRectifiedUrl = renderAnnotatedRectifiedSheet(
      rectifiedData,
      analysis.questionCount,
      updatedReadouts,
      analysis.idColumnReadouts,
      includeOptionE,
    );

    setAnalysis((prev) =>
      prev
        ? {
            ...prev,
            readouts: updatedReadouts,
            annotatedRectifiedUrl,
            ...summary,
          }
        : null,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answerKey]);

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setScanError('Please upload a PNG, JPG, or WEBP image of an answer sheet.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!dataUrl) return;
      const baseName = file.name.replace(/\.[^.]+$/, '') || `Sheet #${scanCounterRef.current++}`;
      setSourceUrl(dataUrl);
      void runScan(dataUrl, questionCount, baseName);
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleLoadSynthetic = (presetId: SyntheticPresetId) => {
    const preset = SYNTHETIC_PRESETS.find((p) => p.id === presetId);
    const dataUrl = generateSyntheticSheetImage(
      presetId,
      questionCount,
      answerKey,
      testTitle,
      includeOptionE,
    );
    setSourceUrl(dataUrl);
    void runScan(dataUrl, questionCount, preset?.defaultFullName ?? 'Sample Sheet');
  };

  const handleSwitchToDetectedCount = (detectedCount: QuestionCount) => {
    onChangeQuestionCount(detectedCount);
    if (sourceUrl) {
      void runScan(sourceUrl, detectedCount, fullName);
    }
  };

  const handleOverrideQuestion = (question: number, option: AnswerOption) => {
    if (!analysis || !rectifiedData) return;

    const updatedReadouts = analysis.readouts.map((r) => {
      if (r.question !== question) return r;
      const correctOption = answerKey[question] ?? null;
      const status: MarkStatus =
        correctOption === null ? 'correct' : option === correctOption ? 'correct' : 'incorrect';
      return {
        ...r,
        detected: option,
        markedOptions: [option],
        correctOption,
        status,
        overridden: true,
      };
    });

    const summary = computeSummaryFromReadouts(
      analysis.questionCount,
      updatedReadouts,
      analysis.cornerConfidence,
      analysis.cornersAutoDetected,
    );
    const annotatedRectifiedUrl = renderAnnotatedRectifiedSheet(
      rectifiedData,
      analysis.questionCount,
      updatedReadouts,
      analysis.idColumnReadouts,
      includeOptionE,
    );

    setAnalysis({
      ...analysis,
      readouts: updatedReadouts,
      annotatedRectifiedUrl,
      ...summary,
    });
    setSavedNotice(false);
  };

  const handlePointerToImageCoord = (clientX: number, clientY: number): Point2D | null => {
    const svg = cornerSvgRef.current;
    if (!svg || !sourceDims) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = Math.max(
      0,
      Math.min(sourceDims.width, ((clientX - rect.left) / rect.width) * sourceDims.width),
    );
    const y = Math.max(
      0,
      Math.min(sourceDims.height, ((clientY - rect.top) / rect.height) * sourceDims.height),
    );
    return { x, y };
  };

  const handleSave = async () => {
    if (!analysis) return;
    const capturedImageUrl = await compressCapturedSheetUrl(analysis.annotatedRectifiedUrl);
    const result: SavedScanResult = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scanmoId: scanmoId.trim() || '—',
      lrn: lrn.trim() || '—',
      firstName: firstName.trim() || fullName.trim(),
      lastName: lastName.trim(),
      fullName: fullName.trim() || `Sheet #${scanCounterRef.current++}`,
      gradeLevel: gradeLevel.trim() || 'Unassigned',
      section: section.trim() || 'Unassigned',
      quizClass: quizClass.trim() || section.trim() || 'Unassigned',
      testTitle: testTitle.trim() || `${analysis.questionCount}-Item Quiz`,
      questionCount: analysis.questionCount,
      score: analysis.score,
      total: analysis.total,
      percentage: analysis.percentage,
      timestamp: new Date().toISOString(),
      status: analysis.status,
      capturedImageUrl,
      readouts: analysis.readouts.map((r) => ({
        question: r.question,
        selected: r.detected,
        correct: r.correctOption,
        status: r.status,
      })),
    };
    onSaveResult(result);
    setSavedNotice(true);
  };

  return (
    <section>
      <div className="section-header">
        <div>
          <h1 className="section-title">Scan &amp; Grade ({questionCount} Items)</h1>
          <p className="section-desc">
            Select 20, 25, 50, or 60 items, set your answer key, upload a filled sheet photo (or use a
            sample sheet), and match students automatically via their KeyPop ID bubbles.
          </p>
        </div>
      </div>

      <div className="scanner-layout">
        <AnswerKeyEditor
          questionCount={questionCount}
          onChangeQuestionCount={onChangeQuestionCount}
          answerKey={answerKey}
          onChange={onChangeAnswerKey}
          includeOptionE={includeOptionE}
          onChangeIncludeOptionE={onChangeIncludeOptionE}
          sections={sections}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          <div className="card">
            <h2 className="card-title" style={{ flexWrap: 'wrap' }}>
              <span>Scan Answer Sheet (Camera or Photo)</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${cameraOpen ? 'btn-secondary' : 'btn-primary'}`}
                  onClick={() => setCameraOpen((v) => !v)}
                >
                  <Camera size={14} />
                  <span>{cameraOpen ? 'Hide Camera Scanner' : 'Open Live Camera Scanner'}</span>
                </button>
                {students.length === 0 && (
                  <button
                    type="button"
                    className="btn btn-soft btn-sm"
                    onClick={onLoadSampleRoster}
                  >
                    <Users size={14} />
                    <span>Load Sample Roster</span>
                  </button>
                )}
                {isScanning && <span className="badge badge-blue">Scanning…</span>}
              </div>
            </h2>

            {cameraOpen && (
              <LiveCameraScanner
                isBusy={isScanning}
                onClose={() => setCameraOpen(false)}
                onCaptureFrame={(dataUrl) => {
                  setSourceUrl(dataUrl);
                  void runScan(dataUrl, questionCount, `Camera Scan #${scanCounterRef.current++}`);
                }}
              />
            )}

            <div
              className={`upload-zone ${isDragOver ? 'drag-over' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
            >
              <Upload size={26} style={{ color: 'var(--accent)', marginBottom: 6 }} />
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                Click to upload or drag &amp; drop a sheet photo
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 3 }}>
                Supports PNG, JPG, WEBP • Reads {questionCount} questions + 4-digit KeyPop ID
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleFileChange}
              />
            </div>

            <div style={{ marginTop: '0.95rem' }}>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <Sparkles size={14} style={{ color: 'var(--accent)' }} />
                <span>Quick Test ({questionCount}-Item Synthetic Sample Sheets)</span>
              </div>
              <div className="sample-buttons">
                {SYNTHETIC_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="sample-card-btn"
                    onClick={() => handleLoadSynthetic(preset.id)}
                  >
                    <span className="sample-card-title">{preset.label}</span>
                    <span className="sample-card-desc">{preset.description}</span>
                  </button>
                ))}
              </div>
            </div>

            {scanError && (
              <div className="alert-box alert-amber" style={{ marginTop: '0.85rem', marginBottom: 0 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{scanError}</span>
              </div>
            )}
          </div>

          {analysis && sourceUrl && sourceDims && (
            <div className="scan-results-grid">
              {/* Annotated Preview Card */}
              <div className="card">
                <div className="card-title" style={{ flexWrap: 'wrap' }}>
                  <span>Annotated Preview</span>
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {analysis.detectedScanmoId && (
                      <span className="badge badge-blue mono-num">
                        ID: {analysis.detectedScanmoId}
                      </span>
                    )}
                    <span
                      className={`badge ${
                        analysis.cornersAutoDetected ? 'badge-blue' : 'badge-amber'
                      }`}
                    >
                      {analysis.cornersAutoDetected
                        ? '4 Corners Aligned'
                        : 'Manual Align Needed'}
                    </span>
                  </div>
                </div>

                <div className="preview-tabs">
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      previewMode === 'annotated' ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() => setPreviewMode('annotated')}
                  >
                    Graded Overlay (Rectified)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      previewMode === 'corners' ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() => setPreviewMode('corners')}
                  >
                    <Move size={14} />
                    <span>Adjust Corners</span>
                  </button>
                  {previewMode === 'corners' && editableCorners && (
                    <button
                      type="button"
                      className="btn btn-sm btn-soft"
                      onClick={() =>
                        void runScan(sourceUrl, questionCount, undefined, editableCorners)
                      }
                    >
                      <RefreshCw size={14} />
                      <span>Re-scan Sheet</span>
                    </button>
                  )}
                </div>

                {previewMode === 'annotated' ? (
                  <div className="preview-canvas-wrap">
                    <img
                      src={analysis.annotatedRectifiedUrl}
                      alt="Perspective-corrected and graded answer sheet"
                      className="preview-img"
                    />
                  </div>
                ) : (
                  <div>
                    <p
                      style={{
                        margin: '0 0 0.5rem',
                        fontSize: '0.78rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Drag the 4 blue corner handles onto the centers of the 4 corner alignment
                      squares, then click <strong>Re-scan Sheet</strong>.
                    </p>
                    <div className="preview-canvas-wrap">
                      <img
                        src={sourceUrl}
                        alt="Original uploaded sheet with corner handles"
                        className="preview-img"
                        draggable={false}
                      />
                      {editableCorners && (
                        <svg
                          ref={cornerSvgRef}
                          className="corner-overlay-svg"
                          viewBox={`0 0 ${sourceDims.width} ${sourceDims.height}`}
                          onPointerMove={(e) => {
                            if (!draggingCorner) return;
                            const pt = handlePointerToImageCoord(e.clientX, e.clientY);
                            if (!pt) return;
                            setEditableCorners((prev) =>
                              prev ? { ...prev, [draggingCorner]: pt } : prev,
                            );
                          }}
                          onPointerUp={() => setDraggingCorner(null)}
                          onPointerLeave={() => setDraggingCorner(null)}
                        >
                          <polygon
                            points={`${editableCorners.tl.x},${editableCorners.tl.y} ${editableCorners.tr.x},${editableCorners.tr.y} ${editableCorners.br.x},${editableCorners.br.y} ${editableCorners.bl.x},${editableCorners.bl.y}`}
                            fill="rgba(14, 165, 233, 0.1)"
                            stroke="#0284c7"
                            strokeWidth={Math.max(3, sourceDims.width * 0.004)}
                          />
                          {(['tl', 'tr', 'br', 'bl'] as CornerKey[]).map((key) => {
                            const pt = editableCorners[key];
                            const r = Math.max(14, sourceDims.width * 0.02);
                            return (
                              <g
                                key={key}
                                style={{ cursor: 'grab' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.target as Element).setPointerCapture?.(e.pointerId);
                                  setDraggingCorner(key);
                                }}
                              >
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={r * 1.4}
                                  fill="rgba(2, 132, 199, 0.25)"
                                />
                                <circle
                                  cx={pt.x}
                                  cy={pt.y}
                                  r={r * 0.65}
                                  fill="#0284c7"
                                  stroke="#ffffff"
                                  strokeWidth={3}
                                />
                                <text
                                  x={pt.x}
                                  y={pt.y - r * 1.15}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  stroke="#ffffff"
                                  strokeWidth={3}
                                  paintOrder="stroke"
                                  fontSize={Math.max(14, sourceDims.width * 0.022)}
                                  fontWeight={800}
                                >
                                  {key.toUpperCase()}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      )}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    marginTop: '0.65rem',
                    display: 'flex',
                    gap: '0.75rem',
                    flexWrap: 'wrap',
                    fontSize: '0.76rem',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span>
                    <strong style={{ color: '#0284c7' }}>● Blue:</strong> KeyPop ID
                  </span>
                  <span>
                    <strong style={{ color: 'var(--green-text)' }}>● Green:</strong> Correct
                  </span>
                  <span>
                    <strong style={{ color: 'var(--red-text)' }}>● Red:</strong> Wrong
                  </span>
                  <span>
                    <strong style={{ color: 'var(--amber-text)' }}>● Amber:</strong> Blank / Multi
                  </span>
                </div>
              </div>

              {/* Grading, Student Matching & Review Card */}
              <div className="card">
                <div className="card-title">
                  <span>Score &amp; Student Match</span>
                  <span
                    className={`badge ${
                      analysis.status === 'Scanned' ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    {analysis.status}
                  </span>
                </div>

                {/* ZipGrade-style Student Match Banner */}
                {matchedRosterStudent ? (
                  <div
                    className="alert-box"
                    style={{
                      background: 'var(--green-bg)',
                      color: 'var(--green-text)',
                      border: '1px solid var(--green-border)',
                    }}
                  >
                    <UserCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>Matched Roster Student (ID {matchedRosterStudent.scanmoId}):</strong>{' '}
                      {matchedRosterStudent.fullName} — {matchedRosterStudent.section}
                    </div>
                  </div>
                ) : analysis.detectedScanmoId ? (
                  <div
                    className="alert-box"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px solid var(--accent-border)',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <span>
                      Read KeyPop ID <strong>{analysis.detectedScanmoId}</strong> (not in current
                      roster).
                    </span>
                    {students.length === 0 && (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={onLoadSampleRoster}
                      >
                        Load Sample Roster
                      </button>
                    )}
                  </div>
                ) : null}

                {students.length > 0 && (
                  <div className="field">
                    <label htmlFor="assign-roster-select">Assign Student from Roster</label>
                    <select
                      id="assign-roster-select"
                      className="input"
                      value={matchedRosterStudent?.id ?? ''}
                      onChange={(e) => {
                        const found = students.find((s) => s.id === e.target.value);
                        if (found) {
                          applyStudentToFields(found);
                          setSavedNotice(false);
                        }
                      }}
                    >
                      <option value="">— Select a student (optional) —</option>
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.scanmoId} · {s.fullName} ({s.section})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="student-mini-grid">
                  <div className="field">
                    <label htmlFor="scan-scanmo-id">KeyPop ID</label>
                    <input
                      id="scan-scanmo-id"
                      className="input"
                      type="text"
                      value={scanmoId}
                      onChange={(e) => {
                        setScanmoId(e.target.value);
                        setMatchedRosterStudent(null);
                        setSavedNotice(false);
                      }}
                      placeholder="e.g. 1001"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="scan-lrn">LRN</label>
                    <input
                      id="scan-lrn"
                      className="input"
                      type="text"
                      value={lrn}
                      onChange={(e) => {
                        setLrn(e.target.value);
                        setSavedNotice(false);
                      }}
                      placeholder="e.g. 109482150001"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="scan-fullname">Full Name</label>
                    <input
                      id="scan-fullname"
                      className="input"
                      type="text"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        setSavedNotice(false);
                      }}
                      placeholder="e.g. Dela Cruz, Maya L."
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="scan-section">Section</label>
                    <input
                      id="scan-section"
                      className="input"
                      type="text"
                      value={section}
                      onChange={(e) => {
                        setSection(e.target.value);
                        setSavedNotice(false);
                      }}
                      placeholder="e.g. Grade 10 - Rizal"
                    />
                  </div>
                </div>

                <div className="score-banner">
                  <div>
                    <div
                      style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)' }}
                    >
                      CALCULATED SCORE
                    </div>
                    <div className="score-big">
                      {analysis.score}/{analysis.total}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="score-pct">{analysis.percentage}%</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {analysis.correctCount} correct
                    </div>
                  </div>
                </div>

                <div className="stat-pills">
                  <span className="badge badge-green">{analysis.correctCount} Correct</span>
                  <span className="badge badge-red">{analysis.incorrectCount} Wrong</span>
                  <span className="badge badge-amber">{analysis.blankCount} Blank</span>
                  <span className="badge badge-amber">
                    {analysis.ambiguousCount} Multi/Ambiguous
                  </span>
                </div>

                {analysis.detectedFormCount !== null &&
                  analysis.detectedFormCount !== questionCount && (
                    <div className="alert-box alert-amber" style={{ justifyContent: 'space-between' }}>
                      <span>
                        Detected a <strong>{analysis.detectedFormCount}-item</strong> sheet, but key
                        is set to <strong>{questionCount} items</strong>.
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleSwitchToDetectedCount(analysis.detectedFormCount!)}
                      >
                        Switch to {analysis.detectedFormCount}Q
                      </button>
                    </div>
                  )}

                {analysis.warnings.length > 0 && (
                  <div className="alert-box alert-amber">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      {analysis.warnings.map((w, idx) => (
                        <div key={idx}>{w}</div>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    marginBottom: '0.9rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSave}
                    style={{ flex: 1 }}
                  >
                    <Save size={16} />
                    <span>{savedNotice ? 'Saved to Results!' : 'Save to Results'}</span>
                  </button>

                  {savedNotice && (
                    <button type="button" className="btn btn-soft" onClick={onGoToResults}>
                      <CheckCircle2 size={15} />
                      <span>View Results</span>
                    </button>
                  )}
                </div>

                <div
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    marginBottom: '0.4rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  Question Breakdown (Click {includeOptionE ? 'A–E' : 'A–D'} to Override)
                </div>

                <div className="readout-list">
                  {analysis.readouts.map((r) => {
                    const isFlag = r.status === 'blank' || r.status === 'ambiguous';
                    return (
                      <div key={r.question} className={`readout-row ${isFlag ? 'flag' : ''}`}>
                        <span className="readout-q">Q{r.question}</span>

                        <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', flex: 1 }}>
                          Read:{' '}
                          <strong>
                            {r.status === 'blank'
                              ? 'Blank'
                              : r.status === 'ambiguous'
                                ? r.markedOptions.join('+')
                                : r.detected}
                          </strong>{' '}
                          <span style={{ color: 'var(--text-muted)' }}>
                            (Key: {r.correctOption ?? '—'})
                          </span>
                        </span>

                        <span
                          className={`badge ${
                            r.status === 'correct'
                              ? 'badge-green'
                              : r.status === 'incorrect'
                                ? 'badge-red'
                                : 'badge-amber'
                          }`}
                          style={{ fontSize: '0.7rem', padding: '0.15rem 0.45rem' }}
                        >
                          {r.status === 'correct'
                            ? 'OK'
                            : r.status === 'incorrect'
                              ? 'Wrong'
                              : r.status === 'blank'
                                ? 'Blank'
                                : 'Ambiguous'}
                        </span>

                        <div className="override-pills" title="Manual override">
                          {getQuestionOptions(r.question, includeOptionE, sections).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              className={`override-btn ${r.detected === opt ? 'active' : ''}`}
                              onClick={() => handleOverrideQuestion(r.question, opt)}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
