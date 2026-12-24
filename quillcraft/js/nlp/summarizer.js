const STOPWORDS = new Set([
  'the', 'is', 'in', 'at', 'of', 'on', 'and', 'a', 'an', 'to', 'for', 'with',
  'by', 'from', 'as', 'that', 'this', 'it', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'but', 'or', 'if', 'then',
  'so', 'than', 'too', 'very', 'can', 'will', 'just', 'should', 'now', 'into',
  'about', 'over', 'after', 'before', 'between', 'their', 'they', 'them', 'there',
  'these', 'those', 'what', 'which', 'who', 'whom', 'when', 'where', 'why', 'how',
  'not', 'no', 'yes', 'all', 'any', 'both', 'each', 'more', 'most', 'other', 'some',
  'such', 'only', 'own', 'same', 'we', 'you', 'your', 'our', 'his', 'her', 'its'
]);

/**
 * Extractive summarizer using word frequency, sentence position, and length weighting.
 */
export function summarizeText(input, options = {}) {
  const { format = 'paragraph', ratio = 0.4 } = options;

  if (!input || !input.trim()) {
    return { summary: '', bullets: [], keywords: [], originalSentences: 0, keptSentences: 0 };
  }

  const sentences = input
    .replace(/\s+/g, ' ')
    .match(/[^.!?]+[.!?]+|[^.!?]+$/g)
    ?.map((s) => s.trim())
    .filter((s) => s.length > 8) || [];

  if (sentences.length === 0) {
    return { summary: input.trim(), bullets: [input.trim()], keywords: [], originalSentences: 1, keptSentences: 1 };
  }

  // Word frequency table
  const freq = {};
  for (const s of sentences) {
    const words = s.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
    for (const w of words) {
      if (!STOPWORDS.has(w)) {
        freq[w] = (freq[w] || 0) + 1;
      }
    }
  }

  const maxFreq = Math.max(1, ...Object.values(freq));
  for (const w of Object.keys(freq)) {
    freq[w] = freq[w] / maxFreq;
  }

  // Top keywords
  const keywords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word]) => word);

  // Score sentences
  const scored = sentences.map((sentence, idx) => {
    const words = sentence.toLowerCase().match(/\b[a-z]{3,}\b/g) || [];
    let score = 0;
    for (const w of words) {
      if (freq[w]) score += freq[w];
    }
    const normalized = words.length > 0 ? score / Math.sqrt(words.length) : 0;
    const positionBoost = idx === 0 ? 1.25 : idx === sentences.length - 1 ? 1.1 : 1.0;
    return { sentence, idx, score: normalized * positionBoost };
  });

  const targetCount = Math.max(1, Math.min(sentences.length, Math.round(sentences.length * ratio)));
  const selected = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, targetCount)
    .sort((a, b) => a.idx - b.idx);

  const bullets = selected.map((item) => item.sentence);
  const summary = format === 'bullets'
    ? bullets.map((b) => `• ${b}`).join('\n')
    : bullets.join(' ');

  return {
    summary,
    bullets,
    keywords,
    originalSentences: sentences.length,
    keptSentences: selected.length
  };
}
