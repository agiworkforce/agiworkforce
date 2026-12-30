const mockMmkvValues = new Map<string, string>();
jest.mock('../lib/mmkv', () => ({
  ...jest.requireActual('../lib/mmkv'),
  storage: {
    getString: (key: string) => mockMmkvValues.get(key),
    set: (key: string, value: string) => mockMmkvValues.set(key, value),
    delete: (key: string) => mockMmkvValues.delete(key),
  },
}));

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('@/services/api', () => ({
  api: {
    post: (...args: unknown[]) => mockPost(...args),
    get: (...args: unknown[]) => mockGet(...args),
  },
  ApiPaywallError: class extends Error {},
}));
jest.mock('@/services/llmGate', () => ({
  ...jest.requireActual('@/services/llmGate'),
  ensureCloudSendConsent: async () => undefined,
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '12345678-abcd-4abc-8abc-1234567890ab' }));

import {
  cancelVideoGeneration,
  generateVideo,
  VIDEO_POLL_INTERVAL_MS,
} from '../src/features/video/services/videogen';
import { runVideoGenerationTurn } from '../src/features/chat/actions/runVideoGenerationTurn';
import { CLOUD_SIGN_IN_MESSAGE } from '../services/apiErrors';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';

const TASK_ID = '4d1a9b7e-2c3f-4a58-9e11-6b7c8d9e0f12';
const CONVERSATION_ID = 'conversation-1';
const ASSISTANT_MESSAGE_ID = 'assistant-1';

