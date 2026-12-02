interface KeyPopLogoProps {
  size?: number;
  variant?: 'solid' | 'light';
}

/**
 * Custom KeyPop brand emblem: emerald-green rounded badge featuring
 * a popped OMR bubble key-ring + checkmark burst.
 */
export function KeyPopLogo({ size = 24, variant = 'solid' }: KeyPopLogoProps) {
  const isLight = variant === 'light';
  const strokeColor = isLight ? '#15803d' : '#ffffff';
  const accentFill = isLight ? '#16a34a' : '#86efac';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Key bow (popped OMR bubble) */}
      <circle
        cx="13.5"
        cy="18"
        r="7.2"
        stroke={strokeColor}
        strokeWidth="2.8"
      />
      <circle cx="13.5" cy="18" r="3.1" fill={accentFill} />

      {/* Key shaft & teeth */}
      <path
        d="M20.7 18H30.5M26.5 18V22.5M30.2 18V21.5"
        stroke={strokeColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Pop sparkle */}
      <path
        d="M13.5 6.2V8.4M7.2 8.8L8.8 10.3M19.8 8.8L18.2 10.3"
        stroke={accentFill}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
