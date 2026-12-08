import { CheckCircle2, Code2, Copy, Edit2, FileSpreadsheet, HelpCircle, Loader2, Send, X } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { EcrSectionLink, Quiz, SavedScanResult } from '../types';
import { ECR_COLUMN_PRESETS, ECR_TERM_TABS, KEYPOP_ECR_APPS_SCRIPT } from '../utils/ecrAppsScript';

function copyTextReliable(text: string): boolean {
  try {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface EcrSyncModalProps {
  quiz: Quiz;
  teacherId?: string;
  results: SavedScanResult[];
  activeSectionFilter: string;
  initialScriptUrl?: string;
  initialSectionLinks?: Record<string, EcrSectionLink>;
  onEcrLinksUpdated?: (next: {
    ecrScriptUrl?: string;
    ecrSectionLinks?: Record<string, EcrSectionLink>;
  }) => void;
  onClose: () => void;
}

export function EcrSyncModal({
  quiz,
  teacherId = 'default',
  results,
  activeSectionFilter,
  initialScriptUrl = '',
  initialSectionLinks,
  onEcrLinksUpdated,
  onClose,
}: EcrSyncModalProps) {
  const storageKey = `keypop.ecrUrl.${teacherId}`;
  const sectionLinksStorageKey = `keypop.ecrSectionLinks.${teacherId}`;

  const [ecrSectionLinks, setEcrSectionLinks] = useState<Record<string, EcrSectionLink>>(() => {
    let stored: Record<string, EcrSectionLink> = {};
    try {
      const raw = localStorage.getItem(sectionLinksStorageKey);
      stored = raw ? (JSON.parse(raw) as Record<string, EcrSectionLink>) : {};
    } catch {
      stored = {};
    }
    return { ...stored, ...(initialSectionLinks ?? {}) };
  });
  const [defaultScriptUrl, setDefaultScriptUrl] = useState<string>(() => {
    try {
      return initialScriptUrl?.trim() || (localStorage.getItem(storageKey) ?? '');
    } catch {
      return initialScriptUrl?.trim() || '';
    }
  });

  const [selectedSection, setSelectedSection] = useState<string>(activeSectionFilter || 'ALL');
  const [showBulkLinks, setShowBulkLinks] = useState(false);
  const [bulkSavedMsg, setBulkSavedMsg] = useState(false);

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      const sec = (r.quizClass || r.section || '').trim();
      if (sec) set.add(sec);
    }
    for (const sec of Object.keys(ecrSectionLinks)) {
      if (sec) set.add(sec);
    }
    return Array.from(set).sort();
  }, [results, ecrSectionLinks]);

  const scopedResults = useMemo(() => {
    if (selectedSection === 'ALL') return results;
    return results.filter(
      (r) => (r.quizClass || r.section || 'Unassigned').trim() === selectedSection,
    );
  }, [results, selectedSection]);

  const [scriptUrl, setScriptUrl] = useState<string>(() => {
    const sec = activeSectionFilter && activeSectionFilter !== 'ALL' ? activeSectionFilter : '';
    const secLink = sec ? ecrSectionLinks[sec]?.scriptUrl : '';
    return secLink || defaultScriptUrl;
  });
  const [syncMode, setSyncMode] = useState<'script' | 'copy'>('script');

  useEffect(() => {
    if (!teacherId || teacherId === 'default') return;
    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const dScript = typeof data.ecrScriptUrl === 'string' ? data.ecrScriptUrl : '';
        const sLinks =
          data.ecrSectionLinks && typeof data.ecrSectionLinks === 'object'
            ? (data.ecrSectionLinks as Record<string, EcrSectionLink>)
            : {};
        setDefaultScriptUrl(dScript);
        setEcrSectionLinks(sLinks);
        const secLink = selectedSection !== 'ALL' ? sLinks[selectedSection] : undefined;
        if (secLink?.scriptUrl || dScript) setScriptUrl(secLink?.scriptUrl || dScript);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [teacherId]);

  const handleSectionChange = (sec: string) => {
    setSelectedSection(sec);
    setError(null);
    setSyncResult(null);
    setShowUrlEditor(false);
    if (sec === 'ALL') {
      setScriptUrl(defaultScriptUrl);
    } else {
      const link = ecrSectionLinks[sec];
      setScriptUrl(link?.scriptUrl || defaultScriptUrl);
    }
  };
  const [copiedScores, setCopiedScores] = useState<'col' | 'table' | null>(null);
  const [sheetName, setSheetName] = useState<string>('T2');
  const [presetCol, setPresetCol] = useState<string>('AC');
  const [customCol, setCustomCol] = useState<string>('');
  const [updateHps, setUpdateHps] = useState<boolean>(true);
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showScriptCode, setShowScriptCode] = useState<boolean>(false);
  const [showUrlEditor, setShowUrlEditor] = useState<boolean>(false);
  const [copiedScript, setCopiedScript] = useState(false);

  const isCurrentScopeLinked = useMemo(() => {
    if (selectedSection === 'ALL') {
      const hasAnySecLink = Object.values(ecrSectionLinks).some((l) =>
        (l.scriptUrl || '').trim().startsWith('https://script.google.com/'),
      );
      return hasAnySecLink || defaultScriptUrl.trim().startsWith('https://script.google.com/');
    }
    return scriptUrl.trim().startsWith('https://script.google.com/');
  }, [selectedSection, ecrSectionLinks, defaultScriptUrl, scriptUrl]);

  const linkedSectionsCount = useMemo(
    () =>
      Object.values(ecrSectionLinks).filter((l) =>
        (l.scriptUrl || '').trim().startsWith('https://script.google.com/'),
      ).length,
    [ecrSectionLinks],
  );

  const [syncing, setSyncing] = useState(false);
  const [confirmingSync, setConfirmingSync] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    sheetName: string;
    updated: number;
    unmatchedCount: number;
    unmatched?: string[];
  } | null>(null);

  const targetColumn = (customCol.trim() || presetCol).toUpperCase();

  const handleCopyScript = () => {
    copyTextReliable(KEYPOP_ECR_APPS_SCRIPT);
    setCopiedScript(true);
    window.setTimeout(() => setCopiedScript(false), 2600);
  };

  const handleCopyForEcr = (kind: 'col' | 'table') => {
    const sorted = [...scopedResults].sort((a, b) =>
      (a.lastName || a.fullName).localeCompare(b.lastName || b.fullName),
    );
    const text =
      kind === 'col'
        ? sorted.map((r) => String(r.score)).join('\n')
        : sorted.map((r) => `${r.lrn || ''}\t${r.fullName}\t${r.score}`).join('\n');
    copyTextReliable(text);
    setCopiedScores(kind);
    window.setTimeout(() => setCopiedScores(null), 3500);
  };

  const persistLinkForCurrentScope = (_kind: 'script', urlVal: string) => {
    const clean = urlVal.trim();
    if (!clean) return;
    if (selectedSection === 'ALL') {
      setDefaultScriptUrl(clean);
      try { localStorage.setItem(storageKey, clean); } catch {}
      onEcrLinksUpdated?.({ ecrScriptUrl: clean });
      if (teacherId && teacherId !== 'default') {
        void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ecrScriptUrl: clean }),
        }).catch(() => {});
      }
      return;
    }

    const nextMap: Record<string, EcrSectionLink> = {
      ...ecrSectionLinks,
      [selectedSection]: {
        ...(ecrSectionLinks[selectedSection] ?? {}),
        scriptUrl: clean,
      },
    };
    setEcrSectionLinks(nextMap);
    try {
      localStorage.setItem(sectionLinksStorageKey, JSON.stringify(nextMap));
    } catch {
      // ignore
    }
    onEcrLinksUpdated?.({ ecrSectionLinks: nextMap });
    if (teacherId && teacherId !== 'default') {
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ecrSectionLinks: nextMap }),
      }).catch(() => {});
    }
  };

  const buildSyncTargets = () => {
    const targets: Array<{ label: string; url: string; list: SavedScanResult[] }> = [];
    if (selectedSection === 'ALL' && Object.keys(ecrSectionLinks).length > 0) {
      const bySec = new Map<string, SavedScanResult[]>();
      for (const r of scopedResults) {
        const sec = (r.quizClass || r.section || 'Unassigned').trim() || 'Unassigned';
        const arr = bySec.get(sec) ?? [];
        arr.push(r);
        bySec.set(sec, arr);
      }
      for (const [sec, list] of bySec.entries()) {
        const u = (ecrSectionLinks[sec]?.scriptUrl || defaultScriptUrl || scriptUrl).trim();
        if (u.startsWith('https://script.google.com/')) {
          targets.push({ label: sec, url: u, list });
        }
      }
    } else {
      const cleanUrl = scriptUrl.trim();
      if (cleanUrl.startsWith('https://script.google.com/')) {
        persistLinkForCurrentScope('script', cleanUrl);
        targets.push({ label: selectedSection, url: cleanUrl, list: scopedResults });
      }
    }
    return targets;
  };

  const handleRequestSync = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSyncResult(null);

    if (scopedResults.length === 0) {
      setError('No scanned or submitted scores in the selected section yet.');
      return;
    }

    const targets = buildSyncTargets();
    if (targets.length === 0) {
      setError('Paste your Google Apps Script Web App URL (starts with https://script.google.com/).');
      return;
    }

    setConfirmingSync(true);
  };

  const handleConfirmAndSync = async () => {
    setConfirmingSync(false);
    setError(null);
    setSyncResult(null);

    const targets = buildSyncTargets();
    if (targets.length === 0) {
      setError('Paste your Google Apps Script Web App URL (starts with https://script.google.com/).');
      return;
    }

    setSyncing(true);
    try {
      let totalUpdated = 0;
      let totalUnmatched = 0;
      const allUnmatched: string[] = [];
      let lastSheetName = sheetName || 'eCR';

      for (const t of targets) {
        const rows = t.list.map((r) => ({
          lrn: r.lrn && r.lrn !== 'Online' ? r.lrn : '',
          fullName: r.fullName,
          firstName: r.firstName,
          lastName: r.lastName,
          score: r.score,
        }));

        const res = await fetch('/api/ecr-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scriptUrl: t.url,
            sheetName: sheetName.trim(),
            targetColumn,
            hps: updateHps ? quiz.questionCount : undefined,
            hpsRow: 8,
            rows,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          sheetName?: string;
          updated?: number;
          unmatchedCount?: number;
          unmatched?: string[];
        };
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Could not sync ${t.label} to Google Sheets eCR.`);
        }
        totalUpdated += data.updated ?? 0;
        totalUnmatched += data.unmatchedCount ?? 0;
        if (data.unmatched) allUnmatched.push(...data.unmatched);
        if (data.sheetName) lastSheetName = data.sheetName;
      }

      setSyncResult({
        sheetName: targets.length > 1 ? `${lastSheetName} (${targets.length} sections)` : lastSheetName,
        updated: totalUpdated,
        unmatchedCount: totalUnmatched,
        unmatched: allUnmatched,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error syncing to eCR.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Sync to Google Sheets eCR"
      onClick={onClose}
    >
      <div
        className="card"
        style={{ maxWidth: 'min(820px, 95vw)', width: '95%', maxHeight: '88vh', overflowY: 'auto', padding: '1.25rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileSpreadsheet size={20} style={{ color: '#15803d' }} />
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
              Sync to Google Sheets eCR
            </h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: '0 0 0.75rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
          Send <strong>{scopedResults.length}</strong> score(s) from <strong>{quiz.name}</strong> into
          your eCR spreadsheet (matched by <strong>LRN</strong> in <code>Info!A16+</code>).
        </p>

        {availableSections.length > 0 && (
          <div className="field" style={{ marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label htmlFor="ecr-modal-section" style={{ margin: 0 }}>Section to Sync</label>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setShowBulkLinks((v) => !v)}
              >
                {showBulkLinks ? 'Hide Section Links' : 'Edit All Section Links'}
              </button>
            </div>
            <select
              id="ecr-modal-section"
              className="input"
              value={selectedSection}
              onChange={(e) => handleSectionChange(e.target.value)}
            >
              <option value="ALL">
                All Sections ({results.length} papers){Object.keys(ecrSectionLinks).length > 0 ? ' — Auto-Route to Each Section Link' : ''}
              </option>
              {availableSections.map((sec) => {
                const count = results.filter((r) => (r.quizClass || r.section || '').trim() === sec).length;
                const hasLink = Boolean(ecrSectionLinks[sec]?.sheetUrl || ecrSectionLinks[sec]?.scriptUrl);
                return (
                  <option key={sec} value={sec}>
                    {sec} ({count} papers){hasLink ? ' ✓ Linked' : ''}
                  </option>
                );
              })}
            </select>

            {showBulkLinks && (
              <div
                style={{
                  marginTop: '0.6rem',
                  padding: '0.7rem',
                  background: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.45rem',
                }}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#15803d' }}>
                  Paste Apps Script Web App URLs for All Sections (Auto-routed on Sync):
                </div>
                {availableSections.map((sec) => (
                  <div
                    key={`ecr-bulk-${sec}`}
                    style={{ display: 'grid', gridTemplateColumns: 'minmax(95px, 0.35fr) 1fr', gap: '0.4rem', alignItems: 'center' }}
                  >
                    <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>{sec}</span>
                    <input
                      type="url"
                      className="input"
                      placeholder={`Web App URL for ${sec} (https://script.google.com/...)`}
                      value={ecrSectionLinks[sec]?.scriptUrl ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEcrSectionLinks((prev) => ({
                          ...prev,
                          [sec]: { sheetUrl: prev[sec]?.sheetUrl ?? '', scriptUrl: val },
                        }));
                      }}
                      style={{ fontSize: '0.78rem', padding: '0.32rem 0.5rem' }}
                    />
                  </div>
                ))}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginTop: 2 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-xs"
                    onClick={() => {
                      const cleaned: Record<string, EcrSectionLink> = {};
                      for (const [k, v] of Object.entries(ecrSectionLinks)) {
                        if (v.sheetUrl?.trim() || v.scriptUrl?.trim()) {
                          cleaned[k] = {
                            sheetUrl: (v.sheetUrl ?? '').trim(),
                            scriptUrl: (v.scriptUrl ?? '').trim(),
                          };
                        }
                      }
                      setEcrSectionLinks(cleaned);
                      try {
                        localStorage.setItem(sectionLinksStorageKey, JSON.stringify(cleaned));
                      } catch {
                        // ignore
                      }
                      onEcrLinksUpdated?.({ ecrSectionLinks: cleaned });
                      if (teacherId && teacherId !== 'default') {
                        void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ ecrSectionLinks: cleaned }),
                        }).catch(() => {});
                      }
                      setBulkSavedMsg(true);
                      window.setTimeout(() => setBulkSavedMsg(false), 2500);
                    }}
                  >
                    Save All Section Links
                  </button>
                  {bulkSavedMsg && (
                    <span style={{ fontSize: '0.76rem', fontWeight: 700, color: '#15803d' }}>
                      ✓ Saved all links!
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="seg-control" style={{ gridTemplateColumns: 'repeat(2, 1fr)', marginBottom: '0.9rem' }}>
          <button
            type="button"
            className={`seg-btn ${syncMode === 'script' ? 'active' : ''}`}
            onClick={() => { setSyncMode('script'); setError(null); setSyncResult(null); }}
          >
            Web App URL (Apps Script)
          </button>
          <button
            type="button"
            className={`seg-btn ${syncMode === 'copy' ? 'active' : ''}`}
            onClick={() => { setSyncMode('copy'); setError(null); setSyncResult(null); }}
          >
            Copy-Paste
          </button>
        </div>

        {syncMode === 'copy' ? (
          <div>
            <div className="field">
              <label htmlFor="ecr-copy-preset">Where will you paste in eCR?</label>
              <select
                id="ecr-copy-preset"
                className="input"
                value={presetCol}
                onChange={(e) => {
                  setPresetCol(e.target.value);
                  setCustomCol('');
                }}
              >
                {ECR_COLUMN_PRESETS.map((p) => (
                  <option key={p.id} value={p.column}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: 12,
                padding: '0.85rem',
                marginBottom: '0.9rem',
                fontSize: '0.84rem',
                color: '#14532d',
                lineHeight: 1.5,
              }}
            >
              <strong>Zero Script / Zero Setup:</strong>
              <ol style={{ margin: '0.35rem 0 0', paddingLeft: '1.15rem' }}>
                <li>Click <strong>Copy Scores Column</strong> below.</li>
                <li>Open your eCR Google Sheet (<strong>{sheetName}</strong> tab).</li>
                <li>
                  Click cell <strong>{targetColumn}9</strong> and press <strong>Ctrl+V</strong> (Paste).
                </li>
              </ol>
            </div>

            {copiedScores && (
              <div
                className="alert-box"
                style={{
                  background: '#dcfce7',
                  color: '#14532d',
                  border: '1px solid #86efac',
                  marginBottom: '0.8rem',
                }}
              >
                <CheckCircle2 size={16} />
                <span>
                  {copiedScores === 'col'
                    ? `Copied ${results.length} score(s)! Click ${targetColumn}9 in your eCR and press Ctrl+V.`
                    : `Copied LRN + Name + Score for ${results.length} student(s)!`}
                </span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={results.length === 0}
                onClick={() => handleCopyForEcr('table')}
              >
                <Copy size={14} />
                <span>Copy LRN + Name + Score</span>
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={results.length === 0}
                onClick={() => handleCopyForEcr('col')}
              >
                <Copy size={14} />
                <span>Copy Scores Column ({targetColumn}9)</span>
              </button>
            </div>
          </div>
        ) : (
          <>
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.85rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyScript}>
            <Copy size={14} />
            <span>{copiedScript ? 'Apps Script Copied!' : 'Copy Google Apps Script Code'}</span>
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => setShowScriptCode((v) => !v)}
          >
            <Code2 size={14} />
            <span>{showScriptCode ? 'Hide Code' : 'View Script Code'}</span>
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => setShowGuide((v) => !v)}
          >
            <HelpCircle size={14} />
            <span>{showGuide ? 'Hide Setup Guide' : '1-Time Setup Guide'}</span>
          </button>
        </div>

        {(showGuide || !isCurrentScopeLinked) && (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: 12,
              padding: '0.85rem',
              marginBottom: '0.95rem',
              fontSize: '0.83rem',
              color: '#14532d',
            }}
          >
            <strong>1-Time Setup (30 seconds per eCR file):</strong>
            <ol style={{ margin: '0.4rem 0 0', paddingLeft: '1.15rem', lineHeight: 1.55 }}>
              <li>Open your eCR in <strong>Google Sheets</strong>.</li>
              <li>Click <strong>Extensions &rarr; Apps Script</strong>.</li>
              <li>Delete existing code, click <strong>Copy Google Apps Script Code</strong> above, paste it, and click <strong>Save</strong>.</li>
              <li>
                Click <strong>Deploy &rarr; New deployment &rarr; Web app</strong> (Execute as:{' '}
                <em>Me</em>, Who has access: <em>Anyone</em>), then paste the Web App URL below.
              </li>
            </ol>
          </div>
        )}

        {showScriptCode && (
          <div style={{ marginBottom: '0.95rem' }}>
            <textarea
              readOnly
              rows={8}
              className="input mono-num"
              value={KEYPOP_ECR_APPS_SCRIPT}
              onFocus={(e) => e.currentTarget.select()}
              style={{ fontSize: '0.74rem', lineHeight: 1.4, background: '#0f172a', color: '#e2e8f0' }}
            />
          </div>
        )}

        <form onSubmit={handleRequestSync}>
          {isCurrentScopeLinked && !showUrlEditor ? (
            <div
              style={{
                background: '#f0fdf4',
                border: '1px solid #86efac',
                borderRadius: 12,
                padding: '0.75rem 0.9rem',
                marginBottom: '0.85rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.6rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#14532d', fontSize: '0.85rem', fontWeight: 700 }}>
                <CheckCircle2 size={17} style={{ color: '#15803d', flexShrink: 0 }} />
                <span>
                  {selectedSection === 'ALL'
                    ? linkedSectionsCount > 0
                      ? `Apps Script Linked (${linkedSectionsCount} section${linkedSectionsCount === 1 ? '' : 's'} ready to auto-route)`
                      : 'Default Google Apps Script Linked ✓'
                    : `${selectedSection} — Google Apps Script Linked ✓`}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setShowUrlEditor(true)}
              >
                <Edit2 size={12} />
                <span>Change URL</span>
              </button>
            </div>
          ) : (
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <label htmlFor="ecr-url" style={{ margin: 0 }}>
                  eCR Google Apps Script Web App URL *
                </label>
                {isCurrentScopeLinked && (
                  <button
                    type="button"
                    className="btn btn-outline btn-xs"
                    onClick={() => setShowUrlEditor(false)}
                  >
                    Done Editing
                  </button>
                )}
              </div>
              <input
                id="ecr-url"
                className="input"
                type="url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value={scriptUrl}
                onChange={(e) => setScriptUrl(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="ecr-preset">Target Assessment Column</label>
            <select
              id="ecr-preset"
              className="input"
              value={presetCol}
              onChange={(e) => {
                setPresetCol(e.target.value);
                setCustomCol('');
              }}
            >
              {ECR_COLUMN_PRESETS.map((p) => (
                <option key={p.id} value={p.column}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <div className="field">
              <label htmlFor="ecr-tab">Sheet / Term Tab (Optional)</label>
              <input
                id="ecr-tab"
                list="ecr-tab-list"
                className="input"
                type="text"
                placeholder="e.g., T1, T2, Q1 (blank = 1st tab)"
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
              />
              <datalist id="ecr-tab-list">
                {ECR_TERM_TABS.map((t) => (
                  <option key={t} value={t} />
                ))}
                <option value="Q1" />
                <option value="Q2" />
                <option value="Q3" />
                <option value="Q4" />
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="ecr-custom-col">Or Custom Column</label>
              <input
                id="ecr-custom-col"
                className="input mono-num"
                type="text"
                maxLength={4}
                placeholder={`Default: ${presetCol}`}
                value={customCol}
                onChange={(e) => setCustomCol(e.target.value)}
              />
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', marginBottom: '0.9rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={updateHps}
              onChange={(e) => setUpdateHps(e.target.checked)}
            />
            <span>Also set Highest Possible Score in Row 8 to <strong>{quiz.questionCount}</strong></span>
          </label>

          {error && (
            <div className="alert-box alert-error" style={{ marginBottom: '0.8rem' }}>
              <span>{error}</span>
            </div>
          )}

          {confirmingSync && (
            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #93c5fd',
                borderRadius: 12,
                padding: '0.9rem 1rem',
                marginBottom: '0.9rem',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#1e3a8a', marginBottom: '0.3rem' }}>
                Do you want to sync to eCR now?
              </div>
              <p style={{ margin: '0 0 0.7rem', fontSize: '0.84rem', color: '#1e40af', lineHeight: 1.45 }}>
                This will push <strong>{scopedResults.length}</strong> score(s) from{' '}
                <strong>{quiz.name}</strong> (
                <strong>{selectedSection === 'ALL' ? 'All Sections' : selectedSection}</strong>) to{' '}
                <strong>{sheetName.trim() || '1st Tab'}</strong>, Column <strong>{targetColumn}</strong>.
              </p>
              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setConfirmingSync(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleConfirmAndSync()}
                >
                  <Send size={14} />
                  <span>Yes, Sync Now</span>
                </button>
              </div>
            </div>
          )}

          {syncResult && (
            <div
              style={{
                background: '#dcfce7',
                color: '#14532d',
                border: '2px solid #22c55e',
                borderRadius: 14,
                padding: '1rem',
                marginBottom: '0.9rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, fontSize: '0.98rem' }}>
                <CheckCircle2 size={20} style={{ color: '#15803d', flexShrink: 0 }} />
                <span>Sync Complete! Scores Saved to eCR</span>
              </div>
              <div style={{ fontSize: '0.86rem', lineHeight: 1.45 }}>
                Successfully synced <strong>{syncResult.updated}</strong> score(s) to{' '}
                <strong>{syncResult.sheetName}</strong> (Column <strong>{targetColumn}</strong>).
              </div>
              {syncResult.unmatchedCount > 0 && (
                <div style={{ fontSize: '0.8rem', color: '#92400e', background: '#fef3c7', padding: '0.45rem 0.65rem', borderRadius: 8 }}>
                  <strong>{syncResult.unmatchedCount} unmatched student(s):</strong>{' '}
                  {(syncResult.unmatched ?? []).join(', ')}
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.2rem' }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                  Done / OK
                </button>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button type="submit" className="btn btn-primary" disabled={syncing}>
              {syncing ? <Loader2 size={15} className="spin-icon" /> : <Send size={15} />}
              <span>{syncing ? 'Syncing…' : 'Push Scores to eCR'}</span>
            </button>
          </div>
        </form>
          </>
        )}
      </div>
    </div>
  );
}
