import { ChevronDown, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { AnswerKey, QuestionCount, SavedScanResult } from '../types';
import {
  ZipGradeCsvFormat,
  computeQuizStatistics,
  exportZipGradeCsv,
} from '../utils/zipgradeExport';

interface QuizStatisticsCardProps {
  results: SavedScanResult[];
  questionCount: QuestionCount;
  quizName: string;
  answerKey: AnswerKey;
  quizCreated?: string;
  compact?: boolean;
}

const CSV_FORMATS: Array<{ id: ZipGradeCsvFormat; label: string }> = [
  { id: 'full', label: 'Full Format (with student responses) - CSV' },
  { id: 'standard', label: 'Standard Format - CSV' },
  { id: 'item-analysis', label: 'Item Analysis - CSV' },
  { id: 'class-summary', label: 'Class / Section Summary - CSV' },
];

export function QuizStatisticsCard({
  results,
  questionCount,
  quizName,
  answerKey,
  quizCreated,
  compact: _compact = false,
}: QuizStatisticsCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const stats = computeQuizStatistics(results, questionCount);

  const handleExport = (format: ZipGradeCsvFormat) => {
    setMenuOpen(false);
    exportZipGradeCsv(format, results, quizName, questionCount, answerKey, quizCreated);
  };

  return (
    <div className="card">
      <div className="card-title" style={{ flexWrap: 'wrap' }}>
        <span style={{ color: '#1e3a8a', letterSpacing: '0.02em' }}>QUIZ STATISTICS</span>

        <div className="csv-dropdown-wrap">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={results.length === 0}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <FileSpreadsheet size={15} />
            <span>CSV</span>
            <ChevronDown size={14} />
          </button>

          {menuOpen && (
            <div className="csv-dropdown-menu" role="menu">
              {CSV_FORMATS.map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  className="csv-dropdown-item"
                  role="menuitem"
                  onClick={() => handleExport(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="stats-summary-grid">
        <div className="stats-kv">
          <span>Number of Papers:</span>
          <strong>{stats.paperCount}</strong>
        </div>
        <div className="stats-kv">
          <span>Number of Questions:</span>
          <strong>{stats.questionCount}</strong>
        </div>
        <div className="stats-kv">
          <span>Possible Points:</span>
          <strong>{stats.possiblePoints}</strong>
        </div>
      </div>

      <div className="table-wrap">
        <table className="stats-table">
        <thead>
          <tr>
            <th />
            <th>Score</th>
            <th>Percent</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Minimum</td>
            <td className="mono-num">{stats.paperCount ? stats.minScore : '—'}</td>
            <td className="mono-num">{stats.paperCount ? stats.minPercent.toFixed(1) : '—'}</td>
          </tr>
          <tr>
            <td>Maximum</td>
            <td className="mono-num">{stats.paperCount ? stats.maxScore : '—'}</td>
            <td className="mono-num">{stats.paperCount ? stats.maxPercent.toFixed(1) : '—'}</td>
          </tr>
          <tr>
            <td>Mean (Average)</td>
            <td className="mono-num">{stats.paperCount ? stats.avgScore.toFixed(2) : '—'}</td>
            <td className="mono-num">{stats.paperCount ? `${stats.avgPercent.toFixed(1)}%` : '—'}</td>
          </tr>
          <tr>
            <td>Median</td>
            <td className="mono-num">{stats.paperCount ? stats.medianScore.toFixed(2) : '—'}</td>
            <td className="mono-num">{stats.paperCount ? `${stats.medianPercent.toFixed(1)}%` : '—'}</td>
          </tr>
          <tr>
            <td>Mode</td>
            <td className="mono-num">{stats.paperCount ? stats.modeLabel : '—'}</td>
            <td className="mono-num">{stats.paperCount ? stats.modePercentLabel : '—'}</td>
          </tr>
          <tr>
            <td>Std. Dev. (SD)</td>
            <td className="mono-num">{stats.paperCount ? stats.stdDevScore.toFixed(2) : '—'}</td>
            <td className="mono-num">{stats.paperCount ? `${stats.stdDevPercent.toFixed(1)}%` : '—'}</td>
          </tr>
          <tr>
            <td>MPS (%)</td>
            <td className="mono-num">—</td>
            <td className="mono-num"><strong>{stats.paperCount ? `${stats.mps.toFixed(2)}%` : '—'}</strong></td>
          </tr>
        </tbody>
      </table>
      </div>
    </div>
  );
}
