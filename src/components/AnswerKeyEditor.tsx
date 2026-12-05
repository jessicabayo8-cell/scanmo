import { ClipboardPaste, RotateCcw, Sparkles, Upload } from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { getQuestionOptions, getSectionForQuestion } from '../config/testSections';
import {
  AnswerKey,
  AnswerOption,
  QUESTION_COUNT_OPTIONS,
  QuestionCount,
  TestSection,
} from '../types';
import { extractAnswerKeyFromFile, parseAnswerKeyFromText } from '../utils/documentParser';

const PATTERN: AnswerOption[] = [
  'A', 'C', 'B', 'D', 'A', 'B', 'D', 'C', 'A', 'B',
  'C', 'D', 'A', 'C', 'B', 'D', 'A', 'D', 'B', 'C',
];

export function generateSampleAnswerKey(
  questionCount: QuestionCount,
  includeOptionE = false,
  sections?: TestSection[],
): AnswerKey {
  const key: AnswerKey = {};
  for (let q = 1; q <= questionCount; q++) {
    const opts = getQuestionOptions(q, includeOptionE, sections);
    const candidate = PATTERN[(q - 1) % PATTERN.length];
    key[q] = opts.includes(candidate) ? candidate : opts[(q - 1) % opts.length];
  }
  return key;
}

export function createEmptyAnswerKey(questionCount: QuestionCount): AnswerKey {
  const key: AnswerKey = {};
  for (let q = 1; q <= questionCount; q++) {
    key[q] = null;
  }
  return key;
}

interface AnswerKeyEditorProps {
  questionCount: QuestionCount;
  onChangeQuestionCount: (nextCount: QuestionCount) => void;
  answerKey: AnswerKey;
  onChange: (nextKey: AnswerKey) => void;
  hideQuestionCountSelector?: boolean;
  includeOptionE?: boolean;
  onChangeIncludeOptionE?: (includeE: boolean) => void;
  sections?: TestSection[];
}

