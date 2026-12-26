/**
 * Whether a message asks for a person, decided in code so the request is honoured without
 * waiting on a model. A question about the product's own agents, or about people on the
 * customer's team, is not one.
 */

import type { SupportTurnThreadMessage } from '../turn-types';
import { prepareTurnText } from './text';

const PERSON =
  '(?:human|person|someone|somebody|representative|rep|support team|support staff|support agent|support person|staff member|specialist|manager|supervisor)';
/** "Agent" is a product word here, so it means a person only next to a word that says so. */
const HUMAN_AGENT = '(?:(?:real|actual|live|human|support|customer service) agent)';
const ANYONE = `(?:(?:real |actual |live )?${PERSON}|(?:real|actual|live) people|${HUMAN_AGENT})`;
const ARTICLE = '(?:a |an |the |your )?';
const OUR_SIDE =
  '(?:(?:the |your |a |agi )?(?:support|billing|sales|customer|help|phone|company|human|real|agi)\\b|you\\b|your (?:team|end|side)\\b|the (?:team|other end|line)\\b)';

/** Talking to people of the customer's own: "people in my workspace", "a person I invited". */
const THEIR_OWN_PEOPLE = `(?!\\s+(?:(?:on|in|from|to|at|of|outside|inside) (?!${OUR_SIDE})(?:my|our|the|a|an|this|that|their|his|her) |else\\b|i (?:built|made|created|set up|invited|added|removed|blocked|shared|work)\\b|who (?:left|joined|is in|works|has)\\b|(?:removed|added|invited|assigned)\\b))`;

const ABOUT_THE_CASE =
  '(?:(?:my|the|this|our) (?:account|case|ticket|bill|billing|charges?|invoice|payments?|refund|subscription|plan|problem|issue|request|message|question|error|situation|bug)|this|it|that|into|what|why)\\b';
const SUPPORT_DOES = `(?:talk|speak|chat|call|contact|help|assist|answer|reply|respond|explain|fix|solve|sort|handle|investigate|step in|get back|go over|take (?:over|a look|care|this|it)|deal with|look (?:at |into )?${ABOUT_THE_CASE}|(?:check|review|see|read) ${ABOUT_THE_CASE})`;

/**
 * "I need", "get" and "can I have" ask for a person only when the sentence stops there or goes
 * on to what support does. "A person removed from my team" and "people to see my project" name
 * someone the customer manages, and what follows them has no end of forms: anything else is
 * left to the model, which reports a request for a person itself.
 */
const WANTED = `(?=\\s*(?:\\.|$)|\\s+(?:being\\b|please\\b|pls\\b|now\\b|asap\\b|today\\b|immediately\\b|urgently\\b|right (?:now|away)\\b|instead\\b|not (?:a|an|the|this)\\b|because\\b|since\\b|and\\b|but\\b|or\\b|thanks?\\b|here\\b|i\\b|i'm\\b|on (?:the |a )?(?:phone|line|call)\\b|(?:from|at|in|on) ${OUR_SIDE}|about\\b|regarding\\b|for (?:this|help|that|support|assistance|${ABOUT_THE_CASE})|(?:who|that) (?:can|could|will|knows)\\b(?! (?:access|join|use|edit|open|approve|sign|log))|to ${SUPPORT_DOES}))`;

