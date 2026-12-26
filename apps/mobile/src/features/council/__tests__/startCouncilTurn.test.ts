const mockSyncNow = jest.fn();
const mockConsent = jest.fn();
const mockLoadMessages = jest.fn();

jest.mock('@/services/cloudSyncEngine', () => ({ syncNow: () => mockSyncNow() }));
jest.mock('@/src/features/chat/actions/mediaGenerationConsent', () => ({
  sharingWithProvidersAllowed: (onDeclined?: () => void) => mockConsent(onDeclined),
}));
jest.mock('@/src/features/chat/utils/refuseFilteredSend', () => ({
  refuseFilteredSend: () => false,
}));
jest.mock('@/stores/chat/chatMessageStore', () => ({
  useChatMessageStore: { getState: () => ({ loadMessages: mockLoadMessages }) },
  resolveCloudProjectId: () => undefined,
}));

import { Alert, type AlertButton } from 'react-native';
import '@/src/i18n';
import type { CouncilApi } from '@agiworkforce/client-runtime';
import type { CouncilStartRequest } from '@agiworkforce/cloud-contracts';
import { ApiHttpError, ApiPaywallError } from '@/services/apiErrors';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '@/stores/chat/cloudSyncStateStore';
import type { ChatMessage, ConversationSummary } from '@/types/chat';
import { clearCouncilComposers } from '../composerStore';
import { clearCouncilRuns, useCouncilRunStore } from '../runStore';
import { startCouncilTurn } from '../startCouncilTurn';
import {
  armedCouncil,
  CONVERSATION_ID,
  councilRun,
  estimateReply,
  starterConfig,
} from '@/test-utils/councilFixtures';

const EARLIER: ChatMessage = {
  id: '66666666-6666-4666-8666-666666666666',
  conversationId: CONVERSATION_ID,
  role: 'assistant',
  content: 'Earlier answer',
  createdAt: '2026-12-26T09:00:00.000Z',
};

function seedChat(patch: Partial<ConversationSummary> = {}, rows: ChatMessage[] = [EARLIER]): void {
  useChatCloudMessageStore.setState({
    conversations: [
      {
        id: CONVERSATION_ID,
        title: 'Importer',
        createdAt: EARLIER.createdAt,
        updatedAt: EARLIER.createdAt,
        executionMode: 'cloud',
        ...patch,
      } as ConversationSummary,
    ],
    messages: { [CONVERSATION_ID]: rows },
  });
}

const rows = () => useChatCloudMessageStore.getState().messages[CONVERSATION_ID] ?? [];

function apiWith(start: jest.Mock): CouncilApi {
  return { start } as unknown as CouncilApi;
}

function answering() {
  return jest.fn(async (request: CouncilStartRequest) => ({
    run: councilRun({ messageId: request.assistantMessageId }),
    userMessageId: request.userMessageId,
    assistantMessageId: request.assistantMessageId,
  }));
}

const input = {
  conversationId: CONVERSATION_ID,
  objective: '  Rewrite it?  ',
  council: armedCouncil(),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockConsent.mockResolvedValue(true);
  mockSyncNow.mockResolvedValue(undefined);
  __resetCloudAccountSessionForTests();
  activateCloudAccount('council-owner');
  useCloudSyncStateStore.getState().reset();
  clearCouncilRuns();
  clearCouncilComposers();
  seedChat();
});

