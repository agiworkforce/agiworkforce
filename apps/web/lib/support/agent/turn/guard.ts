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
 *   one. The assistant never executes anything itself.
 * - A verified fact must quote a value from the account check it names.
 */

import { normalizeText } from '../retrieval/tokenize';
import type { SupportToolFindings } from '@/lib/support/tools/types';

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
 * ("step 1", "2 options") carry no claim about the account or the product.
 */
const NEUTRAL_FIGURES: ReadonlySet<string> = new Set(['1', '2', '3', '4', '5']);

function figureText(sources: readonly string[]): string {
  return normalizeText(sources.join('\n')).replace(/,/g, '');
}

export function unsupportedFigures(answer: string, sources: readonly string[]): string[] {
  const haystack = figureText(sources);
  const figures = extractFigures(answer).filter(
    (figure) => !NEUTRAL_FIGURES.has(figure) && !figureSupported(haystack, figure),
  );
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

/**
 * Each action a reply may claim was done, the words that claim it, and the
 * stored event that proves it. Events are written by the server after the
 * action ran and was read back from its provider, so a matching event with a
 * successful outcome is the evidence; any other event is not.
 */
type CompletedEvidence =
  | { event: 'action_completed'; actionIncludes: readonly string[] }
  | { event: 'refund_update'; states: readonly string[] }
  | { event: 'case_opened' };

interface DoneClaimFamily {
  family: string;
  verbs: string;
  evidence: CompletedEvidence;
}

const DONE_CLAIM_FAMILIES: readonly DoneClaimFamily[] = [
  {
    family: 'refund',
    verbs: 'refunded|credited|reversed|reimbursed|issued',
    evidence: { event: 'refund_update', states: ['refunded'] },
  },
  {
    family: 'refund_filed',
    verbs: 'filed|submitted',
    evidence: { event: 'refund_update', states: ['filed', 'in_review', 'pending', 'refunded'] },
  },
  {
    family: 'cancel',
    verbs: 'cancell?ed|stopped',
    evidence: { event: 'action_completed', actionIncludes: ['cancel'] },
  },
  {
    family: 'resume',
    verbs: 'resumed|reactivated|restarted',
    evidence: { event: 'action_completed', actionIncludes: ['resume'] },
  },
  {
    family: 'plan_change',
    verbs: 'upgraded|downgraded|switched|activated|applied',
    evidence: { event: 'action_completed', actionIncludes: ['plan', 'resync'] },
  },
  {
    family: 'key',
    verbs: 'regenerated|rotated|revoked|disconnected',
    evidence: { event: 'action_completed', actionIncludes: ['regenerate', 'revoke'] },
  },
  {
    family: 'escalation',
    verbs: 'escalated|forwarded|passed on',
    evidence: { event: 'case_opened' },
  },
  {
    family: 'generic',
    verbs:
      'processed|reset|changed|deleted|removed|restored|fixed|resolved|unlocked|approved|updated|done',
    evidence: { event: 'action_completed', actionIncludes: [''] },
  },
];

const CLAIM_SUBJECT =
  '(?:your|the|a|this|that) (?:[a-z0-9]+ ){0,3}(?:subscription|plan|refund|account|api key|key|connector|charge|payment|case|ticket|request|password|email|data|renewal|invoice|cancellation)';

function claimPatterns(verbs: string): RegExp[] {
  return [
    new RegExp(`\\b(?:i|we)(?: have|'ve| just| already| now)* (?:${verbs})\\b`),
    new RegExp(
      `\\b${CLAIM_SUBJECT}(?: (?:has|have|is|was|got))?(?: now| just| already)?(?: been)? (?:${verbs})\\b`,
    ),
    new RegExp(`\\b(?:has|have) (?:now |just |already )?been (?:${verbs})\\b`),
  ];
}

const FAMILY_PATTERNS = DONE_CLAIM_FAMILIES.map((family) => ({
  family,
  patterns: claimPatterns(family.verbs),
}));

const EXTRA_CLAIMS: readonly { family: string; pattern: RegExp }[] = [
  {
    family: 'escalation',
    pattern:
      /\b(?:i|we)(?:'ve| have)? (?:opened|created|started|raised) (?:a |an |the |your )?(?:case|ticket)\b/,
  },
  {
    family: 'refund_filed',
    pattern:
      /\b(?:i|we)(?:'ve| have)? (?:filed|submitted|started|requested) (?:a |an |the |your )?refund\b/,
  },
  {
    family: 'refund',
    pattern: /\brefund (?:is|was) (?:on its way|approved|complete|completed|done|sent)\b/,
  },
  {
    family: 'generic',
    pattern: /\b(?:it'?s|that'?s|this is) (?:done|sorted|taken care of|fixed)\b/,
  },
];

/** "No refund has been issued" denies the action; it claims nothing was done. */
const NEGATED = /\b(?:no|not|never|nothing|none)\b|n't\b/;

/** A sentence that only says what may have happened, or what will once confirmed, claims nothing. */
const HEDGE =
  /\b(?:if|whether|when|once|after you|unless|may|might|could|possibly|perhaps|probably|likely)\b/;

/**
 * A sentence that only supposes a plan or status ("if you're on Max"). A guess
 * ("you're probably on Max") is still a claim about this customer, so the state
 * check skips conditionals only, not the probability words HEDGE also holds.
 */
const CONDITIONAL = /\b(?:if|whether|when|once|after you|unless)\b/;

/**
 * Where or how something is done, not that it was: "the portal where your
 * subscription is changed", "your plan is changed through Manage billing". A
 * present-tense passive followed by the place or means, or a match that a
 * "where" clause opens, describes the route to an action; "has been changed",
 * "was changed" and a bare "is changed." still claim it.
 */
function describesTheWay(sentence: string, match: RegExpExecArray): boolean {
  const before = sentence.slice(0, match.index);
  const after = sentence.slice(match.index + match[0].length);
  if (/\bwhere\s*$/.test(before)) return true;
  return /\b(?:is|are)\b/.test(match[0]) && /^\s+(?:in|through|from|via|on|using|at)\b/.test(after);
}

/**
 * "The password reset link", "a password reset email": with no auxiliary before
 * it, "reset" after its subject is the name of a thing, not a statement that a
 * reset happened. "Was reset", "has been reset" and "I reset" still claim it.
 */
function namesAReset(match: RegExpExecArray): boolean {
  return /\breset$/.test(match[0]) && !/\b(?:has|have|is|was|got|been)\b/.test(match[0]);
}

export interface DoneClaim {
  family: string;
  text: string;
  /** "I refunded", "we cancelled": the assistant or the team says it acted. */
  firstPerson: boolean;
}

/** The claims in a reply that an action was done, outside hedged sentences. */
export function doneClaims(answer: string): DoneClaim[] {
  const prepared = normalizeText(answer).replace(/[’]/g, "'");
  const found: DoneClaim[] = [];
  for (const sentence of prepared.split(/(?<=[.!?])\s+|\n+/)) {
    if (HEDGE.test(sentence)) continue;
    for (const { family, patterns } of FAMILY_PATTERNS) {
      for (const [index, pattern] of patterns.entries()) {
        const match = pattern.exec(sentence);
        if (
          match &&
          !NEGATED.test(sentence.slice(0, match.index + match[0].length)) &&
          !(index !== 0 && (describesTheWay(sentence, match) || namesAReset(match)))
        ) {
          found.push({ family: family.family, text: match[0], firstPerson: index === 0 });
          break;
        }
      }
    }
    for (const extra of EXTRA_CLAIMS) {
      const match = extra.pattern.exec(sentence);
      if (match && !NEGATED.test(sentence.slice(0, match.index + match[0].length))) {
        found.push({ family: extra.family, text: match[0], firstPerson: true });
      }
    }
  }
  return found;
}

export interface StoredEvent {
  eventType: string | null;
  payload?: unknown;
}

function eventProves(evidence: CompletedEvidence, event: StoredEvent): boolean {
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  switch (evidence.event) {
    case 'refund_update':
      return (
        event.eventType === 'refund_update' &&
        typeof payload['state'] === 'string' &&
        evidence.states.includes(payload['state'])
      );
    case 'action_completed':
      return (
        event.eventType === 'action_completed' &&
        payload['outcome'] === 'ok' &&
        typeof payload['actionId'] === 'string' &&
        evidence.actionIncludes.some((part) => (payload['actionId'] as string).includes(part))
      );
    case 'case_opened':
      return event.eventType === 'case_opened' || event.eventType === 'case_reopened';
  }
}

/** The done-claims no stored event proves. */
/**
 * The state values that state, as a fact, what a passive claim says happened:
 * "your payment was refunded" is a verified fact when a check's row says the
 * payment is refunded, and an invention otherwise. Matched against values only
 * (see `stateValues`), never against column names, so a `refunded: null` cell
 * proves nothing.
 */
const FACT_STATES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  refund: ['refunded', 'partially_refunded'],
  refund_filed: ['filed', 'in_review', 'pending', 'refunded'],
  cancel: ['canceled', 'cancelled', 'cancel_at_period_end'],
  resume: ['resumed'],
  plan_change: ['applied'],
  key: ['revoked', 'regenerated', 'disconnected'],
  escalation: [],
  generic: [],
});

/** "Your payment was processed" is about a payment; "your refund was processed" is not. */
const PAYMENT_SUBJECT = /\b(?:payment|charge|invoice|plan)\b/;

/** A generic verb a check can state as fact; "resolved", "fixed" and the rest never are. */
const GENERIC_FACT_STATES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  processed: ['paid', 'succeeded'],
  applied: ['applied'],
});

