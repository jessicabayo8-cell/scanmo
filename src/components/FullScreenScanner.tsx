import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Flashlight,
  RefreshCw,
  RotateCcw,
  Save,
  ScanLine,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { compressCapturedSheetUrl } from '../utils/imageDpi';
import { triggerScanFeedback, warmUpScannerAudio } from '../utils/scannerAudio';
import { detectFiducialCorners, detectFiducialCornersGuided } from '../omr/fiducialDetector';
import { getCanonicalFiducials } from '../omr/sheetLayout';
import {
  FrameMeasurementSample,
  extractFrameSample,
  gradeFromConsensusSamples,
  scanImageDataFast,
} from '../omr/omrEngine';
import {
  AnswerKey,
  CornerQuad,
  QuestionCount,
  SavedScanResult,
  ScanAnalysis,
  StudentRecord,
  TestSection,
} from '../types';

interface FullScreenScannerProps {
  questionCount: QuestionCount;
  includeOptionE?: boolean;
  sections?: TestSection[];
  answerKey: AnswerKey;
  testTitle: string;
  students: StudentRecord[];
  existingResults?: SavedScanResult[];
  isOnline?: boolean;
  pendingCount?: number;
  syncTotal?: number;
  isSyncing?: boolean;
  onSaveResult: (result: SavedScanResult) => void;
  onReplaceResult?: (oldResultId: string, newResult: SavedScanResult) => void;
  onUpsertStudent?: (student: StudentRecord) => void;
  onExit: () => void;
}

function quadDistance(a: CornerQuad, b: CornerQuad): number {
  return Math.max(
    Math.hypot(a.tl.x - b.tl.x, a.tl.y - b.tl.y),
    Math.hypot(a.tr.x - b.tr.x, a.tr.y - b.tr.y),
    Math.hypot(a.bl.x - b.bl.x, a.bl.y - b.bl.y),
    Math.hypot(a.br.x - b.br.x, a.br.y - b.br.y),
  );
}

function smoothQuad(prev: CornerQuad, next: CornerQuad, alpha = 0.55): CornerQuad {
  const lerp = (p: number, n: number) => p + (n - p) * alpha;
  return {
    tl: { x: lerp(prev.tl.x, next.tl.x), y: lerp(prev.tl.y, next.tl.y) },
    tr: { x: lerp(prev.tr.x, next.tr.x), y: lerp(prev.tr.y, next.tr.y) },
    bl: { x: lerp(prev.bl.x, next.bl.x), y: lerp(prev.bl.y, next.bl.y) },
    br: { x: lerp(prev.br.x, next.br.x), y: lerp(prev.br.y, next.br.y) },
  };
}

