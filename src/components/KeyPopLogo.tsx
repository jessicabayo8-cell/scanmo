interface KeyPopLogoProps {
  size?: number;
  variant?: 'solid' | 'light';
}

/**
 * KeyPop brand emblem: 4-corner OMR scanning frame with a bold checkmark in the center.
 */
export function KeyPopLogo({ size = 24, variant = 'solid' }: KeyPopLogoProps) {
  const isLight = variant === 'light';
  const frameColor = isLight ? '#15803d' : '#ffffff';
  const checkColor = isLight ? '#16a34a' : '#86efac';

  return (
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
  );
}
