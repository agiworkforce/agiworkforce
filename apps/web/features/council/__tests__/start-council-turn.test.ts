import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import type { CouncilStartReply, CouncilStartRequest } from '@agiworkforce/cloud-contracts';

import {
  __resetSavedCopiesForTests,
  isMessageUnsent,
  nearestHeldRow,
} from '@/features/chat/lib/cached-transcript';
import { useChatStore } from '@shared/stores/web-chat-store';

import { CouncilRequestError, type CouncilApi } from '../lib/council-client';
import { startCouncilTurn } from '../lib/start-council-turn';
import { resetCouncilRuns } from '../stores/council-run-store';
import { changeCouncilStart, useCouncilStartStore } from '../stores/council-start-store';
import { CONVERSATION_ID, RUN_ID, runFixture, settledRun, starterConfig } from './council-fixtures';

const PLACEHOLDER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_MESSAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const rows = (id = CONVERSATION_ID) => useChatStore.getState().messagesByConversation[id] ?? [];

function apiStarting(start: (request: CouncilStartRequest) => Promise<CouncilStartReply>) {
  const spy = vi.fn(start);
  const act = vi.fn(async () => settledRun({ messageId: rows()[1]!.id, outcome: 'cancelled' }));
  return { api: { start: spy, act, poll: vi.fn() } as unknown as CouncilApi, start: spy, act };
}

const accepted = async (request: CouncilStartRequest): Promise<CouncilStartReply> => ({
  run: runFixture({ messageId: request.assistantMessageId }),
  userMessageId: request.userMessageId,
  assistantMessageId: request.assistantMessageId,
});

beforeEach(() => {
  vi.useFakeTimers();
  __resetSavedCopiesForTests();
  useChatStore.getState().reset();
});
afterEach(() => {
  resetCouncilRuns();
  useChatStore.getState().reset();
  vi.useRealTimers();
});

