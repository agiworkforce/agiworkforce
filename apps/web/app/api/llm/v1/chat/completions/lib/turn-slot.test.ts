import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/cors', () => ({ getSecurityHeaders: () => ({}) }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/rate-limit', () => ({ acquireManagedTurnSlot: vi.fn() }));
vi.mock('@/lib/managed-turn-slots', async (importOriginal) => ({
  ...(await importOriginal<ManagedTurnSlotsModule>()),
  managedTurnSlotMember: (turnKey?: string) => turnKey ?? 'unnamed',
  noteTurnReaderLeft: vi.fn(async () => undefined),
}));

import { acquireManagedTurnSlot } from '@/lib/rate-limit';
import { noteTurnReaderLeft } from '@/lib/managed-turn-slots';
import { managedTurnSlotExhaustedResponse, withManagedTurnSlot } from './turn-slot';
import type { ManagedTurnSlotResult } from '@/lib/rate-limit';

type ManagedTurnSlotsModule = typeof import('@/lib/managed-turn-slots');

function denial(overrides: Partial<ManagedTurnSlotResult> = {}): ManagedTurnSlotResult {
  return { admitted: false, limit: 3, active: 3, slot: null, ...overrides };
}

describe('the concurrent-turn ceiling explains itself', () => {
  it('names the ceiling, the cause and the two ways out', async () => {
    const response = managedTurnSlotExhaustedResponse(denial());
    const body = await response.json();

    expect(response.status).toBe(429);
    expect(body.error.code).toBe('concurrent_turn_limit_reached');
    expect(body.error.concurrent_turn_limit).toBe(3);
    expect(body.error.active_turns).toBe(3);
    expect(body.error.message).toContain('3 responses at a time');
    expect(body.error.message).toMatch(/stop a running response/i);
    expect(body.error.message).toMatch(/Upgrade to raise this\./i);
  });

  it('reads as one response when the ceiling is one', async () => {
    const body = await managedTurnSlotExhaustedResponse(denial({ limit: 1, active: 1 })).json();
    expect(body.error.message).toContain('1 response at a time');
    expect(body.error.message).toContain('one is already running');
  });

  it('points a plan with no concurrent turns at the upgrade instead of a count', async () => {
    const body = await managedTurnSlotExhaustedResponse(denial({ limit: 0, active: 0 })).json();
    expect(body.error.message).toMatch(
      /Your plan can['’]t run this message\. Upgrade to send it\./i,
    );
  });

  it('puts the ceiling and the live count on the headers for the client to read', () => {
    const response = managedTurnSlotExhaustedResponse(denial());
    expect(response.headers.get('X-AGI-Concurrent-Turn-Limit')).toBe('3');
    expect(response.headers.get('X-AGI-Concurrent-Turns-Active')).toBe('3');
  });

  it('distinguishes an unverifiable limiter from a reached one, and says when to retry', async () => {
    const response = managedTurnSlotExhaustedResponse(
      denial({ denial: 'limiter-unavailable', limit: null }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.error.code).toBe('concurrency_limiter_unavailable');
    expect(response.headers.get('Retry-After')).toBe('30');
    expect(response.headers.get('X-AGI-Concurrent-Turn-Limit')).toBeNull();
  });
});

describe('a detached resume keeps its slot until the server finishes it', () => {
  it('refuses a second detached resume over the ceiling while the first is still draining', async () => {
    let active = 0;
    const limit = 1;
    vi.mocked(acquireManagedTurnSlot).mockImplementation(async () => {
      if (active >= limit) return { admitted: false, limit, active, slot: null };
      active += 1;
      return {
        admitted: true,
        limit,
        active,
        slot: {
          release: async () => {
            active -= 1;
          },
        },
      } as unknown as ManagedTurnSlotResult;
    });
    const caller = { userId: 'user-1', planTier: 'premium' };
    let finishDrain: () => void = () => undefined;
    const drain = new Promise<void>((resolve) => {
      finishDrain = resolve;
    });
    const detached = () =>
      withManagedTurnSlot(caller, async (hold) => {
        hold.holdUntil(drain);
        return new Response(new ReadableStream(), {
          headers: { 'content-type': 'text/event-stream' },
        });
      });

    const first = await detached();
    await first.body?.cancel();
    const second = await detached();
    expect(second.status).toBe(429);

    finishDrain();
    await drain;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const third = await detached();
    expect(third.status).toBe(200);
  });
});

describe('a refusal that knows what is running', () => {
  const CHAT = '0190a000-0000-4000-8000-0000000000c1';

  it('names the running chat and says where it can be stopped', async () => {
    const response = managedTurnSlotExhaustedResponse(denial({ limit: 1, active: 1 }), {
      conversationId: CHAT,
      title: 'Tea prices',
    });
    const { error } = await response.json();
    expect(error.message).toContain('one is already running, in “Tea prices”. Stop it there');
    expect(error.running_chat).toEqual({ conversation_id: CHAT, title: 'Tea prices' });
  });

  it('asks for a fuller answer only when the plan is what refuses', async () => {
    const refuse = vi.fn(async () => null);
    const caller = { userId: 'user-1', planTier: 'free' };
    const dispatch = vi.fn();
    vi.mocked(acquireManagedTurnSlot).mockResolvedValue(
      denial({ limit: 1, active: 1, denial: 'ceiling-reached' }),
    );
    expect((await withManagedTurnSlot(caller, dispatch, refuse)).status).toBe(429);
    expect(refuse).toHaveBeenCalledOnce();

    refuse.mockRejectedValueOnce(new Error('the database is away'));
    expect((await withManagedTurnSlot(caller, dispatch, refuse)).status).toBe(429);

    vi.mocked(acquireManagedTurnSlot).mockResolvedValue(
      denial({ limit: null, denial: 'limiter-unavailable' }),
    );
    expect((await withManagedTurnSlot(caller, dispatch, refuse)).status).toBe(503);
    expect(refuse).toHaveBeenCalledTimes(2);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('the reader of an answer', () => {
  it('is noted as gone when the stream is given up, and not when it ends', async () => {
    vi.mocked(acquireManagedTurnSlot).mockResolvedValue({
      admitted: true,
      limit: 1,
      active: 1,
      slot: { release: async () => undefined },
    });
    const caller = { userId: 'user-1', planTier: 'free', turnKey: 'turn-1' };
    const answer = (body: ReadableStream<Uint8Array> | string) =>
      withManagedTurnSlot(
        caller,
        async () => new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
      );

    await (await answer('data: [DONE]\n\n')).text();
    expect(noteTurnReaderLeft).not.toHaveBeenCalled();

    const left = await answer(new ReadableStream<Uint8Array>());
    await left.body?.cancel();
    await vi.waitFor(() => expect(noteTurnReaderLeft).toHaveBeenCalledWith('user-1', 'turn-1'));
  });

  it.each([
    ['before the answer was ready', true],
    ['before the server began to read it', false],
  ])('is noted as gone when it left %s, and the place goes back', async (_when, early) => {
    vi.mocked(noteTurnReaderLeft).mockClear();
    const release = vi.fn(async () => undefined);
    vi.mocked(acquireManagedTurnSlot).mockResolvedValue({
      admitted: true,
      limit: 1,
      active: 1,
      slot: { release },
    });
    const reader = new AbortController();
    const cancelled = vi.fn();
    await withManagedTurnSlot(
      { userId: 'user-1', planTier: 'free', turnKey: 'turn-1', signal: reader.signal },
      async () => {
        if (early) reader.abort();
        return new Response(new ReadableStream<Uint8Array>({ cancel: cancelled }), {
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    );
    if (!early) reader.abort();

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(cancelled).toHaveBeenCalledOnce();
    expect(noteTurnReaderLeft).toHaveBeenCalledExactlyOnceWith('user-1', 'turn-1');
  });

  it('is given up too when the turn holds its place by itself', async () => {
    vi.mocked(acquireManagedTurnSlot).mockResolvedValue({
      admitted: true,
      limit: 1,
      active: 1,
      slot: { release: async () => undefined },
    });
    const reader = new AbortController();
    const cancelled = vi.fn();
    await withManagedTurnSlot(
      { userId: 'user-1', planTier: 'free', signal: reader.signal },
      async (hold) => {
        hold.holdUntil(new Promise(() => undefined));
        reader.abort();
        return new Response(new ReadableStream<Uint8Array>({ cancel: cancelled }), {
          headers: { 'content-type': 'text/event-stream' },
        });
      },
    );
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it('leaves a body that is being read to the one who reads it', async () => {
    vi.mocked(acquireManagedTurnSlot).mockResolvedValue({
      admitted: true,
      limit: 1,
      active: 1,
      slot: { release: async () => undefined },
    });
    const reader = new AbortController();
    const response = await withManagedTurnSlot(
      { userId: 'user-1', planTier: 'free', signal: reader.signal },
      async () =>
        new Response('data: all of it\n\n', { headers: { 'content-type': 'text/event-stream' } }),
    );
    const text = response.text();
    reader.abort();
    expect(await text).toBe('data: all of it\n\n');
  });
});
