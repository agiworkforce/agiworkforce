/**
 * Which refund the customer means, read from their own words: the reason they gave and the
 * payment they named. Neither is ever filled in for them, and a payment that is still unclear
 * is asked about rather than guessed.
 */

import type { SupportToolFindings, SupportToolRow } from '@/lib/support/tools/types';

/** The refund reason the customer stated, never one the assistant invents. */
export function refundReason(question: string): string | null {
  const text = question.toLowerCase().replace(/[’]/g, "'");
  if (/\b(charged twice|double charge|duplicate|two charges|twice)\b/.test(text)) {
    return 'duplicate_charge';
  }
  if (
    /\b(don'?t recogni[sz]e|unrecogni[sz]ed|didn'?t authori[sz]e|not me|unauthori[sz]ed)\b/.test(
      text,
    )
  ) {
    return 'unrecognized_charge';
  }
  if (
    /\b(by accident|by mistake|accident|accidental|accidentally|didn'?t mean to|mistakenly)\b/.test(
      text,
    )
  ) {
    return 'accidental_purchase';
  }
  if (/\b(withdraw|withdrawal|cooling[- ]off)\b/.test(text)) return 'statutory_withdrawal';
  if (
    /\b(doesn'?t work|does not work|didn'?t work|broken|bug|not working|technical|keeps? (crashing|failing)|crashes)\b/.test(
      text,
    )
  ) {
    return 'technical_problem';
  }
  if (/\b(not what i expected|not as (described|expected)|disappointed)\b/.test(text)) {
    return 'not_as_expected';
  }
  return null;
}

