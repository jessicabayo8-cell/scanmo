import { Camera, CameraOff, RefreshCw, ScanLine, Zap } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { detectFiducialCorners } from '../omr/fiducialDetector';
import { CornerQuad } from '../types';

interface LiveCameraScannerProps {
  onCaptureFrame: (dataUrl: string) => void;
  onClose: () => void;
  isBusy: boolean;
}

function quadDistance(a: CornerQuad, b: CornerQuad): number {
  return Math.max(
    Math.hypot(a.tl.x - b.tl.x, a.tl.y - b.tl.y),
    Math.hypot(a.tr.x - b.tr.x, a.tr.y - b.tr.y),
    Math.hypot(a.bl.x - b.bl.x, a.bl.y - b.bl.y),
    Math.hypot(a.br.x - b.br.x, a.br.y - b.br.y),
  );
}

export function LiveCameraScanner({
  onCaptureFrame,
  onClose,
  isBusy,
}: LiveCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [autoCapture, setAutoCapture] = useState(true);
  const [lockState, setLockState] = useState<'searching' | 'locking' | 'locked'>('searching');

  const lastQuadRef = useRef<CornerQuad | null>(null);
  const stableHitsRef = useRef(0);
  const cooldownUntilRef = useRef(0);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopStream();
      setCameraError(null);
      setLockState('searching');
      lastQuadRef.current = null;
      stableHitsRef.current = 0;

      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        const httpsSuggestion =
          window.location.protocol === 'http:' && window.location.hostname !== 'localhost'
            ? ` Open ${window.location.href.replace(/^http:/, 'https:')} instead (HTTPS is required by mobile browsers for camera access).`
            : '';
        setCameraError(
          `Camera access is unavailable in this browser context.${httpsSuggestion}`,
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
          // Graceful fallback for devices that reject ideal resolution or exact device constraints
          stream = await navigator.mediaDevices.getUserMedia({
            video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' },
            audio: false,
          }).catch(() =>
            navigator.mediaDevices.getUserMedia({ video: true, audio: false }),
          );
        }

        // Request continuous autofocus on supported mobile rear cameras
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack?.applyConstraints) {
          try {
            await videoTrack.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          } catch {
            // Ignore if unsupported on this device
          }
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }

        // Refresh available camera list after permission is granted
        const allDevices = await navigator.mediaDevices.enumerateDevices();
        const cams = allDevices.filter((d) => d.kind === 'videoinput');
        setDevices(cams);
        if (!deviceId && cams.length > 0) {
          const activeTrack = stream.getVideoTracks()[0];
          const activeId = activeTrack?.getSettings()?.deviceId;
          if (activeId) setSelectedDeviceId(activeId);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera permission was denied or no camera device was found.';
        setCameraError(
          `Could not open camera (${msg}). Allow camera permission in your browser or upload a photo below.`,
        );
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

  const captureCurrentVideoFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    cooldownUntilRef.current = Date.now() + 1800;
    stableHitsRef.current = 0;
    onCaptureFrame(dataUrl);
  }, [onCaptureFrame]);

  // Continuous real-time fiducial detection loop
  useEffect(() => {
    if (!cameraReady) return;

    const timer = window.setInterval(() => {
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

      // Draw subtle viewfinder corner guides
      const guideMarginX = vw * 0.1;
      const guideMarginY = vh * 0.08;
      const bracketLen = Math.min(vw, vh) * 0.08;

      oCtx.save();
      oCtx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      oCtx.lineWidth = 3;
      const corners = [
        { x: guideMarginX, y: guideMarginY, dx: 1, dy: 1 },
        { x: vw - guideMarginX, y: guideMarginY, dx: -1, dy: 1 },
        { x: guideMarginX, y: vh - guideMarginY, dx: 1, dy: -1 },
        { x: vw - guideMarginX, y: vh - guideMarginY, dx: -1, dy: -1 },
      ];
      for (const c of corners) {
        oCtx.beginPath();
        oCtx.moveTo(c.x, c.y + c.dy * bracketLen);
        oCtx.lineTo(c.x, c.y);
        oCtx.lineTo(c.x + c.dx * bracketLen, c.y);
        oCtx.stroke();
      }
      oCtx.restore();

      if (isBusy || Date.now() < cooldownUntilRef.current) return;

      // Downscale frame for fast real-time corner tracking
      const maxDim = 640;
      const scale = Math.max(vw, vh) > maxDim ? maxDim / Math.max(vw, vh) : 1;
      const sw = Math.max(80, Math.round(vw * scale));
      const sh = Math.max(80, Math.round(vh * scale));

      let workCanvas = workCanvasRef.current;
      if (!workCanvas) {
        workCanvas = document.createElement('canvas');
        workCanvasRef.current = workCanvas;
      }
      workCanvas.width = sw;
      workCanvas.height = sh;
      const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
      if (!wCtx) return;

      wCtx.drawImage(video, 0, 0, sw, sh);
      const frameData = wCtx.getImageData(0, 0, sw, sh);
      const detection = detectFiducialCorners(frameData);

      if (!detection.autoDetected || detection.confidence < 0.85) {
        lastQuadRef.current = null;
        stableHitsRef.current = 0;
        setLockState('searching');
        return;
      }

      // Scale detected corners back to full video resolution
      const inv = 1 / scale;
      const fullQuad: CornerQuad = {
        tl: { x: detection.corners.tl.x * inv, y: detection.corners.tl.y * inv },
        tr: { x: detection.corners.tr.x * inv, y: detection.corners.tr.y * inv },
        bl: { x: detection.corners.bl.x * inv, y: detection.corners.bl.y * inv },
        br: { x: detection.corners.br.x * inv, y: detection.corners.br.y * inv },
      };

      const prev = lastQuadRef.current;
      const maxShift = prev ? quadDistance(prev, fullQuad) : Infinity;
      const shiftThreshold = Math.max(vw, vh) * 0.025;

      if (prev && maxShift <= shiftThreshold) {
        stableHitsRef.current += 1;
      } else {
        stableHitsRef.current = 1;
      }
      lastQuadRef.current = fullQuad;

      const isSteady = stableHitsRef.current >= 2;
      setLockState(isSteady ? 'locked' : 'locking');

      // Draw live AR green/cyan alignment box over the sheet
      oCtx.save();
      oCtx.strokeStyle = isSteady ? '#22c55e' : '#38bdf8';
      oCtx.fillStyle = isSteady ? 'rgba(34, 197, 94, 0.14)' : 'rgba(56, 189, 248, 0.12)';
      oCtx.lineWidth = 4;
      oCtx.beginPath();
      oCtx.moveTo(fullQuad.tl.x, fullQuad.tl.y);
      oCtx.lineTo(fullQuad.tr.x, fullQuad.tr.y);
      oCtx.lineTo(fullQuad.br.x, fullQuad.br.y);
      oCtx.lineTo(fullQuad.bl.x, fullQuad.bl.y);
      oCtx.closePath();
      oCtx.fill();
      oCtx.stroke();

      for (const pt of [fullQuad.tl, fullQuad.tr, fullQuad.br, fullQuad.bl]) {
        oCtx.fillStyle = isSteady ? '#16a34a' : '#0284c7';
        oCtx.beginPath();
        oCtx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
        oCtx.fill();
        oCtx.strokeStyle = '#ffffff';
        oCtx.lineWidth = 2.5;
        oCtx.stroke();
      }
      oCtx.restore();

      if (autoCapture && isSteady) {
        captureCurrentVideoFrame();
      }
    }, 240);

    return () => window.clearInterval(timer);
  }, [autoCapture, cameraReady, captureCurrentVideoFrame, isBusy]);

  return (
    <div className="camera-scanner-card">
      <div className="camera-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            className={`badge ${
              lockState === 'locked'
                ? 'badge-green'
                : lockState === 'locking'
                  ? 'badge-blue'
                  : 'badge-neutral'
            }`}
          >
            <ScanLine size={13} />
            {lockState === 'locked'
              ? '4 Corners Locked!'
              : lockState === 'locking'
                ? 'Hold Steady…'
                : 'Point Camera at 4 Corner Squares'}
          </span>

          <label className="auto-capture-toggle">
            <input
              type="checkbox"
              checked={autoCapture}
              onChange={(e) => setAutoCapture(e.target.checked)}
            />
            <Zap size={13} />
            <span>Auto-Grade on Lock</span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {devices.length > 1 && (
            <select
              className="input"
              aria-label="Select camera"
              value={selectedDeviceId}
              onChange={(e) => {
                setSelectedDeviceId(e.target.value);
                void startCamera(e.target.value);
              }}
              style={{ width: 'auto', padding: '0.3rem 0.5rem', fontSize: '0.78rem' }}
            >
              {devices.map((d, idx) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!cameraReady || isBusy}
            onClick={() => captureCurrentVideoFrame()}
          >
            <Camera size={14} />
            <span>Snap &amp; Grade</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              stopStream();
              onClose();
            }}
          >
            <CameraOff size={14} />
            <span>Close Camera</span>
          </button>
        </div>
      </div>

      {cameraError ? (
        <div className="camera-error-box">
          <p style={{ margin: '0 0 0.75rem' }}>{cameraError}</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void startCamera(selectedDeviceId || undefined)}
          >
            <RefreshCw size={14} />
            <span>Retry Camera</span>
          </button>
        </div>
      ) : (
        <div className="camera-viewport">
          <video ref={videoRef} playsInline muted className="camera-video" />
          <canvas ref={overlayCanvasRef} className="camera-overlay" />
        </div>
      )}
    </div>
  );
}
