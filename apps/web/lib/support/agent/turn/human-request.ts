/**
 * Whether a message asks for a person, decided in code so the request is honoured without
 * waiting on a model. A question about the product's own agents, or about people on the
 * customer's team, is not one.
 */

import type { SupportTurnThreadMessage } from '../turn-types';
import { prepareTurnText } from './text';

/**
 * What follows "a person" when the sentence is about someone else: "a person to approve my
 * invite", "someone on my team". A verb support itself does keeps it a request.
 */
const ABOUT_SOMEONE_ELSE = `(?!\\s+(?:to (?!talk|speak|chat|call|contact|help|assist|answer|reply|respond|look|check|review|handle|explain|fix|solve|see|read|take|deal|sort|reach|get|go)|(?:on|in|from|to|at|of) (?!(?:the |your |a )?(?:support|billing|sales|customer|help|phone|line|company|other end)\\b)(?:my|our|the|a|an|this|that|their|his|her) |else\\b|i (?:built|made|created|set up)\\b))`;

const PERSON =
  '(?:human|person|people|someone|somebody|representative|rep|support team|support staff|support agent|support person|staff member|specialist|manager|supervisor)';
/** "Agent" is a product word here, so it means a person only next to a word that says so. */
const HUMAN_AGENT = '(?:(?:real|actual|live|human|support|customer service) agent)';
const ANYONE = `(?:(?:real |actual |live )?${PERSON}|${HUMAN_AGENT})`;
const ARTICLE = '(?:a |an |the |your )?';

const HUMAN_REQUEST: readonly RegExp[] = [
  new RegExp(
    `\\b(?:talk|speak|chat|get through) (?:to|with) ${ARTICLE}(?:${ANYONE}|agent)\\b${ABOUT_SOMEONE_ELSE}`,
  ),
  new RegExp(
    `\\b(?:connect|transfer|put|pass|escalate|hand) (?:me|us|this|it|my (?:case|issue|ticket|question)) (?:to|over to|through to|through|with) ${ARTICLE}(?:${ANYONE}|agent)\\b`,
  ),
  new RegExp(`\\b(?:connect|transfer|escalate) to ${ARTICLE}${ANYONE}\\b${ABOUT_SOMEONE_ELSE}`),
  /^(?:please )?(?:connect|transfer|escalate) to (?:a |an )?agent(?: please)?\.?$/,
  new RegExp(
    `\\b(?:want|need|request|get me|give me|get) (?:to (?:talk|speak) to )?(?:a |an )?${ANYONE}\\b${ABOUT_SOMEONE_ELSE}`,
  ),
  /\b(human|real person|live agent|human agent|real agent|representative) (please|now|pls)\b/,
  /^(human|person|agent|representative|operator|real person|live agent)( please)?\.?$/,
  /\bescalate (this|my (case|issue|ticket))\b/,
  new RegExp(
    `\\b(?:i'?d like|i would like|can i|could i|may i|let me) (?:to )?(?:talk to |speak to |speak with |talk with |get |have )?(?:a |an )?${ANYONE}\\b${ABOUT_SOMEONE_ELSE}`,
  ),
  /\b(is there|is there not|isn'?t there) (a |an )?(someone|somebody|anyone|anybody|human|person|real person)\b.*\b(talk|speak|help|contact|reach)\b/,
  /\b(get|give|find) me (a |an |the |your )?(manager|supervisor|someone|somebody)\b/,
  /\b(contact|reach|email|call) (a |an |the |your )?(support (team|staff)|human|person|someone from support)\b/,
  /\b(stop|no more|not|don'?t want|tired of|instead of) (talking|speaking|chatting) (to|with) (the |a |an |this |your )?(bot|ai|assistant|robot|machine)\b/,
  /^(stop|no more) (the |this )?(bots?|ai|assistant)\b(?! from\b)/,
];

export function isExplicitHumanRequest(text: string): boolean {
  const prepared = prepareTurnText(text);
  return HUMAN_REQUEST.some((pattern) => pattern.test(prepared));
}

const YES =
  "(?:yes|yeah|yep|yup|sure|ok|okay|please|please do|do it|do that|go ahead|absolutely|definitely|of course|i would|i do|sounds good|let'?s do (?:it|that)|that would be (?:great|good|nice|helpful|perfect))";
/** Nothing but agreement: a word about anything else ("yes, monthly") answers something else. */
const AGREEMENT = new RegExp(`^${YES}(?: ${YES})*(?: (?:thanks|thank you))?\\.?$`);
/** "Ok thanks" closes the subject; "yes please, thanks" accepts. */
const POLITE_CLOSE = /^(?:ok|okay|sure)(?: (?:ok|okay|sure))* (?:thanks|thank you)\.?$/;
const OFFERS_A_PERSON =
  /\b(person|human|specialist|someone|support team|billing team|team member)\b/;

function lastAssistantMessage(
  thread: readonly SupportTurnThreadMessage[],
): SupportTurnThreadMessage | null {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author === 'user') return null;
    if (message.author === 'ai') return message;
  }
  return null;
}

/**
 * A plain yes right after the assistant offered a person. When the assistant's own last
 * question was about something else, the yes answers that question.
 */
export function acceptsHumanOffer(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  const prepared = prepareTurnText(text);
  if (!AGREEMENT.test(prepared) || POLITE_CLOSE.test(prepared)) return false;
  const offer = lastAssistantMessage(thread);
  const payload = offer?.payload as { humanOffered?: unknown } | undefined;
  if (!offer || payload?.humanOffered !== true) return false;
  const question = offer.body.match(/[^.!?\n]*\?/g)?.at(-1);
  return !question || OFFERS_A_PERSON.test(question.toLowerCase());
}
