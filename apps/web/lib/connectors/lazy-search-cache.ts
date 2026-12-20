import 'server-only';

import type { McpCallToolResult } from '@agiworkforce/mcp';

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import { logger } from '@/lib/logger';

/**
 * Search tools whose provider serves results from a cache it fills lazily, so a
 * search against a cold cache comes back empty even when the record exists.
 * Google documents this for People API contact search: "Search uses a lazy
 * cache that is updated after a request", and clients should first send a
 * warmup search with an empty query
 * (https://developers.google.com/people/v1/contacts#search_the_users_contacts).
 *
 * Only read tools may be listed: an empty result is answered by one warmup call
 * and one repeat of the same search, which would be a duplicate action for
 * anything that writes. lazySearchCacheTool enforces that at runtime too.
 */
interface LazySearchCacheTool {
  readonly warmupArgs: Readonly<Record<string, unknown>>;
  isEmpty(result: McpCallToolResult): boolean;
}

/** Google's own sample waits "a few seconds" between the warmup and the search. */
export const LAZY_SEARCH_CACHE_SETTLE_MS = 3_000;

// The People MCP tools declare an output schema, so the SDK rejects a success
// without structuredContent; an absent list field is how proto3 JSON writes an
// empty one (the cold-cache reply observed was `{}`).
function listFieldIsEmpty(field: string): (result: McpCallToolResult) => boolean {
  return (result) => {
    const structured = result.structuredContent;
    if (!structured || typeof structured !== 'object' || Array.isArray(structured)) return false;
    const value = (structured as Record<string, unknown>)[field];
    return value === undefined || (Array.isArray(value) && value.length === 0);
  };
}

const LAZY_SEARCH_CACHE_TOOLS: Readonly<
  Record<string, Readonly<Record<string, LazySearchCacheTool>>>
> = {
  'google-contacts': {
    search_contacts: { warmupArgs: { query: '' }, isEmpty: listFieldIsEmpty('results') },
  },
};

export function lazySearchCacheToolIds(): { connectorId: string; toolName: string }[] {
  return Object.entries(LAZY_SEARCH_CACHE_TOOLS).flatMap(([connectorId, tools]) =>
    Object.keys(tools).map((toolName) => ({ connectorId, toolName })),
  );
}

export function lazySearchCacheTool(
  connectorId: string,
  toolName: string,
): LazySearchCacheTool | null {
  const tool = LAZY_SEARCH_CACHE_TOOLS[connectorId]?.[toolName];
  if (!tool) return null;
  if (resolveToolMetadata(`mcp__${connectorId}__${toolName}`).actionClass !== 'read') return null;
  return tool;
}

function isCompletedResult(result: McpCallToolResult): boolean {
  return result.isError !== true && !result.inputRequired && !result.task;
}

function settle(ms: number, signal: AbortSignal | undefined): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Runs a search once and returns it unchanged unless it is a listed lazy-cache
 * search that came back empty. Then it sends one warmup call, waits a bounded
 * moment and repeats the same search once, returning the repeat if it completed
 * and the original empty result otherwise. A failed warmup or repeat never turns
 * the empty result into an error: still empty after the repeat is a real "not
 * found". `followUp` gets only the signal; the caller dials the same handle, so
 * the follow-ups share the first call's credential, egress policy and gates.
 */
export async function callWithLazySearchCacheWarmup(params: {
  connectorId: string;
  toolName: string;
  args: Record<string, unknown>;
  signal?: AbortSignal | undefined;
  call: (args: Record<string, unknown>) => Promise<McpCallToolResult>;
  followUp: (args: Record<string, unknown>, signal?: AbortSignal) => Promise<McpCallToolResult>;
  settleMs?: number;
}): Promise<McpCallToolResult> {
  const first = await params.call(params.args);
  const tool = lazySearchCacheTool(params.connectorId, params.toolName);
  if (!tool || !isCompletedResult(first) || !tool.isEmpty(first)) return first;

  const logContext = { connectorId: params.connectorId, toolName: params.toolName };
  try {
    const warmup = await params.followUp({ ...tool.warmupArgs }, params.signal);
    if (!isCompletedResult(warmup)) {
      logger.info(logContext, '[connector] lazy search cache warmup did not complete');
    }
  } catch (error) {
    logger.info({ ...logContext, error }, '[connector] lazy search cache warmup failed');
  }

  if (!(await settle(params.settleMs ?? LAZY_SEARCH_CACHE_SETTLE_MS, params.signal))) {
    return first;
  }

  try {
    const repeat = await params.followUp(params.args, params.signal);
    if (!isCompletedResult(repeat)) return first;
    logger.info(
      { ...logContext, found: !tool.isEmpty(repeat) },
      '[connector] repeated an empty search after warming its cache',
    );
    return repeat;
  } catch (error) {
    logger.info({ ...logContext, error }, '[connector] repeated search after warmup failed');
    return first;
  }
}
