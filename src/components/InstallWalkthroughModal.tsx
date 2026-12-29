import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';

interface InstallWalkthroughModalProps {
  onDone: () => void;
}

interface WalkthroughStep {
  title: string;
  description: string;
  highlight: string;
}

const ANDROID_STEPS: WalkthroughStep[] = [
  {
    title: '1. Open KeyPop in Google Chrome',
    description:
      'Visit the KeyPop link using Google Chrome on your Android phone (not inside Messenger or Facebook browser).',
    highlight: 'Chrome Address Bar: scanmo-beige.vercel.app',
  },
  {
    title: '2. Tap the 3 Dots (⋮) at Top-Right',
    description:
      'Look at the upper-right corner of your Chrome screen and tap the 3 vertical dots (⋮) menu icon.',
    highlight: 'Upper-Right Corner → Tap (⋮)',
  },
  {
    title: '3. Tap "Install and create shortcut"',
    description:
      'In the Chrome menu that opens, scroll down and tap "Install and create shortcut" (or "Add to Home screen").',
    highlight: 'Menu → Install and create shortcut',
  },
  {
    title: '4. Choose "Install"',
    description:
      'Two options will pop up at the bottom ("Install" and "Create shortcut"). Tap "Install" (the first option).',
    highlight: 'Pop-up Choice → Tap "Install"',
  },
  {
    title: '5. Confirm "Install app" — Done!',
    description:
      'On the "Install app — KeyPop — Classroom OMR Scanner" pop-up, tap "Install". KeyPop will now appear on your Home Screen!',
    highlight: 'Install app → Tap "Install" → Added to Home Screen!',
  },
];

const IOS_STEPS: WalkthroughStep[] = [
  {
    title: '1. Open KeyPop in Safari',
    description:
      'Visit the KeyPop link using the Safari browser on your iPhone or iPad.',
    highlight: 'Safari Browser → scanmo-beige.vercel.app',
  },
  {
    title: '2. Tap the Share Icon',
    description:
      'Tap the Share button (the square icon with an arrow pointing up) at the bottom or top bar of Safari.',
    highlight: 'Safari Bar → Tap Share (⬆)',
  },
  {
    title: '3. Tap "Add to Home Screen"',
    description:
      'Scroll down the Share menu and tap "Add to Home Screen".',
    highlight: 'Share Menu → Add to Home Screen',
  },
  {
    title: '4. Tap "Add" — Done!',
    description:
      'Tap "Add" in the upper-right corner. You will now see the KeyPop app icon on your iPhone/iPad Home Screen!',
    highlight: 'Top-Right → Tap "Add" → Added to Home Screen!',
  },
];

