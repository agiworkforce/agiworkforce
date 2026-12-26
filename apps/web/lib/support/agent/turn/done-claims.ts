import { normalizeText } from '../retrieval/tokenize';
import type { SupportToolFindings } from '@/lib/support/tools/types';
import {
  CONDITION_FOLLOWS,
  CONDITIONAL,
  HEDGE,
  LEADING_CONDITION,
  NEGATED,
  ownClause,
} from './clauses';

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
  /** Verbs that claim an action only when we say we did it: "your trial ended" states a fact. */
  ownVerbs?: string;
  evidence: CompletedEvidence;
}

const DONE_CLAIM_FAMILIES: readonly DoneClaimFamily[] = [
  {
    family: 'refund',
    verbs: 'refunded|credited|reversed|reimbursed|issued',
    ownVerbs: 'returned|waived',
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
    ownVerbs: 'ended|terminated|turned off|switched off',
    evidence: { event: 'action_completed', actionIncludes: ['cancel'] },
  },
  {
    family: 'resume',
    verbs: 'resumed|reactivated|restarted',
    ownVerbs: 'reinstated',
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
    ownVerbs: 'closed|granted|extended|adjusted|corrected',
    evidence: { event: 'action_completed', actionIncludes: [''] },
  },
];

const CLAIM_SUBJECT =
  '(?:your|the|a|this|that) (?:[a-z0-9]+ ){0,3}(?:subscription|plan|refund|account|api key|key|connector|charge|payment|case|ticket|request|password|email|data|renewal|invoice|cancellation)';

function claimPatterns(verbs: string, ownVerbs?: string): RegExp[] {
  return [
    new RegExp(
      `\\b(?:i|we)(?: have|'ve| just| already| now)* (?:${ownVerbs ? `${verbs}|${ownVerbs}` : verbs})\\b`,
      'g',
    ),
    new RegExp(
      `\\b${CLAIM_SUBJECT}(?: (?:has|have|is|was|got))?(?: now| just| already)?(?: been)? (?:${verbs})\\b`,
      'g',
    ),
    new RegExp(`\\b(?:has|have) (?:now |just |already )?been (?:${verbs})\\b`, 'g'),
  ];
}

const FAMILY_PATTERNS = DONE_CLAIM_FAMILIES.map((family) => ({
  family,
  patterns: claimPatterns(family.verbs, family.ownVerbs),
}));

/** `byUs`: we say we did it, so a condition elsewhere in the sentence does not soften it. */
const EXTRA_CLAIMS: readonly { family: string; byUs?: true; pattern: RegExp }[] = [
  {
    family: 'escalation',
    byUs: true,
    pattern:
      /\b(?:i|we)(?:'ve| have)? (?:opened|created|started|raised) (?:a |an |the |your )?(?:case|ticket)\b/g,
  },
  {
    family: 'refund_filed',
    byUs: true,
    pattern:
      /\b(?:i|we)(?:'ve| have)? (?:filed|submitted|started|requested) (?:a |an |the |your )?refund\b/g,
  },
  {
    family: 'refund',
    pattern: /\brefund (?:is|was) (?:on its way|approved|complete|completed|done|sent)\b/g,
  },
  {
    family: 'generic',
    pattern: /\b(?:it'?s|that'?s|this is) (?:done|sorted|taken care of)\b/g,
  },
  {
    family: 'problem_fixed',
    pattern:
      /\b(?:(?:problem|bug|issue|error|crash|glitch)(?:s|es)?|it|this|that)(?:'s| is| was| has been| have been| are| were| got)(?: now| already| since| been)* (?:fixed|resolved|solved|repaired)\b(?! (?:by|with|when|if|once|after)\b)/g,
  },
  {
    family: 'fix_released',
    pattern:
      /\b(?:fix|patch|correction)(?: for [^.,;]{1,60}?)?(?: is| was| has been| went)(?: now| already| since)* (?:released|live|out|shipped|deployed|rolled out|available)\b/g,
  },
];

/** Claims about a product problem, proven only by the status a check of this turn reports. */
const PROBLEM_STATES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  problem_fixed: ['fixed'],
  fix_released: ['fix_released', 'fixed'],
});

/**
 * Whether the sentence only supposes a claim. A word that hedges must govern it: "it may have
 * been refunded" does, "I've refunded it, and it may take a few days" does not, whatever else
 * the sentence says.
 */
function supposed(sentence: string, match: RegExpExecArray, firstPerson: boolean): boolean {
  const { clause, tight } = ownClause(sentence, match.index);
  if (HEDGE.test(tight) || CONDITIONAL.test(firstPerson ? tight : clause)) return true;
  if (firstPerson) return false;
  const present = /\b(?:is|are)\b/.test(match[0]) && !/\bbeen\b/.test(match[0]);
  const perfect = /\b(?:has|have)\b/.test(match[0]);
  if (!perfect && LEADING_CONDITION.test(sentence)) return true;
  return present && CONDITION_FOLLOWS.test(sentence.slice(match.index + match[0].length));
}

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

/** The claims in a reply that an action was done, except those the sentence only supposes. */
export function doneClaims(answer: string): DoneClaim[] {
  const prepared = normalizeText(answer).replace(/[’]/g, "'");
  const found: DoneClaim[] = [];
  for (const sentence of prepared.split(/(?<=[.!?])\s+|\n+/)) {
    const claimed = (match: RegExpExecArray, byUs: boolean) =>
      !NEGATED.test(`${ownClause(sentence, match.index).tight}${match[0]}`) &&
      !supposed(sentence, match, byUs);
    for (const { family, patterns } of FAMILY_PATTERNS) {
      const claims = patterns.flatMap((pattern, index) => {
        const byUs = index === 0;
        return [...sentence.matchAll(pattern)]
          .filter(
            (match) =>
              claimed(match, byUs) &&
              (byUs || !(describesTheWay(sentence, match) || namesAReset(match))),
          )
          .map((match) => ({ family: family.family, text: match[0], firstPerson: byUs }));
      });
      // Two patterns can read one claim; the first says who is said to have acted.
      if (claims[0]) found.push(claims[0]);
    }
    for (const extra of EXTRA_CLAIMS) {
      const match = [...sentence.matchAll(extra.pattern)].find((candidate) =>
        claimed(candidate, extra.byUs === true),
      );
      if (match) found.push({ family: extra.family, text: match[0], firstPerson: true });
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
  cancel: ['canceled', 'cancelled', 'cancel_at_period_end', 'expired', 'ended'],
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
    const problem = PROBLEM_STATES[claim.family];
    if (problem) {
      // "It was resolved" may speak of a support case, whose status is that very word.
      const own = claim.text.split(' ').at(-1) === 'resolved' ? [...problem, 'resolved'] : problem;
      return !own.some((state) => states.has(state));
    }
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