describe('starting a council', () => {
  it('shows both messages before the server answers, then follows the council', async () => {
    let answer: (reply: CouncilStartReply) => void = () => undefined;
    const { api, start } = apiStarting(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    useChatStore.getState().setActiveConversation(CONVERSATION_ID);
    const turn = startCouncilTurn(
      {
        content: '  Merge the ledgers?  ',
        config: null,
        limit: null,
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    expect(rows().map(({ role, content }) => [role, content])).toEqual([
      ['user', 'Merge the ledgers?'],
      ['assistant', ''],
    ]);
    expect(useChatStore.getState().streamingConversationIds).toContain(CONVERSATION_ID);

    const request = start.mock.calls[0]![0];
    expect(request).toMatchObject({
      conversationId: CONVERSATION_ID,
      userMessageId: USER_MESSAGE,
      objective: 'Merge the ledgers?',
      surface: 'web',
    });
    expect(request).not.toHaveProperty('config');
    answer(await accepted(request));
    expect(await turn).toEqual({ started: true });
    expect(rows()[1]!.metadata?.council).toMatchObject({ status: 'running' });
  });

  it('saves a new chat first and starts under its real id', async () => {
    const { api, start } = apiStarting(accepted);
    const config = starterConfig('low-cost');
    await startCouncilTurn(
      {
        content: 'Merge the ledgers?',
        config,
        limit: null,
        conversationId: PLACEHOLDER,
        ensureConversationId: async () => {
          useChatStore.getState().renameConversationId(PLACEHOLDER, CONVERSATION_ID);
          return CONVERSATION_ID;
        },
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    expect(start.mock.calls[0]![0]).toMatchObject({ conversationId: CONVERSATION_ID, config });
    expect(rows()).toHaveLength(2);
    expect(rows(PLACEHOLDER)).toHaveLength(0);
  });

  it('leaves nothing behind when the start is refused', async () => {
    const refusal = new CouncilRequestError('Your week is almost used up.', 402);
    const { api, start } = apiStarting(async () => {
      throw refusal;
    });
    const outcome = await startCouncilTurn(
      {
        content: 'Merge the ledgers?',
        config: null,
        limit: null,
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    expect(outcome).toMatchObject({ started: false, error: refusal, mayHaveStarted: false });
    expect(start).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
    expect(useChatStore.getState().streamingConversationIds).toHaveLength(0);
  });

  const LOST = new TypeError('Failed to fetch');
  const unanswered = () =>
    Object.values(useCouncilStartStore.getState().starts).map((start) => start.unanswered);

  /** Answers each try in turn, and the last one for ever. */
  function startAnswered(...answers: ('accepted' | Error)[]) {
    useChatStore.getState().setActiveConversation(CONVERSATION_ID);
    const onUnanswered = vi.fn();
    const { api, start } = apiStarting(async (request) => {
      const answer = answers.length > 1 ? answers.shift()! : answers[0]!;
      if (answer === 'accepted') return accepted(request);
      throw answer;
    });
    const turn = startCouncilTurn(
      {
        content: 'Merge the ledgers?',
        config: null,
        limit: null,
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
        onUnanswered,
      },
      api,
    );
    const ids = () => new Set(start.mock.calls.map(([request]) => request.requestId));
    return { turn, start, onUnanswered, ids };
  }

  it('keeps both messages while no answer comes, and asks again for the same council', async () => {
    const { turn, start, onUnanswered, ids } = startAnswered(
      LOST,
      new CouncilRequestError('', 503),
      'accepted',
    );
    await vi.advanceTimersByTimeAsync(0);
    const shown = rows().map(({ id }) => id);
    expect(shown).toHaveLength(2);
    expect(unanswered()).toEqual([true]);
    expect(start).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(10_000);
    expect(await turn).toEqual({ started: true });
    expect(start).toHaveBeenCalledTimes(3);
    expect(ids().size).toBe(1);
    expect(onUnanswered).toHaveBeenCalledTimes(1);
    expect(rows().map(({ id }) => id)).toEqual(shown);
    expect(rows()[1]!.metadata?.council).toMatchObject({ status: 'running' });
    expect(unanswered()).toEqual([]);
  });

  it('counts both messages as saved only once the server has said that the council began', async () => {
    const { turn } = startAnswered(LOST, 'accepted');
    await vi.advanceTimersByTimeAsync(0);
    const ids = rows().map((row) => row.id);
    expect(ids.map(isMessageUnsent)).toEqual([true, true]);
    // What is written next hangs under the last message the server holds.
    expect(nearestHeldRow([...rows()], ids[1]!)).toBe(rows()[0]!.parentId ?? null);
    await vi.advanceTimersByTimeAsync(10_000);
    await turn;
    expect(ids.map(isMessageUnsent)).toEqual([false, false]);
  });

  it('asks at once when the connection is back', async () => {
    const { turn, start } = startAnswered(LOST, LOST, LOST, LOST, 'accepted');
    await vi.advanceTimersByTimeAsync(14_000);
    expect(start).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(100);
    window.dispatchEvent(new Event('online'));
    expect(await turn).toEqual({ started: true });
    expect(start).toHaveBeenCalledTimes(5);
  });

  it('takes the messages back only when a later answer is a refusal of the start itself', async () => {
    const refusal = new CouncilRequestError('Another council works in this chat.', 409);
    const { turn, start } = startAnswered(LOST, new CouncilRequestError('', 429), refusal);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(start).toHaveBeenCalledTimes(2);
    expect(rows()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await turn).toMatchObject({ started: false, error: refusal, mayHaveStarted: false });
    expect(rows()).toHaveLength(0);
  });

  const CLOSED = 'Council is switched off while we look into a problem.';

  it('gives up after about two minutes, with the last thing the server said', async () => {
    const { turn, start, ids } = startAnswered(new CouncilRequestError(CLOSED, 503), LOST);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(rows()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await turn).toMatchObject({
      started: false,
      mayHaveStarted: true,
      error: { message: CLOSED },
    });
    expect(rows()).toHaveLength(0);
    const tries = start.mock.calls.length;
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(start).toHaveBeenCalledTimes(tries);

    // The same words sent again are the same council, though the message has a new id.
    const again = startAnswered('accepted');
    expect(await again.turn).toEqual({ started: true });
    expect(again.ids()).toEqual(ids());
    expect(again.start.mock.calls[0]![0].userMessageId).toBe(start.mock.calls[0]![0].userMessageId);

    const other = startAnswered('accepted');
    await other.turn;
    expect(other.ids()).not.toEqual(ids());
  });

  it('shows no question twice when the lost council has reached the chat meanwhile', async () => {
    const { turn, start } = startAnswered(LOST);
    await vi.advanceTimersByTimeAsync(130_000);
    await turn;
    const { userMessageId, assistantMessageId } = start.mock.calls[0]![0];
    const createdAt = runFixture().createdAt;
    useChatStore.getState().setMessages(
      [
        { id: 'before', role: 'assistant', content: 'Two ledgers.', createdAt },
        {
          id: userMessageId,
          role: 'user',
          content: 'Merge the ledgers?',
          createdAt,
          parentId: 'before',
        },
        {
          id: assistantMessageId,
          role: 'assistant',
          content: '',
          createdAt,
          parentId: userMessageId,
        },
      ],
      CONVERSATION_ID,
    );
    const again = startAnswered('accepted');
    await again.turn;
    expect(rows().map(({ id }) => id)).toEqual(['before', userMessageId, assistantMessageId]);
    expect(again.start.mock.calls[0]![0].parentMessageId).toBe('before');
  });

  it('only asks for a council that is there after a Stop, and ends quietly without one', async () => {
    const said = vi.spyOn(toast, 'error');
    said.mockClear();
    const none = new CouncilRequestError('There is no such council.', 404);
    const { turn, start } = startAnswered(LOST, LOST, none);
    await vi.advanceTimersByTimeAsync(0);
    changeCouncilStart(rows()[1]!.id, { stopped: true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await turn).toEqual({ started: false, stopped: true });
    expect(start.mock.calls.map(([request]) => request.onlyIfStarted)).toEqual([
      undefined,
      true,
      true,
    ]);
    expect(rows()).toHaveLength(0);
    expect(said).not.toHaveBeenCalled();
  });

  it('says that a stopped council may still run when no answer ever came', async () => {
    const said = vi.spyOn(toast, 'error');
    said.mockClear();
    const { turn } = startAnswered(LOST);
    await vi.advanceTimersByTimeAsync(0);
    changeCouncilStart(rows()[1]!.id, { stopped: true });
    await vi.advanceTimersByTimeAsync(130_000);
    expect(await turn).toEqual({ started: false, stopped: true });
    expect(said).toHaveBeenCalledWith(
      expect.stringContaining(
        'No answer came back. The council may be running. Reload this chat to check.',
      ),
    );
  });

  it('holds the council to the limit that was shown, unless the configuration sets its own', async () => {
    const shown = { unit: 'plan_percent', value: 12 } as const;
    const own = starterConfig('low-cost');
    own.limits.spend = { unit: 'plan_percent', value: 5 };
    const { api, start } = apiStarting(accepted);
    for (const config of [null, own]) {
      useChatStore.getState().reset();
      await startCouncilTurn(
        {
          content: 'Merge the ledgers?',
          config,
          limit: shown,
          conversationId: CONVERSATION_ID,
          userMessageId: USER_MESSAGE,
        },
        api,
      );
    }
    expect(start.mock.calls[0]![0].limit).toEqual(shown);
    expect(start.mock.calls[1]![0]).not.toHaveProperty('limit');
  });

  function startHeldBack() {
    let arrive: () => void = () => undefined;
    const { api, act } = apiStarting(
      (request) =>
        new Promise((resolve) => {
          arrive = () => void accepted(request).then(resolve);
        }),
    );
    const turn = startCouncilTurn(
      {
        content: 'Merge the ledgers?',
        config: null,
        limit: null,
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    const answer = async () => {
      arrive();
      await turn;
    };
    return { act, answer };
  }
  const busy = () => useChatStore.getState().streamingConversationIds.includes(CONVERSATION_ID);

  it('stops the council when Stop was pressed before it had started', async () => {
    const { act, answer } = startHeldBack();
    changeCouncilStart(rows()[1]!.id, { stopped: true });
    await answer();
    expect(act).toHaveBeenCalledWith(RUN_ID, { action: 'cancel' });
    expect(busy()).toBe(false);
    expect(rows()[1]!.metadata).toMatchObject({ council: { status: 'cancelled' } });
  });

  it('says so when that Stop did not reach the council, and shows it running', async () => {
    const said = vi.spyOn(toast, 'error');
    const { act, answer } = startHeldBack();
    act.mockRejectedValue(LOST);
    changeCouncilStart(rows()[1]!.id, { stopped: true });
    await answer();
    expect(said).toHaveBeenCalledWith("Couldn't stop the council. Try again.");
    expect(busy()).toBe(true);
    expect(rows()[1]!.metadata).toMatchObject({ council: { status: 'running' } });
  });

  it('is not stopped by an earlier reply that ends while it starts', async () => {
    const { act, answer } = startHeldBack();
    useChatStore.getState().stopStreaming(CONVERSATION_ID);
    await answer();
    expect(act).not.toHaveBeenCalled();
    expect(busy()).toBe(true);
    expect(rows()[1]!.metadata).toMatchObject({ council: { status: 'running' } });
  });
});
