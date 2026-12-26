/**
 * The language a web search runs in, decided on the server from the user's
 * own words rather than left to the model, which left the choice out of 50 of
 * 50 searches when it was optional and about half when it was required, so an
 * English question about the ECB cited its Greek and German editions (C03).
 *
 * Detection is deterministic. Non-Latin scripts are identified by the share of
 * letters in the script's Unicode block; Latin-script languages by the common
 * words they use, which is reliable on a sentence and unreliable on a word, so
 * a request that does not clearly show one language returns none and the model's
 * choice, or no filter, applies. The evals multilingual grader uses the same detector.
 *
 * @module search/search-language
 */

import { webSearchRequestText } from './explicit-search-intent';
import { withoutQuotedRequestMaterial } from './quoted-request-material';

export const TEXT_LANGUAGE_CODES = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'nl',
  'ru',
  'ar',
  'hi',
  'ja',
  'ko',
  'zh',
  'el',
  'he',
  'th',
] as const;

export type TextLanguageCode = (typeof TEXT_LANGUAGE_CODES)[number];

const SCRIPTS: readonly { readonly code: TextLanguageCode; readonly pattern: RegExp }[] = [
  { code: 'ja', pattern: /[぀-ヿ]/gu },
  { code: 'ko', pattern: /[가-힯ᄀ-ᇿ]/gu },
  { code: 'zh', pattern: /[一-鿿]/gu },
  { code: 'ru', pattern: /[Ѐ-ӿ]/gu },
  { code: 'ar', pattern: /[؀-ۿ]/gu },
  { code: 'hi', pattern: /[ऀ-ॿ]/gu },
  { code: 'el', pattern: /[Ͱ-Ͽ]/gu },
  { code: 'he', pattern: /[֐-׿]/gu },
  { code: 'th', pattern: /[฀-๿]/gu },
];

const FUNCTION_WORDS: Readonly<Partial<Record<TextLanguageCode, string>>> = {
  en: 'the and is of to in that it with for are this you a an do does how what which who when where my me on can be at or from by not was',
  es: 'el la los las de que y en es por una para con se qué cuál cuáles cómo dónde cuándo del un su más a',
  fr: 'le la les de des et est une du que pour dans vous quel quelle quels quelles qui où au aux sur avec pas un en a été sont ont ce cette',
  de: 'der die das und ist nicht ein eine zu mit sie den ich was wie wer wo wann welche für von auf im in',
  it: 'il la di che e un una per sono non gli della con è qual quale quali come dove quando del i a in',
  pt: 'o a os de que e um uma para não com do da você é qual quais como onde quando em na',
  nl: 'de het een en van is dat niet op met voor zijn je wat hoe welke wie waar wanneer aan in',
};

/** Common words of languages with no list above, so a short word they share is not read as one of those. */
const FUNCTION_WORDS_ELSEWHERE =
  'na o da je se za od w z v nas mnie ile kiedy gdzie kolik koľko koliko kde kdy kedy gdje kada kako ako sa li što och att är det som på av inte vad vilka og er ikke hvad hva til jeg jest się są nie czy jak co dla jsou že și unde ve bir için és hogy az yang dan ja ek vir jy hulle';

/** The common words a language must show, and its lead over every other one, to be named. */
const MIN_FUNCTION_WORDS = 2;
const MIN_FUNCTION_WORD_LEAD = 2;

function vocabularyOf(words: string): ReadonlySet<string> {
  return new Set(words.split(' '));
}

const LISTED_VOCABULARIES = (Object.entries(FUNCTION_WORDS) as [TextLanguageCode, string][]).map(
  ([code, words]) => ({ code, vocabulary: vocabularyOf(words) }),
);
const ELSEWHERE_VOCABULARY = vocabularyOf(FUNCTION_WORDS_ELSEWHERE);

