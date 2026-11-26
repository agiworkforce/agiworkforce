/**
 * A question about the user's own data: their schedule, mail, files, contacts
 * or tasks. The web cannot answer it, so it neither forces nor offers a web
 * search; the answer comes from a connected app, or the assistant says which
 * app to connect.
 *
 * A how-to question about the same things ("how do I share my calendar in
 * Outlook") is about a product, not the user's data, and keeps search.
 */

const HOW_TO =
  /^\s*(?:how\s+(?:do|can|to|would|should)\b|what(?:'s|\s+is)\s+the\s+best\s+way\b|is\s+there\s+a\s+way\b)/iu;

const OWN_DATA_OBJECT =
  '(?:calendar|calendars|schedule|agenda|meetings?|interviews?|appointments?|events?|invites?|' +
  'inbox|e-?mails?|mail|gmail|outlook|messages|texts|drive|files|documents|docs|contacts|' +
  'tasks|to-?dos?|to-?do\\s+list|reminders|notes)';

const PATTERNS: readonly RegExp[] = [
  // "my calendar", "our meetings", "check my inbox"
  new RegExp(
    `\\b(?:my|our)\\s+(?:(?:upcoming|next|recent|latest|new|unread|work|personal)\\s+)?${OWN_DATA_OBJECT}\\b`,
    'iu',
  ),
  // "do i have any interviews this week", "have i got meetings tomorrow"
  /\b(?:do|did|will)\s+(?:i|we)\s+have\s+(?:any\s+)?(?:\w+\s+)?(?:meetings?|interviews?|appointments?|calls?|events?|plans|emails?|messages)\b/iu,
  /\bhave\s+(?:i|we)\s+(?:got|received|gotten)\s+(?:any\s+)?(?:\w+\s+)?(?:meetings?|interviews?|appointments?|emails?|messages|replies|invites?)\b/iu,
  // "am i free tomorrow at 3", "is my afternoon busy"
  /\b(?:am\s+i|are\s+we)\s+(?:free|busy|available)\b/iu,
  // "did anyone email me", "who emailed me", "any emails from Sam"
  /\b(?:did\s+(?:anyone|someone|\w+)|who|has\s+(?:anyone|\w+))\s+(?:e-?mail(?:ed)?|messag(?:e|ed)|text(?:ed)?|call(?:ed)?|invit(?:e|ed))\s+me\b/iu,
  /\bany\s+(?:new\s+|unread\s+)?(?:e-?mails?|messages|invites?)\s+(?:from|about|for\s+me)\b/iu,
  /\bwhat(?:'s|\s+is)\s+on\s+my\s+(?:plate|calendar|schedule|agenda)\b/iu,
];

const CALENDAR_WORDS =
  /\b(?:calendar|schedule|agenda|meetings?|appointments?|events?|free|busy|available|plate)\b/iu;
const MAIL_WORDS =
  /\b(?:inbox|e-?mail(?:s|ed)?|mail|gmail|messag(?:e|es|ed)|repl(?:y|ies)|invites?)\b/iu;
const FILE_WORDS = /\b(?:drive|files|documents|docs)\b/iu;
const CONTACT_WORDS = /\bcontacts\b/iu;
const BOTH_WORDS = /\binterviews?\b/iu;

/**
 * The connectors that would answer a question about the user's own data, in
 * the order to offer them. Interviews live in both the calendar and the mail,
 * which is where ChatGPT looks for them too.
 */
export function suggestedConnectorsFor(text: string): string[] {
  if (!isPersonalDataQuestion(text)) return [];
  const ids: string[] = [];
  const add = (id: string) => {
    if (!ids.includes(id)) ids.push(id);
  };
  if (BOTH_WORDS.test(text) || CALENDAR_WORDS.test(text)) add('google-calendar');
  if (BOTH_WORDS.test(text) || MAIL_WORDS.test(text)) add('gmail');
  if (/\boutlook\b/iu.test(text)) add('outlook');
  if (FILE_WORDS.test(text)) add('google-drive');
  if (CONTACT_WORDS.test(text)) add('google-contacts');
  if (ids.length === 0) {
    add('google-calendar');
    add('gmail');
  }
  return ids;
}

export function isPersonalDataQuestion(text: string): boolean {
  const message = text.trim();
  if (message.length === 0 || message.length > 600) return false;
  if (HOW_TO.test(message)) return false;
  return PATTERNS.some((pattern) => pattern.test(message));
}
