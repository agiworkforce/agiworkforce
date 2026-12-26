/**
 * Deterministic intent, category and tone for one customer message.
 *
 * Deterministic on purpose: an explicit request for a person must be honoured
 * without waiting on a model, and the tools a turn reads are planned in code so
 * a model (or text inside a help article or tool output) cannot widen them. The
 * model still writes the answer, and may ask for a missing detail or recommend
 * a person when the plan was not enough.
 */

import type { SupportCaseCategory, TicketPriority } from '@agiworkforce/cloud-contracts/support';
import { classifyHardAbstain } from '../policy/hard-abstain';
import type { SupportTurnIntent, SupportTurnThreadMessage } from '../turn-types';
import { acceptsHumanOffer, isExplicitHumanRequest } from './human-request';
import { namedInterval, namedPaidPlan } from './plan-choice';
import { refundReason } from './refund-choice';
import { prepareTurnText as prepare } from './text';

export { acceptsHumanOffer, isExplicitHumanRequest } from './human-request';

interface IntentRule {
  intent: SupportTurnIntent;
  patterns: readonly RegExp[];
}

const THE_SERVICE =
  '(?:agi(?: workforce)?|the (?:site|app|service|website|api|server|platform|whole thing)|your (?:site|app|service|servers?|website|api|platform)|(?:site|app|service|servers?|website|api)|it|you)';

/** "Cancel the upload", "cancel a scheduled task": something other than the plan is cancelled. */
const NOT_A_PLAN =
  '(?! (?:a |an |the |my |this |that |one |all )?(?:[a-z]+ )?(?:upload|download|task|schedule|run|response|reply|generation|request|job|invite|invitation|meeting|event|agent|chat|message|research|export|import|sync|order|refund|call|session|video|image)s?\\b)';