/** A question about how refunds work, which the articles answer without reading any account. */
export function asksRefundPolicy(question: string): boolean {
  return /\b(refunds? policy|do (you|agi|agi workforce) (offer|give|do|provide|allow|make) (a )?(full )?refunds?|how (do|does) (your |a )?refunds? work|(are|is) .{0,40}\brefundable|money[- ]back guarantee|can (i|you|we) (get|have|ask for) a refund (if|after|when|later))\b/.test(
    question.toLowerCase(),
  );
}

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;
const MONTH_WORD =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const MONTH_THEN_DAY = new RegExp(`\\b${MONTH_WORD}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`);
const DAY_THEN_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH_WORD}\\b`);
const MONTH_ALONE = new RegExp(`\\b(?:in|from|for|my|your|the|on) ${MONTH_WORD}\\b`);
const ISO_DATE = /\b\d{4}-(\d{2})-(\d{2})\b/;
const SLASH_DATE = /\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/;
const MONEY =
  /(?:[$€£¥₹]\s?(\d[\d,]*(?:\.\d{1,2})?))|(?:\b(\d[\d,]*(?:\.\d{1,2})?)\s?(?:dollars?|euros?|pounds?|usd|eur|gbp|inr)\b)/;
/** The whole message is a number: the answer to "reply with its amount". */
const BARE_AMOUNT = /^\s*(\d[\d,]*(?:\.\d{1,2})?)\s*$/;
const NEWEST =
  /\b(?:(?:last|latest|most recent|newest) (?:payment|charge|purchase|bill|invoice|renewal|month)|(?:latest|most recent|newest) one)\b/;

interface NamedDay {
  month: number;
  day: number | null;
}

/** Every day the words can mean: "12/3" is 3 December or 12 March, so both are kept. */
function namedDays(text: string): NamedDay[] {
  const month = (word: string) => MONTHS.indexOf(word.slice(0, 3) as (typeof MONTHS)[number]) + 1;
  const iso = ISO_DATE.exec(text);
  if (iso) return [{ month: Number(iso[1]), day: Number(iso[2]) }];
  const monthFirst = MONTH_THEN_DAY.exec(text);
  if (monthFirst) return [{ month: month(monthFirst[1]!), day: Number(monthFirst[2]) }];
  const dayFirst = DAY_THEN_MONTH.exec(text);
  if (dayFirst) return [{ month: month(dayFirst[2]!), day: Number(dayFirst[1]) }];
  const slash = SLASH_DATE.exec(text);
  if (slash) {
    const [a, b] = [Number(slash[1]), Number(slash[2])];
    return [
      { month: a, day: b },
      { month: b, day: a },
    ].filter((day) => day.month >= 1 && day.month <= 12 && day.day >= 1 && day.day <= 31);
  }
  const alone = MONTH_ALONE.exec(text);
  return alone ? [{ month: month(alone[1]!), day: null }] : [];
}

function dayOfRow(row: SupportToolRow): NamedDay | null {
  return typeof row['date'] === 'string'
    ? (namedDays(row['date'].toLowerCase().replace(/,/g, ''))[0] ?? null)
    : null;
}

function amountOf(text: string): number | null {
  const match = MONEY.exec(text) ?? BARE_AMOUNT.exec(text);
  const digits = match?.[1] ?? match?.[2];
  return digits ? Number(digits.replace(/,/g, '')) : null;
}

/** The payments these words name, or null when they name none by date, amount or "the last one". */
export function namedPayments(
  message: string,
  rows: readonly SupportToolRow[],
): SupportToolRow[] | null {
  const text = message.toLowerCase().replace(/,(?=\s)/g, '');
  const amount = amountOf(text);
  // Without the amount, whose digits would otherwise read as a date.
  const days = namedDays(text.replace(MONEY, ' '));
  if (days.length === 0 && amount === null) {
    return NEWEST.test(text) && rows[0] ? [rows[0]] : null;
  }
  return rows.filter((row) => {
    const on = dayOfRow(row);
    const dayMatches =
      days.length === 0 ||
      days.some(
        (day) =>
          on?.month === day.month && (day.day === null || on.day === null || on.day === day.day),
      );
    const amountMatches = amount === null || amountOf(String(row['amount'] ?? '')) === amount;
    return dayMatches && amountMatches;
  });
}

const PLACES = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'] as const;
/** "The second one", "number 2". A bare "3rd" is as likely a day, so it needs the noun. */
const PLACE = new RegExp(
  `(?<!\\b(?:not|except|than) (?:the )?)\\b(?:(${PLACES.join('|')})(?= (?:one|payment|charge)\\b|[ .]*$)|([1-6])(?:st|nd|rd|th)(?= (?:one|payment|charge)\\b)|(?:number|option) ([1-6])\\b)`,
  'g',
);

function labelOf(row: SupportToolRow): string {
  return [row['date'], row['amount']].filter(Boolean).join(': ');
}

/** The payments a question of ours listed, in its order; empty for any other message. */
export function listedPayments(body: string): string[] {
  return body.includes(WHICH_ONE)
    ? [...body.matchAll(/^- (.+)$/gm)].map((match) => match[1]!.trim())
    : [];
}

/** The payment at the one place in our list these words point to. */
function placedPayment(
  message: string,
  listed: readonly string[],
  candidates: readonly SupportToolRow[],
): SupportToolRow | null {
  const text = message.toLowerCase().trim();
  const places = new Set(
    [...text.matchAll(PLACE)].map((match) =>
      match[1]
        ? PLACES.indexOf(match[1] as (typeof PLACES)[number]) + 1
        : Number(match[2] ?? match[3]),
    ),
  );
  if (/^[1-6]$/.test(text)) places.add(Number(text));
  const [place] = places;
  const label = place === undefined ? undefined : listed[place - 1];
  if (places.size !== 1 || label === undefined) return null;
  const before = listed.slice(0, place! - 1).filter((line) => line === label).length;
  return candidates.filter((row) => labelOf(row) === label)[before] ?? null;
}

export type RefundPaymentChoice =
  | { kind: 'payment'; ref: string }
  /** Several payments qualify and the customer's words pick none, or name one that is not there. */
  | { kind: 'ask'; payments: SupportToolRow[]; notFound: boolean }
  /** No payment qualifies, or the one they named does not: the checks say why. */
  | { kind: 'none' };

function qualifies(row: SupportToolRow): boolean {
  return row['outcome'] === 'automatic' || row['outcome'] === 'review';
}

/** Two charges for one thing on one day differ only in their ref: either is the duplicate. */
function interchangeable(rows: readonly SupportToolRow[]): boolean {
  return rows.every(
    (row) => row['date'] === rows[0]?.['date'] && row['amount'] === rows[0]?.['amount'],
  );
}

/**
 * The payment a refund card is for. `messages` are the customer's own on this subject, newest
 * first, so a correction ("no, the December one") wins over what they said before. `listed` are
 * the payments our own question had just named, which "the second one" points into.
 */
export function chooseRefundPayment(
  eligibility: SupportToolFindings,
  messages: readonly string[],
  reason: string,
  listed: readonly string[] = [],
): RefundPaymentChoice {
  const rows = Object.values(eligibility)
    .filter((value): value is readonly SupportToolRow[] => Array.isArray(value))
    .flat()
    .filter((row) => typeof row['ref'] === 'string');
  const candidates = rows.filter(qualifies);
  if (candidates.length === 0) return { kind: 'none' };

  for (const [index, message] of messages.entries()) {
    const named = namedPayments(message, rows);
    const placed =
      index === 0 && !named?.length ? placedPayment(message, listed, candidates) : null;
    if (placed) return { kind: 'payment', ref: String(placed['ref']) };
    if (!named) continue;
    if (named.length === 0) return { kind: 'ask', payments: candidates, notFound: true };
    const refundable = named.filter(qualifies);
    if (refundable.length === 0) return { kind: 'none' };
    if (refundable.length === 1 || (reason === 'duplicate_charge' && interchangeable(refundable))) {
      return { kind: 'payment', ref: String(refundable[0]!['ref']) };
    }
    return { kind: 'ask', payments: refundable, notFound: false };
  }
  return candidates.length === 1
    ? { kind: 'payment', ref: String(candidates[0]!['ref']) }
    : { kind: 'ask', payments: candidates, notFound: false };
}

const WHICH_ONE = 'Which one do you mean? Reply with its date or its amount.';

/** The question the turn asks when the payment is unclear: each choice by its date and amount. */
export function whichPaymentQuestion(
  choice: Extract<RefundPaymentChoice, { kind: 'ask' }>,
): string {
  const lines = choice.payments.slice(0, 6).map((row) => `- ${labelOf(row)}`);
  const opening = choice.notFound
    ? "I checked your recent payments and can't find one like that. These can be considered for a refund:"
    : 'I checked your recent payments, and more than one can be considered for a refund:';
  return `${opening}\n${lines.join('\n')}\n${WHICH_ONE}`;
}
