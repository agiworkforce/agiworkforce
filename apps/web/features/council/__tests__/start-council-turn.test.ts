import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilStartReply, CouncilStartRequest } from '@agiworkforce/cloud-contracts';

import { useChatStore } from '@shared/stores/web-chat-store';

import { CouncilRequestError, type CouncilApi } from '../lib/council-client';
import { startCouncilTurn } from '../lib/start-council-turn';
import { resetCouncilRuns } from '../stores/council-run-store';
import { CONVERSATION_ID, runFixture, starterConfig } from './council-fixtures';

const PLACEHOLDER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_MESSAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const rows = (id = CONVERSATION_ID) => useChatStore.getState().messagesByConversation[id] ?? [];

function apiStarting(start: (request: CouncilStartRequest) => Promise<CouncilStartReply>) {
  const spy = vi.fn(start);
  return { api: { start: spy, poll: vi.fn() } as unknown as CouncilApi, start: spy };
}

const accepted = async (request: CouncilStartRequest): Promise<CouncilStartReply> => ({
  run: runFixture({ messageId: request.assistantMessageId }),
  userMessageId: request.userMessageId,
  assistantMessageId: request.assistantMessageId,
});

beforeEach(() => {
  vi.useFakeTimers();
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
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    expect(outcome).toEqual({ started: false, error: refusal });
    expect(start).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(0);
    expect(useChatStore.getState().streamingConversationIds).toHaveLength(0);
  });

  it('asks once more under the same request id when the first start was lost on the way', async () => {
    let lost = true;
    const { api, start } = apiStarting(async (request) => {
      if (lost) {
        lost = false;
        throw new TypeError('Failed to fetch');
      }
      return accepted(request);
    });
    await startCouncilTurn(
      {
        content: 'Merge the ledgers?',
        config: null,
        conversationId: CONVERSATION_ID,
        userMessageId: USER_MESSAGE,
      },
      api,
    );
    expect(start).toHaveBeenCalledTimes(2);
    expect(start.mock.calls[1]![0].requestId).toBe(start.mock.calls[0]![0].requestId);
  });
});
