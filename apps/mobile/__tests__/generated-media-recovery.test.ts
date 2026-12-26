var mockMmkvValues: Map<string, string>;
jest.mock('../lib/mmkv', () => {
  mockMmkvValues = new Map<string, string>();
  return {
    storage: {
      getString: (key: string) => mockMmkvValues.get(key),
      set: (key: string, value: string) => void mockMmkvValues.set(key, value),
      delete: (key: string) => void mockMmkvValues.delete(key),
      getAllKeys: () => [...mockMmkvValues.keys()],
    },
    mmkvStorage: {
      getItem: (key: string) => mockMmkvValues.get(key) ?? null,
      setItem: (key: string, value: string) => void mockMmkvValues.set(key, value),
      removeItem: (key: string) => void mockMmkvValues.delete(key),
    },
    whenMmkvReady: (callback: () => void) => callback(),
    rehydrateWhenMmkvReady: jest.fn(),
  };
});

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../services/api', () => ({
  api: {
    post: (...args: unknown[]) => mockPost(...args),
    get: (...args: unknown[]) => mockGet(...args),
  },
  ApiPaywallError: class extends Error {},
}));
jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
}));
jest.mock('../services/streaming', () => ({ streamChat: jest.fn() }));
jest.mock('../services/cloudSyncEngine', () => ({
  syncNow: jest.fn(async () => undefined),
  markConversationForSync: jest.fn(),
  markMessageForSync: jest.fn(),
}));
jest.mock('../lib/v1FeatureFlags', () => ({
  ...jest.requireActual('../lib/v1FeatureFlags'),
  FEATURES: { ...jest.requireActual('../lib/v1FeatureFlags').FEATURES, imageGen: true },
}));
jest.mock('../services/llmGate', () => ({
  ...jest.requireActual('../services/llmGate'),
  ensureCloudSendConsent: async () => undefined,
}));

import type { ChatMessage, ConversationSummary } from '../types/chat';
import { ApiHttpError } from '../services/apiErrors';
import { generateImage } from '../src/features/image/services/imagegen';
import { generateVideo } from '../src/features/video/services/videogen';
import {
  recoverGeneratedMedia,
  resumeGeneratedMedia,
} from '../src/features/chat/actions/resumeGeneratedMedia';
import { runImageGenerationTurn } from '../src/features/chat/actions/runImageGenerationTurn';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';

const CHAT = '11111111-1111-7111-8111-111111111111';
const ANSWER = '22222222-2222-7222-8222-222222222222';
const JOB = '33333333-3333-4333-8333-333333333333';
const PICTURE = '/api/files/44444444-4444-4444-8444-444444444444';
const STATUS_BY_KEY = expect.stringMatching(
  new RegExp(`^/api/media/image/status\\?idempotency_key=.*${ANSWER}`),
);
const running = { success: true, job_id: JOB, status: 'processing', images: [] };
const finished = { success: true, job_id: JOB, status: 'completed', images: [{ url: PICTURE }] };
const OFFLINE = new TypeError('Network request failed');

function hold(message: Partial<ChatMessage>) {
  useChatCloudMessageStore.setState({
    conversations: [{ id: CHAT, title: 'Pictures', executionMode: 'cloud' } as ConversationSummary],
    messages: {
      [CHAT]: [
        {
          id: ANSWER,
          conversationId: CHAT,
          role: 'assistant',
          content: '',
          createdAt: '2026-12-26T10:00:00.000Z',
          ...message,
        } as ChatMessage,
      ],
    },
  });
}

const held = () => useChatCloudMessageStore.getState().messages[CHAT]![0]!;

beforeEach(() => {
  jest.useFakeTimers();
  mockMmkvValues.clear();
  mockPost.mockReset();
  mockGet.mockReset();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('account-a');
  useChatCloudMessageStore.setState({ conversations: [], messages: {} });
});

afterEach(() => jest.useRealTimers());

