import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<LibClientCsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS } from '@agiworkforce/unified-chat/follow-ups';
import { useGeneratedFollowUps } from './use-generated-follow-ups';
type LibClientCsrfModule = typeof import('@/lib/client/csrf');

const fetchMock = vi.fn();

type Params = Parameters<typeof useGeneratedFollowUps>[0];

function setup(initial: Params) {
  return renderHook((props: Params) => useGeneratedFollowUps(props), { initialProps: initial });
}

const base: Params = { conversationId: 'c1', messageId: 'm1', enabled: true };

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('useGeneratedFollowUps idle delay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ suggestions: ['Why?', 'How?', 'What next?'] }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows nothing and requests nothing before the delay', async () => {
    const { result } = setup(base);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS - 1);
    expect(result.current.revealed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reveals and requests once at the delay', async () => {
    const { result } = setup(base);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.suggestions).toEqual(['Why?', 'How?', 'What next?']);
    expect(result.current.pending).toBe(false);
    expect(result.current.declined).toBe(false);
  });

  it('reports a declined answer, so no stand-in chip is shown, and only for that answer', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ suggestions: [], cached: false, declined: true }),
    });
    const { result, rerender } = setup(base);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.suggestions).toEqual([]);
    expect(result.current.declined).toBe(true);

    rerender({ ...base, messageId: 'm2' });
    expect(result.current.declined).toBe(false);
  });

  it('an empty reply that is not a decline leaves the stand-in chips to the matcher', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ suggestions: [], cached: false }),
    });
    const { result } = setup(base);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.declined).toBe(false);
  });

  it('typing before the delay cancels both for that answer, even after the draft clears', async () => {
    const { result, rerender } = setup(base);
    await advance(10_000);
    rerender({ ...base, typing: true });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    rerender({ ...base, typing: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('the draft that sent the question does not cancel the answer it starts', async () => {
    const { result, rerender } = setup({
      ...base,
      messageId: undefined,
      enabled: false,
      typing: true,
    });
    rerender({ ...base, enabled: false, typing: true });
    await advance(500);
    rerender({ ...base, enabled: false, typing: false });
    await advance(8_000);
    rerender({ ...base, enabled: true, typing: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('the draft that sent a follow-up does not cancel the next answer either', async () => {
    const { result, rerender } = setup({ ...base, messageId: 'm0', typing: true });
    rerender({ ...base, messageId: 'm0', enabled: false, typing: true });
    rerender({ ...base, messageId: 'm1', enabled: false, typing: true });
    await advance(500);
    rerender({ ...base, messageId: 'm1', enabled: false, typing: false });
    rerender({ ...base, messageId: 'm1', enabled: true, typing: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a draft still being typed when the answer settles keeps the chips away', async () => {
    const { result, rerender } = setup({ ...base, enabled: false, typing: true });
    rerender({ ...base, enabled: true, typing: true });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    rerender({ ...base, enabled: true, typing: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a refresh that returns the same answer neither restarts nor repeats the wait', async () => {
    const { result, rerender } = setup(base);
    const refreshes = 5;
    const refreshGapMs = 2_000;
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS - refreshes * refreshGapMs);
    for (let tick = 0; tick < refreshes; tick += 1) {
      rerender({ ...base, cached: undefined });
      await advance(refreshGapMs);
    }
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('typing after the chips appeared hides them for good', async () => {
    const { result, rerender } = setup(base);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    rerender({ ...base, typing: true });
    expect(result.current.revealed).toBe(false);
    rerender({ ...base, typing: false });
    expect(result.current.revealed).toBe(false);
  });

  it('a new answer or a stop before the delay cancels, and a later settle restarts the wait', async () => {
    const { result, rerender } = setup(base);
    await advance(20_000);
    rerender({ ...base, enabled: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(fetchMock).not.toHaveBeenCalled();
    rerender({ ...base, enabled: true });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS - 1);
    expect(result.current.revealed).toBe(false);
    await advance(1);
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never reveals when suggestions are turned off', async () => {
    const { result } = setup({ ...base, enabled: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS * 2);
    expect(result.current.revealed).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('unmounting before the delay never requests', async () => {
    const { unmount } = setup(base);
    await advance(10_000);
    unmount();
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saved suggestions on a reload wait the same delay and are not fetched', async () => {
    const { result } = setup({ ...base, cached: ['Saved one', 'Saved two'] });
    expect(result.current.revealed).toBe(false);
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    expect(result.current.suggestions).toEqual(['Saved one', 'Saved two']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a temporary chat reveals the matcher chips without any request', async () => {
    const { result } = setup({ ...base, generate: false });
    await advance(FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS);
    expect(result.current.revealed).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
