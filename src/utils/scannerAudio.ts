export interface ScannerPrefs {
  shutterSound: boolean;
  vibrateOnScan: boolean;
  onePaperPerStudent: boolean;
  showCorrectedAnswers: boolean;
}

const PREFS_KEY = 'keypop_scanner_prefs_v1';

// Direct-stream Dropbox MP3 URL (?raw=1 serves raw audio bytes)
const SHUTTER_MP3_URL =
  'https://www.dropbox.com/scl/fi/c1fq5qlatdp9gakhjhros/kave_msri-camera-shutter-314056.mp3?rlkey=u4dm4v525ld9auna21oddldv7&st=e9ela6v3&raw=1';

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
    // Allow retry next warm-up if network was temporarily unavailable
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
 * Unlocks AudioContext on user gesture and pre-decodes the shutter MP3 into memory
 * so playShutterSound() fires with 0ms latency at the exact moment a sheet is read.
 */
export function warmUpScannerAudio(): void {
  attachUnlockListeners();
  getAudioContext();
  void preloadDecodedShutterBuffer();
}

/** Crisp 2-stage mechanical camera shutter click fallback (works 100% offline, 0ms latency) */
function playFallbackShutterClick(ctx: AudioContext): void {
  try {
    const now = ctx.currentTime;

    const triggerBurst = (offset: number, freq: number, gainPeak: number) => {
      const bufferSize = Math.floor(ctx.sampleRate * 0.032);
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.exp((-i / bufferSize) * 8.5);
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(freq, now + offset);
      filter.Q.setValueAtTime(1.4, now + offset);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(gainPeak, now + offset);
      noiseGain.gain.exponentialRampToValueAtTime(0.01, now + offset + 0.032);

      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now + offset);
    };

    // Classic 2-click mechanical shutter ("ka-chik")
    triggerBurst(0, 2600, 0.65);
    triggerBurst(0.042, 1900, 0.5);
  } catch {
    // ignore audio failures on restricted devices
  }
}

/**
 * Plays the shutter sound with 0ms latency right when the scanned sheet is read.
 */
export function playShutterSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const fire = () => {
      if (decodedShutterBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = decodedShutterBuffer;
        const gain = ctx.createGain();
        gain.gain.value = 1.0;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(0);
      } else {
        playFallbackShutterClick(ctx);
        void preloadDecodedShutterBuffer();
      }
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(fire).catch(() => fire());
    } else {
      fire();
    }
  } catch {
    // ignore
  }
}

/**
 * Plays a crisp, welcoming KeyPop startup chime on app launch.
 */
export function playStartupChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
    const fire = () => {
      const now = ctx.currentTime;
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.35);
      });
    };

    if (ctx.state === 'suspended') {
      ctx.resume().then(fire).catch(() => {});
    } else {
      fire();
    }
  } catch {
    // ignore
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
  if (
    prefs.vibrateOnScan &&
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  ) {
    try {
      navigator.vibrate(45);
    } catch {
      // ignore vibration errors
    }
  }
}
