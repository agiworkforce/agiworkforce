import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { listCanonicalModels } from '@agiworkforce/types';
import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import type { Message } from '@shared/stores/web-chat-store';
import {
  IN_FLIGHT_TURN_SETTLED_EVENT,
  IN_FLIGHT_TURN_STALL_DEADLINE_MS,
  announceInFlightTurnSettled,
  askWhetherTurnIsRunning,
  assistantMessageIdFromRunRequest,
  isChatBeingAnswered,
  readInFlightTurnVerdict,
  shouldAskWhetherTurnIsRunning,
} from './inFlightTurnRecovery';

const CONVERSATION_ID = '8f2d3f5a-1c4e-4c3a-9f2b-6b0f9d3c1a77';
const RUN_ID = '11111111-1111-4111-8111-111111111111';

function run(overrides: Partial<CloudAgentRun> = {}): CloudAgentRun {
  const model = listCanonicalModels()[0];
  if (!model) throw new Error('Canonical model fixture is missing');
  return {
    id: RUN_ID,
    userId: 'user-1',
    requestId: 'request-1',
    conversationId: CONVERSATION_ID,
    originSurface: 'web',
    workMode: 'agiwork',
    state: 'running',
    provider: model.provider,
    model: model.id,
    lastEventSequence: -1,
    cancellationRequestedAt: null,
    completedAt: null,
    createdAt: '2026-09-08T03:43:15.000Z',
    updatedAt: '2026-09-08T03:43:15.000Z',
    ...overrides,
  };
}

function message(overrides: Partial<Message>): Message {
  return {
    id: 'm1',
    role: 'user',
    content: 'hi',
    createdAt: '2026-09-08T03:43:15.000Z',
    ...overrides,
  } as Message;
}

function question(overrides: Partial<Parameters<typeof shouldAskWhetherTurnIsRunning>[0]> = {}) {
  return {
    conversationId: CONVERSATION_ID,
    messages: [message({})],
    isLoading: false,
    isTemporaryConversation: false,
    ...overrides,
  };
}

/**
 * The founder's second frame: after a reload the transcript ended on their own
 * message, and the only thing it had to reason from was a stopwatch. The server
 * held a run row saying `running` the whole time.
 */
describe('deciding whether to ask the server', () => {
  it('asks when the reader is left looking at their own message', () => {
    expect(shouldAskWhetherTurnIsRunning(question())).toBe(true);
  });

  it('does not ask when this tab is already streaming the answer', () => {
    expect(shouldAskWhetherTurnIsRunning(question({ isLoading: true }))).toBe(false);
    expect(
      shouldAskWhetherTurnIsRunning(
        question({ messages: [message({ role: 'assistant', isStreaming: true })] }),
      ),
    ).toBe(false);
  });

  it('does not ask when an answer is already there', () => {
    expect(
      shouldAskWhetherTurnIsRunning(
        question({ messages: [message({}), message({ id: 'm2', role: 'assistant' })] }),
      ),
    ).toBe(false);
  });

  it('does not ask about a conversation the server has never seen', () => {
    expect(shouldAskWhetherTurnIsRunning(question({ isTemporaryConversation: true }))).toBe(false);
    expect(shouldAskWhetherTurnIsRunning(question({ conversationId: null }))).toBe(false);
  });

  it('does not ask about an empty conversation', () => {
    expect(shouldAskWhetherTurnIsRunning(question({ messages: [] }))).toBe(false);
  });
});

describe('asking the server', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('scopes the question to one conversation', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ runs: [] }), { status: 200 }));

    await askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal);

    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(
      `/api/llm/v1/chat/completions/runs?conversationId=${CONVERSATION_ID}`,
    );
  });

  it('reports a turn in flight when the server has a fresh one', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ runs: [run({ staleForMs: 1_200 })] }), {
        status: 200,
      }),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'running', verified: true, runId: RUN_ID });
  });

  it('reports a stall when the only run has sat past the silence deadline', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          runs: [
            { id: 'run-1', state: 'running', staleForMs: IN_FLIGHT_TURN_STALL_DEADLINE_MS + 1 },
          ],
        }),
        { status: 200 },
      ),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'stalled', verified: false });
  });

  it('reports none when the server has none', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ runs: [] }), { status: 200 }));

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'idle', verified: true });
  });

  it('claims nothing when the server will not answer', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('nope', { status: 500 }));

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'idle', verified: false });
  });

  it('keeps waiting when the server predates staleForMs', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ runs: [{ id: 'run-1', state: 'running' }] }), { status: 200 }),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'running', verified: false });
  });

  it('keeps waiting rather than inventing a stall when the rows are unreadable', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ runs: [{ unexpected: true }] }), { status: 200 }),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'running', verified: false });
  });

  it('retains a valid run identity when its transport durability and age are unknown', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ runs: [run()] })));

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'running', verified: true, runId: RUN_ID });
  });

  it.each([
    ['invalid id', { id: 'not-a-run-id' }, false, 'running'],
    [
      'another conversation',
      { conversationId: '22222222-2222-4222-8222-222222222222' },
      false,
      'running',
    ],
    [
      'cancellation requested',
      { cancellationRequestedAt: '2026-09-08T03:43:15.000Z' },
      true,
      'running',
    ],
    ['completed row', { completedAt: '2026-09-08T03:43:15.000Z' }, true, 'running'],
    ['terminal state', { state: 'cancelled' }, true, 'idle'],
  ] as const)(
    'does not authorize cancellation from a %s',
    async (_name, overrides, verified, verdict) => {
      vi.mocked(fetch).mockResolvedValue(
        new Response(JSON.stringify({ runs: [{ ...run(), ...overrides }] })),
      );

      await expect(
        askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
      ).resolves.toEqual({ verdict, verified });
    },
  );

  it('does not choose a cancellation target from ambiguous rows', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({ runs: [run(), run({ id: '22222222-2222-4222-8222-222222222222' })] }),
      ),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'running', verified: true });
  });

  it('does not retain an identity for a stalled run', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({ runs: [run({ staleForMs: IN_FLIGHT_TURN_STALL_DEADLINE_MS + 1 })] }),
      ),
    );

    await expect(
      askWhetherTurnIsRunning(CONVERSATION_ID, new AbortController().signal),
    ).resolves.toEqual({ verdict: 'stalled', verified: true });
  });
});

