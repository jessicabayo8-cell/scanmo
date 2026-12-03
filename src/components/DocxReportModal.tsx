import { Download, FileText, Image as ImageIcon, Trash2, X } from 'lucide-react';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { AnswerKey, QuestionCount, SavedScanResult } from '../types';
import { buildMpsLmsDocxBlob, DocxImageAsset } from '../utils/docxExport';
import { buildAllSectionsMpsLms } from '../utils/mpsLmsReport';

interface DocxReportModalProps {
  quizName: string;
  subject?: string;
  gradeLevel?: string;
  questionCount: QuestionCount;
  answerKey: AnswerKey;
  results: SavedScanResult[];
  initialSection?: string;
  teacherId?: string;
  onClose: () => void;
}

async function readBannerImageFile(file: File): Promise<DocxImageAsset> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawUrl;
  });

  const maxW = 1400;
  const scale = img.width > maxW ? maxW / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: rawUrl, width: img.width, height: img.height };

  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  if (!isPng) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.92);
  return { dataUrl, width: w, height: h };
}

export function DocxReportModal({
  quizName,
  subject,
  gradeLevel,
  questionCount,
  answerKey,
  results,
  initialSection = 'ALL',
  teacherId = 'default',
  onClose,
}: DocxReportModalProps) {
  const headerKey = `keypop.docxHeaderFooter.${teacherId}`;
  const savedCfg = (() => {
    try {
      const raw = localStorage.getItem(headerKey);
      return raw
        ? (JSON.parse(raw) as {
            headerLine1?: string;
            headerLine2?: string;
            footerText?: string;
            headerImage?: DocxImageAsset | null;
            footerImage?: DocxImageAsset | null;
          })
        : {};
    } catch {
      return {};
    }
  })();

  const [selectedSection, setSelectedSection] = useState<string>(initialSection);
  const [headerLine1, setHeaderLine1] = useState<string>(
    savedCfg.headerLine1 ?? 'Department of Education',
  );
  const [headerLine2, setHeaderLine2] = useState<string>(savedCfg.headerLine2 ?? '');
  const [footerText, setFooterText] = useState<string>(
    savedCfg.footerText ?? 'Prepared via KeyPop • Assessment & Item Analysis Report',
  );
  const [headerImage, setHeaderImage] = useState<DocxImageAsset | null>(
    savedCfg.headerImage ?? null,
  );
  const [footerImage, setFooterImage] = useState<DocxImageAsset | null>(
    savedCfg.footerImage ?? null,
  );

  const hdrInputRef = useRef<HTMLInputElement | null>(null);
  const ftrInputRef = useRef<HTMLInputElement | null>(null);

  const { overall, sections } = useMemo(
    () => buildAllSectionsMpsLms(results, questionCount, answerKey),
    [results, questionCount, answerKey],
  );

  const exportSections =
    selectedSection === 'ALL'
      ? sections
      : sections.filter((s) => s.sectionName === selectedSection);

  const activePreview =
    selectedSection === 'ALL'
      ? overall
      : sections.find((s) => s.sectionName === selectedSection) ?? overall;

  const persistConfig = (
    nextHdrImg: DocxImageAsset | null,
    nextFtrImg: DocxImageAsset | null,
  ) => {
    const payload = {
      headerLine1: headerLine1.trim(),
      headerLine2: headerLine2.trim(),
      footerText: footerText.trim(),
      headerImage: nextHdrImg,
      footerImage: nextFtrImg,
    };
    try {
      localStorage.setItem(headerKey, JSON.stringify(payload));
    } catch {
      // ignore storage quota
    }
    if (teacherId && teacherId !== 'default') {
      void fetch(`/api/sync?userId=${encodeURIComponent(teacherId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docxHeaderFooter: payload }),
      }).catch(() => {});
    }
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'header' | 'footer',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const asset = await readBannerImageFile(file);
      if (target === 'header') {
        setHeaderImage(asset);
        persistConfig(asset, footerImage);
      } else {
        setFooterImage(asset);
        persistConfig(headerImage, asset);
      }
    } catch {
      // ignore invalid file
    }
  };

  const handleDownloadDocx = () => {
    persistConfig(headerImage, footerImage);

    const blob = buildMpsLmsDocxBlob({
      quizName,
      subject,
      gradeLevel,
      questionCount,
      sections: exportSections.length > 0 ? exportSections : [overall],
      overall: selectedSection === 'ALL' ? overall : undefined,
      headerFooter: {
        headerLine1: headerLine1.trim(),
        headerLine2: headerLine2.trim(),
        footerText: footerText.trim(),
        headerImage,
        footerImage,
      },
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = `${quizName}-${selectedSection === 'ALL' ? 'All-Sections' : selectedSection}`
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-');
    link.href = url;
    link.download = `${safeName}-MPS-LMS-A4.docx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="MPS & LMS A4 DOCX Report"
      onClick={onClose}
    >
      <div
        className="card"
        style={{ maxWidth: 620, width: '94%', maxHeight: '88vh', overflowY: 'auto', padding: '1.25rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={20} style={{ color: '#15803d' }} />
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
              MPS &amp; Least Mastered Skills (A4 DOCX)
            </h3>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Section Picker */}
        <div className="field">
          <label htmlFor="docx-sec">Section Scope</label>
          <select
            id="docx-sec"
            className="input"
            value={selectedSection}
            onChange={(e) => setSelectedSection(e.target.value)}
          >
            <option value="ALL">All Sections ({sections.length}) — Full Breakdown</option>
            {sections.map((s) => (
              <option key={s.sectionName} value={s.sectionName}>
                {s.sectionName} (MPS: {s.mps.toFixed(2)}% • N={s.studentCount})
              </option>
            ))}
          </select>
        </div>

        {/* Live MPS + Auto-Detected LMS Preview */}
        <div
          style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: 12,
            padding: '0.85rem',
            marginBottom: '0.9rem',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.5rem', textAlign: 'center', marginBottom: '0.75rem' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>STUDENTS</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.studentCount}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>MEAN</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.meanScore.toFixed(2)}</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#15803d', fontWeight: 800 }}>MPS</div>
              <strong style={{ fontSize: '1.15rem', color: '#15803d' }}>{activePreview.mps.toFixed(2)}%</strong>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>PASS &ge;75%</div>
              <strong style={{ fontSize: '1.15rem', color: '#0f172a' }}>{activePreview.passingRate.toFixed(0)}%</strong>
            </div>
          </div>

          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.35rem' }}>
            Auto-Detected Least Mastered Items (LMS):
          </div>
          {activePreview.studentCount === 0 ? (
            <div style={{ fontSize: '0.82rem', color: '#64748b' }}>No scanned papers yet.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {activePreview.leastMasteredItems.slice(0, 8).map((it) => (
                <span
                  key={it.question}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    borderRadius: 8,
                    padding: '0.2rem 0.5rem',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                  }}
                >
                  Item #{it.question} ({it.masteryPercent.toFixed(0)}%)
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Custom Header & Footer Images + Text for A4 DOCX */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.85rem', marginBottom: '0.9rem' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#0f172a', marginBottom: '0.6rem' }}>
            Document Header &amp; Footer (A4 Size)
          </div>

          {/* Header & Footer Image Uploaders */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.65rem', marginBottom: '0.75rem' }}>
            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Header Image (.png / .jpg / .jpeg)
              </div>
              {headerImage ? (
                <div>
                  <img
                    src={headerImage.dataUrl}
                    alt="Header Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => hdrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setHeaderImage(null);
                        persistConfig(null, footerImage);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => hdrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Header Image</span>
                </button>
              )}
              <input
                ref={hdrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'header')}
              />
            </div>

            <div style={{ border: '1px dashed var(--border-strong)', borderRadius: 10, padding: '0.65rem', background: 'var(--bg-subtle)' }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.4rem' }}>
                Footer Image (.png / .jpg / .jpeg)
              </div>
              {footerImage ? (
                <div>
                  <img
                    src={footerImage.dataUrl}
                    alt="Footer Preview"
                    style={{ width: '100%', maxHeight: 68, objectFit: 'contain', background: '#fff', borderRadius: 6, marginBottom: '0.4rem' }}
                  />
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => ftrInputRef.current?.click()}>
                      Change
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setFooterImage(null);
                        persistConfig(headerImage, null);
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" className="btn btn-soft btn-sm" onClick={() => ftrInputRef.current?.click()}>
                  <ImageIcon size={14} />
                  <span>Upload Footer Image</span>
                </button>
              )}
              <input
                ref={ftrInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => void handleImageUpload(e, 'footer')}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="docx-h1">Header Line 1 (Optional Text)</label>
            <input
              id="docx-h1"
              className="input"
              type="text"
              placeholder="e.g., Department of Education • Sample High School"
              value={headerLine1}
              onChange={(e) => setHeaderLine1(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="docx-h2">Header Line 2 (Optional Text)</label>
            <input
              id="docx-h2"
              className="input"
              type="text"
              placeholder="e.g., English 9 • SY 2026–2027 • Randy A. de Guzman"
              value={headerLine2}
              onChange={(e) => setHeaderLine2(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="docx-ft">Footer Text (Optional Text)</label>
            <input
              id="docx-ft"
              className="input"
              type="text"
              placeholder="e.g., Prepared by: Randy A. de Guzman"
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={results.length === 0}
            onClick={handleDownloadDocx}
          >
            <Download size={16} />
            <span>Download A4 DOCX</span>
          </button>
        </div>
      </div>
    </div>
  );
}
