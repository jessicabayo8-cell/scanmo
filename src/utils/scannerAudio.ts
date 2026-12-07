export interface ScannerPrefs {
  shutterSound: boolean;
  vibrateOnScan: boolean;
  onePaperPerStudent: boolean;
  showCorrectedAnswers: boolean;
}

const PREFS_KEY = 'keypop_scanner_prefs_v1';

// Exact Dropbox shutter MP3 URL (?raw=1 serves direct MP3 audio stream)
const SHUTTER_MP3_URL =
  'https://www.dropbox.com/scl/fi/c1fq5qlatdp9gakhjhros/kave_msri-camera-shutter-314056.mp3?rlkey=u4dm4v525ld9auna21oddldv7&st=0ds3avkj&raw=1';

const DEFAULT_PREFS: ScannerPrefs = {
  shutterSound: true,
  vibrateOnScan: true,
  onePaperPerStudent: false,
  showCorrectedAnswers: true,
};

let sharedAudioCtx: AudioContext | null = null;
let decodedShutterBuffer: AudioBuffer | null = null;
let bufferFetchStarted = false;
let gestureListenersAttached = false;
let preloadedHtmlAudio: HTMLAudioElement | null = null;

function getHtmlAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!preloadedHtmlAudio) {
    preloadedHtmlAudio = new Audio(SHUTTER_MP3_URL);
    preloadedHtmlAudio.preload = 'auto';
    preloadedHtmlAudio.volume = 1.0;
  }
  return preloadedHtmlAudio;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function attachUnlockListeners(): void {
  if (typeof window === 'undefined' || gestureListenersAttached) return;
  gestureListenersAttached = true;
  const unlock = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    getHtmlAudio();
    void preloadDecodedShutterBuffer();
  };
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('click', unlock, { passive: true });
}

async function preloadDecodedShutterBuffer(): Promise<void> {
  if (bufferFetchStarted || decodedShutterBuffer) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  bufferFetchStarted = true;
  try {
    const res = await fetch(SHUTTER_MP3_URL, { mode: 'cors' });
    if (!res.ok) return;
    const arr = await res.arrayBuffer();
    decodedShutterBuffer = await ctx.decodeAudioData(arr);
  } catch {
    bufferFetchStarted = false;
  }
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
 * Unlocks AudioContext on user gesture and preloads the exact Dropbox shutter MP3
 * into memory so playShutterSound() fires loudly with 0ms lag when a sheet is scanned.
 */
export function warmUpScannerAudio(): void {
  attachUnlockListeners();
  getAudioContext();
  const el = getHtmlAudio();
  if (el && el.readyState === 0) {
    try {
      el.load();
    } catch {
      // ignore
    }
  }
  void preloadDecodedShutterBuffer();
}

/**
 * Plays the exact Dropbox camera shutter MP3 loudly with zero lag
 * right when the scanned answer sheet is read.
 */
export function playShutterSound(): void {
  try {
    const ctx = getAudioContext();

    if (ctx && decodedShutterBuffer) {
      const fireBuffer = () => {
        if (!decodedShutterBuffer) return;
        const src = ctx.createBufferSource();
        src.buffer = decodedShutterBuffer;
        const gain = ctx.createGain();
        gain.gain.value = 1.65; // Loud & crisp on mobile speakers
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
      };

      if (ctx.state === 'suspended') {
        ctx.resume().then(fireBuffer).catch(() => fireBuffer());
      } else {
        fireBuffer();
      }
      return;
    }

    // Fallback to preloaded HTMLAudioElement playing the exact same Dropbox MP3
    const el = getHtmlAudio();
    if (el) {
      el.volume = 1.0;
      el.currentTime = 0;
      el.play().catch(() => {});
    }
    void preloadDecodedShutterBuffer();
  } catch {
    // ignore
  }
}

/**
 * Triggers haptic vibration on supported mobile devices (strong 120ms pulse).
 * Returns true if the browser supports navigator.vibrate, false otherwise.
 */
export function triggerVibrate(pattern: number | number[] = 120): boolean {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  ) {
    try {
      return navigator.vibrate(pattern);
    } catch {
      return false;
    }
  }
  return false;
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
  if (prefs.vibrateOnScan) {
    triggerVibrate([110, 40, 80]);
  }
}