export function AnswerKeyEditor({
  questionCount,
  onChangeQuestionCount,
  answerKey,
  onChange,
  hideQuestionCountSelector = false,
  includeOptionE = false,
  onChangeIncludeOptionE,
  sections,
}: AnswerKeyEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingKey, setUploadingKey] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importMsg, setImportMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  let setCount = 0;
  for (let q = 1; q <= questionCount; q++) {
    if (answerKey[q]) setCount++;
  }
  const isReady = setCount === questionCount;

  const handleToggle = (question: number, option: AnswerOption) => {
    onChange({
      ...answerKey,
      [question]: answerKey[question] === option ? null : option,
    });
  };

  const applyParsedKey = (
    parsedKey: AnswerKey,
    matchedCount: number,
    sourceLabel: string,
  ) => {
    if (matchedCount === 0) {
      setImportMsg({
        type: 'err',
        text: `No numbered answers (e.g. 1. A 2. B) found in ${sourceLabel}.`,
      });
      return;
    }
    const merged: AnswerKey = { ...answerKey };
    for (let q = 1; q <= questionCount; q++) {
      if (parsedKey[q]) {
        const opts = getQuestionOptions(q, includeOptionE, sections);
        if (opts.includes(parsedKey[q]!)) {
          merged[q] = parsedKey[q];
        }
      }
    }
    onChange(merged);
    setImportMsg({
      type: 'ok',
      text: `Loaded ${matchedCount} answer(s) from ${sourceLabel}!`,
    });
  };

  const handleUploadAnswerKey = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingKey(true);
    setImportMsg(null);
    try {
      const { key, matchedCount } = await extractAnswerKeyFromFile(
        file,
        questionCount,
        includeOptionE,
      );
      applyParsedKey(key, matchedCount, file.name);
    } catch (err) {
      setImportMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not read answer key file.',
      });
    } finally {
      setUploadingKey(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyPaste = () => {
    if (!pasteText.trim()) return;
    const { key, matchedCount } = parseAnswerKeyFromText(
      pasteText,
      questionCount,
      includeOptionE,
    );
    applyParsedKey(key, matchedCount, 'pasted text');
    if (matchedCount > 0) {
      setShowPasteBox(false);
      setPasteText('');
    }
  };

  return (
    <aside className="card">
      <div className="card-title">
        <span>Answer Key (Q1–Q{questionCount})</span>
        <span className={`badge ${isReady ? 'badge-green' : 'badge-amber'}`}>
          {isReady ? 'Ready' : `${setCount}/${questionCount} Set`}
        </span>
      </div>

      {!hideQuestionCountSelector && (
        <div className="field" style={{ marginBottom: '0.75rem' }}>
          <label>Test Length</label>
          <div className="seg-control" role="group" aria-label="Test item count">
            {QUESTION_COUNT_OPTIONS.map((count) => (
              <button
                key={count}
                type="button"
                className={`seg-btn ${questionCount === count ? 'active' : ''}`}
                onClick={() => onChangeQuestionCount(count)}
              >
                {count} Items
              </button>
            ))}
          </div>
        </div>
      )}

      {onChangeIncludeOptionE && (
        <div className="field" style={{ marginBottom: '0.75rem' }}>
          <label>Answer Choices</label>
          <div
            className="seg-control"
            style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
            role="group"
            aria-label="Answer choices A to D or A to E"
          >
            <button
              type="button"
              className={`seg-btn ${!includeOptionE ? 'active' : ''}`}
              onClick={() => onChangeIncludeOptionE(false)}
            >
              A – D (4)
            </button>
            <button
              type="button"
              className={`seg-btn ${includeOptionE ? 'active' : ''}`}
              onClick={() => onChangeIncludeOptionE(true)}
            >
              A – E (5)
            </button>
          </div>
        </div>
      )}

      {/* Upload or Paste Answer Key (.docx, .xlsx, .pdf, .csv) */}
      <div
        style={{
          background: '#f0fdf4',
          border: '1px solid #bbf7d0',
          borderRadius: 10,
          padding: '0.65rem 0.75rem',
          marginBottom: '0.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
        }}
      >
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.xlsx,.xls,.pdf,.csv,.txt"
            style={{ display: 'none' }}
            onChange={(e) => void handleUploadAnswerKey(e)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={uploadingKey}
            onClick={() => fileInputRef.current?.click()}
            style={{ flex: 1 }}
            title="Upload .docx, .xlsx, .pdf, or .csv (e.g. 1. A 2. B)"
          >
            <Upload size={14} />
            <span>{uploadingKey ? 'Reading Key…' : 'Upload Key (.docx/.xlsx/.pdf)'}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setShowPasteBox((v) => !v)}
            title="Paste answer key text like 1. A 2. B 3. C"
          >
            <ClipboardPaste size={14} />
            <span>Paste</span>
          </button>
        </div>

        {showPasteBox && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <textarea
              className="input"
              rows={3}
              placeholder="Paste answer key here (e.g. 1. A  2. B  3. C  4. D ...)"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              style={{ fontSize: '0.82rem', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => setShowPasteBox(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={handleApplyPaste}
              >
                Apply Answers
              </button>
            </div>
          </div>
        )}

        {importMsg && (
          <div
            style={{
              fontSize: '0.78rem',
              fontWeight: 700,
              color: importMsg.type === 'ok' ? '#166534' : '#b91c1c',
            }}
          >
            {importMsg.text}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() => onChange(generateSampleAnswerKey(questionCount, includeOptionE, sections))}
          style={{ flex: 1 }}
        >
          <Sparkles size={14} />
          <span>Load Sample Key</span>
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onChange(createEmptyAnswerKey(questionCount))}
          title="Clear all answer key selections"
        >
          <RotateCcw size={14} />
          <span>Clear</span>
        </button>
      </div>

      <div className="key-grid" role="group" aria-label={`Answer key questions 1 to ${questionCount}`}>
        {Array.from({ length: questionCount }, (_, idx) => {
          const q = idx + 1;
          const selected = answerKey[q] ?? null;
          const qOpts = getQuestionOptions(q, includeOptionE, sections);
          const sec = getSectionForQuestion(q, sections);
          const showSecHeader = sec && sec.startQuestion === q;
          return (
            <div key={q}>
              {showSecHeader && (
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    color: 'var(--accent)',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    padding: '0.35rem 0.25rem 0.15rem',
                  }}
                >
                  {sec.title}
                </div>
              )}
              <div className="key-row">
                <span className="key-q-num">Q{q}</span>
                <div className="key-options">
                  {qOpts.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`key-opt-btn ${selected === opt ? 'selected' : ''}`}
                      aria-pressed={selected === opt}
                      onClick={() => handleToggle(q, opt)}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
