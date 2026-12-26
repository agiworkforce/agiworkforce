/**
 * What a customer asks to be done with their plan, read from the words around the verb. A card
 * is prepared for a request only: a question about what cancelling does, a cancellation that
 * already happened and a "no" all name the same verb.
 */

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { normalizeText } from '../retrieval/tokenize';
import type { SupportTurnIntent, SupportTurnThreadMessage } from '../turn-types';
import { isAgreement, lastAssistantMessage, lastQuestionOf } from './human-request';
import { prepareTurnText } from './text';

const PLAN_NAMES = [
  ...new Set(
    Object.values(BILLING_PLAN_PRICING)
      .map((plan) => prepareTurnText(plan.label))
      .filter((label) => !label.includes('local')),
  ),
]
  .sort((a, b) => b.length - a.length)
  .join('|');

/** What may follow a verb or a plan's name when nothing else is being named: "cancel now". */
const NOTHING_NAMED =
  "(?=\\.|$| (?:now|today|tonight|tomorrow|immediately|please|pls|asap|right|at|before|after|by|because|as|since|and|but|or|for (?:me|good|now)|from|so|if|when|once|until|on|this (?:month|week|year)|next (?:month|week|year|renewal|billing)|last (?:month|week|year|night)|yesterday|then|again|instead|effective|with|without|already|soon|early|mid|via|here|online|myself|too|also|completely|entirely|anymore|any ?time|any more|whenever|later|thanks|thank you|i|i'm|i've|it's|you)\\b)";
const DETERMINER = '(?:(?:my|the|our|this|that|your|a|an|any) )?';
/** The thing cancelled is the plan itself: "my team plan" is, "my team invite" is not. */
const THE_PLAN = `${DETERMINER}(?:(?:current|existing|active|paid|whole|entire|agi|agi workforce|${PLAN_NAMES}|monthly|yearly|annual|next|upcoming) ){0,3}(?:[a-z0-9]+ )?(?:subscription|membership|plan|renewals?|auto ?renew(?:al)?|automatic renewals?|trial)s?\\b(?! (?:mode|page|email|request|question|task|invite|meeting|event)s?\\b)`;
const A_PLAN_NAME = `${DETERMINER}(?:${PLAN_NAMES})${NOTHING_NAMED}`;
const OF_THE_PLAN = `(?:${THE_PLAN}|${A_PLAN_NAME})`;

const CANCEL_THE_PLAN = `cancel ${OF_THE_PLAN}`;
/** With nothing named, or "it", the plan is what a customer cancels in support. */
const CANCEL_ALONE = `cancel(?: it| this| that| everything)?${NOTHING_NAMED}`;
const STOP_THE_PLAN = `(?:(?:stop|end|terminate|quit|turn off|switch off|disable) ${DETERMINER}(?:${THE_PLAN}|billing|payments?)|stop renewing\\b|unsubscribe (?:me )?from ${OF_THE_PLAN})`;
const TO_CANCEL = `(?:${CANCEL_THE_PLAN}|${CANCEL_ALONE}|${STOP_THE_PLAN})`;

const ABOUT_CANCELLING: readonly RegExp[] = [
  new RegExp(`\\bcancel+(?:ing|ed)? ${OF_THE_PLAN}`),
  /\b(?:subscription|membership|plan|renewal|trial)s? (?:to be |be |is |being )?cancel+(?:ed|ation)\b/,
  new RegExp(`(?:^|\\b(?:i|we|you|to|and) )${CANCEL_ALONE}`),
  new RegExp(`\\b${STOP_THE_PLAN}`),
  // An account is cancelled and a plan is, so which one is asked, not assumed.
  /\bcancel(?:ling)? (?:my|the|our|this) account\b/,
  /^cancell?ation\b|\b(?:my|the|a) cancell?ation\b/,
  /\bstop (?:paying|(?:charging|billing) (?:me|us|my card))\b/,
  new RegExp(`\\bno longer (?:want|need) ${THE_PLAN}`),
  /\bcancel at the end of the period\b/,
  /\bunsubscribe\b(?!.*\b(?:e ?mails?|newsletters?|mailing|marketing|notifications?|messages|updates|digest)\b)/,
];

/** Who "i" speaks for when the sentence asks or supposes instead of wanting: "do I need to". */
const SAID_OUTRIGHT =
  "(?<!\\b(?:do|did|will|would|should|can|could|if|when|once|before|after|unless|until|case|whether|why|suppose|unsure|not sure|don't think|do not think|don't know) )(?:i|we)";
