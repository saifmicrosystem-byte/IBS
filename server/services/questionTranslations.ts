import {
  QUESTION_TRANSLATIONS_PART1,
  type NonEnglishLangCode,
  type QuestionTranslationEntry,
  type TranslatedQuestionFields,
} from './questionTranslationsPart1.js';
import { QUESTION_TRANSLATIONS_PART2 } from './questionTranslationsPart2.js';

export type SupportedLangCode = 'en' | NonEnglishLangCode;

export const STATIC_QUESTION_TRANSLATIONS: Record<string, QuestionTranslationEntry> = {
  ...QUESTION_TRANSLATIONS_PART1,
  ...QUESTION_TRANSLATIONS_PART2,
};

export function getStaticQuestionTranslation(
  englishPrompt: string,
  lang: SupportedLangCode
): TranslatedQuestionFields | null {
  if (lang === 'en') return null;
  const entry = STATIC_QUESTION_TRANSLATIONS[englishPrompt.trim()];
  if (!entry) return null;
  return entry[lang] || null;
}