/**
 * The state values this turn's checks report, as a set of normalized values:
 * every string cell and scalar, `refunded` for a row whose refunded amount is
 * set, and the name of each boolean flag that is true. Column names alone never
 * enter the set.
 */
export function stateValues(findings: readonly SupportToolFindings[]): ReadonlySet<string> {
  const values = new Set<string>();
  const addScalar = (key: string, value: unknown) => {
    if (typeof value === 'string' && value) values.add(normalizeText(value).trim());
    if (value === true) values.add(key);
  };
  for (const finding of findings) {
    for (const [key, value] of Object.entries(finding)) {
      if (Array.isArray(value)) {
        for (const row of value) {
          for (const [cell, cellValue] of Object.entries(row)) addScalar(cell, cellValue);
          if (
            row['refunded'] !== null &&
            row['refunded'] !== undefined &&
            row['refunded'] !== false
          ) {
            values.add('refunded');
          }
        }
      } else {
        addScalar(key, value);
      }
    }
  }
  return values;
}

/** Verbs that, said of a plan, state its status rather than a change made to it. */
const PLAN_STATUS_VERBS: ReadonlySet<string> = new Set(['applied', 'activated']);

/**
 * "Your Premium plan is applied" or "is activated" restates a subscription the
 * checks show as active; an upgrade, downgrade or switch is never the fact of a
 * status. A plan the sentence names must be the plan a check shows.
 */
