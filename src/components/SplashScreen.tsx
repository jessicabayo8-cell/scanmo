import { useEffect, useState } from 'react';
import { KeyPopLogo } from './KeyPopLogo';
import { playStartupChime } from '../utils/scannerAudio';

interface SplashScreenProps {
  onDone: () => void;
}

export function SplashScreen({ onDone }: SplashScreenProps) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    // Attempt startup chime immediately (or on first pointer/touch if browser blocks pre-gesture audio)
    playStartupChime();

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, 1550);

    const doneTimer = window.setTimeout(() => {
      onDone();
    }, 1950);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      className={`kp-splash-screen ${fadingOut ? 'kp-splash-out' : ''}`}
      onClick={() => {
        playStartupChime();
        setFadingOut(true);
        window.setTimeout(onDone, 260);
      }}
      role="status"
      aria-label="Loading KeyPop"
    >
      <div className="kp-splash-inner">
        <div className="kp-splash-logo-wrap">
          <div className="kp-splash-ring" />
          <div className="kp-splash-logo-box">
            <KeyPopLogo size={54} variant="solid" />
          </div>
          <div className="kp-splash-scanbeam" />
        </div>
        <h1 className="kp-splash-title">KeyPop</h1>
        <p className="kp-splash-sub">Fast Classroom OMR &amp; Grading</p>
      </div>
    </div>
  );
}
