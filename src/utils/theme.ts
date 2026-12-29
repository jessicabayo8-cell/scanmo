export type AppThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'keypop.themeMode';
const EVENT_NAME = 'keypop:theme-changed';

export function getThemeMode(): AppThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark') return raw;
  } catch {
    // ignore
  }
  return 'dark';
}

export function applyThemeMode(mode: AppThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('kp-dark-mode', mode === 'dark');
  root.classList.toggle('kp-light-mode', mode === 'light');
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', mode === 'dark' ? '#000000' : '#ffffff');
  }
}

export function setThemeMode(mode: AppThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  applyThemeMode(mode);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<AppThemeMode>(EVENT_NAME, { detail: mode }));
  }
}

export function initThemeMode(): AppThemeMode {
  const mode = getThemeMode();
  applyThemeMode(mode);
  return mode;
}

export function onThemeModeChange(cb: (mode: AppThemeMode) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<AppThemeMode>;
    cb(custom.detail ?? getThemeMode());
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
