function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 3) return 1;
  const cleaned = w
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '');
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return matches ? matches.length : 1;
}

export function analyzeTextStats(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return {
      words: 0,
      chars: 0,
      charsNoSpaces: 0,
      sentences: 0,
      paragraphs: 0,
      readingTime: '0s',
      speakingTime: '0s',
      readabilityScore: 0,
      readabilityLabel: '—',
      tone: 'Neutral'
    };
  }

  const wordMatches = trimmed.match(/\b[A-Za-z0-9'’-]+\b/g) || [];
  const words = wordMatches.length;
  const chars = text.length;
  const charsNoSpaces = text.replace(/\s/g, '').length;
  const sentences = Math.max(1, (trimmed.match(/[.!?]+(?:\s|$)/g) || []).length || (words > 0 ? 1 : 0));
  const paragraphs = trimmed.split(/\n\s*\n/).filter(Boolean).length;

  const readSec = Math.ceil((words / 225) * 60);
  const speakSec = Math.ceil((words / 140) * 60);

  const fmtTime = (sec) => (sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`);

  // Flesch Reading Ease
  let totalSyllables = 0;
  for (const w of wordMatches) {
    totalSyllables += countSyllables(w);
  }
  const avgWordsPerSent = words / sentences;
  const avgSyllablesPerWord = words > 0 ? totalSyllables / words : 1;
  const rawScore = 206.835 - 1.015 * avgWordsPerSent - 84.6 * avgSyllablesPerWord;
  const readabilityScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  let readabilityLabel = 'Standard';
  if (readabilityScore >= 80) readabilityLabel = 'Very Easy';
  else if (readabilityScore >= 65) readabilityLabel = 'Easy to Read';
  else if (readabilityScore >= 50) readabilityLabel = 'Standard';
  else if (readabilityScore >= 30) readabilityLabel = 'Academic';
  else readabilityLabel = 'Dense';

  // Simple heuristic tone detector
  let tone = 'Balanced';
  if (/\b(furthermore|moreover|consequently|therefore|empirical|utilize|paramount)\b/i.test(trimmed)) {
    tone = 'Formal';
  } else if (/\b(awesome|amazing|super|hey|gonna|wanna|really|totally)\b/i.test(trimmed) || /!/.test(trimmed)) {
    tone = 'Casual / Expressive';
  } else if (/\b(please|thank|kindly|regards|appreciate)\b/i.test(trimmed)) {
    tone = 'Polite';
  }

  return {
    words,
    chars,
    charsNoSpaces,
    sentences,
    paragraphs,
    readingTime: fmtTime(readSec),
    speakingTime: fmtTime(speakSec),
    readabilityScore,
    readabilityLabel,
    tone
  };
}
