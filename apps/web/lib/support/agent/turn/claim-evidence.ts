import { normalizeText, tokenize } from '../retrieval/tokenize';
import type { SupportToolFindings, SupportToolRow } from '@/lib/support/tools/types';
import { doneClaims, type ClaimFamily, type DoneClaim } from './done-claims';
import { namedPayments } from './refund-choice';

/**
 * What proves the claims a reply makes (`done-claims.ts`): the stored event of an action, or a
 * row of this turn's checks about the very thing the sentence names. One refunded payment says
 * nothing about another, and one fixed problem nothing about the rest.
 */

export interface StoredEvent {
  eventType: string | null;
  body?: string;
  payload?: unknown;
}

interface CheckedRow {
  row: SupportToolRow;
  states: ReadonlySet<string>;
}

/** This turn's checks, as the values that can state a fact. */
export interface CheckedFacts {
  /** Every string value, and the name of every flag that is true. */
  values: ReadonlySet<string>;
  /** The same for what a check says of the whole account, outside its lists. */
  account: ReadonlySet<string>;
  lists: Readonly<Record<string, readonly CheckedRow[]>>;
}

const NOTHING_CHECKED: CheckedFacts = { values: new Set(), account: new Set(), lists: {} };

/** A column name alone proves nothing: `refunded: null` is not a refund. */
function statesOf(cells: Readonly<Record<string, unknown>>): Set<string> {
  const states = new Set<string>();
  for (const [key, value] of Object.entries(cells)) {
    if (typeof value === 'string' && value) states.add(normalizeText(value).trim());
    if (value === true) states.add(key);
  }
  if (
    cells['refunded'] !== null &&
    cells['refunded'] !== undefined &&
    cells['refunded'] !== false
  ) {
    states.add('refunded');
  }
  return states;
}

export function stateValues(findings: readonly SupportToolFindings[]): CheckedFacts {
  const account = new Set<string>();
  const lists: Record<string, CheckedRow[]> = {};
  for (const finding of findings) {
    const scalars: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(finding)) {
      if (!Array.isArray(value)) {
        scalars[key] = value;
        continue;
      }
      const rows = (value as readonly SupportToolRow[]).map((row) => ({
        row,
        states: statesOf(row),
      }));
      lists[key] = [...(lists[key] ?? []), ...rows];
    }
    for (const state of statesOf(scalars)) account.add(state);
  }
  const values = new Set([
    ...account,
    ...Object.values(lists).flatMap((rows) => rows.flatMap((item) => [...item.states])),
  ]);
  return { values, account, lists };
}

// --- What a claim is about ----------------------------------------------------

/** The claim with the words that say what it is about: "the export problem", "a fix for it". */
function aboutOf(claim: DoneClaim): { before: string; after: string } {
  const lead = claim.sentence.slice(0, claim.at);
  const named = /(?:^|\s)((?:the|your|this|that|a|an|both|all|these|those) [^,;:]*)$/.exec(lead);
  // The nearest "the" or "your" opens the name of the thing, unless the claim opens with one.
  const nearest = named?.[1]?.split(/\s(?=(?:the|your|this|that|a|an|both|these|those) )/).at(-1);
  const opens = /^(?:the|your|this|that|a|an|both|these|those) \S/.test(claim.text);
  const rest = claim.sentence.slice(claim.at + claim.text.length);
  return {
    before: `${opens ? '' : (nearest ?? '')}${claim.text}`,
    after: rest.split(/[,;:]|\bbut\b|\bwhile\b|\band (?:the|your|it|we|i|a)\b/)[0] ?? '',
  };
}

/** Words that name no particular problem, case or service. */
const NAMES_NOTHING: ReadonlySet<string> = new Set(
  tokenize(
    `problem problems bug bugs issue issues error errors glitch fault fix fixes fixed fixing patch
     correction hotfix change changes changed resolve resolved resolves solve solved solves repair
     repaired repairs patched addressed addresses corrected corrects gone longer happens happen
     occurs report reports reported reporting release released releases shipped deployed rolled
     live available included includes contains comes brings holds landed merged published pushed
     launched delivered made make issued version versions update updates updated build app apps
     product team teams support billing engineers engineering developers staff specialist
     specialists person now already just also since recently finally fully completely successfully
     went go goes come came good great glad news both every each any all
     today yesterday week month last latest new newest newer current recent earlier previous first
     second other one same known you your ours will should going expected planned scheduled due
     coming way next case cases ticket tickets request requests conversation connector connectors
     connection connected disconnected revoked regenerated rotated key keys api closed open opened
     status account plan subscription has been was were seems got get everyone good news see says
     january february march april june july august september october november december`,
  ),
);

