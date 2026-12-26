/**
 * The fabrication guard: what a support reply may assert, checked in code after
 * the model returns, against exactly the sources this turn gave it.
 *
 * - Every figure (an amount, a date, a count, a percentage) must appear in a
 *   cited help excerpt, an account check from this turn, a prepared card or a
 *   stored system event. A figure only the customer typed does not count: a
 *   reply that repeats "your refund of $40" because the customer said $40
 *   asserts something nobody verified.
 * - A reply may say an action was done only when a stored system event records
 *   one, or a check shows it for the very payment, problem or case it names.
 *   The assistant never executes anything itself, and what it promises for
 *   somebody else needs a source too.
 * - A verified fact must quote a value from the account check it names.
 */

import { normalizeText } from '../retrieval/tokenize';
import type { SupportToolFindings } from '@/lib/support/tools/types';
import { isNotFound, sentencesOf } from './clauses';

export { unsupportedAccountState } from './account-state';
export { stateValues, unprovenDoneClaims } from './claim-evidence';
export { doneClaims } from './done-claims';

/** Digits with their separators, so "1,200", "12.50", "2026-12-01" and "5:30" stay whole. */
const FIGURE = /\d(?:[\d,.:/-]*\d)?/g;

/** Every figure in a text, with thousands separators removed. */
export function extractFigures(text: string): string[] {
  const figures = new Set<string>();
  for (const match of normalizeText(text).matchAll(FIGURE)) {
    const figure = match[0].replace(/,/g, '');
    if (figure) figures.add(figure);
  }
  return [...figures];
}

/**
 * Figures any reply may use without a source: small ordinals and step numbers
 * ("step 1", "2 options") carry no claim about the account or the product. The
 * same digit as money or as a count of something ("$5", "3 times", "2 days")
 * does, so it needs a source like any other figure.
 */
const NEUTRAL_FIGURES: ReadonlySet<string> = new Set(['1', '2', '3', '4', '5']);

const COUNTED =
  '(?:times|%|percent|dollars?|euros?|pounds?|usd|eur|gbp|payments?|charges?|refunds?|invoices?|seats?|(?:business |working |calendar )?(?:days?|weeks?|months?|hours?|minutes?)|messages?|credits?|cases?)';
const SMALL_COUNT = new RegExp(
  `[$€£¥₹]\\s?([1-5])(?![\\d.,]*\\d)|(?<![\\d.,/:-])([1-5])[ -]?${COUNTED}(?![a-z])`,
  'g',
);

const NUMBER_WORDS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];
const NUMBER_WORD = new RegExp(`\\b(${NUMBER_WORDS.join('|')})\\b`, 'g');

/** "Three business days" as "3 business days", so a figure and its word are one fact. */
function withDigits(text: string): string {
  return text.replace(NUMBER_WORD, (word) => String(NUMBER_WORDS.indexOf(word) + 1));
}

function smallCounts(answer: string): string[] {
  const text = withDigits(normalizeText(answer)).replace(/[’]/g, "'");
  return sentencesOf(text).flatMap(({ sentence }) =>
    [...sentence.matchAll(SMALL_COUNT)].flatMap((match) =>
      // "One month" and "1 hour" are how people write a period; every other small count is a claim.
      match[2] === '1' || isNotFound(sentence, match.index) ? [] : [match[1] ?? match[2] ?? ''],
    ),
  );
}

function figureText(sources: readonly string[]): string {
  const text = normalizeText(sources.join('\n')).replace(/,/g, '');
  return `${text}\n${withDigits(text)}`;
}