export function InstallWalkthroughModal({ onDone }: InstallWalkthroughModalProps) {
  const [platform, setPlatform] = useState<'android' | 'ios'>(() => {
    if (typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      return 'ios';
    }
    return 'android';
  });
  const [stepIdx, setStepIdx] = useState(0);

  const steps = platform === 'android' ? ANDROID_STEPS : IOS_STEPS;
  const current = steps[stepIdx] ?? steps[0];
  const isLast = stepIdx >= steps.length - 1;

  const switchPlatform = (next: 'android' | 'ios') => {
    setPlatform(next);
    setStepIdx(0);
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="How to Install KeyPop on Your Phone"
      style={{ zIndex: 125 }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 480,
          width: '100%',
          maxHeight: '92dvh',
          overflowY: 'auto',
          padding: 0,
          border: '1px solid var(--border-strong)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.42)',
        }}
      >
        {/* Header */}
        <div
          className="kp-modal-hero-head"
          style={{
            background: 'linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
            color: '#ffffff',
            padding: '1rem 1.15rem 0.9rem',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={onDone}
            aria-label="Skip guide"
            style={{
              position: 'absolute',
              top: '0.8rem',
              right: '0.8rem',
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.15)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.72rem',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              background: 'rgba(255,255,255,0.18)',
              padding: '0.2rem 0.55rem',
              borderRadius: 999,
              marginBottom: '0.45rem',
            }}
          >
            <Smartphone size={12} />
            <span>First-Time Mobile Setup Guide</span>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800, paddingRight: '2rem', color: '#ffffff' }}>
            Install KeyPop on Your Phone
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.88rem', color: '#f4f4f5', lineHeight: 1.45 }}>
            Quick step-by-step guide so KeyPop works like a real app on your Home Screen.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: '1rem 1.15rem' }}>
          {/* Platform Switcher */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '0.45rem',
              marginBottom: '0.85rem',
              background: 'var(--bg-subtle)',
              padding: '0.25rem',
              borderRadius: 10,
              border: '1px solid var(--border)',
            }}
          >
            <button
              type="button"
              onClick={() => switchPlatform('android')}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '0.45rem 0.6rem',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: platform === 'android' ? 'var(--accent)' : 'transparent',
                color: platform === 'android' ? '#ffffff' : 'var(--text-secondary)',
                boxShadow: platform === 'android' ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
              }}
            >
              Android (Chrome)
            </button>
            <button
              type="button"
              onClick={() => switchPlatform('ios')}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '0.45rem 0.6rem',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                background: platform === 'ios' ? 'var(--accent)' : 'transparent',
                color: platform === 'ios' ? '#ffffff' : 'var(--text-secondary)',
                boxShadow: platform === 'ios' ? '0 1px 4px rgba(0,0,0,0.18)' : 'none',
              }}
            >
              iPhone / iPad (Safari)
            </button>
          </div>

          {/* Step Dots */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--accent)' }}>
              STEP {stepIdx + 1} OF {steps.length}
            </span>
            <div style={{ display: 'flex', gap: '0.3rem' }}>
              {steps.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Go to step ${i + 1}`}
                  onClick={() => setStepIdx(i)}
                  style={{
                    width: i === stepIdx ? 18 : 8,
                    height: 8,
                    borderRadius: 999,
                    border: 'none',
                    cursor: 'pointer',
                    background: i === stepIdx ? 'var(--accent)' : 'var(--border-strong)',
                    transition: 'all 0.2s',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Active Step Card */}
          <div
            style={{
              border: '1.5px solid var(--accent-border)',
              background: 'var(--accent-soft)',
              borderRadius: 12,
              padding: '0.9rem 1rem',
              marginBottom: '0.9rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
              <div
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: 'var(--accent)',
                  color: '#ffffff',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {platform === 'android' ? (
                  stepIdx === 1 ? (
                    <MoreVertical size={17} />
                  ) : stepIdx === 2 || stepIdx === 3 || stepIdx === 4 ? (
                    <Download size={16} />
                  ) : (
                    <Smartphone size={16} />
                  )
                ) : stepIdx === 1 ? (
                  <Share size={16} />
                ) : stepIdx === 2 ? (
                  <PlusSquare size={16} />
                ) : (
                  <Smartphone size={16} />
                )}
              </div>
              <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {current.title}
              </h3>
            </div>

            <p style={{ margin: '0 0 0.7rem', fontSize: '0.96rem', lineHeight: 1.55, color: 'var(--text-primary)' }}>
              {current.description}
            </p>

            <div
              style={{
                background: 'var(--bg-card)',
                border: '1.5px dashed var(--accent-border)',
                borderRadius: 8,
                padding: '0.55rem 0.75rem',
                fontSize: '0.85rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                textAlign: 'center',
              }}
            >
              {current.highlight}
            </div>
          </div>

          {/* Compact All-Steps Summary Checklist */}
          <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: '0.95rem' }}>
            <div style={{ fontWeight: 700, marginBottom: '0.3rem', color: 'var(--text-primary)' }}>
              Quick Checklist ({platform === 'android' ? 'Android Chrome' : 'iOS Safari'}):
            </div>
            {steps.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStepIdx(idx)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  width: '100%',
                  textAlign: 'left',
                  border: 'none',
                  background: 'transparent',
                  padding: '0.24rem 0',
                  cursor: 'pointer',
                  fontSize: '0.83rem',
                  fontWeight: idx === stepIdx ? 700 : 400,
                  color: idx === stepIdx ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                <CheckCircle2 size={14} style={{ color: idx <= stepIdx ? 'var(--accent)' : 'var(--border-strong)', flexShrink: 0 }} />
                <span>{s.title}</span>
              </button>
            ))}
          </div>

          {/* Navigation Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft size={14} />
              <span>Back</span>
            </button>

            {isLast ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={onDone}>
                <CheckCircle2 size={15} />
                <span>Done, I Understand!</span>
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setStepIdx((i) => Math.min(steps.length - 1, i + 1))}
              >
                <span>Next Step</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