const HUMAN_REQUEST: readonly RegExp[] = [
  new RegExp(
    `\\b(?:talk|speak|chat|get through) (?:to|with) ${ARTICLE}(?:${ANYONE}|people|agent)\\b${THEIR_OWN_PEOPLE}`,
  ),
  new RegExp(
    `\\b(?:connect|transfer|put|pass|escalate|hand) (?:me|us|this|it|my (?:case|issue|ticket|question)) (?:to|over to|through to|through|with) ${ARTICLE}(?:${ANYONE}|agent)\\b`,
  ),
  new RegExp(
    `\\b(?:connect|transfer|escalate) to ${ARTICLE}${ANYONE}\\b${THEIR_OWN_PEOPLE}(?! to (?!${SUPPORT_DOES}))`,
  ),
  /^(?:please )?(?:connect|transfer|escalate) to (?:a |an )?agent(?: please)?\.?$/,
  new RegExp(
    `\\b(?:want|need|request|get me|give me|get) (?:to (?:talk|speak) to )?(?:a |an )?${ANYONE}\\b${WANTED}`,
  ),
  /\b(human|real person|live agent|human agent|real agent|representative) (please|now|pls)\b/,
  /^(human|person|agent|representative|operator|real person|live agent)( please)?\.?$/,
  /\bescalate (this|my (case|issue|ticket))\b/,
  new RegExp(
    `\\b(?:i'?d like|i would like|can i|could i|may i|let me) (?:to )?(?:get |have )?(?:a |an )?${ANYONE}\\b${WANTED}`,
  ),
  new RegExp(
    `\\b(?:is there|is there not|isn'?t there) (?:a |an )?(?:someone|somebody|anyone|anybody|human|person|real person)\\b${THEIR_OWN_PEOPLE}.*\\b(?:talk|speak|help|contact|reach)\\b`,
  ),
  new RegExp(
    `\\b(?:get|give|find) me (?:a |an |the |your )?(?:manager|supervisor|someone|somebody)\\b${WANTED}`,
  ),
  /\b(contact|reach|email|call) (a |an |the |your )?(support (team|staff)|human|someone from support)\b/,
  new RegExp(
    `\\b(?:contact|reach|email|call) (?:a |an )?(?:real |actual |live )?person\\b${WANTED}`,
  ),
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
/** An acknowledgement, which takes up an offer only when the reply had nothing else to take up. */
const ONLY_OK = /^(?:ok|okay|sure|sounds good)(?: (?:ok|okay|sure))*\.?$/;

const OUR_PERSON =
  '(?:(?:a|an) (?:real |human |support )?(?:person|human|specialist|colleague|agent)|(?:the|our) (?:support|billing|finance) (?:team|staff)|our team|someone (?:from|on|in) (?:the |our )?(?:support|billing|finance|team)|a member of (?:the|our) (?:support |billing )?team)';
const OFFERED_IN_A_QUESTION = new RegExp(
  `\\b(?:(?:do you|would you|you)(?: want| like) ${OUR_PERSON}|(?:do you want me to|would you like me to|want me to|shall i|should i|can i|may i|do you want to|would you like to) (?:connect|transfer|pass|hand|escalate|send|forward|bring|get|ask|have|talk|speak|chat|refer|put|involve)\\b[^?]*\\b${OUR_PERSON})\\b(?! (?:removed|added|invited|on your|in your|from your|you))`,
);
const OFFERED_IN_A_STATEMENT = new RegExp(
  `\\b(?:${OUR_PERSON}[^.!?\\n]* (?:can|could)\\b|(?:ask for|talk to|speak to) (?:a person|a human|a specialist|the support team))`,
);
/** We said we could not do it, so the offer beside the reply is the only thing to agree to. */
const COULD_NOT =
  /\b(?:i|we) (?:could not|couldn't|can't|cannot|can not|am not able|was not able|wasn't able)\b|\bit can't be\b/;

export function lastAssistantMessage(
  thread: readonly SupportTurnThreadMessage[],
): SupportTurnThreadMessage | null {
  for (let index = thread.length - 2; index >= 0; index -= 1) {
    const message = thread[index];
    if (!message || message.author === 'user') return null;
    if (message.author === 'ai') return message;
  }
  return null;
}

/** Nothing but a yes: "yes please", "ok, do it". */
export function isAgreement(text: string): boolean {
  const prepared = prepareTurnText(text);
  return AGREEMENT.test(prepared) && !POLITE_CLOSE.test(prepared);
}

/** The last question a reply ends on, lowercased. */
export function lastQuestionOf(body: string): string | null {
  return (
    body
      .match(/[^.!?\n]*\?/g)
      ?.at(-1)
      ?.toLowerCase()
      .replace(/[’]/g, "'") ?? null
  );
}

/**
 * A plain yes right after the assistant offered a person, in words the customer read. The
 * button beside a reply is no question, so "ok" to a full answer agrees with the answer; and a
 * question about anything else is what the yes answers.
 */
export function acceptsHumanOffer(
  text: string,
  thread: readonly SupportTurnThreadMessage[],
): boolean {
  if (!isAgreement(text)) return false;
  const offer = lastAssistantMessage(thread);
  const payload = offer?.payload as { humanOffered?: unknown; abstention?: unknown } | undefined;
  if (!offer || payload?.humanOffered !== true) return false;
  const question = lastQuestionOf(offer.body);
  if (question) return OFFERED_IN_A_QUESTION.test(question);
  const body = offer.body.toLowerCase().replace(/[’]/g, "'");
  const offered = OFFERED_IN_A_STATEMENT.test(body);
  const plainYes = !ONLY_OK.test(prepareTurnText(text));
  const couldNotHelp = typeof payload.abstention === 'string' || COULD_NOT.test(body);
  return couldNotHelp ? offered || plainYes : offered && plainYes;
}
