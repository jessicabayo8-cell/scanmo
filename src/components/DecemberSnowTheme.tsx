import { useEffect, useState } from 'react';

export type DecemberThemeMode = 'auto' | 'on' | 'off';

const STORAGE_KEY = 'keypop.decemberThemeMode';
const EVENT_NAME = 'keypop:december-theme-changed';

export function isDecemberMonth(): boolean {
  return new Date().getMonth() === 11;
}

export function getDecemberThemeMode(): DecemberThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'on' || raw === 'off' || raw === 'auto') return raw;
  } catch {
    // ignore
  }
  return 'auto';
}

export function setDecemberThemeMode(mode: DecemberThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<DecemberThemeMode>(EVENT_NAME, { detail: mode }));
  }
}

export function isDecemberThemeActive(mode: DecemberThemeMode): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isDecemberMonth();
}

const SNOWFLAKES = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  left: `${((i * 41 + 9) % 96) + 2}%`,
  size: `${9 + (i % 3) * 3}px`,
  duration: `${10 + (i % 5) * 2.4}s`,
  delay: `-${((i * 1.9) % 12).toFixed(1)}s`,
  opacity: 0.24 + (i % 4) * 0.06,
  char: i % 2 === 0 ? '❄' : '❅',
}));

export function DecemberSnowTheme({ showSnow = true }: { showSnow?: boolean }) {
  const [mode, setMode] = useState<DecemberThemeMode>(() => getDecemberThemeMode());

  useEffect(() => {
    const onChanged = (ev: Event) => {
      const custom = ev as CustomEvent<DecemberThemeMode>;
      setMode(custom.detail ?? getDecemberThemeMode());
    };
    window.addEventListener(EVENT_NAME, onChanged);
    return () => window.removeEventListener(EVENT_NAME, onChanged);
  }, []);

  const active = isDecemberThemeActive(mode);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('kp-december-theme', active);
    return () => {
      document.documentElement.classList.remove('kp-december-theme');
    };
  }, [active]);

  if (!active || !showSnow) return null;

  return (
    <div className="kp-snow-overlay" aria-hidden="true">
      {SNOWFLAKES.map((flake) => (
        <span
          key={flake.id}
          className="kp-snowflake"
          style={{
            left: flake.left,
            fontSize: flake.size,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            opacity: flake.opacity,
          }}
        >
          {flake.char}
        </span>
      ))}
    </div>
  );
}