function seedGeneratingVideoMessage(overrides: Record<string, unknown> = {}) {
  useChatMessageStore.setState({
    conversations: [
      {
        id: CONVERSATION_ID,
        title: 'a kite over the sea',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ] as never,
    messages: {
      [CONVERSATION_ID]: [
        {
          id: ASSISTANT_MESSAGE_ID,
          conversationId: CONVERSATION_ID,
          role: 'assistant',
          content: '',
          createdAt: new Date().toISOString(),
          isGeneratingVideo: true,
          videoGenStatus: 'processing',
          videoGenPrompt: 'a kite over the sea',
          videoTaskId: TASK_ID,
          ...overrides,
        },
      ],
    } as never,
  });
}

function createCallbacks() {
  return {
    begin: jest.fn(() => 'assistant-1'),
    complete: jest.fn(),
    fail: jest.fn(),
    remove: jest.fn(),
    onPaywall: jest.fn(),
  };
}

describe('stopping a mobile video generation', () => {
  beforeEach(() => {
    mockMmkvValues.clear();
    mockPost.mockReset();
    mockGet.mockReset();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('default-test-account');
  });

  it('keeps an ownerless request out of the transcript and asks for sign-in', async () => {
    __resetCloudAccountSessionForTests();
    const callbacks = { ...createCallbacks(), onStarted: jest.fn(), onUnexpectedError: jest.fn() };
    const generate = jest.fn();

    await expect(
      runVideoGenerationTurn(
        {
          conversationId: CONVERSATION_ID,
          displayText: 'a kite over the sea',
          prompt: 'a kite over the sea',
          model: 'registry-video-route',
          ownerId: 'default-test-account',
          ...callbacks,
        },
        { generate },
      ),
    ).resolves.toEqual({ status: 'failed', assistantMessageId: null });

    expect(callbacks.begin).not.toHaveBeenCalled();
    expect(callbacks.onStarted).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    expect(callbacks.onUnexpectedError).toHaveBeenCalledWith(
      expect.objectContaining({ message: CLOUD_SIGN_IN_MESSAGE }),
    );
  });

  it('asks the server to cancel the durable task', async () => {
    mockPost.mockResolvedValue({ success: true, task_id: TASK_ID, status: 'processing' });

    await cancelVideoGeneration(TASK_ID);

    expect(mockPost).toHaveBeenCalledWith('/api/media/video/cancel', { task_id: TASK_ID });
  });

  it('reports the durable task id so a client stop has something to cancel', async () => {
    mockPost.mockResolvedValue({ task_id: TASK_ID, status: 'queued' });
    mockGet.mockResolvedValue({
      task_id: TASK_ID,
      status: 'completed',
      video_url: '/api/files/22222222-2222-4222-8222-222222222222',
    });
    const onTaskCreated = jest.fn();
    jest.useFakeTimers();

    try {
      const pending = generateVideo(
        { prompt: 'a kite over the sea', model: 'registry-video-route' },
        { onTaskCreated },
      );
      await jest.advanceTimersByTimeAsync(VIDEO_POLL_INTERVAL_MS);
      await pending;
    } finally {
      jest.useRealTimers();
    }

    expect(onTaskCreated).toHaveBeenCalledWith(TASK_ID);
  });

  it('hands the task id to the caller that owns the message', async () => {
    const callbacks = createCallbacks();
    const taskCreated = jest.fn();
    const generate = jest.fn(
      async (
        _request: unknown,
        options: {
          onTaskCreated?: (taskId: string) => void;
          shouldCancel?: () => boolean;
        },
      ) => {
        options.onTaskCreated?.(TASK_ID);
        return { videoUrl: 'https://example.com/video.mp4' };
      },
    );

    await runVideoGenerationTurn(
      {
        conversationId: 'conversation-1',
        displayText: 'a kite over the sea',
        prompt: 'a kite over the sea',
        model: 'registry-video-route',
        ownerId: 'default-test-account',
        taskCreated,
        ...callbacks,
      },
      { generate: generate as never },
    );

    expect(taskCreated).toHaveBeenCalledWith('conversation-1', 'assistant-1', TASK_ID);
  });

  it('keeps provider diagnostics out of a failed video turn', async () => {
    const callbacks = createCallbacks();
    const outcome = await runVideoGenerationTurn(
      {
        conversationId: CONVERSATION_ID,
        displayText: 'a kite over the sea',
        prompt: 'a kite over the sea',
        model: 'registry-video-route',
        ownerId: 'default-test-account',
        ...callbacks,
      },
      {
        generate: async () => {
          throw new Error('Provider token failed at /private/video-route');
        },
      },
    );

    expect(outcome).toEqual({ status: 'failed', assistantMessageId: ASSISTANT_MESSAGE_ID });
    expect(callbacks.fail).toHaveBeenCalledWith(
      CONVERSATION_ID,
      ASSISTANT_MESSAGE_ID,
      'Video generation failed. Try again.',
    );
  });

  it('stops polling and leaves the turn alone once the user requested a stop', async () => {
    const callbacks = createCallbacks();
    let cancelRequested = false;
    const generate = jest.fn(
      async (_request: unknown, options: { shouldCancel?: () => boolean }) => {
        cancelRequested = true;
        if (options.shouldCancel?.() === true) throw new Error('Video generation was cancelled');
        return { videoUrl: 'https://example.com/video.mp4' };
      },
    );

    const outcome = await runVideoGenerationTurn(
      {
        conversationId: 'conversation-1',
        displayText: 'a kite over the sea',
        prompt: 'a kite over the sea',
        model: 'registry-video-route',
        ownerId: 'default-test-account',
        isCancelRequested: () => cancelRequested,
        ...callbacks,
      },
      { generate: generate as never },
    );

    expect(outcome).toEqual({ status: 'cancelled', assistantMessageId: 'assistant-1' });
    expect(callbacks.fail).not.toHaveBeenCalled();
    expect(callbacks.complete).not.toHaveBeenCalled();
  });

  it('does not settle a stopped turn as completed when the provider result lands late', async () => {
    const callbacks = createCallbacks();
    let cancelRequested = false;
    const generate = jest.fn(async () => {
      cancelRequested = true;
      return { videoUrl: 'https://example.com/video.mp4' };
    });

    const outcome = await runVideoGenerationTurn(
      {
        conversationId: 'conversation-1',
        displayText: 'a kite over the sea',
        prompt: 'a kite over the sea',
        model: 'registry-video-route',
        ownerId: 'default-test-account',
        isCancelRequested: () => cancelRequested,
        ...callbacks,
      },
      { generate: generate as never },
    );

    expect(outcome).toEqual({ status: 'cancelled', assistantMessageId: 'assistant-1' });
    expect(callbacks.complete).not.toHaveBeenCalled();
  });

  describe('the in-message stop control', () => {
    function assistantMessage() {
      return useChatMessageStore
        .getState()
        .messages[CONVERSATION_ID]?.find((message) => message.id === ASSISTANT_MESSAGE_ID);
    }

    it('cancels the durable task and settles the turn as stopped', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({
        success: true,
        task_id: TASK_ID,
        status: 'processing',
        message: "Cancellation saved. We'll confirm it with the provider.",
      });

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(mockPost).toHaveBeenCalledWith('/api/media/video/cancel', { task_id: TASK_ID });
      expect(assistantMessage()).toEqual(
        expect.objectContaining({
          isGeneratingVideo: false,
          videoGenStatus: 'cancelled',
          content: "Cancellation saved. We'll confirm it with the provider.",
        }),
      );
    });

    it('shows the video when the server had already finished it before Stop', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({
        success: true,
        task_id: TASK_ID,
        status: 'completed',
        cancel_requested: false,
        message: 'This video job is already terminal and cannot be cancelled.',
      });
      mockGet.mockResolvedValue({
        task_id: TASK_ID,
        status: 'completed',
        video_url: '/api/files/22222222-2222-4222-8222-222222222222',
        thumbnail_url: '/api/files/33333333-3333-4333-8333-333333333333',
      });

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(mockGet).toHaveBeenCalledWith(`/api/media/video/status?task_id=${TASK_ID}`);
      expect(assistantMessage()).toEqual(
        expect.objectContaining({
          type: 'video',
          isGeneratingVideo: false,
          videoGenStatus: 'completed',
          videoUrl: expect.stringContaining('22222222-2222-4222-8222-222222222222'),
          content: 'Generated video',
        }),
      );
    });

    it('shows the failure when the server had already failed it before Stop', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({
        success: true,
        task_id: TASK_ID,
        status: 'failed',
        cancel_requested: false,
      });
      mockGet.mockResolvedValue({
        task_id: TASK_ID,
        status: 'failed',
        error: 'The provider refused this prompt.',
      });

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(assistantMessage()).toEqual(
        expect.objectContaining({ isGeneratingVideo: false, videoGenStatus: 'failed' }),
      );
    });

    it('keeps a recorded cancellation as cancelled even when the job reads as terminal', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({
        success: true,
        task_id: TASK_ID,
        status: 'failed',
        cancel_requested: true,
        message: 'Cancelled. The result will not be delivered and you will not be charged for it.',
      });

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(mockGet).not.toHaveBeenCalled();
      expect(assistantMessage()).toEqual(
        expect.objectContaining({ isGeneratingVideo: false, videoGenStatus: 'cancelled' }),
      );
    });

    it('lets polling resume and says why when the finished video cannot be fetched', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({
        success: true,
        task_id: TASK_ID,
        status: 'completed',
        cancel_requested: false,
      });
      mockGet.mockRejectedValue(new Error('HTTP 503'));

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(assistantMessage()).toEqual(
        expect.objectContaining({
          isGeneratingVideo: true,
          videoGenCancelRequested: false,
          videoGenCancelError: 'HTTP 503',
        }),
      );
    });

    it('tells the polling turn to stop', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockResolvedValue({ success: true, task_id: TASK_ID, status: 'processing' });

      const pending = useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);
      expect(
        useChatMessageStore
          .getState()
          .isVideoGenerationCancelRequested(CONVERSATION_ID, ASSISTANT_MESSAGE_ID),
      ).toBe(true);
      await pending;
    });

    it('keeps the turn running and says why when the cancel request fails', async () => {
      seedGeneratingVideoMessage();
      mockPost.mockRejectedValue(new Error('HTTP 503'));

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(assistantMessage()).toEqual(
        expect.objectContaining({
          isGeneratingVideo: true,
          videoGenCancelRequested: false,
          videoGenCancelError: 'HTTP 503',
        }),
      );
    });

    it('does nothing when no durable task is known yet', async () => {
      seedGeneratingVideoMessage({ videoTaskId: undefined });

      await useChatMessageStore
        .getState()
        .stopVideoGeneration(CONVERSATION_ID, ASSISTANT_MESSAGE_ID);

      expect(mockPost).not.toHaveBeenCalled();
    });
  });
});
