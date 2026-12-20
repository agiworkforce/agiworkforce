/**
 * A question about the user's own data: their schedule, mail, files, contacts
 * or tasks. The web cannot answer it, so it neither forces nor offers a web
 * search; the answer comes from a connected app, or the assistant says which
 * app to connect.
 *
 * A how-to question about the same things ("how do I share my calendar in
 * Outlook") is about a product, not the user's data, and keeps search.
 *
 * "Search Gmail for the invoice" is the same kind of question worded as a
 * search: the place to look is the user's own app, so it is not a request to
 * search the web, and the search terms must not be sent to a web search.
 */

const HOW_TO =
  /^\s*(?:how\s+(?:do|can|to|would|should)\b|what(?:'s|\s+is)\s+the\s+best\s+way\b|is\s+there\s+a\s+way\b)/iu;

const OWN_DATA_OBJECT =
  '(?:calendar|calendars|schedule|agenda|meetings?|interviews?|appointments?|events?|invites?|' +
  'inbox|e-?mails?|mail|gmail|outlook|messages|texts|drive|files|documents|docs|contacts|' +
  'tasks|to-?dos?|to-?do\\s+list|reminders|notes)';

// The maker a person names in front of their own app: "my Google Calendar", "our Outlook inbox".
const OWN_APP_MAKER = '(?:google|gmail|outlook|microsoft|office|apple|icloud)';

const PATTERNS: readonly RegExp[] = [
  // "my calendar", "our meetings", "check my inbox", "my Google Calendar"
  new RegExp(
    `\\b(?:my|our)\\s+(?:(?:upcoming|next|recent|latest|new|unread|work|personal)\\s+)?(?:${OWN_APP_MAKER}\\s+)?${OWN_DATA_OBJECT}\\b`,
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

// The own-data words that name a place to look in, as opposed to a thing to look for.
const OWN_DATA_PLACE = '(?:google\\s+)?(?:gmail|outlook|inbox|drive|calendar|contacts)';
const LOOK_VERB =
  '(?:search(?:ing)?(?:\\s+for)?|look(?:ing)?\\s+(?:up|through|in|into|for)|find|check|scan|go(?:ing)?\\s+through)';
const INSIDE = '(?:in|inside|within|through|across|on)';
const OWN_DATA_TARGET = `(?:my|our)\\s+(?:\\w+\\s+){0,2}?${OWN_DATA_OBJECT}\\b`;
// A place word that is the subject of a web question ("calendar apps", "drive-in") is not a place.
const PLACE_END =
  '\\b(?![-\\w])(?=\\s*(?:$|[.,;:?!])|\\s+(?:to|for|and|from|about|with|that|which|where|whose)\\b)';

const OWN_DATA_SEARCH_PATTERNS: readonly RegExp[] = [
  // "use Gmail to search for ...", "using Google Drive, find ..."
  new RegExp(
    `\\b(?:use|using|with|via|through)\\s+(?:(?:my|our|the)\\s+)?${OWN_DATA_PLACE}${PLACE_END}[^.?!\\n]{0,60}?\\b(?:search|find|look|check|list|show|get|pull)`,
    'iu',
  ),
  // "search my inbox for ...", "look through my files", "look up when my next meeting is"
  new RegExp(
    `\\b${LOOK_VERB}\\s+(?:(?:when|what|where|who|which|whether|if)\\s+)?(?:${INSIDE}\\s+)?${OWN_DATA_TARGET}`,
    'iu',
  ),
  // "search Gmail for ...", "look in Outlook", "search in Google Drive for ..."
  new RegExp(
    `\\b(?:search(?:ing)?|look(?:ing)?\\s+(?:in|into|through)|check|scan)\\s+(?:${INSIDE}\\s+)?(?:(?:my|our|the)\\s+)?${OWN_DATA_PLACE}${PLACE_END}`,
    'iu',
  ),
  // "search for the invoice in my inbox", "find the contract in Google Drive"
  new RegExp(
    `\\b${LOOK_VERB}\\b(?:(?!\\b(?:and|then)\\b)[^.?!\\n]){0,120}?\\b(?:in|inside|within|across|through)\\s+(?:${OWN_DATA_TARGET}|(?:the\\s+)?${OWN_DATA_PLACE}${PLACE_END})`,
    'iu',
  ),
];

// Naming the web makes it a web search whatever else the message mentions.
const NAMES_THE_WEB = /\b(?:web|internet|online|google\s+(?:it|for|this|that))\b/iu;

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

/**
 * A request to search that names the user's own mail, calendar, files or contacts as the
 * place to look. It is answered from a connected app, so it does not make a web search
 * mandatory even though it uses a search verb.
 */
export function isOwnDataSearchRequest(text: string): boolean {
  const message = text.trim();
  if (message.length === 0 || message.length > 600) return false;
  if (HOW_TO.test(message) || NAMES_THE_WEB.test(message)) return false;
  return OWN_DATA_SEARCH_PATTERNS.some((pattern) => pattern.test(message));
}

export function isPersonalDataQuestion(text: string): boolean {
  const message = text.trim();
  if (message.length === 0 || message.length > 600) return false;
  if (HOW_TO.test(message)) return false;
  return PATTERNS.some((pattern) => pattern.test(message)) || isOwnDataSearchRequest(message);
}
