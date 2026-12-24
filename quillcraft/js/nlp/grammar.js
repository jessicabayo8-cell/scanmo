import { WORDY_PHRASES } from './thesaurus.js';

const SPELLING_FIXES = {
  teh: 'the',
  recieve: 'receive',
  seperate: 'separate',
  definately: 'definitely',
  occured: 'occurred',
  occurence: 'occurrence',
  untill: 'until',
  alot: 'a lot',
  acheive: 'achieve',
  beleive: 'believe',
  grammer: 'grammar',
  wierd: 'weird',
  wich: 'which',
  becuase: 'because',
  tommorow: 'tomorrow',
  accomodate: 'accommodate',
  enviroment: 'environment',
  goverment: 'government',
  independant: 'independent',
  neccessary: 'necessary',
  begining: 'beginning',
  calender: 'calendar',
  commited: 'committed',
  embarass: 'embarrass',
  existance: 'existence',
  freind: 'friend',
  guage: 'gauge',
  happend: 'happened',
  immediatly: 'immediately',
  knowlege: 'knowledge',
  maintainance: 'maintenance',
  persue: 'pursue',
  publically: 'publicly',
  recomend: 'recommend',
  refered: 'referred',
  relevent: 'relevant',
  sucess: 'success',
  truely: 'truly',
  writting: 'writing'
};

const GRAMMAR_PATTERNS = [
  {
    regex: /\b(could|should|would|might|must)\s+of\b/gi,
    category: 'Grammar',
    getSuggestion: (m) => m.replace(/\bof$/i, 'have'),
    explanation: 'Use "have" instead of "of" after modal verbs.'
  },
  {
    regex: /\byour\s+(welcome|right|wrong|amazing|awesome|going|doing|the\s+best)\b/gi,
    category: 'Grammar',
    getSuggestion: (m) => m.replace(/^your/i, (y) => (y[0] === 'Y' ? "You're" : "you're")),
    explanation: '"You\'re" is the contraction for "you are"; "your" shows possession.'
  },
  {
    regex: /\bits\s+(a|an|the|very|really|not|always|never|important|good|bad)\b/gi,
    category: 'Grammar',
    getSuggestion: (m) => m.replace(/^its/i, (i) => (i[0] === 'I' ? "It's" : "it's")),
    explanation: '"It\'s" means "it is" or "it has"; "its" is possessive.'
  },
  {
    regex: /\bthere\s+is\s+(many|several|multiple|two|three|four|five|lots\s+of)\b/gi,
    category: 'Grammar',
    getSuggestion: (m) => m.replace(/^there\s+is/i, (t) => (t[0] === 'T' ? 'There are' : 'there are')),
    explanation: 'Use "there are" with plural nouns.'
  },
  {
    regex: /\birregardless\b/gi,
    category: 'Grammar',
    getSuggestion: (m) => (m[0] === 'I' ? 'Regardless' : 'regardless'),
    explanation: '"Regardless" is the standard word.'
  },
  {
    regex: /\b(\w+)\s+\1\b/gi,
    category: 'Punctuation',
    getSuggestion: (m) => m.split(/\s+/)[0],
    explanation: 'Repeated word detected.'
  },
  {
    regex: / {2,}/g,
    category: 'Punctuation',
    getSuggestion: () => ' ',
    explanation: 'Extra spaces between words.'
  },
  {
    regex: /([.!?])([A-Za-z])/g,
    category: 'Punctuation',
    getSuggestion: (m) => `${m[0]} ${m[1].toUpperCase()}`,
    explanation: 'Add a space after sentence-ending punctuation.'
  }
];

function matchCase(source, target) {
  if (source[0] === source[0].toUpperCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

/**
 * Analyzes text and returns an array of actionable grammar, spelling, punctuation, and clarity issues.
 */
export function checkGrammar(text) {
  if (!text || !text.trim()) return [];

  const issues = [];
  let idCounter = 1;

  // 1. Spelling dictionary check
  const wordRegex = /\b[A-Za-z]+\b/g;
  let match;
  while ((match = wordRegex.exec(text)) !== null) {
    const word = match[0];
    const lower = word.toLowerCase();
    if (SPELLING_FIXES[lower]) {
      issues.push({
        id: `issue-${idCounter++}`,
        category: 'Spelling',
        start: match.index,
        end: match.index + word.length,
        original: word,
        suggestion: matchCase(word, SPELLING_FIXES[lower]),
        explanation: `Possible misspelling of "${SPELLING_FIXES[lower]}".`
      });
    }
  }

  // 2. Grammar & punctuation pattern checks
  for (const rule of GRAMMAR_PATTERNS) {
    rule.regex.lastIndex = 0;
    while ((match = rule.regex.exec(text)) !== null) {
      const original = match[0];
      const suggestion = rule.getSuggestion(original);
      if (suggestion !== original) {
        issues.push({
          id: `issue-${idCounter++}`,
          category: rule.category,
          start: match.index,
          end: match.index + original.length,
          original,
          suggestion,
          explanation: rule.explanation
        });
      }
    }
  }

  // 3. Sentence capitalization check
  const capRegex = /(?:^|[.!?]\s+)([a-z])/g;
  while ((match = capRegex.exec(text)) !== null) {
    const letter = match[1];
    const offset = match.index + match[0].length - 1;
    issues.push({
      id: `issue-${idCounter++}`,
      category: 'Punctuation',
      start: offset,
      end: offset + 1,
      original: letter,
      suggestion: letter.toUpperCase(),
      explanation: 'Capitalize the first letter of a sentence.'
    });
  }

  // 4. Clarity / wordiness suggestions
  for (const { pattern, replacement, note } of WORDY_PHRASES) {
    pattern.lastIndex = 0;
    while ((match = pattern.exec(text)) !== null) {
      const original = match[0];
      issues.push({
        id: `issue-${idCounter++}`,
        category: 'Clarity',
        start: match.index,
        end: match.index + original.length,
        original,
        suggestion: matchCase(original, replacement),
        explanation: `Wordy phrase (${note}). Consider "${replacement}".`
      });
    }
  }

  // Sort by position and deduplicate overlapping spans
  issues.sort((a, b) => a.start - b.start);
  const deduped = [];
  let lastEnd = -1;
  for (const issue of issues) {
    if (issue.start >= lastEnd) {
      deduped.push(issue);
      lastEnd = issue.end;
    }
  }

  return deduped;
}

/**
 * Applies a single issue fix safely by index.
 */
export function applyGrammarFix(text, issue) {
  return text.slice(0, issue.start) + issue.suggestion + text.slice(issue.end);
}

/**
 * Applies all non-overlapping fixes from end to start so indices stay valid.
 */
export function applyAllGrammarFixes(text, issues) {
  if (!issues.length) return text;
  const sorted = [...issues].sort((a, b) => b.start - a.start);
  let result = text;
  for (const issue of sorted) {
    result = result.slice(0, issue.start) + issue.suggestion + result.slice(issue.end);
  }
  return result;
}
