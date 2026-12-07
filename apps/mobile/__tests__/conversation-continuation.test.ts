import type { ConversationSummary } from '@/types/chat';

const mockPost = jest.fn();
jest.mock('@/services/api', () => ({
  api: { post: (...args: unknown[]) => mockPost(...args) },
}));

const mockConversations: ConversationSummary[] = [];
const mockAdd = jest.fn((conversation: ConversationSummary) => {
  mockConversations.push(conversation);
});
const mockPatch = jest.fn();
jest.mock('@/stores/chat/chatCloudMessageStore', () => ({
  useChatCloudMessageStore: {
    getState: () => ({
      conversations: mockConversations,
      addCloudConversation: mockAdd,
      patchCloudConversation: mockPatch,
    }),
  },
}));

import { ApiHttpError } from '@/services/apiErrors';
import {
  CONTINUATION_MAX_ATTEMPTS,
  CONTINUATION_RESEND_DELAY_MS,
  ConversationContinuationError,
  continueConversationWithSummary,
} from '@/src/features/chat/services/conversationContinuation';
import { CONTEXT_FULL_COPY } from '@/src/features/chat/contextWindowFull';

const SOURCE_ID = '0193a3c2-0000-7000-8000-000000000001';
const NEW_ID = '0193a3c2-0000-7000-8000-000000000002';

function created() {
  return {
    conversation: {
      id: NEW_ID,
      title: null,
      model: null,
      project_id: null,
      pinned: false,
      starred: false,
      archived: false,
      is_temporary: false,
      continued_from: { conversation_id: SOURCE_ID, title: 'Trip plan' },
      continuation_summary: 'We compared three routes.',
      created_at: '2026-12-05T10:00:00.000Z',
      updated_at: '2026-12-05T10:00:00.000Z',
    },
  };
}

function refusal(status: number, code: string, message: string) {
  return new ApiHttpError(message, status, code);
}

beforeEach(() => {
  mockPost.mockReset();
  mockAdd.mockClear();
  mockPatch.mockClear();
  mockConversations.length = 0;
  jest.useRealTimers();
});

describe('continueConversationWithSummary', () => {
  it('posts one id with the refused draft and adds the new chat with its link and summary', async () => {
    mockPost.mockResolvedValueOnce(created());
    const id = await continueConversationWithSummary(SOURCE_ID, { draft: 'next question' });

    expect(id).toBe(NEW_ID);
    expect(mockPost).toHaveBeenCalledTimes(1);
    const [path, body] = mockPost.mock.calls[0] as [string, { id: string; draft?: string }];
    expect(path).toBe(`/api/chat/conversations/${SOURCE_ID}/continuations`);
    expect(body.draft).toBe('next question');
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        id: NEW_ID,
        continuedFrom: { conversationId: SOURCE_ID, title: 'Trip plan' },
        continuationSummary: 'We compared three routes.',
        executionMode: 'cloud',
      }),
    );
  });

  it('resends the same id after no answer, so a retry never pays twice', async () => {
    jest.useFakeTimers();
    mockPost
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockRejectedValueOnce(
        refusal(409, 'continuation_in_progress', 'The new chat is still being prepared.'),
      )
      .mockResolvedValueOnce(created());

    const pending = continueConversationWithSummary(SOURCE_ID);
    await jest.advanceTimersByTimeAsync(CONTINUATION_RESEND_DELAY_MS * 2);
    await expect(pending).resolves.toBe(NEW_ID);

    const ids = mockPost.mock.calls.map((call) => (call[1] as { id: string }).id);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(1);
  });

  it('stops after a bounded number of resends', async () => {
    jest.useFakeTimers();
    mockPost.mockRejectedValue(new TypeError('Network request failed'));
    const pending = continueConversationWithSummary(SOURCE_ID);
    const outcome = expect(pending).rejects.toBeInstanceOf(ConversationContinuationError);
    await jest.advanceTimersByTimeAsync(CONTINUATION_RESEND_DELAY_MS * CONTINUATION_MAX_ATTEMPTS);
    await outcome;
    expect(mockPost).toHaveBeenCalledTimes(CONTINUATION_MAX_ATTEMPTS);
  });

  it('does not resend after an answer: Try again is a new id', async () => {
    mockPost.mockRejectedValueOnce(
      refusal(503, 'continuation_summary_failed', "Couldn't summarize this chat."),
    );
    await expect(continueConversationWithSummary(SOURCE_ID)).rejects.toMatchObject({
      message: CONTEXT_FULL_COPY.summaryFailed,
      code: 'continuation_summary_failed',
    });
    expect(mockPost).toHaveBeenCalledTimes(1);

    mockPost.mockResolvedValueOnce(created());
    await continueConversationWithSummary(SOURCE_ID);
    const [first, second] = mockPost.mock.calls.map((call) => (call[1] as { id: string }).id);
    expect(first).not.toBe(second);
  });

  it("passes the server's own sentence through for other refusals", async () => {
    mockPost.mockRejectedValueOnce(
      refusal(400, 'continuation_unavailable', 'A temporary chat cannot be continued.'),
    );
    await expect(continueConversationWithSummary(SOURCE_ID)).rejects.toMatchObject({
      message: 'A temporary chat cannot be continued.',
    });
  });

  it('updates rather than duplicates a chat a sync pull already brought in', async () => {
    mockConversations.push({ id: NEW_ID } as ConversationSummary);
    mockPost.mockResolvedValueOnce(created());
    await continueConversationWithSummary(SOURCE_ID);
    expect(mockAdd).not.toHaveBeenCalled();
    expect(mockPatch).toHaveBeenCalledWith(NEW_ID, expect.objectContaining({ id: NEW_ID }));
  });
});
