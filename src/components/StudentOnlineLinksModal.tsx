import { useMemo, useState } from 'react';
import { Check, Copy, Link2, Search, Share2, Users, X } from 'lucide-react';
import { Quiz, StudentRecord } from '../types';

interface StudentOnlineLinksModalProps {
  quiz: Quiz;
  teacherId: string;
  students: StudentRecord[];
  onClose: () => void;
}

export function StudentOnlineLinksModal({
  quiz,
  teacherId,
  students,
  onClose,
}: StudentOnlineLinksModalProps) {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://scanmo-beige.vercel.app';

  const sections = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const sec = (s.quizClass || s.section || '').trim();
      if (sec) set.add(sec);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students
      .filter((s) => {
        if (sectionFilter !== 'ALL') {
          const sec = (s.quizClass || s.section || '').trim();
          if (sec !== sectionFilter) return false;
        }
        if (!q) return true;
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.scanmoId.toLowerCase().includes(q) ||
          (s.quizClass || s.section || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [students, sectionFilter, search]);

  const makeLink = (stuId?: string) => {
    const base = `${origin}/?studentQuiz=1&t=${encodeURIComponent(teacherId)}&q=${encodeURIComponent(quiz.id)}`;
    return stuId ? `${base}&stu=${encodeURIComponent(stuId)}` : base;
  };

  const copyLink = (id: string, url: string) => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    } else {
      window.prompt('Copy this student answer sheet link:', url);
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 2200);
  };

  const shareLink = (stuName: string, url: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `${quiz.name} — Online Answer Sheet`,
          text: `Hi ${stuName}, open your personalized KeyPop Online Answer Sheet for ${quiz.name}:`,
          url,
        })
        .catch(() => {});
    } else {
      copyLink(stuName, url);
    }
  };

  const generalUrl = makeLink();

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Send Personalized Student Online Links"
      style={{ zIndex: 220 }}
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 'min(820px, 95vw)',
          width: '100%',
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
          boxShadow: '0 20px 55px rgba(0, 0, 0, 0.45)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="kp-online-links-head"
          style={{
            background: 'linear-gradient(135deg, #18181B 0%, #2B1218 55%, #991B1B 100%)',
            color: '#ffffff',
            padding: '1rem 1.2rem 0.9rem',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute',
              top: '0.85rem',
              right: '0.85rem',
              width: 30,
              height: 30,
              borderRadius: '50%',
              border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={15} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.25rem' }}>
            <Link2 size={17} color="#fde047" />
            <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#fde047' }}>
              Personalized Online Answer Sheet Links
            </span>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, paddingRight: '2rem', color: '#ffffff' }}>
            {quiz.name} ({quiz.questionCount} Items)
          </h2>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#f4f4f5' }}>
            Pick a student below to copy their personal link. When they open it, their info is pre-filled automatically, and you&apos;ll be notified when they submit!
          </p>
        </div>

        {/* Filter & General Link Bar */}
        <div
          style={{
            padding: '0.8rem 1.1rem',
            borderBottom: '1px solid var(--border)',
            background: 'var(--bg-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.55rem',
          }}
        >
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: '2 1 200px' }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: '0.65rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="search"
                className="input"
                placeholder="Search student name or KeyPop ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: '2.1rem', height: 38 }}
              />
            </div>

            {sections.length > 0 && (
              <select
                className="input"
                aria-label="Filter by Section"
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                style={{ flex: '1 1 150px', height: 38, padding: '0 0.65rem' }}
              >
                <option value="ALL">All Sections ({students.length})</option>
                {sections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ height: 38 }}
              onClick={() => copyLink('general', generalUrl)}
            >
              {copiedId === 'general' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedId === 'general' ? 'Copied General!' : 'General Link'}</span>
            </button>
          </div>
        </div>

        {/* Student List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.85rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {filteredStudents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-secondary)' }}>
              <Users size={28} style={{ marginBottom: '0.4rem', opacity: 0.6 }} />
              <p style={{ margin: 0, fontSize: '0.88rem' }}>
                {students.length === 0
                  ? 'No students in your roster yet. Import students in the Students tab or share the General Link above.'
                  : 'No students match your search/section filter.'}
              </p>
            </div>
          ) : (
            filteredStudents.map((stu) => {
              const stuKey = stu.scanmoId || stu.id;
              const stuUrl = makeLink(stuKey);
              const isCopied = copiedId === stu.id;
              return (
                <div
                  key={stu.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem',
                    padding: '0.6rem 0.75rem',
                    border: isCopied ? '1.5px solid var(--green-border)' : '1px solid var(--border)',
                    background: isCopied ? 'var(--green-bg)' : 'var(--bg-subtle)',
                    borderRadius: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 160, flex: 1 }}>
                    <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      {stu.fullName}
                    </strong>
                    <span style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      ID: <strong style={{ color: 'var(--text-primary)' }}>{stu.scanmoId || '—'}</strong> •{' '}
                      {stu.quizClass || `${stu.gradeLevel} ${stu.section}`.trim() || 'No Section'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${isCopied ? 'btn-primary' : 'btn-soft'}`}
                      onClick={() => copyLink(stu.id, stuUrl)}
                    >
                      {isCopied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{isCopied ? 'Copied!' : 'Copy Link'}</span>
                    </button>
                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => shareLink(stu.fullName, stuUrl)}
                        title="Share link directly"
                      >
                        <Share2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
