/**
 * Deterministic language identification for the multilingual suite.
 *
 * Non-Latin scripts are identified by the share of letters in the script's
 * Unicode block. Latin-script languages are separated by function-word
 * frequency, which is reliable on a paragraph and unreliable on a word, so the
 * multilingual corpus asks for answers of at least a sentence.
 *
 * @module evals/language
 * @packageDocumentation
 */

import { detectTextLanguage, TEXT_LANGUAGE_CODES } from '@agiworkforce/search/search-language';

import type { LanguageCode } from './types';

/**
 * The detector lives in `@agiworkforce/search`, where the product also uses it
 * to pick the language a web search runs in, so the grader and the product
 * read a text's language the same way.
 */
export const LANGUAGE_CODES: readonly LanguageCode[] = TEXT_LANGUAGE_CODES;

export function detectLanguage(text: string): LanguageCode | null {
  return detectTextLanguage(text);
}