/** The start of a name: "Los" in "Los Angeles", "La" in "La Liga". */
const NAME_START = /(?<!\p{L})\p{Lu}[\p{L}\p{M}]*(?=[ \u00a0-]\p{Lu})/gu;

const LETTER = /\p{L}/gu;

/** The words of a text, less the start of every name. */
function wordsOf(text: string): ReadonlySet<string> {
  return new Set(
    text
      .replace(NAME_START, ' ')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? [],
  );
}

/** The ISO 639-1 language a text is written in, or null when the text cannot tell. */
export function detectTextLanguage(text: string): TextLanguageCode | null {
  const letters = text.match(LETTER)?.length ?? 0;
  if (letters === 0) return null;

  let bestScript: { code: TextLanguageCode; count: number } | null = null;
  for (const { code, pattern } of SCRIPTS) {
    const count = text.match(pattern)?.length ?? 0;
    if (count > 0 && (bestScript === null || count > bestScript.count)) {
      bestScript = { code, count };
    }
  }
  const kana = text.match(SCRIPTS[0]!.pattern)?.length ?? 0;
  if (kana > 0 && bestScript !== null && (bestScript.code === 'zh' || bestScript.code === 'ja')) {
    return 'ja';
  }
  if (bestScript !== null && bestScript.count / letters >= 0.3) return bestScript.code;

  const words = wordsOf(text);
  const scoreOf = (vocabulary: ReadonlySet<string>): number =>
    [...words].filter((word) => vocabulary.has(word)).length;
  const [best, runnerUp] = LISTED_VOCABULARIES.map(({ code, vocabulary }) => ({
    code,
    score: scoreOf(vocabulary),
  })).sort((left, right) => right.score - left.score);
  if (!best || best.score < MIN_FUNCTION_WORDS) return null;
  const rival = Math.max(runnerUp?.score ?? 0, scoreOf(ELSEWHERE_VOCABULARY));
  return best.score - rival >= MIN_FUNCTION_WORD_LEAD ? best.code : null;
}

/** English names of the languages a user may ask for sources in, by ISO 639-1 code. */
const LANGUAGE_NAMES: Readonly<Record<string, string>> = {
  english: 'en',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  italian: 'it',
  portuguese: 'pt',
  dutch: 'nl',
  russian: 'ru',
  arabic: 'ar',
  hindi: 'hi',
  japanese: 'ja',
  korean: 'ko',
  chinese: 'zh',
  greek: 'el',
  hebrew: 'he',
  thai: 'th',
  polish: 'pl',
  czech: 'cs',
  danish: 'da',
  swedish: 'sv',
  norwegian: 'no',
  finnish: 'fi',
  turkish: 'tr',
  ukrainian: 'uk',
  hungarian: 'hu',
  romanian: 'ro',
  vietnamese: 'vi',
  indonesian: 'id',
};

const NAME_ALTERNATION = Object.keys(LANGUAGE_NAMES).join('|');
const SOURCE_NOUN =
  '(?:sources?|pages?|results?|articles?|news|press|media|sites?|websites?|papers?|outlets?|coverage|reports?|documents?|publications?)';
const NAMED_SOURCE_LANGUAGE: readonly RegExp[] = [
  // "German-language sources", "Spanish language press"
  new RegExp(`\\b(${NAME_ALTERNATION})[- ]language\\b`, 'iu'),
  // "German sources", "Japanese news articles"
  new RegExp(`\\b(${NAME_ALTERNATION})\\s+(?:\\w+\\s+)?${SOURCE_NOUN}\\b`, 'iu'),
  // "search in French", "sources in Spanish", "look it up in German"
  new RegExp(
    `\\b(?:search\\w*|look\\w*(?:\\s+\\w+)?\\s+up|find|${SOURCE_NOUN})\\b[^.?!\\n]{0,30}?\\b(?:in|from)\\s+(${NAME_ALTERNATION})\\b`,
    'iu',
  ),
];

