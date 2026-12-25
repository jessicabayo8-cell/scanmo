import { useEffect, useState } from 'react';
import {
  DecemberThemeMode,
  getDecemberThemeMode,
  isDecemberThemeActive,
} from './DecemberSnowTheme';

interface KeyPopLogoProps {
  size?: number;
  variant?: 'solid' | 'light';
}

/**
 * KeyPop brand emblem: 4-corner OMR scanning frame with a bold checkmark in the center,
 * topped with a festive Santa hat when the December theme is active.
 */
export function KeyPopLogo({ size = 24, variant = 'solid' }: KeyPopLogoProps) {
  const isLight = variant === 'light';
  const frameColor = isLight ? '#15803d' : '#ffffff';
  const checkColor = isLight ? '#16a34a' : '#86efac';
  const [festive, setFestive] = useState<boolean>(() =>
    isDecemberThemeActive(getDecemberThemeMode()),
  );

  useEffect(() => {
    const onChanged = (ev: Event) => {
      const custom = ev as CustomEvent<DecemberThemeMode>;
      setFestive(isDecemberThemeActive(custom.detail ?? getDecemberThemeMode()));
    };
    window.addEventListener('keypop:december-theme-changed', onChanged);
    return () => window.removeEventListener('keypop:december-theme-changed', onChanged);
  }, []);

  return (
    <span
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* 4 Scanning Corner Brackets */}
        <path
          d="M12 5.5H7.5C6.4 5.5 5.5 6.4 5.5 7.5V12"
          stroke={frameColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 5.5H28.5C29.6 5.5 30.5 6.4 30.5 7.5V12"
          stroke={frameColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M12 30.5H7.5C6.4 30.5 5.5 29.6 5.5 28.5V24"
          stroke={frameColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M24 30.5H28.5C29.6 30.5 30.5 29.6 30.5 28.5V24"
          stroke={frameColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Bold Checkmark in the middle */}
        <path
          d="M11.5 18.5L16 23L25 13.5"
          stroke={checkColor}
          strokeWidth="3.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {festive && (
        <svg
          width={Math.round(size * 0.72)}
          height={Math.round(size * 0.72)}
          viewBox="0 0 28 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -Math.round(size * 0.34),
            right: -Math.round(size * 0.26),
            transform: 'rotate(16deg)',
            pointerEvents: 'none',
            filter: 'drop-shadow(0 1px 2px rgba(15, 23, 42, 0.28))',
          }}
        >
          {/* Red hat cone */}
          <path
            d="M4 16C5.5 7.5 12 3 19.5 4.5C21.5 4.9 23.2 6.8 23.8 9.2L19.5 11.5L18.5 16H4Z"
            fill="#dc2626"
          />
          {/* White fur trim */}
          <rect x="2.5" y="15" width="17.5" height="4.4" rx="2.2" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.6" />
          {/* White pom-pom */}
          <circle cx="24" cy="9.5" r="2.7" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.6" />
        </svg>
      )}
    </span>
  );
}