function namesIn(text: string): string[] {
  return tokenize(text).filter((word) => !NAMES_NOTHING.has(word) && !/^\d+$|ly$/.test(word));
}

/** What identifies a row: what it is called, on which app, in which version; never its status. */
function identityOf({ row }: CheckedRow): ReadonlySet<string> {
  const cells = Object.entries(row)
    .filter(([key, value]) => typeof value === 'string' && !/status|state|meaning|_at$/.test(key))
    .map(([, value]) => String(value));
  return new Set(tokenize(cells.join(' ')));
}

function bestMatches(rows: readonly CheckedRow[], words: readonly string[]): CheckedRow[] {
  const scores = rows.map((item) => {
    const identity = identityOf(item);
    return words.filter((word) => identity.has(word)).length;
  });
  const best = Math.max(0, ...scores);
  return best === 0 ? [] : rows.filter((_, index) => scores[index] === best);
}

/**
 * The rows a claim speaks of: those its own words name best, else those the sentence before
 * named ("You reported a login problem. It is fixed."), else every row. Null when it names
 * something no row holds.
 */
function rowsNamed(claim: DoneClaim, rows: readonly CheckedRow[]): readonly CheckedRow[] | null {
  const { before, after } = aboutOf(claim);
  const own = bestMatches(rows, namesIn(`${before} ${after}`));
  if (own.length > 0) return own;
  if (namesIn(before).length > 0) return null;
  for (const sentence of claim.earlier) {
    const words = namesIn(sentence);
    const matches = bestMatches(rows, words);
    if (matches.length > 0) return matches;
  }
  return rows;
}

function holds(item: CheckedRow, accepted: readonly string[]): boolean {
  return accepted.some((state) => item.states.has(state));
}

/** Every row the claim speaks of is in one of these states. */
function listProves(
  claim: DoneClaim,
  rows: readonly CheckedRow[],
  accepted: readonly string[],
): boolean {
  if (!rows.some((item) => holds(item, accepted))) return false;
  const named = rowsNamed(claim, rows);
  return named !== null && named.every((item) => holds(item, accepted));
}

// --- Payments -----------------------------------------------------------------

const MONEY = /[$€£¥₹]\s?\d[\d.,]*\d|[$€£¥₹]\s?\d/;

/** One payment under each amount it may be called by: what was paid, and what was refunded. */
function asPayments(item: CheckedRow): SupportToolRow[] {
  const text = typeof item.row['payment'] === 'string' ? item.row['payment'] : '';
  const date = item.row['date'] ?? / on (.+)$/.exec(text)?.[1] ?? null;
  const amounts = [item.row['amount'] ?? MONEY.exec(text)?.[0], item.row['refunded']].filter(
    (amount): amount is string => typeof amount === 'string' && MONEY.test(amount),
  );
  return (amounts.length > 0 ? amounts : [null]).map((amount) => ({ date, amount }));
}

/** The rows these words pick by date or amount; null when they name neither. */
function paymentsPicked(words: string, rows: readonly CheckedRow[]): CheckedRow[] | null {
  const views = rows.flatMap((item) => asPayments(item).map((view) => ({ item, view })));
  const picked = namedPayments(
    words,
    views.map(({ view }) => view),
  );
  if (!picked) return null;
  const nameless = views.filter(({ view }) => view['date'] === null && view['amount'] === null);
  return [
    ...new Set([
      ...views.filter(({ view }) => picked.includes(view)).map(({ item }) => item),
      ...nameless.map(({ item }) => item),
    ]),
  ];
}