describe('waiting for a job the server accepted', () => {
  it('goes on after a status check that got no answer', async () => {
    mockPost.mockResolvedValue({ ...running, status: 'queued' });
    mockGet
      .mockRejectedValueOnce(OFFLINE)
      .mockRejectedValueOnce(new ApiHttpError('Bad gateway', 502))
      .mockRejectedValueOnce(new ApiHttpError('Slow down', 429, null, { retryAfterSeconds: 5 }))
      .mockResolvedValueOnce(finished);

    const pending = generateImage({ prompt: 'a lighthouse' }, { operationId: ANSWER });
    const settled = pending.catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(20_000);

    await expect(settled).resolves.toMatchObject({ status: 'completed' });
  });

  it('goes on after a long time away', async () => {
    mockPost.mockResolvedValue({ ...running, status: 'queued' });
    mockGet
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(running)
      .mockResolvedValueOnce(finished);

    const pending = generateImage({ prompt: 'a lighthouse' }, { operationId: ANSWER });
    const settled = pending.catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(2_000);
    jest.setSystemTime(Date.now() + 10 * 60_000);
    await jest.advanceTimersByTimeAsync(4_000);

    await expect(settled).resolves.toMatchObject({ status: 'completed' });
  });

  it('stops at an answer that refuses the check', async () => {
    mockPost.mockResolvedValue({ ...running, status: 'queued' });
    mockGet.mockRejectedValueOnce(new ApiHttpError('Forbidden', 403));

    const settled = generateImage({ prompt: 'a lighthouse' }).catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(2_000);
    await expect(settled).resolves.toMatchObject({ status: 403 });
  });

  it('goes on for a video after a status check that got no answer', async () => {
    mockPost.mockResolvedValue({ task_id: 'task-1', status: 'queued' });
    mockGet
      .mockRejectedValueOnce(OFFLINE)
      .mockResolvedValueOnce({ task_id: 'task-1', status: 'completed', video_url: PICTURE });

    const settled = generateVideo({ prompt: 'a kite' }).catch((error: unknown) => error);
    await jest.advanceTimersByTimeAsync(10_000);
    await expect(settled).resolves.toMatchObject({ videoUrl: expect.stringContaining(PICTURE) });
  });

  it('leaves the message open, not failed, when the job outlasts the wait', async () => {
    mockPost.mockResolvedValue({ ...running, status: 'queued' });
    mockGet.mockResolvedValue(running);
    const callbacks = {
      begin: () => ANSWER,
      complete: jest.fn(),
      fail: jest.fn(),
      remove: jest.fn(),
      onPaywall: jest.fn(),
      onUnexpectedError: jest.fn(),
    };

    const turn = runImageGenerationTurn(
      {
        conversationId: CHAT,
        displayText: 'a lighthouse',
        prompt: 'a lighthouse',
        model: 'registry-image-route',
        ownerId: 'account-a',
        ...callbacks,
      },
      { generate: generateImage, getUri: (image) => image?.url ?? null },
    );
    await jest.advanceTimersByTimeAsync(5 * 60_000);

    await expect(turn).resolves.toEqual({ status: 'running', assistantMessageId: ANSWER });
    expect(callbacks.fail).not.toHaveBeenCalled();
    expect(callbacks.onUnexpectedError).not.toHaveBeenCalled();
  });
});

it('leaves a turn that still prepares its picture alone', async () => {
  hold({ isGeneratingImage: true, imageGenStatus: 'generating' });
  let read!: (base64: string) => void;
  const turn = runImageGenerationTurn(
    {
      conversationId: CHAT,
      displayText: 'make it blue',
      prompt: 'make it blue',
      model: 'registry-image-route',
      ownerId: 'account-a',
      operation: 'edit',
      sourceImage: { uri: 'file:///a.png', mimeType: 'image/png', fileName: 'a.png' },
      begin: () => ANSWER,
      complete: jest.fn(),
      fail: jest.fn(),
      remove: jest.fn(),
      onPaywall: jest.fn(),
    },
    {
      generate: async () => finished as never,
      getUri: (image) => image?.url ?? null,
      readReferenceImage: () => new Promise((resolve) => (read = resolve)),
    },
  );
  await jest.advanceTimersByTimeAsync(0);
  resumeGeneratedMedia();
  expect(mockGet).not.toHaveBeenCalled();

  read('cGljdHVyZQ==');
  await expect(turn).resolves.toMatchObject({ status: 'completed' });
});

describe('a job that outlasts the wait while the app stays open', () => {
  it.each([
    ['picture', { isGeneratingImage: true, imageGenStatus: 'generating' }, running, finished],
    [
      'video',
      { isGeneratingVideo: true, videoGenStatus: 'processing', videoTaskId: 'task-1' },
      { task_id: 'task-1', status: 'processing' },
      { task_id: 'task-1', status: 'completed', video_url: PICTURE },
    ],
  ] as const)('ends the %s with one check at a time', async (_kind, open, still, done) => {
    hold(open as Partial<ChatMessage>);
    mockGet.mockResolvedValueOnce(still);
    resumeGeneratedMedia({ checkOnce: true });
    await jest.advanceTimersByTimeAsync(60_000);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(held()).toMatchObject(open);

    mockGet.mockResolvedValueOnce(done);
    resumeGeneratedMedia({ checkOnce: true });
    await jest.advanceTimersByTimeAsync(5_000);
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(held().imageGenStatus ?? held().videoGenStatus).toBe('completed');
  });
});

