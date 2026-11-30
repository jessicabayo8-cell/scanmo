import { RotateCcw, Sparkles } from 'lucide-react';
import { getQuestionOptions, getSectionForQuestion } from '../config/testSections';
import {
  AnswerKey,
  AnswerOption,
  QUESTION_COUNT_OPTIONS,
  QuestionCount,
  TestSection,
} from '../types';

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