const WANTS = `(?:^|${SAID_OUTRIGHT}(?:d|'d|'ve| would| have|'m| am|'re| are)?(?: really| just| also| now| still| only| definitely| already| been)* )(?:wanna|(?:want|need|like|wish|love|prefer|decided|plan|tried|trying|going|have|got|ready|looking) to) (?:just |please |now |go ahead and )?`;
const ASKS_HOW =
  "\\b(?:how (?:do|can|could|would|should|to)(?: i| we| you)?(?: go about| even| actually)?|(?:way|where|unable|not able|not letting me|won't let me|doesn't let me|can't|cannot|can not) (?:to |do i |can i )?|(?:can't|cannot|can not) (?:figure out|find|see) (?:how|where|a way) to |(?:need|want|like) help (?:to )?) ?";
const DIRECT =
  '(?:^|\\b(?:please|pls|just|so|ok|okay|yes|yeah|then|and|also|actually|kindly|sure|no|go ahead and|can you|could you|would you|will you|can someone|you can|you should|help me|help me to|let me|set up|hi|hello|hey|now|instead) )(?:please |just |now )*';
const MAY_I =
  '\\b(?:(?:can|could|may) (?:i|we)(?: please| just| still| now)?|is it possible to|am i able to) ';
const NOW_LEAVING = new RegExp(
  `${SAID_OUTRIGHT}(?: am|'m| are|'re)(?: now)? cancel+ing(?: ${OF_THE_PLAN}| it|${NOTHING_NAMED})`,
);

const REQUESTS_CANCELLING: readonly RegExp[] = [
  new RegExp(`${WANTS}${TO_CANCEL}`),
  new RegExp(`${ASKS_HOW}${TO_CANCEL}(?! if\\b)`),
  new RegExp(`${DIRECT}${TO_CANCEL}`),
  // "Can I cancel any time?" asks about the terms.
  new RegExp(
    `${MAY_I}${TO_CANCEL}(?!(?: \\S+){0,2} (?:any ?time|whenever|later|at any|before|after|during|if|when|mid|early|without|and (?:keep|still|get|then))\\b)`,
  ),
  NOW_LEAVING,
  new RegExp(
    `\\b(?:want|need|like|get|have) ${THE_PLAN} (?:to be )?(?:cancel+ed|ended|stopped|terminated)\\b`,
  ),
];

const TO_RESUME =
  "(?:(?:resume|reactivate|restart|reinstate|uncancel|un cancel) (?:it\\b|(?:[a-z0-9]+ ){0,3}(?:subscription|plan|membership|renewals?|account)\\b)|(?:undo|reverse|revert|withdraw|take back|cancel) (?:my |the |that )?cancell?ation\\b|keep (?:it|my|the|your) ?(?:subscription|plan|membership)?\\b|turn (?:my |the )?(?:auto ?renew(?:al)?|renewals?) back on\\b|(?:don't|do not) cancel (?:it|my|the|this)\\b|(?:didn't|did not) mean to cancel\\b|(?:don't|do not) want (?:to|it) cancel|changed my mind\\b)";
const REQUESTS_RESUMING = new RegExp(`\\b${TO_RESUME}`);
const ASKS_WHAT_IF =
  /\b(?:if|when|once|before|after|unless|whether|what happens|what would|will i|would i|do i|later)\b/;

/** The clauses of a message, each with whether its sentence opened on a condition. */
function clausesOf(text: string): { clause: string; conditional: boolean }[] {
  return normalizeText(text)
    .replace(/\bif (?:it's |that's )?(?:possible|you can|you could)\b/g, '')
    .split(/[.!?;:]+(?=\s|$)|\n+/)
    .flatMap((sentence) => {
      const conditional = /^\W*(?:and |but |so )?(?:if|unless|in case|suppose)\b/.test(sentence);
      return sentence.split(/,|\s-\s|\bbut\b/).map((part) => ({
        clause: prepareTurnText(part),
        conditional,
      }));
    });
}

/** The words are about ending the plan, whether or not they ask for it. */
export function mentionsCancelling(prepared: string): boolean {
  return (
    ABOUT_CANCELLING.some((pattern) => pattern.test(prepared)) ||
    REQUESTS_CANCELLING.some((pattern) => pattern.test(prepared))
  );
}

export function requestsCancelling(text: string): boolean {
  return clausesOf(text).some(
    ({ clause, conditional }) =>
      !conditional &&
      !/\b(?:if|unless)\b/.test(clause) &&
      REQUESTS_CANCELLING.some((pattern) => pattern.test(clause)),
  );
}

export function requestsResuming(text: string): boolean {
  return clausesOf(text).some(
    ({ clause, conditional }) =>
      !conditional && !ASKS_WHAT_IF.test(clause) && REQUESTS_RESUMING.test(clause),
  );
}

const WITHDRAWN =
  "(?:never ?mind|forget (?:about )?(?:it|that)|no thanks|no thank you|(?:it )?doesn't matter|don't (?:worry|bother)(?: about (?:it|that))?)";