describe('a picture that was being made when the app was left', () => {
  it('is kept open on the phone and completed from its first job at the next start', async () => {
    hold({ isGeneratingImage: true, imageGenStatus: 'generating' });
    const saved = JSON.parse(mockMmkvValues.get('chat-message-store-cloud')!) as {
      state: { messages: Record<string, ChatMessage[]> };
    };
    expect(saved.state.messages[CHAT]![0]).toMatchObject({
      isGeneratingImage: true,
      imageGenStatus: 'generating',
    });

    mockGet.mockResolvedValueOnce(running).mockResolvedValueOnce(finished);
    resumeGeneratedMedia();
    resumeGeneratedMedia();
    await jest.advanceTimersByTimeAsync(4_000);

    expect(held()).toMatchObject({
      isGeneratingImage: false,
      imageGenStatus: 'completed',
      imageUrl: PICTURE,
    });
    expect(mockGet.mock.calls).toEqual([[STATUS_BY_KEY], [STATUS_BY_KEY]]);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('is offered again when the server never took it on', async () => {
    hold({ isGeneratingImage: true, imageGenStatus: 'generating' });
    mockGet.mockRejectedValueOnce(new ApiHttpError('Not found', 404));
    resumeGeneratedMedia();
    await jest.advanceTimersByTimeAsync(0);

    expect(held()).toMatchObject({
      imageGenStatus: 'failed',
      imageGenError: 'This image was not started. Retry to generate it.',
    });
  });

  it('completes a video from its task', async () => {
    hold({ isGeneratingVideo: true, videoGenStatus: 'processing', videoTaskId: 'task-1' });
    mockGet.mockResolvedValue({ task_id: 'task-1', status: 'completed', video_url: PICTURE });
    resumeGeneratedMedia();
    await jest.advanceTimersByTimeAsync(5_000);

    expect(held()).toMatchObject({ isGeneratingVideo: false, videoGenStatus: 'completed' });
  });
});

describe('Retry on a picture shown as failed', () => {
  beforeEach(() => hold({ imageGenStatus: 'failed', imageGenError: 'It failed.' }));

  it('shows the finished first picture and pays for no second one', async () => {
    mockGet.mockResolvedValue(finished);

    await expect(recoverGeneratedMedia(CHAT, held())).resolves.toBe('found');
    await jest.advanceTimersByTimeAsync(0);

    expect(mockGet).toHaveBeenCalledWith(STATUS_BY_KEY);
    expect(held()).toMatchObject({ imageGenStatus: 'completed', imageUrl: PICTURE });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('goes back to waiting while the first job still runs', async () => {
    mockGet.mockResolvedValue(running);
    await expect(recoverGeneratedMedia(CHAT, held())).resolves.toBe('found');
    expect(held()).toMatchObject({ isGeneratingImage: true, imageGenStatus: 'generating' });
    expect(held().imageGenError).toBeUndefined();

    mockGet.mockResolvedValue(finished);
    await jest.advanceTimersByTimeAsync(2_000);
    expect(held()).toMatchObject({ imageGenStatus: 'completed', imageUrl: PICTURE });
  });

  it.each([
    ['the server has no job for it', () => Promise.reject(new ApiHttpError('Not found', 404))],
    ['the job failed', () => Promise.resolve({ ...running, success: false, status: 'failed' })],
    ['the job was cancelled', () => Promise.resolve({ ...running, status: 'canceled' })],
  ])('makes a new one when %s', async (_label, answer) => {
    mockGet.mockImplementation(answer);
    await expect(recoverGeneratedMedia(CHAT, held())).resolves.toBe('none');
    expect(held().imageGenStatus).toBe('failed');
  });

  it('starts nothing while the server cannot say', async () => {
    mockGet.mockRejectedValue(OFFLINE);
    await expect(recoverGeneratedMedia(CHAT, held())).resolves.toBe('unreachable');
    expect(held().imageGenStatus).toBe('failed');
  });

  it('asks about a failed video by its task', async () => {
    hold({ videoGenStatus: 'failed', videoTaskId: 'task-1' });
    mockGet.mockResolvedValue({ task_id: 'task-1', status: 'completed', video_url: PICTURE });
    await expect(recoverGeneratedMedia(CHAT, held())).resolves.toBe('found');
    await jest.advanceTimersByTimeAsync(5_000);
    expect(held()).toMatchObject({ videoGenStatus: 'completed' });
  });
});

it('has nothing left to complete once the picture is in the chat', () => {
  hold({ type: 'image', imageGenStatus: 'completed', imageUrl: PICTURE });
  resumeGeneratedMedia();
  expect(mockGet).not.toHaveBeenCalled();
});
