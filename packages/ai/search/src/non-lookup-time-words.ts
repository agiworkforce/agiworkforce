/**
 * A time word asks for a lookup only when it dates something in the world the
 * answer has to check: "the weather today", "what happened in the US today". It
 * does not when it dates the user's own statement or action ("I have 3 apples
 * today", "can I buy one today?"), when the question is the date or time
 * itself, which the prompt's clock answers ("what is today's date?"), or when
 * the question is who the assistant is ("which AI model are you"). Those time
 * words are removed here before the recency and freshness lists read the text,
 * so a riddle or an identity question is not told it was "answered without a
 * web search", does not switch the search tool on and is not held back by a
 * spent search allowance. Every surface reads this one rule.
 *
 * The rule leans toward keeping a time word: a clause that names a subject the
 * world changes keeps it whoever it is about, and only "I" or "we" as the one
 * speaking marks a clause as the user's own ("my team", "tell me", "the US" do
 * not). A first-person question about a world subject this list does not name
 * ("do I need sunscreen today?") still loses its time word.
 */

import { hasExplicitWebSearchIntent } from './explicit-search-intent';

const TIME_WORD = String.raw`(?:today(?:['’]s)?|tonight|yesterday|this\s+(?:morning|afternoon|evening|week|month|year)|last\s+(?:night|week|month)|right\s+now|currently|as\s+of\s+(?:today|now)|at\s+the\s+moment)`;
const TIME_WORD_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}_])${TIME_WORD}(?![\\p{L}\\p{N}_])`, 'giu');

/** The date, day or time itself: the prompt's clock answers it. */
const DATE_OR_TIME_QUESTION =
  /\b(?:what(?:['’]s|\s+is)\s+(?:the\s+)?(?:date|day|time)(?:\s+(?:is\s+it\s+)?(?:today|now|right\s+now))?|what\s+(?:date|day)\s+is\s+(?:it|today)(?:\s+today)?|today(?:['’]s)?\s+date|(?:the\s+)?(?:current|today(?:['’]s)?)\s+(?:date|day|time))\b/giu;

/** A question about who the assistant is, not about what it can look up. */
const ABOUT_THE_ASSISTANT =
  /\b(?:(?:which|what)\s+(?:(?:ai|llm)\s+)?(?:ai|model|llm|version)\s+(?:are|r)\s+(?:you|u)|(?:which|what)\s+(?:ai|model|llm)\s+is\s+(?:this|that)|(?:are|r)\s+(?:you|u)\s+(?:an?\s+)?(?:ai|bot|robot|human|person|real|model|llm|chatbot|chatgpt|claude|gemini|alive|conscious|sentient)|who\s+(?:made|built|created|trained|owns|developed)\s+(?:you|u)|your\s+(?:name|model|version|knowledge\s+cutoff|training\s+(?:data|cutoff)|cutoff|creator|maker))\b/iu;

/**
 * The user as the one speaking. "Me", "my", "our" and "us" are left out: "tell
 * me", "near me", "my team" and "the US" sit in real lookups.
 */
const SPEAKER_IS_USER =
  /(?<![\p{L}\p{N}_.])(?:i|i['’](?:m|ve|d|ll)|im|we|we['’](?:re|ve|d|ll))(?![\p{L}\p{N}_.'’])/iu;

/** Subjects that change in the world, so a time word next to them still asks for a lookup. */
const LOOKUP_SUBJECT =
  /\b(?:news|headlines?|stor(?:y|ies)|trending|weather|forecast|rain\w*|snow\w*|storms?|temperatures?|umbrellas?|jackets?|coats?|prices?|rates?|stocks?|shares?|markets?|economy|recession|inflation|scores?|results?|games?|match(?:es)?|teams?|won|wins?|winning|playing|showing|releases?|released|versions?|updates?|open|opening|closed|hours|schedules?|traffic|flights?|events?|happen(?:s|ed|ing)?|going\s+on|launch(?:es|ed)?|announce(?:d|ment)?|elections?|polls?|government|shut\s*down)\b/iu;

const CLAUSE_BREAK =
  /[.;!?\n]+|,\s*(?=(?:and|but|so|then)\b)|,\s*(?=(?:what|who|how|which|when|where|why)\b)/iu;

function datesNoLookup(clause: string): boolean {
  if (LOOKUP_SUBJECT.test(clause)) return false;
  return ABOUT_THE_ASSISTANT.test(clause) || SPEAKER_IS_USER.test(clause);
}

/** The text with every time word that asks for no lookup taken out. */
export function withoutNonLookupTimeWords(text: string): string {
  const withoutClockQuestions = text.replace(DATE_OR_TIME_QUESTION, ' ');
  return withoutClockQuestions
    .split(CLAUSE_BREAK)
    .map((clause) => (datesNoLookup(clause) ? clause.replace(TIME_WORD_PATTERN, ' ') : clause))
    .join('. ');
}

/**
 * Whether the user's own words ask for a web lookup once the time words that
 * date only the user, the clock or the assistant are set aside. Hosts gate a
 * send, switch the search tool on and say a reply went unsearched from this.
 */
export function hasExplicitLookupIntent(text: string): boolean {
  return hasExplicitWebSearchIntent(withoutNonLookupTimeWords(text));
}