const KEPT =
  "(?:(?:let's |just |please |i(?:'ll| will| want to| would like to|'d like to|'d rather| would rather| decided to|'ve decided to) (?:just )?)?(?:keep|leave) (?:it|that|(?:my|the|our) (?:plan|subscription|membership|account|charge|payment|purchase))(?: (?:as (?:it )?(?:is|was)|alone|be|the way it is|running|active|then|instead|for now))*)";
const NOT_NOW =
  "(?:(?:please )?(?:don't|do not)(?: (?:do|cancel|change|refund) (?:it|that|anything))?|i (?:don't|do not)(?: want (?:to|it|that|this|a refund|to cancel(?: it)?|you to))?|i(?:'ve| have)? changed my mind|on second thoughts?|not (?:now|yet|today|any ?more|right now|really|at the moment)|(?:maybe )?(?:later|another time)|i(?:'ll| will) think about it|cancel that|stop)";
const NO = '(?:no|nope|nah)';
const FILLER =
  "(?:actually|ok|okay|sorry|well|hmm|then|thanks|thank you|please|for now|wait|and|it's (?:ok|okay|fine))";
const REFUSAL_PART = `(?:${WITHDRAWN}|${KEPT}|${NOT_NOW}|${NO}|${FILLER})`;
const ONLY_REFUSAL = new RegExp(`^${REFUSAL_PART}(?:[ .]+${REFUSAL_PART})*[ .]*$`);
const SAYS_WITHDRAWN = new RegExp(`\\b${WITHDRAWN}`);
const SAYS_KEPT = new RegExp(`\\b${KEPT}`);
const SAYS_NOT_NOW = new RegExp(`\\b${NOT_NOW}`);
const SAYS_NO = new RegExp(`\\b${NO}\\b`);

/** Nobody refuses at greater length, and it bounds what the pattern above has to try. */
const MAX_REFUSAL_CHARS = 120;

/** Every word of the message turns something down. "No, the December one" says which instead. */
export function isRefusal(text: string): boolean {
  const prepared = prepareTurnText(text);
  return (
    prepared.length <= MAX_REFUSAL_CHARS &&
    ONLY_REFUSAL.test(prepared) &&
    [SAYS_WITHDRAWN, SAYS_KEPT, SAYS_NOT_NOW, SAYS_NO].some((part) => part.test(prepared))
  );
}

const ASKS_CONSENT =
  /\b(?:do you (?:still )?want|would you like|want me to|shall i|should i|can i|may i|is that (?:ok|okay|right)|are you sure|go ahead|proceed)\b/;

function offeredSomething(reply: SupportTurnThreadMessage): boolean {
  const actions = (reply.payload as { offeredActions?: unknown } | undefined)?.offeredActions;
  return (
    (Array.isArray(actions) && actions.length > 0) ||
    ASKS_CONSENT.test(lastQuestionOf(reply.body) ?? '')
  );
}

/**
 * The customer turned down what we offered or gave up what they asked for, so the subject is
 * closed. A bare "no" does that only after an offer: after "did that fix it?" it says the
 * problem is still there.
 */
export function endsTheSubject(
  text: string,
  topic: SupportTurnIntent | null,
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  if (!isRefusal(text)) return false;
  const prepared = prepareTurnText(text);
  if (SAYS_WITHDRAWN.test(prepared)) return true;
  const reply = lastAssistantMessage(thread);
  if (!reply) return false;
  // "Keep it" takes up an offer to keep the plan.
  if (SAYS_KEPT.test(prepared)) return topic !== 'resume';
  return offeredSomething(reply) || (SAYS_NOT_NOW.test(prepared) && /\?\s*$/.test(reply.body));
}

/** Words an offer to do this names, so a yes to it is a yes to this. */
const OFFER_NAMES: Partial<Record<SupportTurnIntent, RegExp>> = {
  cancel: /\bcancel/i,
  resume: /\b(?:resum|keep|renew|undo|cancel)/i,
};

/**
 * Whether the customer asked for the card this subject has: in one of their messages on it, or
 * by a yes to our offer of it.
 */
export function asksForPlanCard(
  intent: 'cancel' | 'resume',
  said: readonly string[],
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  const requests = intent === 'cancel' ? requestsCancelling : requestsResuming;
  if (said.some(requests)) return true;
  const latest = said[0];
  const reply = lastAssistantMessage(thread);
  if (!latest || !reply) return false;
  const agrees =
    isAgreement(latest) || (intent === 'resume' && SAYS_KEPT.test(prepareTurnText(latest)));
  return agrees && offeredSomething(reply) && OFFER_NAMES[intent]!.test(reply.body);
}