/** The language the user explicitly asked the sources to be in, if they named one. */
export function sourceLanguageNamedInRequest(text: string): string | null {
  const request = withoutQuotedRequestMaterial(webSearchRequestText(text));
  for (const pattern of NAMED_SOURCE_LANGUAGE) {
    const name = pattern.exec(request)?.[1]?.toLowerCase();
    if (name) return LANGUAGE_NAMES[name] ?? null;
  }
  return null;
}

const LANGUAGE_CODE = /^[a-z]{2}$/u;

export type SearchLanguageSource = 'user_named' | 'detected' | 'model' | 'none';

export interface SearchLanguage {
  readonly language: string | null;
  readonly source: SearchLanguageSource;
}

/**
 * Which language one search runs in. The user's own words decide: a language
 * they asked the sources to be in, otherwise the language they write in. The
 * model's choice counts only when the user named a language (it may pick that
 * one's code for a query it rewrote) or when the request does not show its language.
 * Close languages share their common words, so when the model names one with no
 * word list here, the reading counts only when it is English and every common
 * word of an unlisted language is absent; otherwise no filter is set.
 */
export function resolveSearchLanguage(input: {
  userMessage: string;
  modelLanguage?: unknown;
}): SearchLanguage {
  const model =
    typeof input.modelLanguage === 'string' &&
    LANGUAGE_CODE.test(input.modelLanguage.trim().toLowerCase())
      ? input.modelLanguage.trim().toLowerCase()
      : null;
  const named = sourceLanguageNamedInRequest(input.userMessage);
  if (named) return { language: model ?? named, source: model ? 'model' : 'user_named' };
  const request = withoutQuotedRequestMaterial(webSearchRequestText(input.userMessage));
  const detected = detectTextLanguage(request);
  const unlistedModelLanguage =
    model !== null && !(TEXT_LANGUAGE_CODES as readonly string[]).includes(model);
  const readsAsPlainEnglish =
    detected === 'en' && ![...wordsOf(request)].some((word) => ELSEWHERE_VOCABULARY.has(word));
  if (unlistedModelLanguage && detected && detected in FUNCTION_WORDS && !readsAsPlainEnglish) {
    return { language: null, source: 'none' };
  }
  if (detected) return { language: detected, source: 'detected' };
  if (model) return { language: model, source: 'model' };
  return { language: null, source: 'none' };
}

/** Language codes a page address commonly declares, for the URL check below. */
const URL_LANGUAGE_CODES: ReadonlySet<string> = new Set([
  ...TEXT_LANGUAGE_CODES,
  ...Object.values(LANGUAGE_NAMES),
  'bg',
  'et',
  'ga',
  'hr',
  'lt',
  'lv',
  'mt',
  'se',
  'sk',
  'sl',
]);

/**
 * The language a page's own address declares, such as the ECB's
 * `index.el.html`, a `/de-de/` first path segment or a `lang=de` parameter, or
 * null when the address declares none. Only these unambiguous forms count.
 */
export function urlDeclaredLanguage(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const file = /\.([a-z]{2})\.(?:html?|pdf|php|aspx?)$/iu.exec(parsed.pathname)?.[1]?.toLowerCase();
  if (file && URL_LANGUAGE_CODES.has(file)) return file;
  // A bare two-letter segment is left out: /uk/, /id/ or /in/ name a country or
  // a record as often as a language. A language-region pair does not.
  const first = parsed.pathname.split('/').filter(Boolean)[0]?.toLowerCase() ?? '';
  const segment = /^([a-z]{2})[-_][a-z]{2}$/u.exec(first)?.[1];
  if (segment && URL_LANGUAGE_CODES.has(segment)) return segment;
  const query =
    parsed.searchParams.get('lang') ??
    parsed.searchParams.get('hl') ??
    parsed.searchParams.get('language');
  const queryCode = query?.split(/[-_]/u)[0]?.toLowerCase();
  if (queryCode && URL_LANGUAGE_CODES.has(queryCode)) return queryCode;
  return null;
}
