import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { McpCallToolResult } from '@agiworkforce/mcp';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { resolveToolMetadata } from '@/app/api/llm/v1/chat/completions/lib/tool-metadata';
import {
  LAZY_SEARCH_CACHE_SETTLE_MS,
  callWithLazySearchCacheWarmup,
  lazySearchCacheTool,
  lazySearchCacheToolIds,
} from '../lazy-search-cache';

// The shapes Google's People MCP server returned for one query on a cold and then a warm cache.
const COLD: McpCallToolResult = {
  structuredContent: {},
  content: [{ type: 'text', text: '{}' }],
};
const FOUND: McpCallToolResult = {
  structuredContent: { results: [{ name: 'Dana Demo', email: 'dana.demo@example.com' }] },
  content: [{ type: 'text', text: '{"results":[{"name":"Dana Demo"}]}' }],
};
const ARGS = { query: 'Dana Demo' };

type FollowUp = (args: Record<string, unknown>, signal?: AbortSignal) => Promise<McpCallToolResult>;

function run(
  first: McpCallToolResult,
  followUp: Mock<FollowUp>,
  target: { connectorId: string; toolName: string } = {
    connectorId: 'google-contacts',
    toolName: 'search_contacts',
  },
  signal?: AbortSignal,
) {
  const call = vi.fn().mockResolvedValue(first);
  const pending = callWithLazySearchCacheWarmup({
    ...target,
    args: ARGS,
    signal,
    call,
    followUp,
  });
  return { call, pending };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('lazy search cache warmup', () => {
  it('warms the cache with an empty query and returns the repeated search when the first is empty', async () => {
    const followUp = vi.fn<FollowUp>().mockResolvedValueOnce(COLD).mockResolvedValueOnce(FOUND);
    const { call, pending } = run(COLD, followUp);

    await vi.advanceTimersByTimeAsync(LAZY_SEARCH_CACHE_SETTLE_MS - 1);
    expect(followUp).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toBe(FOUND);
    expect(call).toHaveBeenCalledExactlyOnceWith(ARGS);
    expect(followUp.mock.calls).toEqual([
      [{ query: '' }, undefined],
      [ARGS, undefined],
    ]);
  });

  it('makes no extra call when the first search finds something', async () => {
    const followUp = vi.fn<FollowUp>();
    const { call, pending } = run(FOUND, followUp);

    await expect(pending).resolves.toBe(FOUND);
    expect(call).toHaveBeenCalledOnce();
    expect(followUp).not.toHaveBeenCalled();
  });

  it('returns the empty result as a real not-found when the repeat is empty too', async () => {
    const repeat: McpCallToolResult = { structuredContent: { results: [] }, content: [] };
    const followUp = vi.fn<FollowUp>().mockResolvedValueOnce(COLD).mockResolvedValueOnce(repeat);
    const { pending } = run(COLD, followUp);

    await vi.advanceTimersByTimeAsync(LAZY_SEARCH_CACHE_SETTLE_MS);

    const result = await pending;
    expect(result.isError).not.toBe(true);
    expect(result.structuredContent).toEqual({ results: [] });
    expect(followUp).toHaveBeenCalledTimes(2);
  });

  it.each([
    { connectorId: 'google-contacts', toolName: 'search_directory_people' },
    { connectorId: 'google-contacts', toolName: 'get_user_profile' },
    { connectorId: 'intercom', toolName: 'search_contacts' },
    { connectorId: 'custom-abc1234567', toolName: 'search_contacts' },
  ])('leaves $connectorId $toolName untouched when it comes back empty', async (target) => {
    const followUp = vi.fn<FollowUp>();
    const { call, pending } = run(COLD, followUp, target);

    await expect(pending).resolves.toBe(COLD);
    expect(call).toHaveBeenCalledOnce();
    expect(followUp).not.toHaveBeenCalled();
  });

  it('does not treat an error, a pause or a result without structured content as empty', async () => {
    for (const first of [
      { isError: true, structuredContent: {}, content: [] },
      { structuredContent: {}, inputRequired: { inputRequests: {} }, content: [] },
      { content: [{ type: 'text' as const, text: '{}' }] },
    ] satisfies McpCallToolResult[]) {
      const followUp = vi.fn<FollowUp>();
      const { pending } = run(first, followUp);
      await expect(pending).resolves.toBe(first);
      expect(followUp).not.toHaveBeenCalled();
    }
  });

  it('still repeats the search when the warmup throws, and keeps the empty result when the repeat throws', async () => {
    const followUp = vi
      .fn()
      .mockRejectedValueOnce(new Error('warmup rejected'))
      .mockRejectedValueOnce(new Error('repeat rejected'));
    const { pending } = run(COLD, followUp);

    await vi.advanceTimersByTimeAsync(LAZY_SEARCH_CACHE_SETTLE_MS);

    await expect(pending).resolves.toBe(COLD);
    expect(followUp).toHaveBeenCalledTimes(2);
  });

  it('keeps the empty result when the repeat comes back as an error', async () => {
    const failed: McpCallToolResult = {
      isError: true,
      content: [{ type: 'text', text: 'quota' }],
    };
    const followUp = vi.fn<FollowUp>().mockResolvedValueOnce(failed).mockResolvedValueOnce(failed);
    const { pending } = run(COLD, followUp);

    await vi.advanceTimersByTimeAsync(LAZY_SEARCH_CACHE_SETTLE_MS);

    await expect(pending).resolves.toBe(COLD);
  });

  it('skips the repeat and returns the empty result once the call is cancelled during the wait', async () => {
    const controller = new AbortController();
    const followUp = vi.fn<FollowUp>().mockResolvedValue(FOUND);
    const { pending } = run(COLD, followUp, undefined, controller.signal);

    await vi.advanceTimersByTimeAsync(10);
    controller.abort();

    await expect(pending).resolves.toBe(COLD);
    expect(followUp).toHaveBeenCalledExactlyOnceWith({ query: '' }, controller.signal);
  });

  it('lists only read tools, so a write tool is never repeated', () => {
    for (const { connectorId, toolName } of lazySearchCacheToolIds()) {
      expect(resolveToolMetadata(`mcp__${connectorId}__${toolName}`).actionClass).toBe('read');
      expect(lazySearchCacheTool(connectorId, toolName)).not.toBeNull();
    }
  });
});