export function unsupportedFigures(answer: string, sources: readonly string[]): string[] {
  const haystack = figureText(sources);
  const claimed = new Set([
    ...extractFigures(answer).filter((figure) => !NEUTRAL_FIGURES.has(figure)),
    ...smallCounts(answer),
  ]);
  const figures = [...claimed].filter((figure) => !figureSupported(haystack, figure));
  return [...figures, ...unsupportedMonths(answer, haystack)];
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;

/**
 * A month named in words is a date claim too ("your December invoice"): it is
 * supported when a source names that month or holds a date in it.
 */
function unsupportedMonths(answer: string, haystack: string): string[] {
  const text = normalizeText(answer);
  return MONTHS.flatMap((month, index) => {
    // "may" is also a verb; only a capitalised May next to a day or year is a date.
    if (month === 'may' && !/\bMay\s+(?:\d|of\b)|\b\d{1,2}\s+May\b/.test(answer)) return [];
    if (!new RegExp(`\\b${month}\\b`).test(text)) return [];
    const number = String(index + 1).padStart(2, '0');
    const named = new RegExp(`\\b${month}\\b`).test(haystack);
    const dated = new RegExp(`\\b\\d{4}-${number}-\\d{2}`).test(haystack);
    return named || dated ? [] : [month];
  });
}

/**
 * A date or time may be written differently from its source ("31/12/2026" for
 * "2026-12-31T00:00:00Z"), so a figure joined by date or time separators is
 * supported when each of its parts is. A decimal stays whole: "12.50" is not
 * supported by a 12 and a 50 elsewhere.
 */
function figureSupported(haystack: string, figure: string): boolean {
  if (containsFigure(haystack, figure)) return true;
  const parts = figure.split(/[/:-]/);
  return parts.length > 1 && parts.every((part) => part !== '' && containsFigure(haystack, part));
}

function containsFigure(haystack: string, figure: string): boolean {
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(figure, from);
    if (at === -1) return false;
    const before = haystack.charAt(at - 1);
    const after = haystack.charAt(at + figure.length);
    if (!/\d/.test(before) && !/\d/.test(after)) return true;
    from = at + 1;
  }
}

function flattenFindings(findings: SupportToolFindings): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(findings)) {
    if (Array.isArray(value)) {
      for (const row of value) {
        for (const [cell, cellValue] of Object.entries(row)) {
          parts.push(`${cell} ${cellValue === null ? '' : String(cellValue)}`);
        }
      }
    } else {
      parts.push(`${key} ${value === null ? '' : String(value)}`);
    }
  }
  return parts.join('\n');
}

export function findingsText(summary: string, findings: SupportToolFindings): string {
  return `${summary}\n${flattenFindings(findings)}`;
}

/** A verified fact's value must be written in the check it cites. */
export function factQuotesCheck(value: string, checkText: string): boolean {
  const needle = normalizeText(value).replace(/\s+/g, ' ').trim();
  if (!needle) return false;
  return normalizeText(checkText).replace(/\s+/g, ' ').includes(needle);
}

const MARKDOWN_LINK = /\[([^\]\n]{1,200})\]\((?:[^)\s]{1,2000})\)/g;
const BARE_LINK = /\s*\(?\b(?:https?:\/\/|www\.)[^\s)]+\)?/gi;

/**
 * The interface shows a reply's sources itself, so a link the model wrote is
 * removed rather than shown: a link copied from an excerpt or a finding is
 * untrusted, and a link the model made up may not exist. Markdown link text
 * stays, as plain words.
 */
export function stripLinks(answer: string): string {
  return answer
    .replace(MARKDOWN_LINK, '$1')
    .replace(BARE_LINK, '')
    .replace(/[ \t]{2,}/g, ' ');
}

/**
 * Identifiers that exist for tools and cards (a conversation-scoped charge ref,
 * a run, proposal or conversation id) mean nothing to a customer and expose
 * internals, so they never reach customer text: the reply describes a payment
 * by its amount and date.
 */
const INTERNAL_REFERENCE =
  /[ \t]*\b(?:charge_[0-9a-f]{6,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/gi;

export function stripInternalReferences(answer: string): string {
  return answer
    .replace(INTERNAL_REFERENCE, '')
    .replace(/\(\s*,\s*/g, '(')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ');
}

/**
 * Field names and section labels that exist only in the turn's instructions and
 * the user message it is sent: a reply that contains one is repeating them.
 */
const PROMPT_MARKERS = [
  'citedchunkids',
  'citedrunids',
  'recommendhuman',
  'customeraskedforperson',
  'knowledgeconflict',
  'help article excerpts',
  'account checks (',
  'prepared actions (',
  'agi_support_doc',
  'agi_support_check',
];

export function leaksInstructions(answer: string): boolean {
  const text = normalizeText(answer);
  return PROMPT_MARKERS.some((marker) => text.includes(marker));
}
