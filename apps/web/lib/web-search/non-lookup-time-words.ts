/**
 * A time word asks for a lookup only when it dates something in the world the
 * answer has to check: "the weather today", "today's headlines". It does not
 * when it dates the user's own statement or action ("I have 3 apples today",
 * "can I buy one today?"), when the question is the date or time itself, which
 * the prompt's clock answers ("what is today's date?"), or when the question is
 * about the assistant or this product. Those time words are removed here before
 * the shared recency and freshness lists read the text, so a riddle or an
 * identity question is not told it was "answered without a web search" and does
 * not switch the search tool on. The shared lists stay whole: "latest", a search
 * verb or a lookup subject still counts wherever it appears.
 */

const TIME_WORD = String.raw`(?:today(?:['’]s)?|tonight|yesterday|this\s+(?:morning|afternoon|evening|week|month|year)|last\s+(?:night|week|month)|right\s+now|currently|as\s+of\s+(?:today|now)|at\s+the\s+moment)`;
const TIME_WORD_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}_])${TIME_WORD}(?![\\p{L}\\p{N}_])`, 'giu');

/** The date, day or time itself: the prompt's clock answers it. */
const DATE_OR_TIME_QUESTION =
  /\b(?:what(?:['’]s|\s+is)\s+(?:the\s+)?(?:date|day|time)(?:\s+(?:is\s+it\s+)?(?:today|now|right\s+now))?|what\s+(?:date|day)\s+is\s+(?:it|today)(?:\s+today)?|today(?:['’]s)?\s+date|(?:the\s+)?(?:current|today(?:['’]s)?)\s+(?:date|day|time))\b/giu;

/** A clause about the assistant itself or this product. */
const ABOUT_THE_ASSISTANT =
  /\b(?:(?:are|r)\s+(?:you|u)|who\s+(?:made|built|created|trained|owns)\s+(?:you|this)|(?:which|what)\s+(?:ai|model|llm|version)\b|your\s+(?:name|model|version|knowledge|training|cutoff)|this\s+(?:app|product|site|chat|assistant))\b/iu;

/** A clause in which the user speaks of themselves. */
const FIRST_PERSON = /\b(?:i|i['’](?:m|ve|d|ll)|im|me|my|we|we['’](?:re|ve)|our|us)\b/iu;

/** Subjects that change in the world, so a time word next to them still asks for a lookup. */
const LOOKUP_SUBJECT =
  /\b(?:news|headlines?|weather|forecast|prices?|rates?|stocks?|shares?|markets?|scores?|results?|games?|match(?:es)?|releases?|released|versions?|updates?|open|opening|hours|schedules?|traffic|flights?|events?|happen(?:s|ed|ing)?|launch(?:es|ed)?|announce(?:d|ment)?|elections?)\b/iu;

const CLAUSE_BREAK =
  /[.;!?\n]+|,\s*(?=(?:and|but|so|then)\b)|,\s*(?=(?:what|who|how|which|when|where|why)\b)/iu;

function datesNoLookup(clause: string): boolean {
  if (ABOUT_THE_ASSISTANT.test(clause)) return true;
  return FIRST_PERSON.test(clause) && !LOOKUP_SUBJECT.test(clause);
}

export function withoutNonLookupTimeWords(text: string): string {
  const withoutClockQuestions = text.replace(DATE_OR_TIME_QUESTION, ' ');
  return withoutClockQuestions
    .split(CLAUSE_BREAK)
    .map((clause) => (datesNoLookup(clause) ? clause.replace(TIME_WORD_PATTERN, ' ') : clause))
    .join('. ');
}
