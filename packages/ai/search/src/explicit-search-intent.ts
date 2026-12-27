/**
 * Explicit web-search intent in the user's own words.
 *
 * Separate from the routing classifier on purpose: the classifier answers
 * "which task family is this turn", this answers "did the user ask for a
 * search". A turn can be `simple_chat` and still say "look this up", and a
 * `research` turn can be a request to reason over text already in context.
 * The two signals are combined by the caller, neither replaces the other.
 *
 * Every phrase lives here so a new phrasing is a one-line change with a test
 * rather than an edit inside a request pipeline.
 *
 * @module search/explicit-search-intent
 * @packageDocumentation
 */

import { withoutQuotedRequestMaterial } from './quoted-request-material';

const SEARCH_VERB_PHRASES: readonly string[] = [
  'search the web',
  'search on the web',
  'search in the web',
  'search the internet',
  'search on the internet',
  'search in the internet',
  'search online',
  'search for',
  'web search',
  'web searches',
  'google it',
  'google for',
  'look it up',
  'look this up',
  'look that up',
  'look up',
  'browse the web',
  'check online',
  'check the web',
  'find online',
  'search and',
];

const RECENCY_PHRASES: readonly string[] = [
  'latest',
  'most recent',
  'up to date',
  'up-to-date',
  'today',
  "today's",
  'tonight',
  'this morning',
  'right now',
  'as of now',
  'currently',
  'current price',
  'current version',
  'breaking news',
  'in the news',
  'recent news',
  'this week',
  'this month',
];

const CITATION_PHRASES: readonly string[] = [
  'cite a link',
  'cite links',
  'cite a source',
  'cite sources',
  'cite your sources',
  'cite your source',
  'cite the source',
  'cite the sources',
  'cite a reliable source',
  'give your source',
  'give your sources',
  'name your source',
  'name your sources',
  'with sources',
  'with citations',
  'link to the source',
  'link the source',
  'provide sources',
  'include sources',
  'source it',
  'using official documentation',
  'using official sources',
];

const LINK_REQUEST_PHRASES: readonly string[] = ['give me the link', 'send me the link'];

const SOURCE_PHRASES: readonly string[] = [...CITATION_PHRASES, ...LINK_REQUEST_PHRASES];

/**
 * "Link the source chat" and "send me the link to our earlier chat" ask for a
 * link to the user's own chat, not for sources from the web. The noun has to
 * sit on the same line: a "Notes:" or "files:" line under "Cite sources" starts
 * something else. Files, documents and notes are left out because "the source
 * document for the study" names a public source as often as a private one.
 */
const SAME_LINE_GAP = String.raw`[^\S\n]+`;
const WORD_END = String.raw`(?![\p{L}\p{N}_])`;
const OWN_SOURCE_FOLLOWER = String.raw`${SAME_LINE_GAP}(?:chats?|conversations?|threads?|messages?|memor(?:y|ies))${WORD_END}`;
const OWN_CHAT_LINK_FOLLOWER = String.raw`${SAME_LINE_GAP}to(?:${SAME_LINE_GAP}[\p{L}\p{N}'’-]+){0,3}?${SAME_LINE_GAP}(?:chats?|conversations?)${WORD_END}`;

