import { THESAURUS, CONTRACTIONS, REVERSE_CONTRACTIONS, WORDY_PHRASES } from './thesaurus.js';

/**
 * Modes:
 * - standard: balanced rewriting with natural synonyms
 * - fluency: smooths flow, fixes awkward phrasing, light synonyms
 * - formal: academic/professional tone, expands contractions, formal vocabulary
 * - simple: plain, easy-to-read language, contracts phrases, simple vocabulary
 * - creative: expressive, vivid vocabulary and dynamic phrasing
 * - expand: enriches sentences with clarifying connectors and detail
 * - shorten: trims wordy phrases and filler adverbs for conciseness
 */

const FILLER_ADVERBS = new Set([
  'really', 'very', 'basically', 'actually', 'literally', 'just', 'quite', 'simply', 'totally'
]);

const EXPAND_CONNECTORS = [
  'In particular,',
  'Furthermore,',
  'To put it another way,',
  'Notably,',
  'Building on this,'
];

function matchCase(source, target) {
  if (!source || !target) return target;
  if (source === source.toUpperCase() && source.length > 1) {
    return target.toUpperCase();
  }
  if (source[0] === source[0].toUpperCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

function getBucketForMode(mode) {
  if (mode === 'formal') return 'formal';
  if (mode === 'simple' || mode === 'shorten') return 'simple';
  if (mode === 'creative' || mode === 'expand') return 'creative';
  return 'standard';
}

function pickSynonym(wordLower, mode, synonymLevel, seed) {
  const entry = THESAURUS[wordLower];
  if (!entry) return null;

  const bucket = getBucketForMode(mode);
  const list = entry[bucket] || entry.standard;
  if (!list || list.length === 0) return null;

  // Higher synonymLevel increases chance of picking a deeper synonym
  const threshold = mode === 'fluency' ? 0.35 : 0.25 + synonymLevel * 0.14;
  const pseudoRand = ((seed * 9301 + 49297) % 233280) / 233280;
  if (pseudoRand > threshold) return null;

  const idx = (seed + synonymLevel) % list.length;
  const chosen = list[idx];
  if (chosen.toLowerCase() === wordLower) {
    const alt = list.find((item) => item.toLowerCase() !== wordLower);
    return alt ? { chosen: alt, all: getAllAlternatives(wordLower, entry) } : null;
  }
  return { chosen, all: getAllAlternatives(wordLower, entry) };
}

function getAllAlternatives(wordLower, entry) {
  const set = new Set();
  Object.values(entry).forEach((arr) => arr.forEach((w) => set.add(w)));
  set.delete(wordLower);
  return Array.from(set);
}

function preprocessSentence(sentence, mode) {
  let text = sentence;

  // Mode-specific phrase-level transforms
  if (mode === 'formal') {
    for (const [contraction, full] of Object.entries(CONTRACTIONS)) {
      const regex = new RegExp(`\\b${contraction.replace("'", "\\'")}\\b`, 'gi');
      text = text.replace(regex, (m) => matchCase(m, full));
    }
  } else if (mode === 'simple' || mode === 'creative') {
    for (const [full, short] of Object.entries(REVERSE_CONTRACTIONS)) {
      const regex = new RegExp(`\\b${full}\\b`, 'gi');
      text = text.replace(regex, (m) => matchCase(m, short));
    }
  }

  if (mode === 'shorten' || mode === 'fluency') {
    for (const { pattern, replacement } of WORDY_PHRASES) {
      text = text.replace(pattern, (m) => matchCase(m, replacement));
    }
  }

  // Clause reordering for variety in standard / creative / formal
  if (mode === 'standard' || mode === 'creative' || mode === 'formal') {
    const althoughMatch = text.match(/^Although\s+([^,]+),\s+(.+?)([.!?])?$/i);
    if (althoughMatch) {
      const [, clauseA, clauseB, punct = '.'] = althoughMatch;
      const connector = mode === 'formal' ? 'even though' : 'though';
      text = `${clauseB.charAt(0).toUpperCase() + clauseB.slice(1)}, ${connector} ${clauseA.charAt(0).toLowerCase() + clauseA.slice(1)}${punct}`;
    }
  }

  return text;
}

/**
 * Paraphrases input text and returns:
 * - text: full paraphrased string
 * - tokens: array of { text, original, changed, alternatives, frozen, isWord }
 * - stats: { changedCount, totalWords }
 */
export function paraphraseText(input, options = {}) {
  const {
    mode = 'standard',
    synonymLevel = 3,
    freezeWords = [],
    variationSeed = 0
  } = options;

  if (!input || !input.trim()) {
    return { text: '', tokens: [], stats: { changedCount: 0, totalWords: 0 } };
  }

  const frozenSet = new Set(
    freezeWords
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean)
  );

  // Split into paragraphs, then sentences
  const paragraphs = input.split(/(\n+)/);
  const allTokens = [];
  let changedCount = 0;
  let totalWords = 0;
  let wordIndex = 0;
  let sentenceCounter = 0;

  for (const part of paragraphs) {
    if (/^\n+$/.test(part)) {
      allTokens.push({ text: part, original: part, changed: false, alternatives: [], frozen: false, isWord: false });
      continue;
    }
    if (!part) continue;

    // Split sentences while preserving trailing punctuation/space
    const sentences = part.match(/[^.!?]+[.!?]*\s*/g) || [part];

    for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
      let sentence = sentences[sIdx];
      sentenceCounter++;

      // Expand mode: occasionally add a natural transition on 2nd+ sentences
      if (mode === 'expand' && sIdx > 0 && sentence.trim().length > 20) {
        const trimmed = sentence.trimStart();
        const startsWithConnector = /^(However|Furthermore|Moreover|Additionally|Therefore|In particular|Notably)/i.test(trimmed);
        if (!startsWithConnector && sentenceCounter % 2 === 0) {
          const conn = EXPAND_CONNECTORS[(sentenceCounter + variationSeed) % EXPAND_CONNECTORS.length];
          const lowered = trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
          sentence = `${conn} ${lowered}`;
        }
      }

      const transformed = preprocessSentence(sentence, mode);

      // Tokenize into words vs punctuation/whitespace
      const rawTokens = transformed.match(/([A-Za-z0-9'’-]+|\s+|[^\w\s]+)/g) || [];

      for (let i = 0; i < rawTokens.length; i++) {
        const tok = rawTokens[i];
        const isWord = /^[A-Za-z][A-Za-z'’-]*$/.test(tok);

        if (!isWord) {
          allTokens.push({ text: tok, original: tok, changed: false, alternatives: [], frozen: false, isWord: false });
          continue;
        }

        totalWords++;
        wordIndex++;
        const lower = tok.toLowerCase();

        if (frozenSet.has(lower)) {
          allTokens.push({ text: tok, original: tok, changed: false, alternatives: [], frozen: true, isWord: true });
          continue;
        }

        // Shorten mode: drop filler adverbs when not at start of sentence
        if (mode === 'shorten' && i > 0 && FILLER_ADVERBS.has(lower)) {
          // Also skip following single space if present
          if (rawTokens[i + 1] === ' ') {
            i++;
          }
          changedCount++;
          continue;
        }

        const syn = pickSynonym(lower, mode, synonymLevel, wordIndex + variationSeed * 7);
        if (syn) {
          const replaced = matchCase(tok, syn.chosen);
          changedCount++;
          allTokens.push({
            text: replaced,
            original: tok,
            changed: true,
            alternatives: syn.all.map((a) => matchCase(tok, a)),
            frozen: false,
            isWord: true
          });
        } else {
          // Even if not auto-replaced, expose alternatives if available in thesaurus
          const entry = THESAURUS[lower];
          const alts = entry ? getAllAlternatives(lower, entry).map((a) => matchCase(tok, a)) : [];
          allTokens.push({
            text: tok,
            original: tok,
            changed: false,
            alternatives: alts,
            frozen: false,
            isWord: true
          });
        }
      }
    }
  }

  const finalText = allTokens.map((t) => t.text).join('').replace(/  +/g, ' ').trim();
  return {
    text: finalText,
    tokens: allTokens,
    stats: { changedCount, totalWords }
  };
}
