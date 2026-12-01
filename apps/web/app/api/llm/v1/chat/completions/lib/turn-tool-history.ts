import { normalizeSourceUrlKey } from '@/lib/web-search/source-url-key';

/**
 * What a turn already spent and already delivered, read back from its own
 * messages.
 *
 * A turn that stops for a tool approval finishes in a different HTTP request
 * from the one it started in, and every counter in the tool loop is a local of
 * that request. Left alone the resumed request starts its search budget at
 * zero and numbers its first source `[1]` again, while the browser keeps
 * appending to the list it already has, so the search budget overruns and
 * every `[n]` in the answer names a different page than the one it opened.
 *
 * The resume already carries the checkpoint's trusted messages, and a tool
 * result is only in them once that call actually ran, so they are the honest
 * record of what the turn has spent. Only the current turn counts: everything
 * up to and including the message that opened it belongs to earlier turns.
 */
export interface TurnMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: unknown[];
  tool_call_id?: string;
}

export interface DeliveredSource {
  url: string;
  /** The number the model was shown it under, when the result printed one. */
  position?: number;
}

export interface TurnToolHistory {
  /** Web search calls whose result is already in the transcript. */
  searchCalls: number;
  /** URL fetches whose result is already in the transcript. */
  fetchCalls: number;
  /** Every source already delivered, in the order its result is in the transcript. */
  deliveredSources: DeliveredSource[];
}

/**
 * A search result is written as `n. title`, then the URL alone on its own
 * indented line, then the snippet. Matching that line rather than every URL in
 * the text is what keeps a link quoted inside a snippet out of the ledger.
 */
const SEARCH_RESULT_URL_LINE = /^[ \t]+(https?:\/\/\S+)[ \t]*$/gm;
/** A fetched page announces itself once, before the page's own content. */
const FETCHED_PAGE_URL = /(?:^|\n)Fetched (https?:\/\/\S+)/;
/**
 * The numbers a result printed. Calls run side by side and claim numbers as
 * they finish, so the transcript's order is not the numbering order: a resumed
 * request has to read the numbers back rather than count them again.
 */
const SEARCH_RESULT_NUMBER_LINE = /^(\d+)\. /;
const FETCHED_PAGE_NUMBER = /^Source \[(\d+)\]\n/;

function printedNumber(match: RegExpExecArray | null): number | undefined {
  const value = Number(match?.[1]);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

function searchResultSources(content: string): DeliveredSource[] {
  return [...content.matchAll(SEARCH_RESULT_URL_LINE)].map((match) => {
    const lineStart = content.lastIndexOf('\n', (match.index ?? 0) - 1);
    const titleLine = content.slice(content.lastIndexOf('\n', lineStart - 1) + 1, lineStart);
    const position = printedNumber(SEARCH_RESULT_NUMBER_LINE.exec(titleLine));
    return { url: match[1] as string, ...(position !== undefined ? { position } : {}) };
  });
}

function fetchedPageSources(content: string): DeliveredSource[] {
  const url = FETCHED_PAGE_URL.exec(content)?.[1];
  if (url === undefined) return [];
  const position = printedNumber(FETCHED_PAGE_NUMBER.exec(content));
  return [{ url, ...(position !== undefined ? { position } : {}) }];
}

function toolCallNames(messages: readonly TurnMessage[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const message of messages) {
    if (message.role !== 'assistant' || !Array.isArray(message.tool_calls)) continue;
    for (const raw of message.tool_calls) {
      if (!raw || typeof raw !== 'object') continue;
      const call = raw as { id?: unknown; function?: { name?: unknown } };
      const id = typeof call.id === 'string' ? call.id : '';
      const name = typeof call.function?.name === 'string' ? call.function.name : '';
      if (id && name) names.set(id, name);
    }
  }
  return names;
}

/**
 * A person message after a tool result belongs to that tool round: the app
 * puts screen captures, caller observations and guidance there as user turns.
 * Only one that follows assistant text (or nothing) opens a turn.
 */
function continuesToolRound(messages: readonly { role: string }[], index: number): boolean {
  for (let before = index - 1; before >= 0; before -= 1) {
    const role = messages[before]?.role;
    if (role === 'tool') return true;
    if (role !== 'user' && role !== 'system') return false;
  }
  return false;
}

/**
 * The message that opened the current turn: the person's latest message.
 * Everything before it, earlier turns' tool calls and results included, is
 * history the turn reads but did not produce. Held by identity, so messages a
 * request inserts or appends later never move the boundary.
 */
export function currentTurnOpening<T extends { role: string }>(
  messages: readonly T[],
): T | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === 'user' && !continuesToolRound(messages, index)) return message;
  }
  return undefined;
}

/** The messages after `opening`; all of them when the turn has no opening message. */
export function currentTurnMessages<T>(messages: readonly T[], opening: T | undefined): T[] {
  const index = opening === undefined ? -1 : messages.indexOf(opening);
  return messages.slice(index + 1);
}

function currentTurn(messages: readonly TurnMessage[]): TurnMessage[] {
  return currentTurnMessages(messages, currentTurnOpening(messages));
}

export function readTurnToolHistory(
  messages: readonly TurnMessage[],
  isSearchTool: (name: string) => boolean,
  isFetchTool: (name: string) => boolean,
): TurnToolHistory {
  const turn = currentTurn(messages);
  const names = toolCallNames(turn);
  const history: TurnToolHistory = { searchCalls: 0, fetchCalls: 0, deliveredSources: [] };
  const seen = new Set<string>();

  for (const message of turn) {
    if (message.role !== 'tool' || typeof message.tool_call_id !== 'string') continue;
    const name = names.get(message.tool_call_id);
    if (!name) continue;
    const search = isSearchTool(name);
    const fetch = isFetchTool(name);
    if (!search && !fetch) continue;
    if (search) history.searchCalls += 1;
    else history.fetchCalls += 1;
    const sources = search
      ? searchResultSources(message.content)
      : fetchedPageSources(message.content);
    for (const source of sources) {
      const key = normalizeSourceUrlKey(source.url);
      if (seen.has(key)) continue;
      seen.add(key);
      history.deliveredSources.push(source);
    }
  }

  return history;
}