function escapeForPattern(phrase: string): string {
  return phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildPhrasePattern(phrases: readonly string[], notFollowedBy?: string): RegExp {
  const alternation = phrases
    .map(escapeForPattern)
    .sort((a, b) => b.length - a.length)
    .join('|');
  const follower = notFollowedBy ? `(?!${notFollowedBy})` : '';
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${alternation})(?![\\p{L}\\p{N}_])${follower}`, 'iu');
}

/**
 * "Answer from my notes and link to the source document" asks for the source of
 * the user's own notes. A request scoped to the user's own notes, files or
 * chats, or to a project's sources, asks for those as its sources, unless it
 * names the web itself.
 */
const OWN_CONTENT_SCOPE_PATTERN =
  /\b(?:from|in|using|use|through|search|check|read|based\s+on|according\s+to|out\s+of|go(?:ing)?\s+through|look(?:ing)?\s+(?:in|at|through))\s+(?:(?:this|the)\s+project['’]s\s+(?:sources?|files?|notes?)|(?:my|our)\s+(?:own\s+)?(?:(?:private|personal|saved|uploaded|project|past|earlier|previous|prior)\s+)?(?:notes?|notebooks?|files?|documents?|docs|uploads?|attachments?|chats?|conversations?|(?:chat\s+)?history|memor(?:y|ies)|records?|drafts?))\b/iu;
/**
 * A project's sources need no word such as "from" before them: "summarise the
 * project files and cite the source". "My draft" does, because "fact-check the
 * claims of my draft and cite sources" wants sources from elsewhere. After "of
 * the project" only a plain continuation counts, so that a project known by its
 * name ("the sources of the project Gutenberg") keeps its search.
 */
const PROJECT_CONTENT_PATTERN =
  /\b(?:(?:this|the|my|our)\s+project['’]s\s+(?:sources|files|notes|documents)\b|(?:this|my|our)\s+project(?:['’]s)?\s+(?:docs|sources|files|notes|documents)\b|(?:sources|files|notes|documents|docs)\s+(?:in|of|from)\s+(?:this|my|our)\s+project\b|(?:the\s+project\s+(?:sources|files|notes|documents)|(?:sources|files|notes|documents|docs)\s+(?:in|of|from)\s+the\s+project|summari[sz](?:e|ing)\s+(?:this|my|our)\s+project|does\s+(?:this|my|our)\s+project)(?:\s*(?:$|[.,;:!?)\n])|\s+(?:and|or|but|then|so|as|about|for|on|in|to|with|that|which|who|is|are|have|do|say|tell|mention|state|show|cover|describe|explain|suggest|give|contain|agree|disagree)\b))/iu;
/** Words that ask for more than the project holds; they keep the search. */
const OUTSIDE_SOURCE_PATTERN =
  /\b(?:official(?:ly)?|experts?|studies|stud(?:y|ied)\s+by|external|outside|independent|published|peer[-\s]reviewed|literature|reliable|credible|reputable|fact[-\s]?check(?:s|ed|ing)?|accura(?:te|cy)|verif(?:y|ied|ying)|improv(?:e|ing)|expand(?:ing)?|extend(?:ing)?|strengthen(?:ing)?|enrich(?:ing)?|(?:more|other|additional|further|public)\s+(?:sources?|evidence|data|research|reports?)|then\s+(?:find|add|look\s+(?:for|up))|compar(?:e|ing|ison)\b[^.!?\n]{0,120}\b(?:with|against|to))\b/iu;
const WEB_NOUN_PATTERN = /\b(?:web|internet|online|google)\b/iu;

const SEARCH_VERB_PATTERN = buildPhrasePattern(SEARCH_VERB_PHRASES);
const RECENCY_PATTERN = buildPhrasePattern(RECENCY_PHRASES);
const CITATION_PATTERN = buildPhrasePattern(CITATION_PHRASES, OWN_SOURCE_FOLLOWER);
const LINK_REQUEST_PATTERN = buildPhrasePattern(LINK_REQUEST_PHRASES, OWN_CHAT_LINK_FOLLOWER);
const SEARCH_OPT_OUT_PATTERN =
  /\b(?:do\s+not|don't|dont|never|avoid|without|no)\s+(?:(?:use|perform|performing)\s+)?(?:(?:a|the)\s+)?(?:web\s+search(?:es)?|search(?:ing)?\s+(?:(?:the|on)\s+)?(?:(?:public\s+)?(?:web|internet)|online)|browse(?:ing)?\s+(?:the\s+)?(?:public\s+)?web|look(?:ing)?\s+(?:it|this|that)\s+up)\b/iu;
const LONG_DASHES = String.fromCharCode(0x2013, 0x2014);
const REFUSAL_CLAUSE_START = String.raw`(?:^|[.;:!?,()\n*>\u2022${LONG_DASHES}]|(?<![\p{L}\p{N}])-)[^\S\n]*(?:(?:and|but|so|also|please|again)\s+)?`;
const REFUSAL_CLAUSE_END = String.raw`(?=\s*(?:$|[.,;:!?()\n*\u2026${LONG_DASHES}])|\s+-\s|\s+(?:or|nor|and(?!\s+replace\b)|but|just|please|yet|(?:is\s+)?(?:needed|required|necessary|allowed)|at\s+all|this\s+time)\b)`;
const REFUSING_AUXILIARY = String.raw`(?:do\s+not|don['\u2019]?t|never)`;
const REFUSING_MODAL = String.raw`(?:${REFUSING_AUXILIARY}\s+(?:(?:need|have)\s+to|want\s+you\s+to)|no\s+need\s+to)`;
const REFUSING_IMPERATIVE = String.raw`(?:${REFUSAL_CLAUSE_START}|\b(?:and|but|so|then|just|please)\s+)${REFUSING_AUXILIARY}`;
const REFUSING_COMMAND = String.raw`(?:${REFUSING_IMPERATIVE}|\b${REFUSING_MODAL})`;
const REFUSED_LIST_ITEM = String.raw`(?:[\p{L}\p{N}'\u2019/-]+\s+)?[\p{L}\p{N}'\u2019/-]+`;
const REFUSED_SEARCH_NOUN = String.raw`(?:public\s+)?(?:(?:web|internet|online|external|live)\s+)?(?:search(?:es|ing)?|browsing|googling)`;
const REFUSED_OTHER_ACTIONS = String.raw`(?!\s+(?:just|only|simply|hesitate|forget|fail|worry|be\s+afraid)\b)\s(?:[^.;:!?,\n${LONG_DASHES}]{1,80}?|[^.;:!?\n${LONG_DASHES}]{1,80}?,)\s(?:or|nor)`;

const SEARCH_REFUSAL_FORMS: Readonly<Record<string, string>> = {
  namedTarget: String.raw`\b(?:${REFUSING_MODAL}|${REFUSING_AUXILIARY}|avoid|without|no)\s+(?:(?:use|perform|performing)\s+)?(?:(?:a|the)\s+)?(?:web\s+search(?:es)?|search(?:ing)?\s+(?:(?:on|in)\s+)?(?:the\s+)?(?:(?:public\s+)?(?:web|internet)|online)|brows(?:e|ing)\s+(?:the\s+)?(?:public\s+)?web|look(?:ing)?\s+(?:(?:it|this|that|anything)\s+up|up\s+anything)|googl(?:e|ing)\s+(?:it|this|that)|check(?:ing)?\s+(?:online|the\s+web))\b`,
  bareAction: String.raw`(?:${REFUSING_COMMAND}\s+(?:search|browse|google)|\b(?:without|avoid)\s+(?:searching|browsing|googling))(?:\s+(?:for\s+)?anything)?${REFUSAL_CLAUSE_END}`,
  toolUse: String.raw`(?:${REFUSING_COMMAND}\s+(?:use|run|do|perform)|\b(?:without|no|avoid)\s+(?:using|running|doing|performing))\s+(?:(?:a|an|any|the|your)\s+)?(?:(?:web|internet|online)\s+)?search(?:es)?(?:\s+tools?)?${REFUSAL_CLAUSE_END}`,
  listedAction: String.raw`\s(?:or|nor)(?<=${REFUSING_IMPERATIVE}${REFUSED_OTHER_ACTIONS})\s+(?:search(?:\s+(?:(?:on|in)\s+)?(?:the\s+)?(?:(?:public\s+)?(?:web|internet)|online))?|browse(?:\s+the\s+(?:public\s+)?web)?|google|look\s+(?:it|this|that|anything)\s+up)(?:\s+(?:for\s+)?anything)?${REFUSAL_CLAUSE_END}`,
  bareNoun: String.raw`${REFUSAL_CLAUSE_START}no\s+${REFUSED_SEARCH_NOUN}(?:\s+(?:for|on)\s+(?:this|that)(?:\s+one)?|\s+for\s+now|\s+today|\s+here)?${REFUSAL_CLAUSE_END}`,
  listedBeforeLastItem: String.raw`${REFUSAL_CLAUSE_START}no\s+(?:${REFUSED_LIST_ITEM}\s*,\s*){1,6}${REFUSED_SEARCH_NOUN}(?:\s*,\s*${REFUSED_LIST_ITEM}){0,6}(?:\s*,)?\s+(?:or|nor)\s+(?=[\p{L}\p{N}])`,
  listedLast: String.raw`${REFUSAL_CLAUSE_START}no\s+(?:${REFUSED_LIST_ITEM}\s*,\s*){0,6}${REFUSED_LIST_ITEM}(?:\s*,)?\s+(?:or|nor|and\s+no)\s+${REFUSED_SEARCH_NOUN}${REFUSAL_CLAUSE_END}`,
};

const SEARCH_REFUSAL_PATTERN = new RegExp(Object.values(SEARCH_REFUSAL_FORMS).join('|'), 'giu');

const REFUSED_LIST_PATTERN = new RegExp(
  String.raw`(?:${REFUSING_IMPERATIVE}|\b(?:without|avoid)|${REFUSAL_CLAUSE_START}(?:no|not))(?!\s+(?:just|only|simply|hesitate|forget|fail|worry|worries|mind|stop|be\s+afraid|problem|problems|thanks|idea|doubt|matter|way|sure|need\s+to\s+ask)\b)[^\S\n]+([^.;:!?\n${LONG_DASHES}]{1,400})(?=[.;:!?\n${LONG_DASHES}]|$)`,
  'giu',
);
const REFUSED_LIST_SEPARATOR = /,\s*(?:(?:or|nor)\s+)?|\s(?:or|nor)\s+/giu;
const WHITESPACE_CHARACTER = /\s/u;
const LIST_CLOSING_CONJUNCTION = /\b(?:or|nor)\b/iu;
const DIRECT_LIST_PROHIBITION = /\b(?:do[^\S\n]+not|don['\u2019]?t|never)[^\S\n]*$/iu;
const EPISTEMIC_CAUTION =
  /^(?:guess(?:ing)?|speculat(?:e|ing)|assum(?:e|ing)|hallucinat(?:e|ing)|improvis(?:e|ing)|invent(?:ing)?|make\s+(?:guesses|assumptions|things\s+up))\b/iu;
const REFUSED_ITEM_TRAILING_QUALIFIER =
  /(?:\s+(?:at\s+all|this\s+time|for\s+(?:this(?:\s+one)?|now)|here|today|now|please|either|again))+$/u;
const REFUSED_ITEM_LEADING_FILLER =
  /^(?:(?:use|using|run|running|call|calling|do|doing|perform|performing|make|making|execute|executing|access|accessing|invoke|invoking|any|a|an|the|your|some|external|outside|other|extra|additional)\s+)+/u;
const REFUSED_WEB_SEARCH_ITEM =
  /^(?:(?:(?:public\s+)?(?:web|internet|online|live)\s+|public\s+)?(?:search(?:es|ing)?|brows(?:e|ing)|googl(?:e|ing))(?:\s+(?:(?:on|in)\s+)?(?:the\s+)?(?:(?:public\s+)?(?:web|internet)|online))?(?:\s+tools?)?|(?:the\s+)?(?:public\s+)?(?:web|internet)|look(?:ing)?\s+(?:(?:it|this|that|anything)\s+up|up\s+anything)|check(?:ing)?\s+(?:online|the\s+web))$/u;
const PRIVATE_SCOPE_ONLY_PHRASES =
  /\b(?:(?:only|just)\s+(?:search|use|check|look\s+(?:in|at|through)|draw\s+on)|(?:search|use|check)\s+only(?:\s+(?:in|through))?)\s+(?:(?:this|the)\s+project['’]s\s+(?:sources?|files?|notes?)|(?:my|our)\s+(?:own\s+)?(?:private\s+)?(?:(?:past|earlier|previous|prior|old|saved|other)\s+)?(?:chats?|conversations?|(?:chat\s+)?history|memor(?:y|ies)|files?|documents?|notes?))\b/giu;
const WEB_SEARCH_NOUN = String.raw`web\s+search(?:es)?`;
const NAMED_WEB_SEARCH = [
  ...SEARCH_VERB_PHRASES.filter(
    (phrase) => WEB_NOUN_PATTERN.test(phrase) && !new RegExp(WEB_SEARCH_NOUN, 'iu').test(phrase),
  ).map(escapeForPattern),
  String.raw`(?:do|run|use|perform|make)\s+(?:(?:a|the)\s+(?:quick\s+)?)?${WEB_SEARCH_NOUN}`,
].join('|');
/** A search that names the web and is asked for: "look it up" may mean the person's own notes. */
const NAMED_WEB_SEARCH_REQUEST_PATTERN = new RegExp(
  String.raw`(?<!\b(?:not|never|than|without|cannot|how)\s+(?:to\s+)?|n['\u2019]t\s+)\b(?:${NAMED_WEB_SEARCH})\b`,
  'iu',
);

type RefusedItem = { text: string; start: number; end: number };

function normalizeRefusedItem(item: string): string {
  return item
    .toLowerCase()
    .trim()
    .replace(REFUSED_ITEM_TRAILING_QUALIFIER, '')
    .replace(REFUSED_ITEM_LEADING_FILLER, '');
}

/**
 * Direct action prohibitions also govern lists without an Oxford comma.
 * An introductory constraint or caution against guessing does not negate the
 * subsequent lookup commands in "Don't guess, check the docs or search the web".
 */
function refusedItemsOfClause(
  clause: string,
  offset: number,
  directProhibition: boolean,
): RefusedItem[] {
  const segments: RefusedItem[] = [];
  const separators: string[] = [];
  let cursor = 0;
  for (const separator of clause.matchAll(REFUSED_LIST_SEPARATOR)) {
    let separatorStart = separator.index;
    while (
      separatorStart > cursor &&
      WHITESPACE_CHARACTER.test(clause.charAt(separatorStart - 1))
    ) {
      separatorStart -= 1;
    }
    const separatorEnd = separator.index + separator[0].length;
    segments.push({
      text: clause.slice(cursor, separatorStart),
      start: cursor,
      end: separatorStart,
    });
    separators.push(clause.slice(separatorStart, separatorEnd));
    cursor = separatorEnd;
  }
  segments.push({ text: clause.slice(cursor), start: cursor, end: clause.length });

  let lastOr = -1;
  separators.forEach((separator, index) => {
    if (LIST_CLOSING_CONJUNCTION.test(separator)) lastOr = index;
  });
  const closedList =
    lastOr === 0 ||
    (lastOr > 0 &&
      (separators[lastOr]!.trimStart().startsWith(',') ||
        (directProhibition && !EPISTEMIC_CAUTION.test(segments[0]?.text.trim() ?? ''))));
  const refused = closedList ? segments.slice(0, lastOr + 2) : segments.slice(0, 1);
  return refused
    .map((segment) => ({
      text: normalizeRefusedItem(segment.text),
      start: offset + segment.start,
      end: offset + segment.end,
    }))
    .filter((segment) => segment.text.length > 0);
}

function refusedItemsOf(text: string): RefusedItem[] {
  const items: RefusedItem[] = [];
  for (const match of text.matchAll(REFUSED_LIST_PATTERN)) {
    const clause = match[1] ?? '';
    const clauseStart = match.index + match[0].length - clause.length;
    const prefixEnd = match[0].length - clause.length;
    const directProhibition = DIRECT_LIST_PROHIBITION.test(
      match[0].slice(Math.max(0, prefixEnd - 80), prefixEnd),
    );
    items.push(...refusedItemsOfClause(clause, clauseStart, directProhibition));
  }
  return items;
}

/**
 * The things one refusal in this text rules out, normalised to their bare noun
 * or action: "Do not browse, run code, or use external tools" gives `browse`,
 * `code` and `tools`. Callers classify the items; this only reads the list.
 */
export function explicitlyRefusedItems(text: string): string[] {
  return refusedItemsOf(text).map((item) => item.text);
}

function hasListedWebSearchRefusal(text: string): boolean {
  const refusedSearches = refusedItemsOf(text).filter((item) =>
    REFUSED_WEB_SEARCH_ITEM.test(item.text),
  );
  if (refusedSearches.length === 0) return false;
  let outsideRefusals = text;
  for (const item of [...refusedSearches].reverse()) {
    outsideRefusals = `${outsideRefusals.slice(0, item.start)}\n${outsideRefusals.slice(item.end)}`;
  }
  outsideRefusals = outsideRefusals.replace(SEARCH_REFUSAL_PATTERN, '\n');
  return !SEARCH_VERB_PATTERN.test(outsideRefusals);
}
const HTTP_URL_PATTERN = /https?:\/\/[^\s<>"']+/i;
const URL_FETCH_ACTION_PATTERN =
  /\b(read|summarize|analyse|analyze|review|check|inspect|open|fetch)\b/i;
const URL_FETCH_OPT_OUT_PATTERN =
  /\b(?:do\s+not|don't|dont|never|avoid)\s+(?:fetch|open|read)\s+(?:(?:this|that|the|these|those|any)\s+)?(?:url|link|page|https?:\/\/)/iu;
const REQUEST_FENCE_START = /^\s*(`{3,}|~{3,})/u;
const UI_SEARCH_LABEL =
  /^[^\S\n]*(?:(?:and|or)\s+|,\s*)?(?:[\p{L}\p{N}_-]+\s+){0,3}(?:checkbox(?:es)?|check\s+boxes?|toggles?|switch(?:es)?|options?|fields?|labels?|controls?)\b/iu;
const EXPLICIT_LOOKUP_PREFIX = /\b(?:use|run|perform|do|call)\s+(?:(?:a|an|the)\s+)?$/iu;
export const WEB_SEARCH_REQUEST_EDGE_CHARS = 280;
export const WEB_SEARCH_LONG_MESSAGE_CHARS = WEB_SEARCH_REQUEST_EDGE_CHARS * 3;
const REQUEST_PARAGRAPH_BREAK = /\n\s*\n/u;

function searchRequestText(text: string): string {
  const lines: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const marker = REQUEST_FENCE_START.exec(line)?.[1] ?? '';
    if (fence) {
      if (
        marker[0] === fence[0] &&
        marker.length >= fence.length &&
        line.trimStart().slice(marker.length).trim() === ''
      )
        fence = '';
    } else if (marker) {
      fence = marker;
    } else {
      lines.push(line);
    }
  }
  return withoutQuotedRequestMaterial(lines.join('\n'), { singleQuotes: true });
}

export function webSearchRequestText(text: string): string {
  const request = searchRequestText(text);
  if (request.length <= WEB_SEARCH_LONG_MESSAGE_CHARS) return request;
  const paragraphs = request
    .split(REQUEST_PARAGRAPH_BREAK)
    .map((part) => part.trim())
    .filter(Boolean);
  return `${(paragraphs[0] ?? '').slice(0, WEB_SEARCH_REQUEST_EDGE_CHARS)}\n${(paragraphs[paragraphs.length - 1] ?? '').slice(-WEB_SEARCH_REQUEST_EDGE_CHARS)}`;
}

function asksForWebLookup(text: string): boolean {
  let cursor = 0;
  while (cursor < text.length) {
    const match = SEARCH_VERB_PATTERN.exec(text.slice(cursor));
    if (!match) return false;
    const start = cursor + match.index;
    cursor = start + match[0].length;
    if (text[start - 1] === '-' || text[start - 1] === '_') continue;
    const ambiguousLabel = /^web\s+search(?:es)?$|^search\s+and$/iu.test(match[0]);
    if (
      ambiguousLabel &&
      UI_SEARCH_LABEL.test(text.slice(cursor)) &&
      !EXPLICIT_LOOKUP_PREFIX.test(text.slice(Math.max(0, start - 40), start))
    )
      continue;
    return true;
  }
  return false;
}

export function explicitWebSearchRequestSignals(text: string): ExplicitSearchIntentSignal[] {
  if (!text) return [];
  const request = webSearchRequestText(text);
  if (!request || hasExplicitWebSearchOptOut(request)) return [];
  const signals: ExplicitSearchIntentSignal[] = [];
  if (asksForWebLookup(request)) signals.push('search_verb');
  if (RECENCY_PATTERN.test(request)) signals.push('recency');
  if (asksForWebSources(request)) signals.push('sources');
  return signals;
}

export function hasExplicitWebSearchRequestOptOut(text: string): boolean {
  return hasExplicitWebSearchOptOut(webSearchRequestText(text));
}

export type ExplicitSearchIntentSignal = 'search_verb' | 'recency' | 'sources';

export const EXPLICIT_SEARCH_INTENT_PHRASES: Readonly<
  Record<ExplicitSearchIntentSignal, readonly string[]>
> = {
  search_verb: SEARCH_VERB_PHRASES,
  recency: RECENCY_PHRASES,
  sources: SOURCE_PHRASES,
};

/**
 * The signal this text carries, or `null` when it carries none. Returning the
 * signal rather than a boolean keeps the reason auditable in telemetry.
 */
export function detectExplicitWebSearchIntent(text: string): ExplicitSearchIntentSignal | null {
  if (!text) return null;
  if (hasExplicitWebSearchOptOut(text)) return null;
  if (SEARCH_VERB_PATTERN.test(text)) return 'search_verb';
  if (RECENCY_PATTERN.test(text)) return 'recency';
  if (asksForWebSources(text)) return 'sources';
  return null;
}

/** Every signal this text carries, in the order `detectExplicitWebSearchIntent` checks them. */
export function explicitWebSearchSignals(text: string): ExplicitSearchIntentSignal[] {
  if (!text || hasExplicitWebSearchOptOut(text)) return [];
  const signals: ExplicitSearchIntentSignal[] = [];
  if (SEARCH_VERB_PATTERN.test(text)) signals.push('search_verb');
  if (RECENCY_PATTERN.test(text)) signals.push('recency');
  if (asksForWebSources(text)) signals.push('sources');
  return signals;
}

function isAboutOwnContent(text: string): boolean {
  return (
    OWN_CONTENT_SCOPE_PATTERN.test(text) ||
    (PROJECT_CONTENT_PATTERN.test(text) && !OUTSIDE_SOURCE_PATTERN.test(text))
  );
}

function asksForWebSources(text: string): boolean {
  if (!CITATION_PATTERN.test(text) && !LINK_REQUEST_PATTERN.test(text)) return false;
  return !isAboutOwnContent(text) || WEB_NOUN_PATTERN.test(text);
}

/** "Use only my notes" keeps the turn off the web, unless the rest of the message asks for it. */
function staysInPrivateScope(text: string): boolean {
  const outsideScope = text.replace(PRIVATE_SCOPE_ONLY_PHRASES, '\n');
  return (
    outsideScope !== text &&
    !NAMED_WEB_SEARCH_REQUEST_PATTERN.test(outsideScope.replace(SEARCH_REFUSAL_PATTERN, '\n'))
  );
}

export function hasExplicitWebSearchOptOut(text: string): boolean {
  if (SEARCH_OPT_OUT_PATTERN.test(text) || staysInPrivateScope(text)) return true;
  const outsideRefusals = text.replace(SEARCH_REFUSAL_PATTERN, '\n');
  if (outsideRefusals !== text && !SEARCH_VERB_PATTERN.test(outsideRefusals)) return true;
  return hasListedWebSearchRefusal(text);
}

export function hasExplicitWebSearchIntent(text: string): boolean {
  return detectExplicitWebSearchIntent(text) !== null;
}

/** Asks for news in so many words; a bare time word or "latest" alone does not. */
const NEWS_REQUEST_PHRASES: readonly string[] = [
  'latest news',
  'latest on',
  "what's the latest",
  'what’s the latest',
  'what is the latest',
  'breaking news',
  'recent news',
  'current news',
  'in the news',
  "today's news",
  'today’s news',
  'news today',
];
const NEWS_REQUEST_PATTERN = buildPhrasePattern(NEWS_REQUEST_PHRASES);

/**
 * Did the person ask for a web search in so many words: a search verb ("search
 * the web", "look it up"), a request for sources, or a request for news ("latest
 * news on")? A time word alone never counts, so a riddle, a date question or an
 * ordinary message that mentions "today" is not a search request. Hosts key the
 * Free send gate and the "Answered without a web search." notice on this, on
 * every surface; the server's own search routing reads the wider intent.
 */
export function asksForWebSearch(text: string): boolean {
  if (!text) return false;
  const request = webSearchRequestText(text);
  if (!request || hasExplicitWebSearchOptOut(request)) return false;
  return (
    asksForWebLookup(request) || asksForWebSources(request) || NEWS_REQUEST_PATTERN.test(request)
  );
}

export function hasExplicitWebFetchIntent(text: string): boolean {
  return (
    HTTP_URL_PATTERN.test(text) &&
    URL_FETCH_ACTION_PATTERN.test(text) &&
    !URL_FETCH_OPT_OUT_PATTERN.test(text)
  );
}
