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
import { normalizeText } from '../retrieval/tokenize';
import type { SupportTurnIntent, SupportTurnThreadMessage } from '../turn-types';

function prepare(text: string): string {
  return normalizeText(text)
    .replace(/[’']/g, "'")
    .replace(/[^a-z0-9+'$.\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const HUMAN_REQUEST: readonly RegExp[] = [
  /\b(talk|speak|chat|get through)\s+(to|with)\s+(a |an |the |your )?(real |actual |live )?(human|person|people|someone|somebody|representative|rep|agent|support team|support staff|staff member|specialist|manager)\b/,
  /\b(connect|transfer|put|pass|escalate|hand)\s+(me|this|it)?\s*(to|over to|through to)?\s*(a |an |the )?(real |actual |live )?(human|person|someone|representative|agent|specialist|support team|support agent|support person|manager)\b/,
  /\b(want|need|request|get me|give me|get)\s+(a |an |to (talk|speak) to (a |an )?)?(real |actual |live )?(human|person|representative|human agent|live agent|real agent|support agent|specialist)\b/,
  /\b(human|real person|live agent|human agent|real agent|representative) (please|now|pls)\b/,
  /^(human|person|agent|representative|operator|real person|live agent)( please)?\.?$/,
  /\bescalate (this|my (case|issue|ticket))\b/,
  /\b(i'?d like|i would like|can i|could i|may i|let me) (to )?(talk to |speak to |speak with |talk with |get |have )?(a |an )?(real |actual |live )?(human|person|someone|somebody|representative|specialist|manager|supervisor)\b/,
  /\b(is there|is there not|isn'?t there) (a |an )?(someone|somebody|anyone|anybody|human|person|real person)\b.*\b(talk|speak|help|contact|reach)\b/,
  /\b(get|give|find) me (a |an |the |your )?(manager|supervisor|someone|somebody)\b/,
  /\b(contact|reach|email|call) (a |an |the |your )?(support (team|staff)|human|person|someone from support)\b/,
  /\b(stop|no more) (talking to )?(the |a |this )?(bot|ai|assistant)\b/,
];

const ACCEPTANCE = /^(yes|yeah|yep|yup|sure|ok|okay|please|please do|yes please|do it|go ahead)\b/;

interface IntentRule {
  intent: SupportTurnIntent;
  patterns: readonly RegExp[];
}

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
    intent: 'account_deletion',
    patterns: [
      /\b(delete|remove|close|erase|deactivate|terminate) (my|the|this) (account|profile|data)\b/,
      /\baccount deletion\b/,
      /\bdelete everything\b/,
    ],
  },
  {
    intent: 'cancel',
    patterns: [
      /\bcancel+(ing|ed)?\b.*\b(subscription|plan|membership|renewal|pro|max|team)\b/,
      /\b(want|need|how) (to )?cancel\b/,
      /^cancel\b/,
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

export function isExplicitHumanRequest(text: string): boolean {
  const prepared = prepare(text);
  return HUMAN_REQUEST.some((pattern) => pattern.test(prepared));
}

function lastAssistantOfferedHuman(thread: readonly SupportTurnThreadMessage[]): boolean {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message) continue;
    if (message.author === 'user') return false;
    if (message.author === 'ai') {
      const payload = message.payload as { humanOffered?: unknown } | undefined;
      return payload?.humanOffered === true;
    }
  }
  return false;
}

/** A short "yes" right after the assistant offered a person is a request for one. */
export function acceptsHumanOffer(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  const prepared = prepare(text);
  return prepared.length <= 40 && ACCEPTANCE.test(prepared) && lastAssistantOfferedHuman(thread);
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
  const customerTurns = thread.filter((message) => message.author === 'user').length;
  const assistantTurns = thread.filter((message) => message.author === 'ai').length;
  return customerTurns >= 4 && assistantTurns >= 3;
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

export function classifySupportTurn(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): SupportTurnClassification {
  const intent =
    isExplicitHumanRequest(text) || acceptsHumanOffer(text, thread)
      ? 'human_request'
      : classifyIntent(text);
  const frustrated = detectFrustration(text, thread);
  const base = BASE_PRIORITY[intent];
  return {
    intent,
    category: intent === 'human_request' ? categoryFromThread(thread) : CATEGORY[intent],
    priority: frustrated ? RAISED[base] : base,
    frustrated,
  };
}

/** The category of the most recent classifiable customer message, for a bare "a person, please". */
export function categoryFromThread(
  thread: readonly SupportTurnThreadMessage[],
): SupportCaseCategory {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author !== 'user') continue;
    if (isExplicitHumanRequest(message.body)) continue;
    const intent = classifyIntent(message.body);
    if (intent !== 'general') return CATEGORY[intent];
  }
  return 'other';
}

export { CATEGORY as SUPPORT_INTENT_CATEGORY };
