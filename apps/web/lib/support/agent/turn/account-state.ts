import { normalizeText } from '../retrieval/tokenize';
import { CONDITIONAL, LEADING_CONDITION, ownClause } from './clauses';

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
  const now = '(?: (?:currently|now|still|already|actually))?';
  const article = '(?:the |a |an |our |your )?';
  // "You have" names a plan only with the noun after it: "you have Free routing"
  // or "you have Max usage" is not a statement of the customer's plan.
  return new RegExp(
    [
      `\\byou(?:'re| are)${now} (?:on|subscribed to|signed up (?:for|to)|using) ${article}(${alternatives})\\b`,
      `\\byour (?:current |active |paid )?(?:plan|subscription|membership|account|workspace) (?:is|shows(?: as)?)${now} (?:on |set to |at )?${article}(${alternatives})\\b`,
      `\\byou(?:'ve| have)${now} (?:got )?${article}(${alternatives}) (?:plan|subscription|membership)\\b`,
      `\\byour (?:current |active |paid )?(${alternatives}) (?:plan|subscription|membership)\\b`,
    ].join('|'),
  );
}

/** "If you're on Max, …" states nothing about this customer; "you're on Max, so if you …" does. */
function supposesState(sentence: string, match: RegExpExecArray): boolean {
  const { clause } = ownClause(sentence, match.index);
  return CONDITIONAL.test(clause) || LEADING_CONDITION.test(sentence);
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
  for (const sentence of normalizeText(answer)
    .replace(/[’]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)) {
    const plan = planPattern.exec(sentence);
    const named = plan?.slice(1).find(Boolean);
    if (
      plan &&
      named &&
      !supposesState(sentence, plan) &&
      !new RegExp(`\\b${named.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(haystack)
    ) {
      problems.push(plan[0]);
    }
    const status = STATUS_CLAIM.exec(sentence);
    if (status?.[1] && !supposesState(sentence, status)) {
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
