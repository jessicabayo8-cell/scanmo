import { Search, UserCheck, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SavedScanResult, StudentRecord } from '../types';

interface AssignStudentModalProps {
  result: SavedScanResult;
  students: StudentRecord[];
  onAssign: (updated: SavedScanResult) => void;
  onClose: () => void;
}

export function AssignStudentModal({
  result,
  students,
  onAssign,
  onClose,
}: AssignStudentModalProps) {
  const [query, setQuery] = useState('');
  const [manualName, setManualName] = useState(
    result.fullName?.startsWith('Scanned Sheet #') ? '' : (result.fullName || ''),
  );
  const [manualSection, setManualSection] = useState(
    result.quizClass && result.quizClass !== 'Unassigned' ? result.quizClass : '',
  );
  const [manualGrade, setManualGrade] = useState(
    result.gradeLevel && result.gradeLevel !== 'Unassigned' ? result.gradeLevel : '',
  );

  const filteredStudents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? students.filter(
          (s) =>
            s.fullName.toLowerCase().includes(q) ||
            s.scanmoId.toLowerCase().includes(q) ||
            (s.lrn || '').toLowerCase().includes(q) ||
            (s.quizClass || s.section || '').toLowerCase().includes(q),
        )
      : students;
    return [...list]
      .sort((a, b) =>
        (a.fullName || '').localeCompare(b.fullName || '', undefined, { sensitivity: 'base' }),
      )
      .slice(0, 60);
  }, [students, query]);

  const assignToStudentRecord = (s: StudentRecord) => {
    onAssign({
      ...result,
      scanmoId: s.scanmoId,
      lrn: s.lrn || result.lrn || '—',
      firstName: s.firstName,
      lastName: s.lastName,
      fullName: s.fullName,
      gradeLevel: s.gradeLevel || result.gradeLevel || 'Unassigned',
      section: s.section || s.quizClass || 'Unassigned',
      quizClass: s.quizClass || s.section || 'Unassigned',
    });
    onClose();
  };

  const assignManually = () => {
    const cleanName = manualName.trim();
    const cleanSec = manualSection.trim() || 'Unassigned';
    if (!cleanName) return;
    const parts = cleanName.split(/\s+/);
    onAssign({
      ...result,
      fullName: cleanName,
      firstName: parts[0] || cleanName,
      lastName: parts.slice(1).join(' '),
      gradeLevel: manualGrade.trim() || result.gradeLevel || 'Unassigned',
      section: cleanSec,
      quizClass: cleanSec,
    });
    onClose();
  };

  return (
    <div
      className="modal-backdrop no-print"
      style={{ zIndex: 260 }}
      role="dialog"
      aria-modal="true"
      aria-label="Assign Student to Answer Sheet"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 500, width: '94%', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ margin: 0 }}>
              Assign Student to Answer Sheet
            </h2>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              {result.testTitle} &bull; Score: <strong>{result.score}/{result.total}</strong> ({result.percentage}%)
            </p>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-xs"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', overflowY: 'auto' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '0.7rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              placeholder="Search student by name, ID, LRN, or section..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: '2.1rem' }}
              autoFocus
            />
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              maxHeight: 240,
              overflowY: 'auto',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '0.45rem',
              background: '#f8fafc',
            }}
          >
            {filteredStudents.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                {students.length === 0
                  ? 'No students in roster yet. Enter name & section below.'
                  : `No student matching "${query}".`}
              </div>
            ) : (
              filteredStudents.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => assignToStudentRecord(s)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.55rem 0.7rem',
                    background: '#ffffff',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '0.86rem', color: '#0f172a' }}>
                      {s.fullName}
                    </strong>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      ID: <span className="mono-num">{s.scanmoId}</span> &bull; {s.quizClass || s.section}
                    </span>
                  </div>
                  <span className="btn btn-primary btn-xs" style={{ flexShrink: 0 }}>
                    <UserCheck size={12} /> Assign
                  </span>
                </button>
              ))
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.65rem' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
              Or Type Student Details Manually
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.7fr 0.7fr', gap: '0.4rem', marginBottom: '0.5rem' }}>
              <input
                type="text"
                className="input"
                placeholder="Full Name (e.g. Dela Cruz, Juan)"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '0.38rem 0.55rem' }}
              />
              <input
                type="text"
                className="input"
                placeholder="Section (e.g. 9-Faith)"
                value={manualSection}
                onChange={(e) => setManualSection(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '0.38rem 0.55rem' }}
              />
              <input
                type="text"
                className="input"
                placeholder="Grade (e.g. Grade 9)"
                value={manualGrade}
                onChange={(e) => setManualGrade(e.target.value)}
                style={{ fontSize: '0.82rem', padding: '0.38rem 0.55rem' }}
              />
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!manualName.trim()}
              onClick={assignManually}
              style={{ width: '100%' }}
            >
              <UserCheck size={14} />
              <span>Save Manual Assignment</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
