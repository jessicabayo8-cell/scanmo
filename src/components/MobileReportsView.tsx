import { SavedScanResult } from '../types';

interface MobileReportsViewProps {
  results: SavedScanResult[];
  onOpenQuizResults: (testTitle: string) => void;
}

export function MobileReportsView({ results, onOpenQuizResults }: MobileReportsViewProps) {
  const recentScans = results.slice(0, 8);

  // Group results by exam title
  const examGroups = new Map<
    string,
    { title: string; count: number; totalPct: number; totalScore: number; totalItems: number }
  >();
  for (const r of results) {
    const existing = examGroups.get(r.testTitle) ?? {
      title: r.testTitle,
      count: 0,
      totalPct: 0,
      totalScore: 0,
      totalItems: r.total,
    };
    existing.count += 1;
    existing.totalPct += r.percentage;
    existing.totalScore += r.score;
    examGroups.set(r.testTitle, existing);
  }
  const examSummaryList = Array.from(examGroups.values());

  // Compute most missed items across all saved scans
  const itemMissMap = new Map<number, { questionNumber: number; wrong: number; total: number }>();
  for (const r of results) {
    for (const item of r.readouts) {
      const entry = itemMissMap.get(item.question) ?? {
        questionNumber: item.question,
        wrong: 0,
        total: 0,
      };
      entry.total += 1;
      if (item.status !== 'correct') {
        entry.wrong += 1;
      }
      itemMissMap.set(item.question, entry);
    }
  }
  const mostMissed = Array.from(itemMissMap.values())
    .filter((x) => x.total > 0 && x.wrong > 0)
    .sort((a, b) => b.wrong / b.total - a.wrong / a.total)
    .slice(0, 6);

  return (
    <section className="kp-reports-page" aria-label="Reports">
      {/* Card 1: Recent scans */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">Recent scans</h2>
        {recentScans.length === 0 ? (
          <p className="kp-report-empty">
            No scans yet. Scores you save after scanning show up here.
          </p>
        ) : (
          <div className="kp-report-list">
            {recentScans.map((r) => (
              <div key={r.id} className="kp-report-row">
                <div>
                  <strong>{r.fullName || `ID ${r.scanmoId || 'Unknown'}`}</strong>
                  <span>
                    {r.testTitle} &bull; {new Date(r.timestamp).toLocaleDateString()}
                  </span>
                </div>
                <div className="kp-report-score-pill">
                  {r.score}/{r.total} ({Math.round(r.percentage)}%)
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Card 2: Exam results */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">Exam results ({examSummaryList.length})</h2>
        {examSummaryList.length === 0 ? (
          <p className="kp-report-empty">
            No scores yet. Scan an exam to see its results here.
          </p>
        ) : (
          <div className="kp-report-list">
            {examSummaryList.map((g) => (
              <button
                key={g.title}
                type="button"
                className="kp-report-row kp-report-row-btn"
                onClick={() => onOpenQuizResults(g.title)}
              >
                <div style={{ textAlign: 'left' }}>
                  <strong>{g.title}</strong>
                  <span>{g.count} paper{g.count === 1 ? '' : 's'} scanned</span>
                </div>
                <div className="kp-report-avg">
                  Avg {Math.round(g.totalPct / g.count)}%
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Card 3: Most missed items */}
      <div className="kp-report-card">
        <h2 className="kp-report-card-title">Most missed items</h2>
        {mostMissed.length === 0 ? (
          <p className="kp-report-empty">
            Shows the items fewest students got right, once scores are saved.
          </p>
        ) : (
          <div className="kp-missed-grid">
            {mostMissed.map((m) => {
              const missPct = Math.round((m.wrong / m.total) * 100);
              return (
                <div key={m.questionNumber} className="kp-missed-chip">
                  <span className="kp-missed-q">Item #{m.questionNumber}</span>
                  <span className="kp-missed-pct">{missPct}% missed</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