function restatesAnActivePlan(
  claim: DoneClaim,
  states: ReadonlySet<string>,
  planLabels: readonly string[],
): boolean {
  const verb = claim.text.split(' ').at(-1) ?? '';
  if (claim.family !== 'plan_change' || !PLAN_STATUS_VERBS.has(verb) || !states.has('active')) {
    return false;
  }
  return planLabels
    .map((label) => label.toLowerCase())
    .filter((label) =>
      new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(claim.text),
    )
    .every((label) => states.has(label) || states.has(label.replace(/\s+/g, '_')));
}

export function unprovenDoneClaims(
  answer: string,
  events: readonly StoredEvent[],
  states: ReadonlySet<string> = new Set(),
  planLabels: readonly string[] = [],
): DoneClaim[] {
  const families = new Map(DONE_CLAIM_FAMILIES.map((family) => [family.family, family]));
  return doneClaims(answer).filter((claim) => {
    const family = families.get(claim.family);
    if (!family) return true;
    if (events.some((event) => eventProves(family.evidence, event))) return false;
    if (claim.firstPerson) return true;
    // "Your connector was disconnected" restates a check whose state is disconnected.
    const verb = claim.text.split(' ').at(-1) ?? '';
    if (verb && states.has(verb)) return false;
    if (restatesAnActivePlan(claim, states, planLabels)) return false;
    const stated =
      claim.family === 'generic'
        ? Object.entries(GENERIC_FACT_STATES).flatMap(([genericVerb, accepted]) =>
            claim.text.endsWith(genericVerb) && PAYMENT_SUBJECT.test(claim.text) ? accepted : [],
          )
        : (FACT_STATES[claim.family] ?? []);
    return !stated.some((state) => states.has(state));
  });
}