const ITS_PAYMENT =
  /(?:^ |\b(?:for|on|of|against|from) )(?:your|the|a) (?:[a-z0-9$€£.'-]+ ){0,4}?(?:payment|charge|purchase|invoice|renewal)\b(?: (?:of|on|from) .*)?/;

/** Lists that hold refunds, where each row is one; any other list holds payments. */
const REFUND_LISTS: ReadonlySet<string> = new Set(['refund_requests', 'refund_events']);

/** Whether the payments a claim names are each in one of these states. */
function paymentsProve(
  claim: DoneClaim,
  lists: Readonly<Record<string, readonly CheckedRow[]>>,
  accepted: readonly string[],
): boolean {
  const groups = Object.entries(lists).filter(([, rows]) => rows.length > 0);
  const { before, after } = aboutOf(claim);
  const own = `${before} ${ITS_PAYMENT.exec(after)?.[0] ?? ''}`;

  const proven = (words: string): boolean | null => {
    // "Your November and October payments" names two, each as "the ... payment".
    const parts = words.split(/\band\b/).map((part) => `the ${part.trim()}`);
    const picked = parts.map((part) =>
      groups
        .map(([, rows]) => paymentsPicked(part, rows))
        .filter((rows): rows is CheckedRow[] => rows !== null),
    );
    const naming = picked.filter((perList) => perList.length > 0);
    if (naming.length === 0) return null;
    return naming.every((perList) =>
      perList.some((rows) => rows.length > 0 && rows.every((item) => holds(item, accepted))),
    );
  };

  const named = proven(own);
  if (named !== null) return named;
  // A date after the verb is when it was refunded, so it picks a payment only if one fits.
  for (const sentence of [claim.sentence, ...claim.earlier]) {
    if (proven(sentence)) return true;
  }
  const refunds = groups.filter(([name]) => REFUND_LISTS.has(name));
  if (/\brefund/.test(before) && !/\b(?:payment|charge|purchase|invoice)\b/.test(before)) {
    return refunds.length > 0
      ? refunds.some(([, rows]) => rows.every((item) => holds(item, accepted)))
      : groups.some(([, rows]) => rows.some((item) => holds(item, accepted)));
  }
  return groups.some(([, rows]) => rows.every((item) => holds(item, accepted)));
}

// --- Events -------------------------------------------------------------------

/** Actions whose completion proves a family; their ids name what they do. */
const PROVEN_BY_ACTION: Partial<Record<ClaimFamily, readonly string[]>> = {
  cancel: ['cancel'],
  resume: ['resume'],
  plan_change: ['plan', 'resync'],
  key: ['regenerate', 'revoke'],
  generic: [''],
};

function payloadOf(event: StoredEvent): Record<string, unknown> {
  return (event.payload ?? {}) as Record<string, unknown>;
}

function actionDone(events: readonly StoredEvent[], ids: readonly string[]): boolean {
  return events.some((event) => {
    const { outcome, actionId } = payloadOf(event);
    return (
      event.eventType === 'action_completed' &&
      outcome === 'ok' &&
      typeof actionId === 'string' &&
      ids.some((part) => actionId.includes(part))
    );
  });
}

/** Where each refund the thread reports stands now, with the payment it is for. */
function refundEvents(events: readonly StoredEvent[]): CheckedRow[] {
  const latest = new Map<unknown, CheckedRow>();
  for (const event of events) {
    if (event.eventType !== 'refund_update') continue;
    const { refundRequestId, state, facts } = payloadOf(event);
    const fact = (label: string) =>
      (Array.isArray(facts) ? (facts as { label?: unknown; value?: unknown }[]) : []).find(
        (item) => item.label === label,
      )?.value;
    const row: SupportToolRow = {
      payment: typeof fact('Payment') === 'string' ? String(fact('Payment')) : null,
      refunded: typeof fact('Refunded') === 'string' ? String(fact('Refunded')) : null,
    };
    latest.set(refundRequestId, { row, states: new Set([String(state)]) });
  }
  return [...latest.values()];
}

const REFUND_STATES = ['refunded', 'partially_refunded', 'already_refunded', 'refunded_by_store'];
const FILED_STATES = ['filed', 'in_review', 'pending', 'pending_request', 'processing', 'refunded'];

function refundProven(
  claim: DoneClaim,
  events: readonly StoredEvent[],
  checked: CheckedFacts,
): boolean {
  const filed = claim.family === 'refund_filed';
  const stored = { refund_events: refundEvents(events) };
  const accepted = filed ? FILED_STATES : ['refunded'];
  if (paymentsProve(claim, stored, accepted)) return true;
  if (claim.firstPerson) return false;
  return paymentsProve(
    claim,
    { ...checked.lists, ...stored },
    filed ? FILED_STATES : REFUND_STATES,
  );
}

// --- Problems and cases -------------------------------------------------------

const CASE = /\b(?:case|ticket|support request|conversation)s?\b/;
const LAST_ONE = /\b(?:last|latest|most recent|newest)\b/;

/** "It was resolved" may speak of a support case, whose status is that very word. */
function caseProves(claim: DoneClaim, checked: CheckedFacts, verb: string): boolean {
  if (checked.account.has(verb)) return true;
  return Object.values(checked.lists).some((rows) => {
    const cases = rows.filter(({ row }) => typeof row['case_status'] === 'string');
    const newest = LAST_ONE.test(claim.sentence) ? cases.slice(0, 1) : cases;
    return listProves(claim, newest, [verb]);
  });
}

/** The sentence speaks of a case, or its "it" follows one that does. */
function speaksOfACase(claim: DoneClaim): boolean {
  if (CASE.test(claim.sentence)) return true;
  return (
    /^(?:it|this|that|they)\b/.test(claim.text) &&
    CASE.test(claim.earlier[0] ?? '') &&
    !/\b(?:problem|bug|issue|error|crash)/.test(claim.earlier[0] ?? '')
  );
}

const GIVES_A_TIME =
  /\b(?:today|tomorrow|tonight|soon|shortly|next|this (?:week|month|year)|within|in (?:the )?(?:\d+|a few|an?|coming) |by (?:the end|\w+day|january|february|march|april|may|june|july|august|september|october|november|december)|later|monday|tuesday|wednesday|thursday|friday|saturday|sunday|end of)\b/;

function promisesNoTime(claim: DoneClaim): boolean {
  return !GIVES_A_TIME.test(claim.sentence.replace(/\bnext (?:release|version|update)\b/g, ''));
}

// --- Promises -----------------------------------------------------------------

const PROMISED_VERB =
  /\b(e?mail|contact|reach|get back|touch|repl|respon|follow|call|messag|writ|know|notif|updat|answer|look|review|investigat|check|handl|take|fix|sort|refund|cancel|decid|resolv|work|escalat|forward|tell|alert|inform|ask|hear)\w*/g;
const SOMEBODY = /\b(?:team|person|specialists?|engineers?|support|billing|staff|we|they|i)\b/;

/** A source says that somebody does this: the refund card, an article, a specialist. */
function saidBySource(claim: DoneClaim, sources: readonly string[]): boolean {
  const verb = [...claim.text.matchAll(PROMISED_VERB)].at(-1)?.[1];
  if (!verb) return false;
  const says = new RegExp(`\\b${verb.replace(/^e?mail$/, 'e?mail')}`);
  return sources.some((source) =>
    normalizeText(source)
      .split(/[.!?;\n]+/)
      .some((sentence) => SOMEBODY.test(sentence) && says.test(sentence)),
  );
}

function caseIsWithSupport(events: readonly StoredEvent[]): boolean {
  return (
    events.some(
      (event) => event.eventType === 'case_opened' || event.eventType === 'case_reopened',
    ) || refundEvents(events).some((item) => holds(item, ['filed', 'in_review', 'pending']))
  );
}

/** Buying credits by itself goes on after a plan ends, so ending it is not the last charge. */
function stillReloads(events: readonly StoredEvent[]): boolean {
  return events.some((event) => /\breload is on\b/i.test(event.body ?? ''));
}

// --- The verdict --------------------------------------------------------------

/** Account-wide states that state, as a fact, what a passive claim says happened. */
const ACCOUNT_STATES: Partial<Record<ClaimFamily, readonly string[]>> = {
  cancel: ['canceled', 'cancelled', 'cancel_at_period_end', 'expired', 'ended'],
  resume: ['resumed'],
  plan_change: ['applied'],
};

/** Verbs that, said of a plan, state its status rather than a change made to it. */
const PLAN_STATUS_VERBS: ReadonlySet<string> = new Set(['applied', 'activated']);

/**
 * "Your Premium plan is applied" or "is activated" restates a subscription the
 * checks show as active; an upgrade, downgrade or switch is never the fact of a
 * status. A plan the sentence names must be the plan a check shows.
 */
function restatesAnActivePlan(
  claim: DoneClaim,
  verb: string,
  checked: CheckedFacts,
  planLabels: readonly string[],
): boolean {
  if (!PLAN_STATUS_VERBS.has(verb) || !checked.values.has('active')) return false;
  return planLabels
    .map((label) => label.toLowerCase())
    .filter((label) =>
      new RegExp(`\\b${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(claim.text),
    )
    .every((label) => checked.values.has(label) || checked.values.has(label.replace(/\s+/g, '_')));
}

const DATE_OR_AMOUNT =
  /\d[\d.,]*\d|\d|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/g;

/** A specialist's own statement settles what the team did, for the thing they spoke of. */
function saidBySpecialist(claim: DoneClaim, specialists: readonly string[]): boolean {
  const { before, after } = aboutOf(claim);
  const about = `${before} ${after}`;
  return specialists
    .flatMap((message) => doneClaims(message))
    .some((said) => {
      if (said.family !== claim.family) return false;
      const words = new Set(tokenize(said.sentence));
      const figures = about.match(DATE_OR_AMOUNT) ?? [];
      return (
        namesIn(about).every((word) => words.has(word)) &&
        figures.every((figure) => said.sentence.includes(figure))
      );
    });
}

export interface Said {
  /** What support specialists wrote in this conversation. */
  specialists: readonly string[];
  /** Everything the reply may draw on: cited articles, checks, cards, events, specialists. */
  sources: readonly string[];
}

function isProven(
  claim: DoneClaim,
  events: readonly StoredEvent[],
  checked: CheckedFacts,
  planLabels: readonly string[],
  said: Said,
): boolean {
  const verb = claim.text.split(' ').at(-1) ?? '';
  const problems = checked.lists['problems'] ?? [];
  if (!claim.firstPerson && saidBySpecialist(claim, said.specialists)) return true;

  switch (claim.family) {
    case 'refund':
    case 'refund_filed':
      return refundProven(claim, events, checked);
    case 'escalation':
      return events.some(
        (event) => event.eventType === 'case_opened' || event.eventType === 'case_reopened',
      );
    case 'contact_promised':
      return (
        caseIsWithSupport(events) ||
        saidBySource(claim, said.sources) ||
        // Work on a reported problem, not a message about it.
        (/ing(?: (?:into|at|on))?$/.test(claim.text) &&
          listProves(claim, problems, ['investigating', 'fix_in_progress']))
      );
    case 'no_more_charges':
      return (
        !stillReloads(events) &&
        (actionDone(events, ['cancel']) ||
          (ACCOUNT_STATES.cancel ?? []).some((state) => checked.account.has(state)))
      );
    case 'reported':
      return problems.length > 0 && rowsNamed(claim, problems) !== null;
    case 'fix_released':
      return listProves(claim, problems, ['fix_released', 'fixed']);
    case 'fix_promised':
      return promisesNoTime(claim) && listProves(claim, problems, ['fix_waiting_for_release']);
    case 'problem_fixed':
      if (speaksOfACase(claim)) return caseProves(claim, checked, verb);
      if (/^i\b/.test(claim.text) || /\b(?:account|plan|subscription|payment)\b/.test(claim.text)) {
        return actionDone(events, ['']);
      }
      return listProves(claim, problems, ['fixed']);
    default: {
      if (actionDone(events, PROVEN_BY_ACTION[claim.family] ?? [])) return true;
      if (claim.firstPerson) return false;
      if (restatesAnActivePlan(claim, verb, checked, planLabels)) return true;
      const states = [...(ACCOUNT_STATES[claim.family] ?? []), verb];
      if (states.some((state) => checked.account.has(state))) return true;
      if (claim.family === 'cancel') return false;
      if (verb === 'processed' && /\b(?:payment|charge|invoice|plan)s?\b/.test(claim.text)) {
        return paymentsProve(claim, checked.lists, ['paid', 'succeeded']);
      }
      if (CASE.test(claim.text) && caseProves(claim, checked, verb)) return true;
      // "Your connector was disconnected" restates a row whose state is that word.
      return Object.values(checked.lists).some((rows) => listProves(claim, rows, [verb]));
    }
  }
}

/** The claims of a reply that nothing stored or checked proves. */
export function unprovenDoneClaims(
  answer: string,
  events: readonly StoredEvent[],
  checked: CheckedFacts = NOTHING_CHECKED,
  planLabels: readonly string[] = [],
  said: Said = { specialists: [], sources: [] },
): DoneClaim[] {
  return doneClaims(answer).filter((claim) => !isProven(claim, events, checked, planLabels, said));
}