/** Ordered: the first match wins, so the more specific rule comes first. */
const INTENT_RULES: readonly IntentRule[] = [
  {
    intent: 'refund',
    patterns: [/\brefund/, /\bmoney back\b/, /\breimburse/],
  },
  {
    intent: 'billing_charge',
    patterns: [
      /\bcharged?\b.*\b(twice|double|two times|again|after|still|wrong|unknown|recogni[sz]e)/,
      /\b(double|duplicate|extra|unexpected|unknown|unrecogni[sz]ed|wrong) (charge|payment|bill|billing|transaction)/,
      /\b(charged|billed) (me )?(twice|double|after)/,
      /\bwhy (was|were|am|did) i (charged|billed)\b/,
      /\bcharge(d)? (on|to) my (card|account|statement)\b/,
    ],
  },
  {
    intent: 'billing_plan_state',
    patterns: [
      /\bstill (shows?|says?|on|showing|at|stuck on)\b.*\bfree\b/,
      /\b(payment|purchase|checkout|upgrade)\b.*\b(succeeded|went through|worked|completed|successful|was taken)\b/,
      /\b(paid|payed)\b.*\b(still|but|not)\b/,
      /\b(subscription|plan|membership|pro|max|account)\b.*\b(expired|ended|lapsed|disappeared|was cancell?ed|got cancell?ed|downgraded|reverted|stopped working)\b/,
      /\blost (my )?(paid |pro |max )?(plan|subscription|membership|access)\b/,
    ],
  },
  {
    intent: 'payment_failure',
    patterns: [
      /\b(payment|card|charge|transaction|purchase|checkout|top ?up)s?\b.*\b(fail(s|ed|ing|ure)?|declin(e|es|ed|ing)|rejected|refused|not (go|going) through|(didn'?t|doesn'?t|won'?t) go through|bounced)\b/,
      /\b(failed|declined|rejected) (payment|card|charge|transaction|purchase)s?\b/,
      /\b(past due|payment overdue|overdue (payment|invoice))\b/,
      /\b(can'?t|cannot|unable to|not able to|won'?t let me) (pay|check ?out|update my (card|payment))\b/,
    ],
  },
  {
    intent: 'invoice',
    patterns: [
      /\b(invoices?|receipts?|billing history|proof of payment|vat (id|number|invoice))\b/,
    ],
  },
  {
    intent: 'account_deletion',
    patterns: [
      /\b(delete|remove|close|erase|deactivate|terminate) (my|the|this) (account|profile|data)\b/,
      /\baccount deletion\b/,
      /\bdelete everything\b/,
    ],
  },
  {
    intent: 'resume',
    patterns: [
      /\b(resume|reactivate|restart|reinstate|uncancel|un cancel)\b.*\b(subscription|plan|membership|renewal|account)\b/,
      /\b(undo|reverse|revert|withdraw|take back|cancel) (my |the |that )?cancell?ation\b/,
      /\b(changed my mind|don'?t want to|do not want to|didn'?t mean to|did not mean to)\b.*\bcancel/,
      /\b(don'?t|do not) cancel (my|the|this)\b/,
      /\bkeep (my|the|your) (subscription|plan|membership)\b/,
      /\bturn (auto ?renew|renewal) back on\b/,
    ],
  },
  {
    intent: 'cancel',
    patterns: [
      /\bcancel+(ing|ed)?\b.*\b(subscription|plan|membership|renewal|pro|max|team)\b/,
      new RegExp(
        `\\b(?:want|need|like|how|let me|can i|could i|help me)(?: (?:do|can|would|should) (?:i|we))?(?: to)? cancel\\b${NOT_A_PLAN}`,
      ),
      new RegExp(`^(?:please )?cancel\\b${NOT_A_PLAN}`),
      /\bcancel at the end of the period\b/,
      /\bstop (the |my )?(subscription|renewal|auto ?renew|billing|payments?)\b/,
      /\bturn off (auto ?renew|renewal)\b/,
      /\bunsubscribe\b/,
    ],
  },
  {
    intent: 'plan_change',
    patterns: [
      /\bupgrade\b/,
      /\bdowngrade\b/,
      /\b(change|switch|move) (my |to (a |the )?)?(plan|tier|subscription|monthly|yearly|annual)\b/,
      /\b(cheaper|bigger|higher|lower) plan\b/,
    ],
  },
  {
    intent: 'case_status',
    patterns: [
      /\b(ticket|case|support request)\b.*\b(status|update|progress|news)\b/,
      /\b(status|update) (of|on) my (ticket|case|request)\b/,
      /\b(did|has) (support|anyone|the team) (reply|replied|respond|responded|answer|answered)\b/,
    ],
  },
  {
    intent: 'account_status',
    patterns: [
      /\bwhat (plan|subscription|tier)\b.*\b(am i|do i have|i'?m|i am)\b/,
      /\bwhich (plan|subscription|tier) (am i|do i have)\b/,
      /\bwhen (does|will) (it|my (plan|subscription))\b.*\b(renew|end|expire)/,
      /\b(status of|is) my (plan|subscription)( active)?\b\?/,
    ],
  },
  {
    intent: 'account_access',
    patterns: [
      /\b(can'?t|cannot|can not|unable to|won'?t let me|not able to|couldn'?t) (log|sign) ?in\b/,
      /\b(log|sign) ?in (problem|issue|error|fails?|failed|not working|loop)\b/,
      /\bpassword\b/,
      /\b(verification|verify|confirmation|sign ?in|login|magic) (email|code|link)\b/,
      /\b(code|email)\b.*\b(never|didn'?t|did not|hasn'?t|has not|not) (arrive|come|show|get|receive)/,
      /\blocked out\b/,
      /\b(2fa|two factor|two-factor|authenticator|backup codes?|passkey|mfa)\b/,
      /\baccount recovery\b|\brecover my account\b/,
    ],
  },
  {
    intent: 'reported_problem',
    patterns: [
      /\b(bug|problem|issue|error|crash|feedback|report)s?\b.*\bi (already )?(reported|told you about|filed|sent|submitted|raised)\b/,
      /\bi (already )?(reported|filed|raised) (this|that|it|(a|an|the|my) (bug|problem|issue|error|crash))\b/,
      /\bi (already )?(submitted|sent) (a|an|the|my) (bug|problem|issue|report|feedback)\b/,
      /\b(my|the) (bug|problem|feedback) reports?\b/,
      /\b(is|was|has|have) (this|that|it|the|my) ?(bug|problem|issue|error|crash)? ?(been )?(fixed|resolved) (yet|already|now)\b/,
      /\bwhen (will|is) (this|that|it|the|my) ?(bug|problem|issue|error|crash)? ?(going to )?(be )?(fixed|resolved)\b/,
      /\b(known|existing) (bug|issue|problem)\b/,
    ],
  },
  {
    intent: 'service_status',
    patterns: [
      /\b(outage|downtime|status page|service status|scheduled maintenance)\b/,
      /\b(is|are|was|were) (there )?(an |any |a )?(current |ongoing |open |active |known )?incidents?\b/,
      /\bincidents? (right now|today|ongoing|open|at the moment)\b/,
      new RegExp(
        `\\b(?:is|are) ${THE_SERVICE} (?:currently |still )?(?:down|offline|unavailable|having (?:issues|problems))\\b`,
      ),
      new RegExp(
        `\\b${THE_SERVICE} (?:is|are|seems?|appears?|looks|went|keeps going) (?:to be )?(?:completely |all )?(?:down|offline|unreachable)\\b`,
      ),
      /^(is it|are you( guys)?|everything) down\b/,
    ],
  },
  {
    intent: 'usage_limits',
    patterns: [
      /\b(usage|rate) limits?\b/,
      /\blimit\b.*\b(wrong|incorrect|too low|reached|hit|reset|already)\b/,
      /\b(quota|allowance|credits?|out of messages|message cap)\b/,
      /\bhit (a|the|my) (limit|cap)\b/,
    ],
  },
  {
    intent: 'app_crash',
    patterns: [
      /\b(mobile|desktop|ios|android|iphone|ipad|mac|windows|linux|phone) (app|application|client)?\b.*\b(crash|crashes|crashing|crashed|freez|frozen|not responding|unresponsive|won'?t (open|start|launch)|closes|hangs)/,
      /\b(app|application)\b.*\b(crash|crashes|crashing|crashed|keeps closing|won'?t (open|start|launch))/,
    ],
  },
  {
    intent: 'extension',
    patterns: [
      /\b(chrome|browser|vs ?code|vscode|visual studio code) ?(extension|plugin|add ?on)?\b/,
    ],
  },
  {
    intent: 'model_availability',
    patterns: [
      /\bmodels?\b.*\b(unavailable|not available|missing|disappeared|gone|greyed|grayed|locked|not (working|showing|listed)|can'?t (select|pick|find|use))\b/,
      /\b(unavailable|coming soon) (badge|model)\b/,
    ],
  },
  {
    intent: 'integrations',
    patterns: [
      /\b(integration|connector|mcp|gmail|slack|github|google drive|notion|calendar|jira|linear)\b.*\b(stopped|not|broken|fail|error|disconnect|won'?t|can'?t)/,
      /\b(integration|connector)s?\b/,
    ],
  },
  {
    intent: 'tools',
    patterns: [
      /\btools?\b.*\b(not|never|won'?t|doesn'?t|don'?t|isn'?t|aren'?t|fail|stuck|refus)/,
      /\b(agent|assistant|ai)\b.*\b(not|never|won'?t|doesn'?t|isn'?t) (execut|run|do|us|call|act)/,
      /\bfunction call/,
      /\bapproval (prompt|request)\b/,
    ],
  },
  {
    intent: 'stuck_response',
    patterns: [
      /\b(response|reply|answer|message|chat|generation)\b.*\b(stuck|frozen|hang|hangs|hanging|never (finish|finishes|ends|completes|loads)|keeps (loading|spinning|thinking)|spinning|cut off|stopped)\b/,
      /\b(stuck|frozen|spinning)\b/,
      /\bno (response|reply|answer)\b/,
    ],
  },
  {
    intent: 'files',
    patterns: [
      /\b(upload|attach|attachment)\w*\b/,
      /\bfiles?\b.*\b(not|won'?t|can'?t|cannot|fail|error|too large|rejected)\b/,
    ],
  },
  {
    intent: 'missing_conversation',
    patterns: [
      /\b(conversation|chat|chats|history|thread|messages)\b.*\b(disappeared|missing|gone|lost|vanished|deleted|can'?t find|not there)\b/,
      /\bwhere (is|are|did) (my )?(conversation|chat|history)/,
    ],
  },
];

const FRUSTRATION: readonly RegExp[] = [
  /\b(ridiculous|unacceptable|furious|angry|livid|outraged|terrible|horrible|awful|worst|useless|pathetic|joke|scam|fraud|rip ?off|disgusting)\b/,
  /\b(wtf|wth|ffs|damn|hell|crap|bs)\b/,
  /\b(third|fourth|fifth|tenth) time\b|\bagain and again\b|\bfor (days|weeks|hours)\b/,
  /\b(still|nothing) (not )?(work|working|works|fixed|resolved|helps?)\b/,
  /\bnobody (helps|answers|responds|replies)\b|\bno one (helps|answers|responds|replies)\b/,
  /\b(sick|tired) of\b|\bfed up\b/,
];

export interface SupportTurnClassification {
  intent: SupportTurnIntent;
  category: SupportCaseCategory;
  priority: TicketPriority;
  frustrated: boolean;
}

const CATEGORY: Readonly<Record<SupportTurnIntent, SupportCaseCategory>> = Object.freeze({
  human_request: 'other',
  payment_failure: 'billing',
  invoice: 'billing',
  resume: 'subscription',
  service_status: 'technical',
  reported_problem: 'technical',
  account_access: 'account_access',
  billing_charge: 'billing',
  billing_plan_state: 'subscription',
  refund: 'refund',
  cancel: 'subscription',
  plan_change: 'subscription',
  usage_limits: 'usage_limits',
  model_availability: 'models',
  stuck_response: 'technical',
  tools: 'technical',
  integrations: 'integrations',
  extension: 'technical',
  app_crash: 'technical',
  files: 'technical',
  missing_conversation: 'technical',
  account_deletion: 'privacy',
  account_status: 'subscription',
  case_status: 'other',
  legal: 'other',
  security: 'account_access',
  general: 'other',
});

const BASE_PRIORITY: Readonly<Record<SupportTurnIntent, TicketPriority>> = Object.freeze({
  human_request: 'normal',
  payment_failure: 'high',
  invoice: 'normal',
  resume: 'normal',
  service_status: 'normal',
  reported_problem: 'normal',
  account_access: 'high',
  billing_charge: 'high',
  billing_plan_state: 'high',
  refund: 'normal',
  cancel: 'normal',
  plan_change: 'normal',
  usage_limits: 'normal',
  model_availability: 'normal',
  stuck_response: 'normal',
  tools: 'normal',
  integrations: 'normal',
  extension: 'normal',
  app_crash: 'normal',
  files: 'normal',
  missing_conversation: 'normal',
  account_deletion: 'normal',
  account_status: 'low',
  case_status: 'normal',
  legal: 'normal',
  security: 'urgent',
  general: 'low',
});

const RAISED: Readonly<Record<TicketPriority, TicketPriority>> = Object.freeze({
  low: 'normal',
  normal: 'high',
  high: 'urgent',
  urgent: 'urgent',
});

/** The assistant failed the customer this often before a calm message still counts as frustrated. */
const FAILED_ANSWERS = 2;

function assistantFailures(thread: readonly SupportTurnThreadMessage[]): number {
  return thread.filter((message) => {
    if (message.author !== 'ai') return message.eventType === 'assistant_unavailable';
    const payload = message.payload as { abstention?: unknown } | undefined;
    return typeof payload?.abstention === 'string' && payload.abstention !== 'out_of_scope';
  }).length;
}

export function detectFrustration(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  const prepared = prepare(text);
  if (FRUSTRATION.some((pattern) => pattern.test(prepared))) return true;
  if (/!{2,}/.test(text)) return true;
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 12 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) {
    return true;
  }
  return assistantFailures(thread) >= FAILED_ANSWERS;
}

export function classifyIntent(text: string): SupportTurnIntent {
  const hard = classifyHardAbstain(text);
  if (hard === 'legal') return 'legal';
  const prepared = prepare(text);
  for (const rule of INTENT_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(prepared))) return rule.intent;
  }
  if (hard === 'security') return 'security';
  return 'general';
}

const QUESTION_OPENING =
  /^(?:how|what|why|where|when|who|which|can|could|do|does|did|is|are|will|would|should)\b/;

/** The last thing the assistant said ended by asking the customer something. */
function assistantAsked(thread: readonly SupportTurnThreadMessage[]): boolean {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author === 'user') return false;
    if (message.author !== 'ai') continue;
    const payload = message.payload as { turn?: unknown } | undefined;
    return payload?.turn === 'ask' || /\?\s*$/.test(message.body);
  }
  return false;
}

/**
 * What an answer to the assistant's own question is about. "By accident" after "what is the
 * reason?" is still the refund, although nothing in the words says so.
 */
function answeredTopic(
  text: string,
  own: SupportTurnIntent,
  thread: readonly SupportTurnThreadMessage[],
): SupportTurnIntent | null {
  if (!assistantAsked(thread)) return null;
  const topic = previousTopic(thread);
  if (!topic) return null;
  if (topic === 'refund' && refundReason(text)) return topic;
  if (topic === 'plan_change' && (namedPaidPlan(text) || namedInterval(text))) return topic;
  // A new question is not an answer, whatever was asked before it.
  if (own !== 'general' || text.includes('?') || QUESTION_OPENING.test(prepare(text))) return null;
  return topic;
}

/** The intent of the latest earlier customer message that says what it is about. */
function previousTopic(thread: readonly SupportTurnThreadMessage[]): SupportTurnIntent | null {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author !== 'user') continue;
    if (isExplicitHumanRequest(message.body)) return null;
    const intent = classifyIntent(message.body);
    if (intent === 'legal' || intent === 'security') return null;
    if (intent !== 'general') return intent;
  }
  return null;
}

/**
 * The customer's messages on this turn's subject, newest first: the latest one and the
 * earlier ones that led to it. A detail given two messages ago ("it was an accident") counts;
 * one given about something else does not.
 */
export function topicMessages(
  intent: SupportTurnIntent,
  thread: readonly SupportTurnThreadMessage[],
): string[] {
  const messages: string[] = [];
  // Up to the oldest message that names the subject: a vaguer one before it was about something else.
  let onSubject = 1;
  for (let index = thread.length - 1; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author !== 'user' || message.kind !== 'message') continue;
    const own = classifyIntent(message.body);
    const belongs =
      messages.length === 0 ||
      own === intent ||
      own === 'general' ||
      (intent === 'refund' && refundReason(message.body) !== null);
    if (!belongs) break;
    messages.push(message.body);
    if (own === intent) onSubject = messages.length;
  }
  return messages.slice(0, onSubject);
}

export function classifySupportTurn(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): SupportTurnClassification {
  const own = classifyIntent(text);
  const intent =
    isExplicitHumanRequest(text) || acceptsHumanOffer(text, thread)
      ? 'human_request'
      : (answeredTopic(text, own, thread) ?? own);
  const frustrated = detectFrustration(text, thread);
  const base = BASE_PRIORITY[intent];
  return {
    intent,
    category: intent === 'human_request' ? categoryFromThread(thread) : CATEGORY[intent],
    priority: frustrated ? RAISED[base] : base,
    frustrated,
  };
}

/** What the latest customer message that names a subject is about, or null when none does. */
export function categoryFromMessages(
  messages: readonly SupportTurnThreadMessage[],
): SupportCaseCategory | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.author !== 'user' || isExplicitHumanRequest(message.body)) continue;
    const intent = classifyIntent(message.body);
    if (intent !== 'general') return CATEGORY[intent];
  }
  return null;
}

/** The category of what came before a bare "a person, please". */
export function categoryFromThread(
  thread: readonly SupportTurnThreadMessage[],
): SupportCaseCategory {
  return categoryFromMessages(thread.slice(0, -1)) ?? 'other';
}

export { CATEGORY as SUPPORT_INTENT_CATEGORY };