describe('starting a council', () => {
  it('sends the ids of the messages it shows and leaves saving them to the server', async () => {
    const start = answering();
    await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({ started: true });

    const request = start.mock.calls[0]![0];
    const [, question, answer] = rows();
    expect(request).toEqual({
      requestId: answer!.id,
      conversationId: CONVERSATION_ID,
      userMessageId: question!.id,
      assistantMessageId: answer!.id,
      objective: 'Rewrite it?',
      surface: 'mobile',
    });
    expect(question).toMatchObject({ role: 'user', content: 'Rewrite it?' });
    expect(answer).toMatchObject({
      role: 'assistant',
      isStreaming: false,
      metadata: { council: { runId: councilRun().id, status: 'running', agents: 3 } },
    });
    expect(useCloudSyncStateStore.getState().dirtyMessages).toEqual([]);
    expect(useCouncilRunStore.getState().starting).toEqual({});
  });

  it('continues the branch on screen and sends the council the person picked', async () => {
    seedChat({ activeLeafMessageId: EARLIER.id });
    const start = answering();
    const config = starterConfig();
    const limit = { unit: 'plan_percent', value: 12 } as const;
    const counted = { objectiveChars: 0, denseChars: 0, chat: ` ${EARLIER.id}` };
    const council = armedCouncil({ config, limit, counted });
    await startCouncilTurn({ ...input, council }, apiWith(start));

    expect(start.mock.calls[0]![0]).toMatchObject({ parentMessageId: EARLIER.id, config, limit });
    const [, question, answer] = rows();
    expect(question!.parentId).toBe(EARLIER.id);
    expect(answer!.parentId).toBe(question!.id);
    expect(useChatCloudMessageStore.getState().conversations[0]!.activeLeafMessageId).toBe(
      answer!.id,
    );
  });

  it('shows the question and an answer in waiting while the server decides', async () => {
    let finish: () => void = () => undefined;
    const start = jest.fn(
      (request: CouncilStartRequest) =>
        new Promise((resolve) => {
          finish = () =>
            resolve({
              run: councilRun({ messageId: request.assistantMessageId }),
              userMessageId: request.userMessageId,
              assistantMessageId: request.assistantMessageId,
            });
        }),
    );
    const turn = startCouncilTurn(input, apiWith(start));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(rows()).toHaveLength(3);
    expect(rows()[2]).toMatchObject({ isStreaming: true, content: '' });
    expect(useCouncilRunStore.getState().starting).toEqual({ [CONVERSATION_ID]: true });
    finish();
    await turn;
  });

  it('takes both messages back and gives the server’s reason when it refuses', async () => {
    seedChat({ activeLeafMessageId: EARLIER.id });
    const reason = 'A council is already working in this chat. Wait for it, or stop it first.';
    const start = jest.fn().mockRejectedValue(new ApiHttpError(reason, 409, 'conflict'));

    await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({
      started: false,
      message: reason,
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(rows()).toEqual([EARLIER]);
    expect(useChatCloudMessageStore.getState().conversations[0]!.activeLeafMessageId).toBe(
      EARLIER.id,
    );
  });

  it('says a plan refusal without naming the plans that sell it', async () => {
    const start = jest
      .fn()
      .mockRejectedValue(
        new ApiPaywallError('paid_capability', 'max', 'Council is included in Max.', 'x'),
      );
    await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({
      started: false,
      message: 'Council is not available for your account.',
    });
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('asks again under the same id when the reply was lost', async () => {
    const start = answering();
    start.mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({ started: true });
    expect(start).toHaveBeenCalledTimes(2);
    expect(start.mock.calls[1]![0]).toEqual(start.mock.calls[0]![0]);
  });

  describe('when no answer comes back', () => {
    const lost = () => new TypeError('Network request failed');
    const asked = (start: jest.Mock, call: number): CouncilStartRequest =>
      start.mock.calls[call]![0];

    it.each([
      ['the connection was lost', lost()],
      ['the server broke', new ApiHttpError('Bad gateway', 502)],
    ])('says that it may have started when %s', async (_case, error) => {
      const start = jest.fn().mockRejectedValue(error);
      await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({
        started: false,
        mayHaveStarted: true,
        message: expect.any(String),
      });
      expect(rows()).toEqual([EARLIER]);
    });

    it('asks for the same council when the same message is sent again', async () => {
      const start = jest.fn().mockRejectedValue(lost());
      await startCouncilTurn(input, apiWith(start));
      start.mockImplementation(answering());
      await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({ started: true });

      const { requestId, userMessageId } = asked(start, 0);
      expect(asked(start, 2)).toMatchObject({ requestId, userMessageId });
      expect(new Set(start.mock.calls.map(([request]) => request.requestId)).size).toBe(1);
      expect(rows().map(({ id }) => id)).toEqual([EARLIER.id, userMessageId, requestId]);

      await startCouncilTurn(input, apiWith(start));
      expect(asked(start, 3).requestId).not.toBe(requestId);
    });

    it('asks for another council when the message changed, or the first one has reached the chat', async () => {
      const start = jest.fn().mockRejectedValue(lost());
      await startCouncilTurn(input, apiWith(start));
      const first = asked(start, 0).requestId;
      await startCouncilTurn({ ...input, objective: 'Repair it?' }, apiWith(start));
      const second = asked(start, 2).requestId;
      expect(second).not.toBe(first);

      seedChat({}, [EARLIER, { ...EARLIER, id: second }]);
      await startCouncilTurn({ ...input, objective: 'Repair it?' }, apiWith(start));
      expect(asked(start, 4).requestId).not.toBe(second);
    });

    it('takes no refusal at the door for proof that the lost start began nothing', async () => {
      const start = jest
        .fn()
        .mockRejectedValueOnce(lost())
        .mockRejectedValue(new ApiHttpError('Slow down.', 429, 'rate_limited'));
      await expect(startCouncilTurn(input, apiWith(start))).resolves.toMatchObject({
        mayHaveStarted: true,
      });

      start.mockRejectedValue(new ApiHttpError('This council did not start.', 409, 'conflict'));
      await expect(startCouncilTurn(input, apiWith(start))).resolves.toEqual({
        started: false,
        message: 'This council did not start.',
        // The first try may have begun one all the same, so the chat stays.
        mayHaveStarted: true,
      });
      await startCouncilTurn(input, apiWith(start));
      expect(asked(start, 3).requestId).not.toBe(asked(start, 2).requestId);
    });
  });

  describe('when what is sent is not what the estimate counted', () => {
    const TOLD = { unit: 'plan_percent', value: 12 } as const;
    const NOW = { unit: 'plan_percent', value: 47 } as const;
    const LONG = 'x'.repeat(40_000);
    const counted = { objectiveChars: 20, denseChars: 0, chat: ` ${EARLIER.id}` };
    const council = armedCouncil({ limit: TOLD, counted });
    const outdated = () =>
      new ApiHttpError('The limit no longer fits.', 400, 'VALIDATION_ERROR', {
        body: {
          error: { code: 'VALIDATION_ERROR', details: { code: 'council_limit_outdated' } },
        },
      });
    let alertSpy: jest.SpyInstance;

    beforeEach(() => {
      alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });
    afterEach(() => alertSpy.mockRestore());

    const answerWith = (label: string) =>
      alertSpy.mockImplementation((_title, _words, buttons: AlertButton[]) =>
        buttons.find((button) => button.text === label)!.onPress?.(),
      );

    function server(start: jest.Mock, over: Parameters<typeof estimateReply>[0] = {}) {
      const estimate = jest.fn().mockResolvedValue(
        estimateReply({
          suggestedLimit: NOW,
          ceiling: { planPercent: 47, credits: null },
          ...over,
        }),
      );
      return { api: { start, estimate } as unknown as CouncilApi, estimate };
    }

    it('keeps the limit the person was shown while the message is about that long', async () => {
      const start = answering();
      const { api, estimate } = server(start);
      await startCouncilTurn({ ...input, council }, api);
      expect(estimate).not.toHaveBeenCalled();
      expect(start.mock.calls[0]![0].limit).toEqual(TOLD);
    });

    it('shows a higher limit before the start, and sends the one agreed to', async () => {
      const start = answering();
      const { api, estimate } = server(start);
      alertSpy.mockImplementation((_title, _words, buttons: AlertButton[]) => {
        expect(start).not.toHaveBeenCalled();
        buttons.find((button) => button.text === 'Start council')!.onPress?.();
      });
      await startCouncilTurn({ ...input, objective: LONG, council }, api);
      expect(estimate.mock.calls[0]![0]).toEqual({
        objectiveChars: LONG.length,
        denseChars: 0,
        conversationId: CONVERSATION_ID,
      });
      expect(alertSpy).toHaveBeenCalledWith(
        'Start with a higher limit?',
        expect.stringContaining('at most 47% of your week'),
        expect.anything(),
      );
      expect(start.mock.calls[0]![0].limit).toEqual(NOW);
    });

    it('starts nothing when the person says no', async () => {
      const start = answering();
      answerWith('Cancel');
      await expect(
        startCouncilTurn({ ...input, objective: LONG, council }, server(start).api),
      ).resolves.toEqual({ started: false, message: null });
      expect(start).not.toHaveBeenCalled();
      expect(rows()).toEqual([EARLIER]);
    });

    it('asks nothing when the chat went on and the council still fits the limit', async () => {
      const start = answering();
      const { api, estimate } = server(start, { suggestedLimit: TOLD });
      const before = armedCouncil({ limit: TOLD, counted: { ...counted, chat: ' earlier' } });
      await startCouncilTurn({ ...input, council: before }, api);
      expect(estimate).toHaveBeenCalledTimes(1);
      expect(alertSpy).not.toHaveBeenCalled();
      expect(start.mock.calls[0]![0].limit).toEqual(TOLD);
    });

    it('reads the estimate again when the server says that the limit is outdated', async () => {
      const start = answering();
      start.mockRejectedValueOnce(outdated());
      answerWith('Start council');
      await expect(startCouncilTurn({ ...input, council }, server(start).api)).resolves.toEqual({
        started: true,
      });
      expect(start.mock.calls.map(([request]) => request.limit)).toEqual([TOLD, NOW]);
      expect(alertSpy).toHaveBeenCalledTimes(1);
    });

    it('says why it cannot start when the new estimate says so', async () => {
      const start = answering();
      const { api, estimate } = server(start);
      const reason = 'One of the models has no price right now, so a limit cannot be kept.';
      estimate.mockResolvedValue({ ...estimateReply({ shortfall: reason }), ready: false });
      await expect(startCouncilTurn({ ...input, objective: LONG, council }, api)).resolves.toEqual({
        started: false,
        message: reason,
      });
      expect(start).not.toHaveBeenCalled();
    });
  });

  it('sends messages this phone still holds before the council reads the chat', async () => {
    useCloudSyncStateStore.getState().markMessageDirty(CONVERSATION_ID, EARLIER.id);
    const order: string[] = [];
    mockSyncNow.mockImplementation(async () => {
      order.push('sync');
      useCloudSyncStateStore.getState().reset();
    });
    const start = answering();
    await startCouncilTurn(
      input,
      apiWith(
        jest.fn(async (request: CouncilStartRequest) => {
          order.push('start');
          return start(request);
        }),
      ),
    );
    expect(order).toEqual(['sync', 'start']);
  });

  it('sends nothing when the person does not agree to share with providers', async () => {
    mockConsent.mockImplementation(async (onDeclined?: () => void) => {
      onDeclined?.();
      return false;
    });
    const onConsentDeclined = jest.fn();
    const start = answering();
    await expect(
      startCouncilTurn({ ...input, onConsentDeclined }, apiWith(start)),
    ).resolves.toEqual({ started: false, message: null });
    expect(onConsentDeclined).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(rows()).toEqual([EARLIER]);
  });
});