/**
 * AGI-34: the row's state alone said `running` for as long as the row survived,
 * so a turn whose function had died looked exactly like one still working.
 */
describe('reading liveness off the run rows', () => {
  const stale = IN_FLIGHT_TURN_STALL_DEADLINE_MS + 1;

  it('calls no rows idle', () => {
    expect(readInFlightTurnVerdict([])).toBe('idle');
  });

  it('calls a row touched inside the deadline running', () => {
    expect(
      readInFlightTurnVerdict([
        { state: 'running', staleForMs: IN_FLIGHT_TURN_STALL_DEADLINE_MS - 1 },
      ]),
    ).toBe('running');
  });

  it('treats a row from a server that sends no age as alive, not as a stall', () => {
    expect(readInFlightTurnVerdict([{ state: 'running' }])).toBe('running');
  });

  it('calls a row quieter than the deadline stalled', () => {
    expect(readInFlightTurnVerdict([{ state: 'running', staleForMs: stale }])).toBe('stalled');
  });

  it('never calls a deliberate pause a stall, however long it waits', () => {
    for (const state of ['paused', 'awaiting_input', 'ready_for_review']) {
      expect(readInFlightTurnVerdict([{ state, staleForMs: stale * 100 }])).toBe('running');
    }
  });

  it('keeps the conversation loading while any one row is still alive', () => {
    expect(
      readInFlightTurnVerdict([
        { state: 'running', staleForMs: stale },
        { state: 'running', staleForMs: 10 },
      ]),
    ).toBe('running');
  });
});

describe('announceInFlightTurnSettled', () => {
  it('tells the page which conversation to read again', () => {
    const seen: string[] = [];
    const listener = (event: Event) =>
      seen.push((event as CustomEvent<{ conversationId: string }>).detail.conversationId);
    window.addEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, listener);
    try {
      announceInFlightTurnSettled(CONVERSATION_ID);
    } finally {
      window.removeEventListener(IN_FLIGHT_TURN_SETTLED_EVENT, listener);
    }
    expect(seen).toEqual([CONVERSATION_ID]);
  });
});

describe('assistantMessageIdFromRunRequest', () => {
  const id = '44444444-4444-4444-8444-444444444444';

  it('reads the answer row a send turn is writing from the run request id', () => {
    expect(assistantMessageIdFromRunRequest(`agi.chat.web.send.${id}`)).toBe(id);
    expect(assistantMessageIdFromRunRequest(`agi.chat.web.send.${id}-retry`)).toBe(id);
  });

  it('reads nothing from a request that is not a send turn', () => {
    expect(assistantMessageIdFromRunRequest('request-1')).toBeUndefined();
    expect(assistantMessageIdFromRunRequest(`agi.chat.web.regenerate.${id}`)).toBeUndefined();
  });
});

describe('isChatBeingAnswered', () => {
  const asked = async (reply: () => Response, token: string | null = 'token-1') => {
    const fetchMock = vi.fn<typeof fetch>(async () => reply());
    vi.stubGlobal('fetch', fetchMock);
    return { answered: await isChatBeingAnswered(CONVERSATION_ID, async () => token), fetchMock };
  };

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['works on an answer', [run()], true],
    ['has an answer that waits for the person', [run({ state: 'awaiting_input' })], false],
    ['has one that nothing moves any more', [run({ staleForMs: 60 * 60_000 })], false],
    ['has none', [], false],
  ])('is what the server says when it %s', async (_what, runs, expected) => {
    const { answered, fetchMock } = await asked(() => Response.json({ runs }));
    expect(answered).toBe(expected);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: 'Bearer token-1' });
  });

  it('is no when the server cannot be asked, so that no words stay away', async () => {
    expect((await asked(() => new Response('', { status: 503 }))).answered).toBe(false);
    expect((await asked(() => Response.json({ runs: [run()] }), null)).answered).toBe(false);
  });
});
