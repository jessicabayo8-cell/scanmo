export interface ScannerPrefs {
  shutterSound: boolean;
  vibrateOnScan: boolean;
  onePaperPerStudent: boolean;
  showCorrectedAnswers: boolean;
}

const PREFS_KEY = 'keypop_scanner_prefs_v1';

const DEFAULT_PREFS: ScannerPrefs = {
  shutterSound: true,
  vibrateOnScan: true,
  onePaperPerStudent: false,
  showCorrectedAnswers: true,
};

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function getScannerPrefs(): ScannerPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function saveScannerPrefs(next: Partial<ScannerPrefs>): ScannerPrefs {
  const merged = { ...getScannerPrefs(), ...next };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
  return merged;
}

/**
 * Unlock/warm up AudioContext on a user gesture (e.g. tapping Scan)
 * so the shutter fires instantaneously with zero latency when a score appears.
 */
export function warmUpScannerAudio(): void {
  getAudioContext();
}

/**
 * Plays a crisp camera shutter click + subtle confirmation tone using Web Audio API.
 */
export function playShutterSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Short crisp mechanical shutter burst (filtered white noise)
    const bufferSize = Math.floor(ctx.sampleRate * 0.045);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.exp((-i / bufferSize) * 7.5);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.Q.setValueAtTime(1.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.45, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.045);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    // 2. Subtle positive confirmation chime right after the shutter click
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now + 0.025);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.09);

    oscGain.gain.setValueAtTime(0.001, now + 0.025);
    oscGain.gain.linearRampToValueAtTime(0.14, now + 0.035);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now + 0.025);
    osc.stop(now + 0.145);
  } catch {
    // ignore audio failures on restricted devices
  }
}

/**
 * Triggers shutter sound and/or vibration according to user settings
 * right when the scanned score appears.
 */
export function triggerScanFeedback(): void {
  const prefs = getScannerPrefs();
  if (prefs.shutterSound) {
    playShutterSound();
  }
  if (prefs.vibrateOnScan && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(45);
    } catch {
      // ignore vibration errors
    }
  }
}
