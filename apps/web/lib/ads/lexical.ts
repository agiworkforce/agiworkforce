import {
  AD_LANGUAGES,
  AD_SENSITIVE_CATEGORIES,
  AD_TOPICS,
  type AdSensitiveCategory,
  type AdTopic,
} from '@agiworkforce/cloud-contracts';

import sensitiveTermsJson from './sensitive-terms.json' with { type: 'json' };
import topicCuesJson from './topic-cues.json' with { type: 'json' };

/**
 * The two word lists of the quick checks that run before any model call.
 *
 * Text and terms are folded the same way: NFKC, lowercase, whitespace
 * collapsed, combining marks removed. Folding both sides only ever widens a
 * match, and widening is safe here because a hit on the sensitive list means
 * no ad. A term in a Latin or Cyrillic script matches at the start of a word
 * (a trailing `$` also requires the end of a word); every other script matches
 * as a substring, because Japanese, Chinese, Thai and Korean mark no word
 * boundary and Arabic and Hindi attach particles to the word.
 */

type TermTable = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

const SENSITIVE_TERMS = sensitiveTermsJson.categories as TermTable;
const TOPIC_CUES = topicCuesJson.topics as TermTable;

const COMBINING_MARKS = /\p{Mn}/gu;
const SPACED_SCRIPT = /^[\p{Script=Latin}\p{Script=Cyrillic}]/u;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;

export function foldForMatching(text: string): string {
  return ` ${text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .normalize('NFC')
    .trim()} `;
}

interface CompiledTerm {
  needle: string;
  startBoundary: boolean;
  endBoundary: boolean;
}

const compiled = new Map<string, readonly CompiledTerm[]>();

function compile(terms: readonly string[]): readonly CompiledTerm[] {
  return terms.map((raw) => {
    const endBoundary = raw.endsWith('$');
    const needle = foldForMatching(endBoundary ? raw.slice(0, -1) : raw).slice(1, -1);
    const kept = raw.endsWith(' ') ? `${needle} ` : needle;
    return {
      needle: kept,
      startBoundary: SPACED_SCRIPT.test(kept),
      endBoundary,
    };
  });
}

function termsFor(table: TermTable, group: string, language: string): readonly CompiledTerm[] {
  const key = `${group}/${language}`;
  const held = compiled.get(key);
  if (held) return held;
  const built = compile(table[group]?.[language] ?? []);
  compiled.set(key, built);
  return built;
}

function containsTerm(folded: string, term: CompiledTerm): boolean {
  if (term.needle === '') return false;
  let from = 0;
  for (;;) {
    const at = folded.indexOf(term.needle, from);
    if (at === -1) return false;
    const before = folded[at - 1] ?? ' ';
    const after = folded[at + term.needle.length] ?? ' ';
    const startsWord = !term.startBoundary || !WORD_CHARACTER.test(before);
    const endsWord = !term.endBoundary || !WORD_CHARACTER.test(after);
    if (startsWord && endsWord) return true;
    from = at + 1;
  }
}

/** The sensitive categories whose terms, in any interface language, appear in the text. */
export function sensitiveCategoriesIn(text: string): AdSensitiveCategory[] {
  const folded = foldForMatching(text);
  return AD_SENSITIVE_CATEGORIES.filter((category) =>
    AD_LANGUAGES.some((language) =>
      termsFor(SENSITIVE_TERMS, category, language).some((term) => containsTerm(folded, term)),
    ),
  );
}

/** The topics, among the ones asked about, that have a cue word in the text. */
export function topicsCuedIn(text: string, among: readonly AdTopic[]): AdTopic[] {
  const folded = foldForMatching(text);
  return AD_TOPICS.filter(
    (topic) =>
      among.includes(topic) &&
      AD_LANGUAGES.some((language) =>
        termsFor(TOPIC_CUES, topic, language).some((term) => containsTerm(folded, term)),
      ),
  );
}
