import {
  ArrowLeft,
  BarChart2,
  BookOpen,
  Calendar,
  Camera,
  Edit3,
  Info,
  Layers,
  Tag,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { AnswerKey, Quiz, SavedScanResult, StudentRecord } from '../types';
import { AnswerKeyEditor } from './AnswerKeyEditor';
import { FullScreenScanner } from './FullScreenScanner';
import { QuizStatisticsCard } from './QuizStatisticsCard';
import { ResultsTable } from './ResultsTable';
import { ScanAndGrade } from './ScanAndGrade';

type QuizView = 'menu' | 'edit-key' | 'scan' | 'review' | 'analysis' | 'upload-scan';

interface QuizMenuProps {
  quiz: Quiz;
  results: SavedScanResult[];
  students: StudentRecord[];
  onBack: () => void;
  onUpdateAnswerKey: (quizId: string, key: AnswerKey) => void;
  onUpdateIncludeOptionE: (quizId: string, includeE: boolean) => void;
  onSaveResult: (result: SavedScanResult) => void;
  onUpsertStudent?: (student: StudentRecord) => void;
  onDeleteResult: (id: string) => void;
  onClearResults: (quizId: string) => void;
  onDeleteQuiz: (quizId: string) => void;
  onLoadSampleRoster: () => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function getQuizClasses(quiz: Quiz, results: SavedScanResult[]): string[] {
  const quizResults = results.filter((r) => r.testTitle === quiz.name);
  const sections = new Set<string>();
  for (const r of quizResults) {
    if (r.quizClass || r.section) sections.add(r.quizClass || r.section);
  }
  return Array.from(sections).sort();
}

export function QuizMenu({
  quiz,
  results,
  students,
  onBack,
  onUpdateAnswerKey,
  onUpdateIncludeOptionE,
  onSaveResult,
  onUpsertStudent,
  onDeleteResult,
  onClearResults,
  onDeleteQuiz,
  onLoadSampleRoster,
}: QuizMenuProps) {
  const [view, setView] = useState<QuizView>('menu');
  const [detailTab, setDetailTab] = useState<'details' | 'statistics'>('details');
  const [fsOpen, setFsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const quizResults = results.filter((r) => r.testTitle === quiz.name);
  const classes = getQuizClasses(quiz, results);
  const keyReadyCount = Object.values(quiz.answerKey).filter(Boolean).length;

  /* ─── Full-screen camera scanner overlay ─────────────────────────── */
  if (fsOpen) {
    return (
      <FullScreenScanner
        questionCount={quiz.questionCount}
        includeOptionE={Boolean(quiz.includeOptionE)}
        sections={quiz.sections}
        answerKey={quiz.answerKey}
        testTitle={quiz.name}
        students={students}
        onSaveResult={(r) => {
          onSaveResult({ ...r, testTitle: quiz.name });
        }}
        onUpsertStudent={onUpsertStudent}
        onExit={() => setFsOpen(false)}
      />
    );
  }

  /* ─── Edit Key sub-view ───────────────────────────────────────────── */
  if (view === 'edit-key') {
    return (
      <section>
        <div className="section-header no-print">
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Edit Key — {quiz.name}
          </h1>
        </div>
        <AnswerKeyEditor
          questionCount={quiz.questionCount}
          onChangeQuestionCount={() => {}}
          answerKey={quiz.answerKey}
          onChange={(next) => onUpdateAnswerKey(quiz.id, next)}
          hideQuestionCountSelector
          includeOptionE={Boolean(quiz.includeOptionE)}
          onChangeIncludeOptionE={(includeE) => onUpdateIncludeOptionE(quiz.id, includeE)}
          sections={quiz.sections}
        />
      </section>
    );
  }

  /* ─── Upload/Photo scan sub-view ─────────────────────────────────── */
  if (view === 'upload-scan') {
    return (
      <section>
        <div className="section-header no-print">
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Upload Scan — {quiz.name}
          </h1>
        </div>
        <ScanAndGrade
          questionCount={quiz.questionCount}
          includeOptionE={Boolean(quiz.includeOptionE)}
          sections={quiz.sections}
          onChangeIncludeOptionE={(includeE) => onUpdateIncludeOptionE(quiz.id, includeE)}
          onChangeQuestionCount={() => {}}
          answerKey={quiz.answerKey}
          onChangeAnswerKey={(next) => onUpdateAnswerKey(quiz.id, next)}
          testTitle={quiz.name}
          students={students}
          onLoadSampleRoster={onLoadSampleRoster}
          onSaveResult={(r) => onSaveResult({ ...r, testTitle: quiz.name })}
          onGoToResults={() => setView('review')}
        />
      </section>
    );
  }

  /* ─── Review Papers sub-view ─────────────────────────────────────── */
  if (view === 'review') {
    return (
      <section>
        <div className="section-header no-print" style={{ marginBottom: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Review Papers — {quiz.name}
          </h1>
        </div>
        <ResultsTable
          results={quizResults}
          questionCount={quiz.questionCount}
          quizName={quiz.name}
          answerKey={quiz.answerKey}
          onDeleteResult={onDeleteResult}
          onClearAll={() => onClearResults(quiz.id)}
          onGoToScanner={() => setFsOpen(true)}
        />
      </section>
    );
  }

  /* ─── Item Analysis sub-view ─────────────────────────────────────── */
  if (view === 'analysis') {
    return (
      <section>
        <div className="section-header no-print" style={{ marginBottom: '0.75rem' }}>
          <button type="button" className="btn btn-secondary" onClick={() => setView('menu')}>
            <ArrowLeft size={16} />
            <span>Back to Quiz</span>
          </button>
          <h1 className="section-title" style={{ flex: 1, textAlign: 'center' }}>
            Item Analysis — {quiz.name}
          </h1>
        </div>
        <QuizStatisticsCard
          results={quizResults}
          questionCount={quiz.questionCount}
          quizName={quiz.name}
          answerKey={quiz.answerKey}
        />
      </section>
    );
  }

  /* ─── Main Quiz Menu ─────────────────────────────────────────────── */
  return (
    <section className="quiz-menu-shell">
      {/* Top bar */}
      <div className="quiz-menu-topbar no-print">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
          <ArrowLeft size={16} />
          <span className="nav-label">Quizzes</span>
        </button>
        <h1 className="quiz-menu-title">Quiz Menu</h1>
        <div style={{ width: 80 }} />
      </div>

      {/* Detail / Statistics tabs */}
      <div className="quiz-menu-detail-tabs no-print">
        <button
          type="button"
          className={`quiz-detail-tab ${detailTab === 'details' ? 'active' : ''}`}
          onClick={() => setDetailTab('details')}
        >
          <Info size={15} />
          <span>DETAILS</span>
        </button>
        <button
          type="button"
          className={`quiz-detail-tab ${detailTab === 'statistics' ? 'active' : ''}`}
          onClick={() => setDetailTab('statistics')}
        >
          <BarChart2 size={15} />
          <span>STATISTICS</span>
        </button>
      </div>

      {/* Detail panel */}
      <div className="quiz-menu-info-card">
        {detailTab === 'details' ? (
          <div className="quiz-detail-grid">
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Name</span>
              <span className="quiz-detail-value quiz-detail-name">{quiz.name}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Classes</span>
              <span className="quiz-detail-value">
                {classes.length > 0 ? classes.join(', ') : <em style={{ opacity: 0.5 }}>None yet</em>}
              </span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Date</span>
              <span className="quiz-detail-value">
                <Calendar size={13} style={{ marginRight: 4 }} />
                {formatDate(quiz.createdAt)}
              </span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Papers</span>
              <span className="quiz-detail-value">{quizResults.length}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Questions</span>
              <span className="quiz-detail-value">{quiz.questionCount}</span>
            </div>
            <div className="quiz-detail-row">
              <span className="quiz-detail-label">Answer Key</span>
              <span className="quiz-detail-value">
                {keyReadyCount}/{quiz.questionCount} set
                {keyReadyCount < quiz.questionCount && (
                  <span className="badge badge-amber" style={{ marginLeft: 6 }}>Incomplete</span>
                )}
              </span>
            </div>
          </div>
        ) : (
          <div style={{ padding: '0.5rem 0' }}>
            {quizResults.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '1.5rem', opacity: 0.5, fontSize: '0.9rem' }}>
                No papers scanned yet.
              </div>
            ) : (
              <QuizStatisticsCard
                results={quizResults}
                questionCount={quiz.questionCount}
                quizName={quiz.name}
                answerKey={quiz.answerKey}
                compact
              />
            )}
          </div>
        )}
      </div>

      {/* Action buttons — ZipGrade style */}
      <div className="quiz-menu-actions">
        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('edit-key')}
        >
          <div className="quiz-action-icon"><Edit3 size={22} /></div>
          <span>EDIT KEY</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn quiz-action-primary"
          onClick={() => setFsOpen(true)}
        >
          <div className="quiz-action-icon"><Camera size={22} /></div>
          <span>SCAN PAPERS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('upload-scan')}
        >
          <div className="quiz-action-icon"><Layers size={22} /></div>
          <span>UPLOAD & SCAN</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('review')}
        >
          <div className="quiz-action-icon">
            <BookOpen size={22} />
            {quizResults.length > 0 && (
              <span className="quiz-action-badge">{quizResults.length}</span>
            )}
          </div>
          <span>REVIEW PAPERS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('analysis')}
        >
          <div className="quiz-action-icon"><BarChart2 size={22} /></div>
          <span>ITEM ANALYSIS</span>
        </button>

        <button
          type="button"
          className="quiz-action-btn"
          onClick={() => setView('review')}
        >
          <div className="quiz-action-icon"><Tag size={22} /></div>
          <span>TAG REPORT</span>
        </button>
      </div>

      {/* Danger zone */}
      <div className="quiz-danger-zone no-print">
        {!confirmDelete ? (
          <button
            type="button"
            className="btn btn-danger-ghost btn-sm"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={14} />
            <span>Delete Quiz</span>
          </button>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--red-text)', fontWeight: 600 }}>
              Delete "{quiz.name}" and all {quizResults.length} paper(s)?
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'var(--red-text)', color: '#fff', border: 'none' }}
              onClick={() => { onClearResults(quiz.id); onDeleteQuiz(quiz.id); onBack(); }}
            >
              <Trash2 size={13} />
              <span>Yes, Delete</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setConfirmDelete(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
