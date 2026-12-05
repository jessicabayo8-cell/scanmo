import { CheckCircle2, Copy, FileSpreadsheet, HelpCircle, Loader2, LogIn, Send, X } from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { EcrSectionLink, Quiz, SavedScanResult } from '../types';
import { ECR_COLUMN_PRESETS, ECR_TERM_TABS, KEYPOP_ECR_APPS_SCRIPT } from '../utils/ecrAppsScript';
import {
  extractSpreadsheetId,
  requestGoogleSheetsAccessToken,
  syncScoresDirectToGoogleSheet,
} from '../utils/googleSheetsDirect';

interface EcrSyncModalProps {
  quiz: Quiz;
  teacherId?: string;
  results: SavedScanResult[];
  activeSectionFilter: string;
  onClose: () => void;
}

export function EcrSyncModal({
  quiz,
  teacherId = 'default',
  results,
  activeSectionFilter,
  onClose,
}: EcrSyncModalProps) {
  const storageKey = `keypop.ecrUrl.${teacherId}`;
  const sheetUrlStorageKey = `keypop.ecrSheetUrl.${teacherId}`;
  const sectionLinksStorageKey = `keypop.ecrSectionLinks.${teacherId}`;
  const clientIdStorageKey = 'keypop.googleClientId';
  const envClientId =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_GOOGLE_CLIENT_ID?.trim() ??
    '';

  const [ecrSectionLinks, setEcrSectionLinks] = useState<Record<string, EcrSectionLink>>(() => {
    try {
      const raw = localStorage.getItem(sectionLinksStorageKey);
      return raw ? (JSON.parse(raw) as Record<string, EcrSectionLink>) : {};
    } catch {
      return {};
    }
  });
  const [defaultSheetUrl, setDefaultSheetUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(sheetUrlStorageKey) ?? '';
    } catch {
      return '';
    }
  });
  const [defaultScriptUrl, setDefaultScriptUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(storageKey) ?? '';
    } catch {
      return '';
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
  const [syncMode, setSyncMode] = useState<'direct' | 'copy' | 'script'>('direct');
  const [sheetUrl, setSheetUrl] = useState<string>(() => {
    const sec = activeSectionFilter && activeSectionFilter !== 'ALL' ? activeSectionFilter : '';
    const secLink = sec ? ecrSectionLinks[sec]?.sheetUrl : '';
    return secLink || defaultSheetUrl;
  });

  useEffect(() => {
    if (!teacherId || teacherId === 'default') return;
    let cancelled = false;
    fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const dSheet = typeof data.ecrSheetUrl === 'string' ? data.ecrSheetUrl : '';
        const dScript = typeof data.ecrScriptUrl === 'string' ? data.ecrScriptUrl : '';
        const sLinks =
          data.ecrSectionLinks && typeof data.ecrSectionLinks === 'object'
            ? (data.ecrSectionLinks as Record<string, EcrSectionLink>)
            : {};
        setDefaultSheetUrl(dSheet);
        setDefaultScriptUrl(dScript);
        setEcrSectionLinks(sLinks);
        const secLink = selectedSection !== 'ALL' ? sLinks[selectedSection] : undefined;
        if (secLink?.sheetUrl || dSheet) setSheetUrl(secLink?.sheetUrl || dSheet);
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
    if (sec === 'ALL') {
      setSheetUrl(defaultSheetUrl);
      setScriptUrl(defaultScriptUrl);
    } else {
      const link = ecrSectionLinks[sec];
      setSheetUrl(link?.sheetUrl || defaultSheetUrl);
      setScriptUrl(link?.scriptUrl || defaultScriptUrl);
    }
  };
  const [customClientId, setCustomClientId] = useState<string>(() => {
    try {
      return localStorage.getItem(clientIdStorageKey) ?? '';
    } catch {
      return '';
    }
  });
  const [copiedScores, setCopiedScores] = useState<'col' | 'table' | null>(null);
  const [sheetName, setSheetName] = useState<string>('T2');
  const [presetCol, setPresetCol] = useState<string>('AC');
  const [customCol, setCustomCol] = useState<string>('');
  const [updateHps, setUpdateHps] = useState<boolean>(true);
  const [showGuide, setShowGuide] = useState<boolean>(() => !scriptUrl.trim());
  const [copiedScript, setCopiedScript] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<{
    sheetName: string;
    updated: number;
    unmatchedCount: number;
    unmatched?: string[];
  } | null>(null);

  const targetColumn = (customCol.trim() || presetCol).toUpperCase();

  const handleCopyScript = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(KEYPOP_ECR_APPS_SCRIPT);
    }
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
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedScores(kind);
    window.setTimeout(() => setCopiedScores(null), 3500);
  };

  const persistLinkForCurrentScope = (kind: 'sheet' | 'script', urlVal: string) => {
    const clean = urlVal.trim();
    if (!clean) return;
    if (selectedSection === 'ALL') {
      if (kind === 'sheet') {
        setDefaultSheetUrl(clean);
        try { localStorage.setItem(sheetUrlStorageKey, clean); } catch {}
        if (teacherId && teacherId !== 'default') {
          void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ecrSheetUrl: clean }),
          }).catch(() => {});
        }
      } else {
        setDefaultScriptUrl(clean);
        try { localStorage.setItem(storageKey, clean); } catch {}
        if (teacherId && teacherId !== 'default') {
          void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ecrScriptUrl: clean }),
          }).catch(() => {});
        }
      }
      return;
    }

    const nextMap: Record<string, EcrSectionLink> = {
      ...ecrSectionLinks,
      [selectedSection]: {
        ...(ecrSectionLinks[selectedSection] ?? {}),
        ...(kind === 'sheet' ? { sheetUrl: clean } : { scriptUrl: clean }),
      },
    };
    setEcrSectionLinks(nextMap);
    try {
      localStorage.setItem(sectionLinksStorageKey, JSON.stringify(nextMap));
    } catch {
      // ignore
    }
    if (teacherId && teacherId !== 'default') {
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ecrSectionLinks: nextMap }),
      }).catch(() => {});
    }
  };

  const handleDirectGoogleSync = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSyncResult(null);

    const effectiveClientId = envClientId || customClientId.trim();
    if (!effectiveClientId) {
      setError('Google Client ID is required (set VITE_GOOGLE_CLIENT_ID in Vercel or paste it below).');
      return;
    }

    if (scopedResults.length === 0) {
      setError('No scanned or submitted scores in the selected section yet.');
      return;
    }

    try {
      if (customClientId.trim()) {
        localStorage.setItem(clientIdStorageKey, customClientId.trim());
      }
    } catch {
      // ignore
    }

    // Build section -> spreadsheetId targets
    const targets: Array<{ label: string; spreadsheetId: string; list: SavedScanResult[] }> = [];
    if (selectedSection === 'ALL' && Object.keys(ecrSectionLinks).length > 0) {
      const bySec = new Map<string, SavedScanResult[]>();
      for (const r of scopedResults) {
        const sec = (r.quizClass || r.section || 'Unassigned').trim() || 'Unassigned';
        const arr = bySec.get(sec) ?? [];
        arr.push(r);
        bySec.set(sec, arr);
      }
      for (const [sec, list] of bySec.entries()) {
        const url = ecrSectionLinks[sec]?.sheetUrl || sheetUrl;
        const sid = extractSpreadsheetId(url);
        if (sid) targets.push({ label: sec, spreadsheetId: sid, list });
      }
    } else {
      const sid = extractSpreadsheetId(sheetUrl);
      if (sid) {
        persistLinkForCurrentScope('sheet', sheetUrl);
        targets.push({ label: selectedSection, spreadsheetId: sid, list: scopedResults });
      }
    }

    if (targets.length === 0) {
      setError('Paste a valid Google Sheets link (https://docs.google.com/spreadsheets/d/.../edit).');
      return;
    }

    setSyncing(true);
    try {
      const accessToken = await requestGoogleSheetsAccessToken(effectiveClientId);
      let totalUpdated = 0;
      let totalUnmatched = 0;
      const allUnmatched: string[] = [];
      let lastSheetName = sheetName.trim();

      for (const t of targets) {
        const rows = t.list.map((r) => ({
          lrn: r.lrn && r.lrn !== 'Online' ? r.lrn : '',
          fullName: r.fullName,
          firstName: r.firstName,
          lastName: r.lastName,
          score: r.score,
        }));
        const out = await syncScoresDirectToGoogleSheet({
          accessToken,
          spreadsheetId: t.spreadsheetId,
          sheetName: sheetName.trim(),
          targetColumn,
          hps: updateHps ? quiz.questionCount : undefined,
          hpsRow: 8,
          rows,
        });
        totalUpdated += out.updated;
        totalUnmatched += out.unmatchedCount;
        if (out.unmatched) allUnmatched.push(...out.unmatched);
        lastSheetName = out.sheetName;
      }

      setSyncResult({
        sheetName: targets.length > 1 ? `${lastSheetName} (${targets.length} sections)` : lastSheetName,
        updated: totalUpdated,
        unmatchedCount: totalUnmatched,
        unmatched: allUnmatched,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sheets sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSync = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSyncResult(null);

    if (scopedResults.length === 0) {
      setError('No scanned or submitted scores in the selected section yet.');
      return;
    }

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
        const u = (ecrSectionLinks[sec]?.scriptUrl || scriptUrl).trim();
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
        style={{ maxWidth: 520, width: '94%', maxHeight: '88vh', overflowY: 'auto', padding: '1.25rem' }}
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
                  Paste Google Sheet Links for All Sections (Auto-routed on Sync):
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
                      placeholder={`Sheet URL for ${sec}...`}
                      value={ecrSectionLinks[sec]?.sheetUrl ?? ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEcrSectionLinks((prev) => ({
                          ...prev,
                          [sec]: { sheetUrl: val, scriptUrl: prev[sec]?.scriptUrl ?? '' },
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

        <div className="seg-control" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '0.9rem' }}>
          <button
            type="button"
            className={`seg-btn ${syncMode === 'direct' ? 'active' : ''}`}
            onClick={() => { setSyncMode('direct'); setError(null); setSyncResult(null); }}
          >
            Google Sign-In
          </button>
          <button
            type="button"
            className={`seg-btn ${syncMode === 'copy' ? 'active' : ''}`}
            onClick={() => { setSyncMode('copy'); setError(null); setSyncResult(null); }}
          >
            Copy-Paste
          </button>
          <button
            type="button"
            className={`seg-btn ${syncMode === 'script' ? 'active' : ''}`}
            onClick={() => { setSyncMode('script'); setError(null); setSyncResult(null); }}
          >
            Apps Script
          </button>
        </div>

        {syncMode === 'direct' ? (
          <form onSubmit={handleDirectGoogleSync}>
            <div className="field">
              <label htmlFor="ecr-sheet-url">Paste Your eCR Google Sheet Link *</label>
              <input
                id="ecr-sheet-url"
                className="input"
                type="url"
                placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
              />
            </div>

            {!envClientId && (
              <div className="field">
                <label htmlFor="ecr-google-cid">
                  Google OAuth Client ID (Set <code>VITE_GOOGLE_CLIENT_ID</code> in Vercel to hide this)
                </label>
                <input
                  id="ecr-google-cid"
                  className="input"
                  type="text"
                  placeholder="1234567890-abc...apps.googleusercontent.com"
                  value={customClientId}
                  onChange={(e) => setCustomClientId(e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="ecr-direct-preset">Target Assessment Column</label>
              <select
                id="ecr-direct-preset"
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
                <label htmlFor="ecr-direct-tab">Sheet / Term Tab</label>
                <input
                  id="ecr-direct-tab"
                  list="ecr-tab-list"
                  className="input"
                  type="text"
                  placeholder="e.g., T1, T2, Q1"
                  value={sheetName}
                  onChange={(e) => setSheetName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="ecr-direct-col">Or Custom Column</label>
                <input
                  id="ecr-direct-col"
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

            {syncResult && (
              <div
                className="alert-box"
                style={{
                  background: '#dcfce7',
                  color: '#14532d',
                  border: '1px solid #86efac',
                  marginBottom: '0.8rem',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '0.25rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
                  <CheckCircle2 size={16} />
                  <span>
                    Synced {syncResult.updated} score(s) to {syncResult.sheetName} (Col {targetColumn})!
                  </span>
                </div>
                {syncResult.unmatchedCount > 0 && (
                  <div style={{ fontSize: '0.8rem', color: '#92400e' }}>
                    {syncResult.unmatchedCount} unmatched:{' '}
                    {(syncResult.unmatched ?? []).join(', ')}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn btn-primary" disabled={syncing}>
                {syncing ? <Loader2 size={15} className="spin-icon" /> : <LogIn size={15} />}
                <span>{syncing ? 'Syncing…' : 'Connect Google & Push Scores'}</span>
              </button>
            </div>
          </form>
        ) : syncMode === 'copy' ? (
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
        <button
          type="button"
          className="btn btn-soft btn-sm"
          style={{ marginBottom: '0.85rem' }}
          onClick={() => setShowGuide((v) => !v)}
        >
          <HelpCircle size={14} />
          <span>{showGuide ? 'Hide 1-Time Setup Guide' : 'Show 1-Time Google Sheet Setup'}</span>
        </button>

        {showGuide && (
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
            <ol style={{ margin: '0.4rem 0 0.65rem', paddingLeft: '1.15rem', lineHeight: 1.55 }}>
              <li>Open your eCR in <strong>Google Sheets</strong>.</li>
              <li>Click <strong>Extensions &rarr; Apps Script</strong>.</li>
              <li>Delete existing code, paste the script below, and click <strong>Save</strong>.</li>
              <li>
                Click <strong>Deploy &rarr; New deployment &rarr; Web app</strong> (Execute as:{' '}
                <em>Me</em>, Who has access: <em>Anyone</em>), then copy &amp; paste the Web App URL below.
              </li>
            </ol>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleCopyScript}>
              <Copy size={13} />
              <span>{copiedScript ? 'Apps Script Copied!' : 'Copy Google Apps Script'}</span>
            </button>
          </div>
        )}

        <form onSubmit={handleSync}>
          <div className="field">
            <label htmlFor="ecr-url">eCR Google Apps Script Web App URL *</label>
            <input
              id="ecr-url"
              className="input"
              type="url"
              placeholder="https://script.google.com/macros/s/.../exec"
              value={scriptUrl}
              onChange={(e) => setScriptUrl(e.target.value)}
            />
          </div>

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

          {syncResult && (
            <div
              className="alert-box"
              style={{
                background: '#dcfce7',
                color: '#14532d',
                border: '1px solid #86efac',
                marginBottom: '0.8rem',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: '0.25rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
                <CheckCircle2 size={16} />
                <span>
                  Synced {syncResult.updated} score(s) to {syncResult.sheetName} (Col {targetColumn})!
                </span>
              </div>
              {syncResult.unmatchedCount > 0 && (
                <div style={{ fontSize: '0.8rem', color: '#92400e' }}>
                  {syncResult.unmatchedCount} unmatched:{' '}
                  {(syncResult.unmatched ?? []).join(', ')}
                </div>
              )}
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