export function FullScreenScanner({
  questionCount,
  includeOptionE = false,
  sections,
  answerKey,
  testTitle,
  students,
  existingResults = [],
  isOnline = true,
  pendingCount = 0,
  syncTotal = 0,
  isSyncing = false,
  onSaveResult,
  onReplaceResult,
  onUpsertStudent,
  onExit,
}: FullScreenScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const missCountRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lockState, setLockState] = useState<'searching' | 'locking' | 'locked'>('searching');
  const cameraSessionRef = useRef(0);

  // Instant graded result state
  const [activeResult, setActiveResult] = useState<{
    analysis: ScanAnalysis;
    scanTimeMs: number;
    matchedStudent: StudentRecord | null;
    autoRecorded: boolean;
    scanmoId: string;
    lrn: string;
    firstName: string;
    lastName: string;
    fullName: string;
    gradeLevel: string;
    section: string;
    quizClass: string;
  } | null>(null);
  const [showAnnotatedPaper, setShowAnnotatedPaper] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    oldResult: SavedScanResult;
    newResult: SavedScanResult;
    newStudent?: StudentRecord;
  } | null>(null);

  const lastQuadRef = useRef<CornerQuad | null>(null);
  const stableHitsRef = useRef(0);
  const consensusBufferRef = useRef<FrameMeasurementSample[]>([]);
  const scanCounterRef = useRef(1);

  const findStudent = useCallback(
    (id: string | null): StudentRecord | null => {
      if (!id) return null;
      const norm = id.trim().toUpperCase();
      if (!norm) return null;
      const stripZeros = norm.replace(/^0+/, '') || '0';
      return (
        students.find((s) => s.scanmoId.trim().toUpperCase() === norm) ??
        students.find((s) => (s.scanmoId.trim().toUpperCase().replace(/^0+/, '') || '0') === stripZeros) ??
        students.find((s) => (s.lrn || '').trim().toUpperCase() === norm) ??
        null
      );
    },
    [students],
  );

  const stopStream = useCallback(() => {
    cameraSessionRef.current += 1;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopStream();
      const sessionId = ++cameraSessionRef.current;
      setCameraError(null);
      setLockState('searching');
      lastQuadRef.current = null;
      stableHitsRef.current = 0;
      consensusBufferRef.current = [];

      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        const httpsUrl =
          window.location.protocol === 'http:' && window.location.hostname !== 'localhost'
            ? ` Open ${window.location.href.replace(/^http:/, 'https:')} instead.`
            : '';
        setCameraError(
          `Camera access requires a secure HTTPS or localhost connection.${httpsUrl}`,
        );
        return;
      }

      try {
        const primaryConstraints: MediaTrackConstraints = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 1920 } }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 1920 },
            };

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: primaryConstraints,
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices
            .getUserMedia({
              video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' },
              audio: false,
            })
            .catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false }));
        }

        // If unmounted or restarted while awaiting getUserMedia, discard this stream cleanly
        if (sessionId !== cameraSessionRef.current) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack?.applyConstraints) {
          try {
            await videoTrack.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          } catch {
            // Ignore on unsupported devices
          }
        }

        const caps = videoTrack?.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorchSupported(Boolean(caps?.torch));
        setTorchOn(false);

        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          try {
            await videoEl.play();
          } catch (playErr) {
            // Ignore AbortError from rapid reload/mount on mobile browsers and retry once if still active
            if (sessionId !== cameraSessionRef.current) return;
            const isAbort =
              playErr instanceof DOMException && playErr.name === 'AbortError';
            if (isAbort) {
              await new Promise((r) => window.setTimeout(r, 120));
              if (sessionId !== cameraSessionRef.current) return;
              await videoEl.play().catch(() => undefined);
            } else {
              throw playErr;
            }
          }
          if (sessionId !== cameraSessionRef.current) return;
          setCameraReady(true);
        }

        const allDevices = await navigator.mediaDevices.enumerateDevices();
        if (sessionId !== cameraSessionRef.current) return;
        const cams = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        if (!deviceId && cams.length > 0) {
          const activeId = videoTrack?.getSettings()?.deviceId;
          if (activeId) setSelectedDeviceId(activeId);
        }
      } catch (err) {
        if (sessionId !== cameraSessionRef.current) return;
        const msg = err instanceof Error ? err.message : 'Camera permission denied.';
        setCameraError(`Could not open camera (${msg}).`);
      }
    },
    [stopStream],
  );

  useEffect(() => {
    void startCamera();
    return () => {
      stopStream();
    };
  }, [startCamera, stopStream]);

  const buildSavedResult = useCallback(
    (
      analysis: ScanAnalysis,
      fields: {
        scanmoId: string;
        lrn: string;
        firstName: string;
        lastName: string;
        fullName: string;
        gradeLevel: string;
        section: string;
        quizClass: string;
        capturedImageUrl?: string;
      },
    ): SavedScanResult => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scanmoId: fields.scanmoId.trim() || '—',
      lrn: fields.lrn.trim() || '—',
      firstName: fields.firstName.trim() || fields.fullName.trim(),
      lastName: fields.lastName.trim(),
      fullName: fields.fullName.trim() || `Scanned Sheet #${scanCounterRef.current}`,
      gradeLevel: fields.gradeLevel.trim() || 'Unassigned',
      section: fields.section.trim() || 'Unassigned',
      quizClass: fields.quizClass.trim() || fields.section.trim() || 'Unassigned',
      testTitle: testTitle.trim() || `${analysis.questionCount}-Item Quiz`,
      questionCount: analysis.questionCount,
      score: analysis.score,
      total: analysis.total,
      percentage: analysis.percentage,
      timestamp: new Date().toISOString(),
      status: analysis.status,
      capturedImageUrl: fields.capturedImageUrl,
      readouts: analysis.readouts.map((r) => ({
        question: r.question,
        selected: r.detected,
        correct: r.correctOption,
        status: r.status,
      })),
    }),
    [testTitle],
  );

  const applyAnalysisResult = useCallback(
    (analysis: ScanAnalysis, scanTimeMs: number) => {
      const matched = findStudent(analysis.detectedScanmoId);
      const fields = {
        scanmoId: matched?.scanmoId ?? analysis.detectedScanmoId ?? '',
        lrn: matched?.lrn ?? '',
        firstName: matched?.firstName ?? '',
        lastName: matched?.lastName ?? '',
        fullName: matched?.fullName ?? '',
        gradeLevel: matched?.gradeLevel ?? '',
        section: matched?.section ?? '',
        quizClass: matched?.quizClass ?? '',
      };

      // Do NOT auto-save when scanning; let the user review or rescan freely without creating duplicates.
      triggerScanFeedback();
      setActiveResult({
        analysis,
        scanTimeMs,
        matchedStudent: matched,
        autoRecorded: false,
        ...fields,
      });
      setShowAnnotatedPaper(false);
    },
    [findStudent],
  );

  useEffect(() => {
    warmUpScannerAudio();
  }, []);

  const gradeFrame = useCallback(
    (frameData: ImageData, corners: CornerQuad, isManualSnap = false) => {
      const t0 = performance.now();
      const analysis = scanImageDataFast(
        frameData,
        questionCount,
        answerKey,
        corners,
        includeOptionE,
        sections,
      );
      if (!analysis) {
        if (isManualSnap) {
          setSavedToast('Sheet not clear — align all 4 corner squares');
          window.setTimeout(() => setSavedToast(null), 2200);
        }
        return;
      }
      applyAnalysisResult(analysis, Math.round(performance.now() - t0));
    },
    [answerKey, applyAnalysisResult, includeOptionE, questionCount, sections],
  );

  const handleManualSnap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const maxDim = 1000;
    const scale = Math.max(vw, vh) > maxDim ? maxDim / Math.max(vw, vh) : 1;
    const sw = Math.round(vw * scale);
    const sh = Math.round(vh * scale);

    const canvas = workCanvasRef.current ?? document.createElement('canvas');
    workCanvasRef.current = canvas;
    if (canvas.width !== sw || canvas.height !== sh) {
      canvas.width = sw;
      canvas.height = sh;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, sw, sh);
    const frameData = ctx.getImageData(0, 0, sw, sh);
    const detection = detectFiducialCorners(frameData);
    if (!detection.autoDetected || detection.confidence < 0.7) {
      setSavedToast('Could not find all 4 corner squares — hold steady in good light');
      window.setTimeout(() => setSavedToast(null), 2400);
      return;
    }
    gradeFrame(frameData, detection.corners, true);
  };

  // High-speed continuous detection loop (paused while viewing a captured result)
  useEffect(() => {
    if (!cameraReady || activeResult !== null) return;

    let rafId = 0;
    let lastTick = 0;

    const loop = (now: number) => {
      rafId = window.requestAnimationFrame(loop);
      if (now - lastTick < 50) return;
      lastTick = now;

      const video = videoRef.current;
      const overlay = overlayCanvasRef.current;
      if (!video || !overlay || video.videoWidth === 0 || video.videoHeight === 0) return;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (overlay.width !== vw || overlay.height !== vh) {
        overlay.width = vw;
        overlay.height = vh;
      }

      const oCtx = overlay.getContext('2d');
      if (!oCtx) return;
      oCtx.clearRect(0, 0, vw, vh);

      // 1. Freeze ONE crisp 1150px frame first so detection & grading use the 100% IDENTICAL frame!
      const gradeMaxDim = 1150;
      const gradeScale = Math.max(vw, vh) > gradeMaxDim ? gradeMaxDim / Math.max(vw, vh) : 1;
      const gw = Math.max(100, Math.round(vw * gradeScale));
      const gh = Math.max(100, Math.round(vh * gradeScale));

      const gradeCanvas = gradeCanvasRef.current ?? document.createElement('canvas');
      gradeCanvasRef.current = gradeCanvas;
      if (gradeCanvas.width !== gw || gradeCanvas.height !== gh) {
        gradeCanvas.width = gw;
        gradeCanvas.height = gh;
      }
      const gCtx = gradeCanvas.getContext('2d', { willReadFrequently: true });
      if (!gCtx) return;
      gCtx.drawImage(video, 0, 0, gw, gh);

      // 2. Downscale from the SAME frozen gradeCanvas to 720px for fast fiducial detection
      const detectMaxDim = 720;
      const detectScale = Math.max(vw, vh) > detectMaxDim ? detectMaxDim / Math.max(vw, vh) : 1;
      const dw = Math.max(100, Math.round(vw * detectScale));
      const dh = Math.max(100, Math.round(vh * detectScale));

      const workCanvas = workCanvasRef.current ?? document.createElement('canvas');
      workCanvasRef.current = workCanvas;
      if (workCanvas.width !== dw || workCanvas.height !== dh) {
        workCanvas.width = dw;
        workCanvas.height = dh;
      }
      const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!wCtx) return;

      wCtx.drawImage(gradeCanvas, 0, 0, dw, dh);
      const detectData = wCtx.getImageData(0, 0, dw, dh);

      // Compute the visible portion of the camera feed inside object-fit: cover
      // so the 4 green corner boxes are NEVER clipped/split on tall portrait phones!
      const cw = overlay.clientWidth || vw;
      const ch = overlay.clientHeight || vh;
      const viewAspect = cw / Math.max(1, ch);
      const vidAspect = dw / Math.max(1, dh);
      const visW = vidAspect > viewAspect ? dh * viewAspect : dw;
      const visH = vidAspect > viewAspect ? dh : dw / viewAspect;

      // Build 4 flexible green corner target boxes matching the active sheet aspect ratio
      const canonical = getCanonicalFiducials(questionCount);
      const fidW = canonical.tr.x - canonical.tl.x;
      const fidH = canonical.bl.y - canonical.tl.y;
      const fidAspect = fidH / Math.max(1, fidW);

      const maxGuideW = visW * 0.78;
      const maxGuideH = visH * 0.64;
      let guideW = maxGuideW;
      let guideH = guideW * fidAspect;
      if (guideH > maxGuideH) {
        guideH = maxGuideH;
        guideW = guideH / fidAspect;
      }
      const guideLeft = (dw - guideW) / 2;
      const guideTop = (dh - guideH) / 2;
      const boxHalfD = Math.min(guideW, guideH) * 0.125;
      const guideBox = {
        tl: { x: guideLeft, y: guideTop },
        tr: { x: guideLeft + guideW, y: guideTop },
        bl: { x: guideLeft, y: guideTop + guideH },
        br: { x: guideLeft + guideW, y: guideTop + guideH },
        toleranceRadius: boxHalfD * 1.55,
      };

      const detection = detectFiducialCornersGuided(detectData, guideBox);

      // Draw the 4 calm, flexible green corner target boxes (TL, TR, BL, BR)
      const inv = 1 / detectScale;
      const boxHalfV = Math.round(boxHalfD * inv);
      const drawGreenBox = (cx: number, cy: number, matched: boolean) => {
        const vx = Math.round(cx * inv);
        const vy = Math.round(cy * inv);
        oCtx.save();
        oCtx.strokeStyle = matched ? '#16a34a' : '#4ade80';
        oCtx.fillStyle = matched ? 'rgba(22, 163, 74, 0.25)' : 'rgba(74, 222, 128, 0.08)';
        oCtx.lineWidth = matched ? 5 : 3.5;
        oCtx.fillRect(vx - boxHalfV, vy - boxHalfV, boxHalfV * 2, boxHalfV * 2);
        oCtx.strokeRect(vx - boxHalfV, vy - boxHalfV, boxHalfV * 2, boxHalfV * 2);
        oCtx.restore();
      };

      drawGreenBox(guideBox.tl.x, guideBox.tl.y, detection.cornerMatched.tl);
      drawGreenBox(guideBox.tr.x, guideBox.tr.y, detection.cornerMatched.tr);
      drawGreenBox(guideBox.bl.x, guideBox.bl.y, detection.cornerMatched.bl);
      drawGreenBox(guideBox.br.x, guideBox.br.y, detection.cornerMatched.br);

      // Accept 4-corner (0.96-0.98) OR 3-corner verified fallback (0.72); verifyRectifiedSheet validates all 4 corners!
      if (!detection.autoDetected || detection.confidence < 0.70) {
        missCountRef.current += 1;
        if (missCountRef.current >= 5) {
          lastQuadRef.current = null;
          stableHitsRef.current = 0;
          consensusBufferRef.current = [];
          setLockState('searching');
        }
        return;
      }
      missCountRef.current = 0;

      const prev = lastQuadRef.current;
      const shift = prev ? quadDistance(prev, detection.corners) : Infinity;
      const maxAllowedShift = Math.max(dw, dh) * 0.038;

      const visualCorners =
        prev && shift <= maxAllowedShift * 1.8
          ? smoothQuad(prev, detection.corners, 0.38)
          : detection.corners;

      if (prev && shift <= maxAllowedShift) {
        stableHitsRef.current += 1;
      } else {
        stableHitsRef.current = 1;
        consensusBufferRef.current = [];
      }
      lastQuadRef.current = visualCorners;

      // Require 2 consecutive steady frames (~100ms) for 4-corner consensus, or 3 frames for 3-corner fallback
      const requiredFrames = detection.confidence >= 0.85 ? 2 : 3;
      const readyToGrade = stableHitsRef.current >= requiredFrames;
      setLockState(readyToGrade ? 'locked' : 'locking');

      // Collect multi-frame consensus samples across steady frames to eliminate motion blur & glare
      const t0 = performance.now();
      const cornerScale = gradeScale / detectScale;
      const exactCorners = {
        tl: { x: detection.corners.tl.x * cornerScale, y: detection.corners.tl.y * cornerScale },
        tr: { x: detection.corners.tr.x * cornerScale, y: detection.corners.tr.y * cornerScale },
        bl: { x: detection.corners.bl.x * cornerScale, y: detection.corners.bl.y * cornerScale },
        br: { x: detection.corners.br.x * cornerScale, y: detection.corners.br.y * cornerScale },
      };

      const hiResData = gCtx.getImageData(0, 0, gw, gh);
      const sample = extractFrameSample(
        hiResData,
        questionCount,
        exactCorners,
        includeOptionE,
        sections,
      );
      if (sample) {
        consensusBufferRef.current.push(sample);
        if (consensusBufferRef.current.length > 4) {
          consensusBufferRef.current.shift();
        }
        if (readyToGrade && consensusBufferRef.current.length >= 2) {
          const analysis = gradeFromConsensusSamples(
            consensusBufferRef.current,
            questionCount,
            answerKey,
            sections,
          );
          consensusBufferRef.current = [];
          if (analysis) {
            applyAnalysisResult(analysis, Math.round(performance.now() - t0));
          }
        }
      }
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeResult, answerKey, applyAnalysisResult, cameraReady, includeOptionE, questionCount, sections]);

  const resetToScanLoop = () => {
    lastQuadRef.current = null;
    stableHitsRef.current = 0;
    consensusBufferRef.current = [];
    setLockState('searching');
    setActiveResult(null);
    setDuplicatePrompt(null);
  };

  const commitNewResult = (newResult: SavedScanResult, newStudent?: StudentRecord) => {
    onSaveResult(newResult);
    if (newStudent && onUpsertStudent) {
      onUpsertStudent(newStudent);
    }
    scanCounterRef.current += 1;
    setSavedToast(`✓ Saved! ${newResult.fullName} (${newResult.score}/${newResult.total})`);
    window.setTimeout(() => setSavedToast(null), 3000);
    resetToScanLoop();
  };

  const handleSaveAndNext = async () => {
    if (!activeResult || isSaving) return;
    setIsSaving(true);
    try {

    const {
      analysis,
      matchedStudent,
      scanmoId,
      lrn,
      firstName,
      lastName,
      fullName,
      gradeLevel,
      section,
      quizClass,
    } = activeResult;

    const resolvedMatched = matchedStudent ?? findStudent(scanmoId);
    const resolvedFullName = (fullName.trim() || resolvedMatched?.fullName || '').trim();
    const resolvedFirst = (firstName.trim() || resolvedMatched?.firstName || '').trim();
    const resolvedLast = (lastName.trim() || resolvedMatched?.lastName || '').trim();
    const resolvedGrade = (gradeLevel.trim() || resolvedMatched?.gradeLevel || '').trim();
    const resolvedSection = (section.trim() || resolvedMatched?.section || '').trim();
    const resolvedQuizClass = (quizClass.trim() || resolvedMatched?.quizClass || resolvedSection).trim();

    const cleanName = resolvedFullName || `Scanned Sheet #${scanCounterRef.current}`;
    const cleanId =
      (scanmoId.trim() || resolvedMatched?.scanmoId || '') ||
      String(Math.floor(10000 + Math.random() * 89999));
    const cleanGrade = resolvedGrade || 'Unassigned';
    const cleanSection = resolvedSection || 'Unassigned';
    const capturedImageUrl = await compressCapturedSheetUrl(analysis.annotatedRectifiedUrl);

    const newResult = buildSavedResult(analysis, {
      scanmoId: cleanId,
      lrn: lrn.trim() || resolvedMatched?.lrn || '—',
      firstName: resolvedFirst || cleanName.split(' ')[0] || cleanName,
      lastName: resolvedLast || cleanName.split(' ').slice(1).join(' '),
      fullName: cleanName,
      gradeLevel: cleanGrade,
      section: cleanSection,
      quizClass: resolvedQuizClass || cleanSection,
      capturedImageUrl,
    });

    const newStudent: StudentRecord | undefined =
      !resolvedMatched && onUpsertStudent && resolvedFullName
        ? {
            id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            scanmoId: cleanId,
            lrn: lrn.trim() || '—',
            firstName: resolvedFirst || cleanName.split(' ')[0] || cleanName,
            lastName: resolvedLast || cleanName.split(' ').slice(1).join(' '),
            fullName: cleanName,
            gradeLevel: cleanGrade,
            section: cleanSection,
            quizClass: cleanSection,
          }
        : undefined;

    // Check if this same student's answer sheet was already saved for this quiz
    const normTitle = newResult.testTitle.trim().toLowerCase();
    const normId = cleanId.trim().toUpperCase();
    const normIdNoZero = normId.replace(/^0+/, '') || '0';
    const normName = cleanName.trim().toLowerCase();
    const existingMatch = existingResults.find((r) => {
      if (r.testTitle.trim().toLowerCase() !== normTitle) return false;
      const rId = (r.scanmoId || '').trim().toUpperCase();
      const rIdNoZero = rId.replace(/^0+/, '') || '0';
      if (normId && normId !== '—' && (rId === normId || (rId && rIdNoZero === normIdNoZero))) {
        return true;
      }
      if (resolvedFullName && (r.fullName || '').trim().toLowerCase() === normName) return true;
      return false;
    });

    if (existingMatch) {
      setDuplicatePrompt({ oldResult: existingMatch, newResult, newStudent });
      return;
    }

      commitNewResult(newResult, newStudent);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRescan = () => {
    resetToScanLoop();
  };

  const handleSwitchCamera = () => {
    if (devices.length < 2) return;
    const idx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const next = devices[(idx + 1) % devices.length];
    if (next) {
      setSelectedDeviceId(next.deviceId);
      void startCamera(next.deviceId);
    }
  };

  const handleToggleTorch = async () => {
    const videoTrack = streamRef.current?.getVideoTracks()[0];
    if (!videoTrack?.applyConstraints) {
      setSavedToast('Flashlight not supported on this camera');
      window.setTimeout(() => setSavedToast(null), 2000);
      return;
    }
    const nextState = !torchOn;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: nextState } as MediaTrackConstraintSet],
      });
      setTorchOn(nextState);
    } catch {
      setSavedToast('Flashlight unavailable on this device/browser');
      window.setTimeout(() => setSavedToast(null), 2200);
    }
  };

  return (
    <div className="fs-scanner-shell" role="dialog" aria-label="Full-Screen Camera Scanner">
      {/* Top Floating HUD */}
      <div className="fs-top-bar">
        <button
          type="button"
          className="fs-icon-btn"
          onClick={() => {
            stopStream();
            onExit();
          }}
          aria-label="Exit Camera Scanner"
        >
          <X size={18} />
          <span className="fs-btn-label">Exit</span>
        </button>

        <div className="fs-status-center">
          <span className="fs-pill-dark">
            <ScanLine size={14} />
            <span>
              {activeResult
                ? `Graded (${activeResult.scanTimeMs}ms)`
                : `SCANNING • ${questionCount}Q`}
            </span>
          </span>
        </div>

        <div className="fs-top-actions">
          {!activeResult && cameraReady && (torchSupported || devices.length > 0) && (
            <button
              type="button"
              className="fs-icon-btn"
              onClick={() => void handleToggleTorch()}
              aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
              aria-pressed={torchOn}
              style={
                torchOn
                  ? { background: '#f59e0b', color: '#0f172a', borderColor: '#fbbf24' }
                  : undefined
              }
            >
              <Flashlight size={17} />
              <span className="fs-btn-label">{torchOn ? 'On' : 'Flash'}</span>
            </button>
          )}
          {devices.length > 1 && (
            <button
              type="button"
              className="fs-icon-btn"
              onClick={handleSwitchCamera}
              aria-label="Switch Camera"
            >
              <SwitchCamera size={17} />
            </button>
          )}
          {!activeResult && cameraReady && (
            <button type="button" className="fs-snap-btn" onClick={handleManualSnap}>
              <Camera size={16} />
              <span>Snap</span>
            </button>
          )}
        </div>
      </div>

      {savedToast && (
        <div className="fs-saved-toast">
          <CheckCircle2 size={16} />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Full-Screen Live Camera Viewport */}
      {cameraError ? (
        <div className="fs-error-screen">
          <AlertTriangle size={36} style={{ color: '#fbbf24', marginBottom: 10 }} />
          <p style={{ maxWidth: 380, margin: '0 0 1rem' }}>{cameraError}</p>
          <div style={{ display: 'flex', gap: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void startCamera(selectedDeviceId || undefined)}
            >
              <RefreshCw size={15} />
              <span>Retry Camera</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={onExit}>
              Back to App
            </button>
          </div>
        </div>
      ) : (
        <div className="fs-viewport">
          <video ref={videoRef} playsInline muted className="fs-video" />
          <canvas ref={overlayCanvasRef} className="fs-overlay" />

          {(!isOnline || pendingCount > 0 || isSyncing) && (
            <div
              style={{
                position: 'absolute',
                top: '4.1rem',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 12,
                padding: '0.32rem 0.8rem',
                borderRadius: 999,
                background: isOnline ? 'rgba(21, 128, 61, 0.92)' : 'rgba(180, 83, 9, 0.92)',
                color: '#ffffff',
                fontSize: '0.76rem',
                fontWeight: 700,
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
              }}
            >
              {isSyncing && syncTotal > 0
                ? `Uploading ${Math.max(0, syncTotal - pendingCount)}/${syncTotal} (${pendingCount} left)`
                : !isOnline
                  ? `Offline • Saved locally: ${pendingCount}`
                  : `Pending Sync: ${pendingCount}`}
            </div>
          )}

          {/* Clean bottom alignment guide (no bulky boxes blocking the sheet) */}
          {!activeResult && (
            <div className="fs-bottom-guide">
              <div className="fs-bottom-guide-title">
                {lockState === 'locked'
                  ? 'Locked — Grading…'
                  : lockState === 'locking'
                    ? 'Hold steady…'
                    : 'Point camera at all 4 corner squares'}
              </div>
              <div className="fs-bottom-guide-sub">{testTitle}</div>
            </div>
          )}
        </div>
      )}

      {/* ZipGrade-Style Instant Result Sheet Overlay */}
      {activeResult && (
        <div className="fs-result-sheet">
          <div className="fs-result-header">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="fs-student-name">
                {activeResult.fullName.trim() ||
                  (activeResult.scanmoId
                    ? `Unrecognized ID: ${activeResult.scanmoId}`
                    : `Unrecognized Student`)}
              </div>
              <div className="fs-student-meta">
                {activeResult.autoRecorded && (
                  <span className="badge badge-green">Auto-Recorded</span>
                )}
                {activeResult.scanmoId && (
                  <span className="badge badge-blue mono-num">ID: {activeResult.scanmoId}</span>
                )}
                {activeResult.gradeLevel && (
                  <span className="badge badge-neutral">{activeResult.gradeLevel}</span>
                )}
                {activeResult.section && (
                  <span className="badge badge-neutral">{activeResult.section}</span>
                )}
                {activeResult.lrn && (
                  <span className="badge badge-neutral mono-num">LRN: {activeResult.lrn}</span>
                )}
              </div>
            </div>

            <div className="fs-score-box">
              <div className="fs-score-num">
                {activeResult.analysis.score}/{activeResult.analysis.total}
              </div>
              <div className="fs-score-pct">{activeResult.analysis.percentage}%</div>
            </div>
          </div>

          <div className="fs-result-stats">
            <span className="badge badge-green">
              {activeResult.analysis.correctCount} Correct
            </span>
            <span className="badge badge-red">
              {activeResult.analysis.incorrectCount} Wrong
            </span>
            {activeResult.analysis.blankCount > 0 && (
              <span className="badge badge-amber">
                {activeResult.analysis.blankCount} Blank
              </span>
            )}
            {activeResult.analysis.ambiguousCount > 0 && (
              <span className="badge badge-amber">
                {activeResult.analysis.ambiguousCount} Multi
              </span>
            )}
            <span
              className={`badge ${
                activeResult.analysis.status === 'Scanned' ? 'badge-green' : 'badge-amber'
              }`}
            >
              {activeResult.analysis.status}
            </span>
          </div>

          {/* Unrecognized Student: enter Name + assign Grade Level & Section (or pick from roster) */}
          {!activeResult.matchedStudent && (
            <div style={{ display: 'grid', gap: '0.45rem', marginBottom: '0.65rem' }}>
              <input
                type="text"
                className="input"
                placeholder="Enter student full name (e.g. DELA CRUZ, JUAN)…"
                aria-label="Student full name"
                value={activeResult.fullName}
                onChange={(e) =>
                  setActiveResult((prev) => (prev ? { ...prev, fullName: e.target.value } : null))
                }
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                <input
                  type="text"
                  className="input"
                  list="fs-grade-options"
                  placeholder="Grade Level (e.g. Grade 9)"
                  aria-label="Grade level"
                  value={activeResult.gradeLevel}
                  onChange={(e) =>
                    setActiveResult((prev) => (prev ? { ...prev, gradeLevel: e.target.value } : null))
                  }
                />
                <input
                  type="text"
                  className="input"
                  list="fs-section-options"
                  placeholder="Section (e.g. 9-Diplomacy)"
                  aria-label="Section"
                  value={activeResult.section}
                  onChange={(e) =>
                    setActiveResult((prev) =>
                      prev ? { ...prev, section: e.target.value, quizClass: e.target.value } : null,
                    )
                  }
                />
              </div>
              <datalist id="fs-grade-options">
                {Array.from(new Set(students.map((s) => s.gradeLevel).filter(Boolean))).map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <datalist id="fs-section-options">
                {Array.from(new Set(students.map((s) => s.section).filter(Boolean))).map((sec) => (
                  <option key={sec} value={sec} />
                ))}
              </datalist>
              {students.length > 0 && (
                <select
                  className="input"
                  aria-label="Or assign student from roster"
                  value=""
                  onChange={(e) => {
                    const found = students.find((s) => s.id === e.target.value);
                    if (!found) return;
                    setActiveResult((prev) =>
                      prev
                        ? {
                            ...prev,
                            matchedStudent: found,
                            scanmoId: found.scanmoId,
                            lrn: found.lrn,
                            firstName: found.firstName,
                            lastName: found.lastName,
                            fullName: found.fullName,
                            gradeLevel: found.gradeLevel,
                            section: found.section,
                            quizClass: found.quizClass,
                          }
                        : null,
                    );
                  }}
                >
                  <option value="">Or pick existing student from roster…</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.scanmoId} · {s.fullName} ({s.gradeLevel} - {s.section})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {showAnnotatedPaper && (
            <div className="fs-paper-preview">
              <img
                src={activeResult.analysis.annotatedRectifiedUrl}
                alt="Graded answer sheet overlay"
              />
            </div>
          )}

          <div className="fs-result-actions">
            <button type="button" className="btn btn-secondary" onClick={handleRescan}>
              <RotateCcw size={15} />
              <span>Rescan</span>
            </button>

            <button
              type="button"
              className="btn btn-soft"
              onClick={() => setShowAnnotatedPaper((v) => !v)}
            >
              <Eye size={15} />
              <span>{showAnnotatedPaper ? 'Hide Paper' : 'View Paper'}</span>
            </button>

            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={isSaving}
              onClick={handleSaveAndNext}
            >
              <Save size={15} />
              <span>{isSaving ? 'Saving…' : 'Save & Scan Next'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Duplicate Scan Confirmation Popup */}
      {duplicatePrompt && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 250 }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dup-scan-title"
        >
          <div className="modal-card" style={{ maxWidth: 440 }}>
            <h2 id="dup-scan-title" style={{ margin: '0 0 0.45rem', fontSize: '1.18rem', fontWeight: 800 }}>
              Duplicate Answer Sheet Detected
            </h2>
            <p style={{ margin: '0 0 0.9rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
              <strong>{duplicatePrompt.newResult.fullName}</strong> (ID:{' '}
              <strong>{duplicatePrompt.newResult.scanmoId}</strong>) already has a saved score for{' '}
              <strong>{duplicatePrompt.newResult.testTitle}</strong>. Which one would you like to keep?
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.65rem',
                marginBottom: '1.1rem',
              }}
            >
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  padding: '0.7rem',
                  background: 'var(--bg-subtle)',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  PREVIOUS SAVED
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {duplicatePrompt.oldResult.score}/{duplicatePrompt.oldResult.total}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {duplicatePrompt.oldResult.percentage}%
                </div>
              </div>

              <div
                style={{
                  border: '1px solid var(--accent-border)',
                  borderRadius: 10,
                  padding: '0.7rem',
                  background: 'var(--accent-soft)',
                }}
              >
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent)' }}>
                  NEW SCAN
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent)' }}>
                  {duplicatePrompt.newResult.score}/{duplicatePrompt.newResult.total}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--accent)' }}>
                  {duplicatePrompt.newResult.percentage}%
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const { oldResult, newResult, newStudent } = duplicatePrompt;
                  if (onReplaceResult) {
                    onReplaceResult(oldResult.id, newResult);
                  } else {
                    onSaveResult(newResult);
                  }
                  if (newStudent && onUpsertStudent) {
                    onUpsertStudent(newStudent);
                  }
                  setSavedToast(`Kept New: ${newResult.fullName} (${newResult.score}/${newResult.total})`);
                  window.setTimeout(() => setSavedToast(null), 2400);
                  resetToScanLoop();
                }}
              >
                Keep New (Replace Old)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSavedToast(
                    `Kept Old: ${duplicatePrompt.oldResult.fullName} (${duplicatePrompt.oldResult.score}/${duplicatePrompt.oldResult.total})`,
                  );
                  window.setTimeout(() => setSavedToast(null), 2400);
                  resetToScanLoop();
                }}
              >
                Keep Old (Discard New)
              </button>
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={() => setDuplicatePrompt(null)}
              >
                Cancel &amp; Review
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
