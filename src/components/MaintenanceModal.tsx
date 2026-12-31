import { RefreshCw, ShieldCheck, Wrench } from 'lucide-react';

export interface MaintenanceInfo {
  enabled: boolean;
  message: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface MaintenanceModalProps {
  info: MaintenanceInfo;
  checking?: boolean;
  onRefresh: () => void;
}

export const DEFAULT_MAINTENANCE_MESSAGE =
  'Magandang araw po! Kasalukuyan po kaming nagsasagawa ng sandaling maintenance at system updates upang mas mapaganda pa ang serbisyo ng KeyPop para sa inyo.\n\nHuwag pong mag-alala — ligtas at kumpleto po ang lahat ng inyong accounts, quizzes, scores, at student records.\n\nMaraming salamat po sa inyong pag-unawa at pasensya. Subukan pong mag-check ulit pagkalipas ng ilang minuto.';

export function MaintenanceModal({ info, checking = false, onRefresh }: MaintenanceModalProps) {
  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="System Maintenance"
      style={{
        zIndex: 9990,
        background: 'rgba(9, 9, 11, 0.88)',
        backdropFilter: 'blur(8px)',
        padding: '1rem',
      }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 460,
          width: '100%',
          padding: 0,
          overflow: 'hidden',
          borderRadius: 22,
          border: '1px solid var(--border-strong)',
          boxShadow: '0 26px 64px rgba(0, 0, 0, 0.55)',
        }}
      >
        {/* Header */}
        <div
          className="kp-modal-hero-head"
          style={{
            background:
              'radial-gradient(circle at 82% 18%, rgba(248, 113, 113, 0.25) 0%, transparent 48%), linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
            padding: '1.5rem 1.35rem 1.25rem',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: 18,
              background: 'rgba(255, 255, 255, 0.14)',
              border: '1px solid rgba(255, 255, 255, 0.28)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fecaca',
              marginBottom: '0.85rem',
            }}
          >
            <Wrench size={28} />
          </div>

          <div
            style={{
              display: 'block',
              fontSize: '0.72rem',
              fontWeight: 800,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: '#fde047',
              marginBottom: '0.35rem',
            }}
          >
            Scheduled Maintenance
          </div>

          <h2
            style={{
              margin: 0,
              fontSize: '1.28rem',
              fontWeight: 900,
              color: '#ffffff',
              lineHeight: 1.25,
            }}
          >
            We&apos;ll Be Right Back!
          </h2>
        </div>

        {/* Body */}
        <div style={{ padding: '1.25rem 1.35rem 1.4rem' }}>
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: '0.95rem 1.05rem',
              fontSize: '0.9rem',
              lineHeight: 1.62,
              color: 'var(--text-primary)',
              whiteSpace: 'pre-wrap',
              marginBottom: '0.95rem',
            }}
          >
            {info.message?.trim() || DEFAULT_MAINTENANCE_MESSAGE}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 0.85rem',
              borderRadius: 10,
              background: 'var(--green-bg)',
              border: '1px solid var(--green-border)',
              color: 'var(--green-text)',
              fontSize: '0.78rem',
              fontWeight: 700,
              marginBottom: '1.05rem',
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0 }} />
            <span>Your accounts, quizzes, scores, and scanned sheets are safe.</span>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', borderRadius: 12, fontWeight: 800 }}
            onClick={onRefresh}
            disabled={checking}
          >
            <RefreshCw size={15} className={checking ? 'spin-icon' : ''} />
            <span>{checking ? 'Checking Status…' : 'Check Again / Refresh'}</span>
          </button>

          <p
            style={{
              margin: '0.75rem 0 0',
              fontSize: '0.74rem',
              color: 'var(--text-muted)',
              textAlign: 'center',
            }}
          >
            Maraming salamat po sa inyong pasensya. — KeyPop Team
          </p>
        </div>
      </div>
    </div>
  );
}
