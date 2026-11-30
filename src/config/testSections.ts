import {
  ANSWER_OPTIONS,
  ANSWER_OPTIONS_5,
  ANSWER_OPTIONS_6,
  AnswerOption,
  QuestionCount,
  TestSection,
  TRUE_FALSE_OPTIONS,
} from '../types';

/**
 * Resolves the exact answer choices for a given question number based on
 * the configured test sections (or falls back to standard A–D / A–E).
 */
export function getQuestionOptions(
  question: number,
  includeOptionE = false,
  sections?: TestSection[],
): readonly AnswerOption[] {
  if (sections && sections.length > 0) {
    const sec = sections.find(
      (s) => question >= s.startQuestion && question <= s.endQuestion,
    );
    if (sec) {
      if (sec.type === 'true_false') return TRUE_FALSE_OPTIONS;
      if (sec.type === 'matching') {
        const count = sec.optionCount ?? 6;
        return count === 6 ? ANSWER_OPTIONS_6 : count === 5 ? ANSWER_OPTIONS_5 : ANSWER_OPTIONS;
      }
      const count = sec.optionCount ?? (includeOptionE ? 5 : 4);
      return count === 6 ? ANSWER_OPTIONS_6 : count === 5 ? ANSWER_OPTIONS_5 : ANSWER_OPTIONS;
    }
  }
  return includeOptionE ? ANSWER_OPTIONS_5 : ANSWER_OPTIONS;
}

export function getSectionForQuestion(
  question: number,
  sections?: TestSection[],
): TestSection | undefined {
  if (!sections || sections.length === 0) return undefined;
  return sections.find((s) => question >= s.startQuestion && question <= s.endQuestion);
}

/** Built-in presets matching common classroom test structures (including the 3-part template). */
export function createMixedSectionPreset(questionCount: QuestionCount): TestSection[] {
  if (questionCount === 20) {
    return [
      {
        id: 'sec-1',
        title: 'PART I — MATCHING TYPE',
        type: 'matching',
        startQuestion: 1,
        endQuestion: 5,
        optionCount: 6,
      },
      {
        id: 'sec-2',
        title: 'PART II — TRUE OR FALSE',
        type: 'true_false',
        startQuestion: 6,
        endQuestion: 12,
      },
      {
        id: 'sec-3',
        title: 'PART III — MULTIPLE CHOICE',
        type: 'multiple_choice',
        startQuestion: 13,
        endQuestion: 20,
        optionCount: 4,
      },
    ];
  }
  if (questionCount === 25) {
    return [
      {
        id: 'sec-1',
        title: 'PART I — MATCHING TYPE',
        type: 'matching',
        startQuestion: 1,
        endQuestion: 5,
        optionCount: 6,
      },
      {
        id: 'sec-2',
        title: 'PART II — TRUE OR FALSE',
        type: 'true_false',
        startQuestion: 6,
        endQuestion: 15,
      },
      {
        id: 'sec-3',
        title: 'PART III — MULTIPLE CHOICE',
        type: 'multiple_choice',
        startQuestion: 16,
        endQuestion: 25,
        optionCount: 4,
      },
    ];
  }
  // 50Q mixed preset
  return [
    {
      id: 'sec-1',
      title: 'PART I — MULTIPLE CHOICE',
      type: 'multiple_choice',
      startQuestion: 1,
      endQuestion: 30,
      optionCount: 4,
    },
    {
      id: 'sec-2',
      title: 'PART II — TRUE OR FALSE',
      type: 'true_false',
      startQuestion: 31,
      endQuestion: 50,
    },
  ];
}

export function createAllTrueFalsePreset(questionCount: QuestionCount): TestSection[] {
  return [
    {
      id: 'sec-tf',
      title: 'TRUE OR FALSE',
      type: 'true_false',
      startQuestion: 1,
      endQuestion: questionCount,
    },
  ];
}
