export interface ScannerPrefs {
  shutterSound: boolean;
  vibrateOnScan: boolean;
  onePaperPerStudent: boolean;
  showCorrectedAnswers: boolean;
}

const PREFS_KEY = 'keypop_scanner_prefs_v1';

// Direct-stream Dropbox MP3 URL (?raw=1 serves raw audio bytes instead of the HTML preview page)
const SHUTTER_MP3_URL =
  'https://www.dropbox.com/scl/fi/c1fq5qlatdp9gakhjhros/kave_msri-camera-shutter-314056.mp3?rlkey=u4dm4v525ld9auna21oddldv7&st=e9ela6v3&raw=1';

const DEFAULT_PREFS: ScannerPrefs = {
  shutterSound: true,
  vibrateOnScan: true,
  onePaperPerStudent: false,
  showCorrectedAnswers: true,
};

let sharedAudioCtx: AudioContext | null = null;
let preloadedShutterAudio: HTMLAudioElement | null = null;

function getShutterAudioElement(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!preloadedShutterAudio) {
    preloadedShutterAudio = new Audio(SHUTTER_MP3_URL);
    preloadedShutterAudio.preload = 'auto';
    preloadedShutterAudio.volume = 0.95;
  }
  return preloadedShutterAudio;
}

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
 * Preload the shutter MP3 & warm up AudioContext on scanner open / user gesture
 * so the shutter fires instantaneously at the exact moment a scanned score appears.
 */
export function warmUpScannerAudio(): void {
  getAudioContext();
  const audio = getShutterAudioElement();
  if (audio) {
    try {
      audio.load();
    } catch {
      // ignore preload errors
    }
  }
}

/** Fallback synthesized click if offline or MP3 playback is blocked */
function playFallbackShutterClick(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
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
  } catch {
    // ignore audio failures on restricted devices
  }
}

/**
 * Plays the custom camera shutter MP3 at the exact moment the scanned score appears.
 * Falls back to a crisp synthesized shutter click if offline.
 */
export function playShutterSound(): void {
  try {
    const audio = getShutterAudioElement();
    if (audio) {
      audio.currentTime = 0;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          playFallbackShutterClick();
        });
      }
      return;
    }
  } catch {
    // fall through to fallback
  }
  playFallbackShutterClick();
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