const STATUS_WORDS: Readonly<Record<string, string>> = Object.freeze({
  active: 'active',
  'past due': 'past_due',
  overdue: 'past_due',
  unpaid: 'unpaid',
  paused: 'paused',
  trialing: 'trialing',
  'on a trial': 'trialing',
  incomplete: 'incomplete',
  expired: 'expired',
  canceled: 'canceled',
  cancelled: 'canceled',
  'set to cancel': 'cancel_at_period_end',
  'scheduled to cancel': 'cancel_at_period_end',
  'set to end': 'cancel_at_period_end',
});

const STATUS_CLAIM = new RegExp(
  `\\byour (?:[a-z0-9]+ ){0,2}(?:plan|subscription|membership)(?: is| was| has been| shows as| shows)(?: still| now| currently)? (${Object.keys(STATUS_WORDS).join('|')})\\b`,
);

function planClaimPattern(labels: readonly string[]): RegExp {
  const alternatives = labels
    .map((label) => label.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length)
    .join('|');
  // "You have" names a plan only with the noun after it: "you have Free routing"
  // or "you have Max usage" is not a statement of the customer's plan.
  return new RegExp(
    `\\b(?:you(?:'re| are) on (?:the |a |an )?(${alternatives})\\b|your (?:current )?(?:plan|subscription) is (?:the |a |an )?(${alternatives})\\b|you have (?:the |a |an )?(${alternatives}) (?:plan|subscription)\\b)`,
  );
}

/**
 * A statement of the customer's plan or subscription status must match this
 * turn's account checks: an article lists every plan, so it is no evidence of
 * which one this customer is on.
 */
export function unsupportedAccountState(
  answer: string,
  planLabels: readonly string[],
  findings: readonly string[],
): string[] {
  const haystack = normalizeText(findings.join('\n'));
  const problems: string[] = [];
  const planPattern = planClaimPattern(planLabels);
  // Per sentence, and a sentence that only supposes ("if you're on Max…")
  // states nothing about this customer.
  for (const sentence of normalizeText(answer)
    .replace(/[’]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)) {
    if (CONDITIONAL.test(sentence)) continue;
    const plan = planPattern.exec(sentence);
    const named = plan?.[1] ?? plan?.[2] ?? plan?.[3];
    if (
      named &&
      !new RegExp(`\\b${named.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(haystack)
    ) {
      problems.push(plan![0]);
    }
    const status = STATUS_CLAIM.exec(sentence);
    if (status?.[1]) {
      const word = STATUS_WORDS[status[1]];
      const supported =
        word === 'cancel_at_period_end'
          ? /cancel_at_period_end true|set to end at the period end/.test(haystack)
          : new RegExp(`\\b${word}\\b`).test(haystack.replace(/cancelled/g, 'canceled'));
      if (!supported) problems.push(status[0]);
    }
  }
  return problems;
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
