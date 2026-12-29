import {
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  Globe,
  MonitorSmartphone,
  Printer,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Target,
} from 'lucide-react';
import { KeyPopLogo } from './KeyPopLogo';

interface PublicLandingPageProps {
  onOpenLogin: () => void;
  onOpenSignup: () => void;
}

export function PublicLandingPage({ onOpenLogin, onOpenSignup }: PublicLandingPageProps) {
  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', color: '#f8fafc', display: 'flex', flexDirection: 'column' }}>
      {/* Top Minimal Header */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          background: 'rgba(9, 14, 26, 0.94)',
          backdropFilter: 'blur(10px)',
          borderBottom: '1px solid #1e293b',
        }}
      >
        <div
          style={{
            maxWidth: 1120,
            margin: '0 auto',
            padding: '0.85rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                color: '#ffffff',
                display: 'grid',
                placeItems: 'center',
                boxShadow: '0 4px 12px rgba(21, 128, 61, 0.25)',
              }}
            >
              <KeyPopLogo size={22} variant="solid" />
            </div>
            <div>
              <div style={{ fontSize: '1.22rem', fontWeight: 900, letterSpacing: '-0.02em', color: '#f8fafc', lineHeight: 1.1 }}>
                KEYPOP
              </div>
              <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#94a3b8' }}>
                Project KEYPOP &bull; Classroom OMR &amp; Yield Profiling
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.96rem', padding: '0.55rem 1.15rem' }}
              onClick={onOpenLogin}
            >
              Login
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ fontSize: '0.96rem', padding: '0.55rem 1.2rem' }}
              onClick={onOpenSignup}
            >
              New User?
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main style={{ flex: 1 }}>
        {/* 1. Original Project KEYPOP Editorial Hero (Spacious ZipGrade-like Proportions) */}
        <section style={{ maxWidth: 940, margin: '0 auto', padding: '2.5rem 1.5rem 2rem', textAlign: 'center' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              background: 'rgba(16, 185, 129, 0.14)',
              color: '#6ee7b7',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: 999,
              padding: '0.28rem 0.85rem',
              fontSize: '0.82rem',
              fontWeight: 700,
              marginBottom: '1rem',
            }}
          >
            <ScanLine size={14} />
            <span>Project KEYPOP &mdash; Knowledge Evaluation and Yield Profiling for Optimized Pedagogy</span>
          </div>

          <h1
            style={{
              margin: '0 auto 1.35rem',
              fontSize: '2rem',
              fontWeight: 700,
              color: '#f8fafc',
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
              maxWidth: 740,
            }}
          >
            Instant paper checking in class...
          </h1>

          {/* Visual Split Showcase Card */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              borderRadius: 14,
              overflow: 'hidden',
              border: '1px solid #334155',
              boxShadow: '0 14px 34px rgba(2, 6, 23, 0.45)',
              textAlign: 'left',
              marginBottom: '1.35rem',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #064e3b 0%, #15803d 100%)',
                color: '#ffffff',
                padding: '1.85rem 2rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 700, color: '#bbf7d0' }}>
                <Smartphone size={18} />
                <span>In-Person OMR Camera Scanner</span>
              </div>
              <h2 style={{ margin: 0, fontSize: '1.32rem', fontWeight: 700, lineHeight: 1.3 }}>
                Scan answer sheets in seconds
              </h2>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'rgba(236, 253, 245, 0.9)', lineHeight: 1.55 }}>
                Grade 20-, 25-, 50-, or 60-item sheets instantly on Android or iPhone — even without internet.
              </p>
            </div>

            <div
              style={{
                background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
                color: '#ffffff',
                padding: '1.85rem 2rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: '0.55rem',
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.86rem', fontWeight: 700, color: '#93c5fd' }}>
                <MonitorSmartphone size={18} />
                <span>Companion Web Portal &amp; Remote Quiz</span>
              </div>
              <h2 style={{ margin: 0, fontSize: '1.32rem', fontWeight: 700, lineHeight: 1.3 }}>
                Analyze MPS, LMS &amp; Remediation Plans
              </h2>
              <p style={{ margin: 0, fontSize: '0.92rem', color: 'rgba(226, 232, 240, 0.9)', lineHeight: 1.55 }}>
                Share 1-submit Online Quizzes, inspect Distractor Patterns, view Grade 7–10 Bar Graphs, and export DepEd A4 DOCX reports.
              </p>
            </div>
          </div>

          <h2
            style={{
              margin: '0 auto 1.2rem',
              fontSize: '1.65rem',
              fontWeight: 600,
              color: '#cbd5e1',
              letterSpacing: '-0.015em',
            }}
          >
            ...actionable yield insights for every learner.
          </h2>

          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ fontSize: '0.94rem', padding: '0.68rem 1.45rem' }}
              onClick={onOpenSignup}
            >
              <span>Create Free Teacher Account</span>
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: '0.94rem', padding: '0.68rem 1.35rem' }}
              onClick={onOpenLogin}
            >
              <span>Teacher Login</span>
            </button>
          </div>
        </section>

        {/* 2. Full-Width Slate Banner Strip with Android QR & iOS Safari */}
        <section style={{ background: '#1e293b', borderTop: '1px solid #334155', borderBottom: '1px solid #334155', color: '#f8fafc', padding: '1.35rem 1.5rem' }}>
          <div
            style={{
              maxWidth: 1040,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.5rem',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ flex: '1 1 380px' }}>
              <div style={{ fontSize: '1.18rem', fontWeight: 800, marginBottom: '0.3rem' }}>
                Built for Filipino Teachers &mdash; Para sa Bata, Para sa Paaralan.
              </div>
              <div style={{ fontSize: '0.96rem', color: '#e2e8f0', lineHeight: 1.5 }}>
                Use KeyPop on your <strong>Android phone</strong> (scan the HD QR code) or directly in <strong>Safari on iPhone / iOS</strong> &mdash; synced automatically with this website.
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.9rem',
                background: 'rgba(255, 255, 255, 0.1)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: 14,
                padding: '0.6rem 0.9rem',
              }}
            >
              <div style={{ background: '#ffffff', padding: 5, borderRadius: 8 }}>
                <img
                  src="/keypop-android-qr.png"
                  alt="Scan QR to Download KeyPop Android App"
                  style={{ width: 76, height: 76, display: 'block', imageRendering: 'crisp-edges' }}
                />
              </div>
              <div style={{ fontSize: '0.84rem', lineHeight: 1.45 }}>
                <div style={{ fontWeight: 800, color: '#86efac' }}>ANDROID APP QR</div>
                <div>Scan with phone camera</div>
                <div style={{ color: '#cbd5e1', fontSize: '0.78rem' }}>iOS: Open link in Safari</div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Spacious 2-Column 8-Feature Grid */}
        <section style={{ maxWidth: 900, margin: '0 auto', padding: '2.75rem 1.5rem 2rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(260px, 1fr))', gap: '2.25rem 3.5rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Smartphone size={28} style={{ color: '#15803d' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Bring Your Own Device</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Use the Android app or iPhone Safari camera you already carry</li>
                <li>Works offline in class — scanned sheets stay saved locally</li>
                <li>Instant feedback and score checking in seconds</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <MonitorSmartphone size={28} style={{ color: '#1d4ed8' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Companion Website</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Create Pre-Tests, Post-Tests, Long Quizzes, Summative &amp; Term Exams</li>
                <li>Bulk import school rosters with unique LRNs &amp; KeyPop IDs</li>
                <li>Export A4 DOCX reports, CSV spreadsheets &amp; sync to eCR</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Printer size={28} style={{ color: '#7e22ce' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Flexible Answer Sheets</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Standard 20-, 25-, 50-, and 60-item sheets (A–D or A–E)</li>
                <li>4-up A4 DOCX, PDF, or HD PNG ready for ordinary bond paper</li>
                <li>Pre-filled student names, sections &amp; 5-digit KeyPop IDs</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Globe size={28} style={{ color: '#0284c7' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Online Student Quiz Portal</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Share a single link for remote or asynchronous learners</li>
                <li>Built-in one-submission-per-student guard</li>
                <li>Automatic score sync &amp; live teacher notifications</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <BarChart3 size={28} style={{ color: '#16a34a' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Yield Profiling &amp; Bar Graphs</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Instant Mean, Median, Mode, MPS, SD &amp; Grade/Section Rankings</li>
                <li>Color-coded Grade 7–10 bar graphs (Top, Average, Low Performing)</li>
                <li>DepEd Item Analysis (Difficulty &amp; Discrimination Index)</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Target size={28} style={{ color: '#dc2626' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>Optimized Pedagogy</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Item-level distractor pattern &amp; misconception detection</li>
                <li>Tier 1–3 failing-learner watchlist with tailored remediation plans</li>
                <li>1-click Actionable Remediation Plan A4 DOCX export</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Award size={28} style={{ color: '#b45309' }} />
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>Statistical Yield Analytics</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>KR-20 test reliability coefficient &amp; DepEd proficiency levels</li>
                <li>Pre-Test vs. Post-Test Paired t-test, Cohen&apos;s d &amp; Hake&apos;s Gain</li>
                <li>1-click Chapter IV Statistical Report DOCX with APA narrative</li>
              </ul>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <ShieldCheck size={28} style={{ color: '#0f766e' }} />
                <h3 style={{ margin: 0, fontSize: '1.22rem', fontWeight: 800 }}>School-Isolated &amp; Protected</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', color: '#cbd5e1', fontSize: '0.98rem', lineHeight: 1.65 }}>
                <li>Multi-school data isolation with Super Admin, Dept Admin &amp; Teacher roles</li>
                <li>Shared centralized school roster across all faculty members</li>
                <li>Protected by rate limiting and Cloudflare Turnstile verification</li>
              </ul>
            </div>
          </div>
        </section>

        {/* 4. Vision & Mission Strip */}
        <section style={{ maxWidth: 980, margin: '0 auto', padding: '0.5rem 1.5rem 3rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.15rem' }}>
            <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.32)', borderRadius: 16, padding: '1.35rem 1.5rem' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#6ee7b7', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                Our Vision
              </div>
              <p style={{ margin: 0, fontSize: '1rem', color: '#e2e8f0', lineHeight: 1.6 }}>
                Every Filipino classroom empowered by instant, data-driven assessment insights so no learner is left behind.
              </p>
            </div>
            <div style={{ background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.32)', borderRadius: 16, padding: '1.35rem 1.5rem' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 6 }}>
                Our Mission
              </div>
              <p style={{ margin: 0, fontSize: '1rem', color: '#e2e8f0', lineHeight: 1.6 }}>
                To automate paper checking, uncover Least Mastered Skills and distractor misconceptions, and equip teachers with actionable remediation strategies.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* 5. Clean Dark Footer */}
      <footer style={{ background: '#090e1a', borderTop: '1px solid #1e293b', color: '#cbd5e1', padding: '2rem 1.5rem' }}>
        <div
          style={{
            maxWidth: 1040,
            margin: '0 auto',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#ffffff', fontWeight: 900, fontSize: '1.05rem' }}>
              <CheckCircle2 size={18} style={{ color: '#4ade80' }} />
              <span>PROJECT KEYPOP</span>
            </div>
            <div style={{ fontSize: '0.86rem', color: '#94a3b8', marginTop: 4 }}>
              Knowledge Evaluation and Yield Profiling for Optimized Pedagogy &bull; Developer: Randy A. de Guzman, Teacher II
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={onOpenLogin}
              style={{ background: 'transparent', border: '1px solid #475569', color: '#ffffff', borderRadius: 8, padding: '0.45rem 0.95rem', cursor: 'pointer', fontWeight: 700 }}
            >
              Login
            </button>
            <button
              type="button"
              onClick={onOpenSignup}
              style={{ background: '#16a34a', border: 'none', color: '#ffffff', borderRadius: 8, padding: '0.45rem 0.95rem', cursor: 'pointer', fontWeight: 700 }}
            >
              Get Started
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
