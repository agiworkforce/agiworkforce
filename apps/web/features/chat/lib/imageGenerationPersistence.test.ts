import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: async (headers: HeadersInit = {}) => headers,
  getCsrfToken: async () => 'fixture-csrf-token',
}));
const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: toastError } }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ getToken: async () => 'tok' }) }));

import {
  isTemporaryConversationById,
  persistImageGenerationUserMessage,
  persistImageGenerationAssistantMessage,
  persistPendingImageCard,
  requireImageMessagePersistence,
  mediaPersistenceToken,
} from './imageGenerationPersistence';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { EMPTY_KEPT_ASSISTANT_CONTENT } from '@/lib/chat-kept-messages';
import type { MessageMetadata } from '@shared/stores/web-chat-store';
import { getModels, isExecutableImageModel, isModelLive } from '@agiworkforce/types';

const TOK = async () => 'tok';
const USER_MESSAGE_ID = '00000000-0000-4000-8000-000000000101';
const SAVED_USER_MESSAGE_ID = '00000000-0000-4000-8000-000000000102';
const ASSISTANT_MESSAGE_ID = '00000000-0000-4000-8000-000000000201';
const SAVED_ASSISTANT_MESSAGE_ID = '00000000-0000-4000-8000-000000000202';
const IMAGE_MODEL_ID = getModels({
  modelTypes: ['image'],
  requireCapabilities: { imageGen: true },
}).find(isExecutableImageModel)?.id;
const VIDEO_MODEL_ID = getModels({
  modelTypes: ['video'],
  requireCapabilities: { videoGen: true },
}).find((model) => isModelLive(model) && model.deprecated !== true)?.id;
if (!IMAGE_MODEL_ID) throw new Error('Canonical image model fixture is missing');
if (!VIDEO_MODEL_ID) throw new Error('Canonical video model fixture is missing');

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function lastRequestBody(fetchMock: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const call = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  const init = call?.[1] as RequestInit | undefined;
  return JSON.parse(String(init?.body ?? '{}'));
}

describe('isTemporaryConversationById', () => {
  it('is true when the conversation is flagged temporary', () => {
    expect(isTemporaryConversationById([{ id: 'c1', isTemporary: true }, { id: 'c2' }], 'c1')).toBe(
      true,
    );
  });

  it('is false for a non-temporary conversation', () => {
    expect(isTemporaryConversationById([{ id: 'c1', isTemporary: false }], 'c1')).toBe(false);
  });

  it('is false when the conversation is not found (never silently treats unknown as temporary)', () => {
    expect(isTemporaryConversationById([{ id: 'other' }], 'missing')).toBe(false);
  });
});

describe('WEB-IMAGE-CHAT-PERSISTENCE-01: persistImageGenerationUserMessage', () => {
  it('says that the request only follows the message it names, which another tab may have answered', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { message: { id: USER_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const save = (parentId?: string) =>
      persistImageGenerationUserMessage({
        conversationId: 'conv-1',
        messageId: USER_MESSAGE_ID,
        ...(parentId ? { parentId } : {}),
        content: 'draw a cat',
        getAuthToken: TOK,
        updateMessage: vi.fn(),
      });

    await save(ASSISTANT_MESSAGE_ID);
    expect(lastRequestBody(fetchMock)).toMatchObject({
      parentId: ASSISTANT_MESSAGE_ID,
      continues: true,
    });
    await save();
    expect(lastRequestBody(fetchMock)).not.toHaveProperty('continues');
  });

  beforeEach(() => {
    toastError.mockReset();
    vi.restoreAllMocks();
  });

  it('saves the prompt as a normal user turn', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { message: { id: SAVED_USER_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();

    const result = await persistImageGenerationUserMessage({
      conversationId: 'conv-1',
      messageId: USER_MESSAGE_ID,
      content: 'a watercolor fox in a forest',
      getAuthToken: TOK,
      updateMessage,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/chat/conversations/conv-1/messages');
    const body = lastRequestBody(fetchMock);
    expect(body).toMatchObject({
      id: USER_MESSAGE_ID,
      role: 'user',
      content: 'a watercolor fox in a forest',
    });
    expect(updateMessage).toHaveBeenCalledWith(USER_MESSAGE_ID, { id: SAVED_USER_MESSAGE_ID });
    expect(result).toEqual({ ok: true, messageId: SAVED_USER_MESSAGE_ID });
  });

  it('returns an explicit failure and logs it instead of toasting when the save fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, { error: 'boom' })));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const updateMessage = vi.fn();

    const result = await persistImageGenerationUserMessage({
      conversationId: 'conv-1',
      messageId: '00000000-0000-4000-8000-000000000103',
      content: 'prompt',
      getAuthToken: TOK,
      updateMessage,
    });

    expect(result).toMatchObject({ ok: false });
    expect(() => requireImageMessagePersistence(result)).toThrow(/save message to DB/i);
    expect(toastError).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0]?.[0])).toMatch(/failed to save user message/i);
    expect(updateMessage).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('WEB-IMAGE-CHAT-PERSISTENCE-01: persistImageGenerationAssistantMessage', () => {
  beforeEach(() => {
    toastError.mockReset();
    vi.restoreAllMocks();
  });

  const metadata: MessageMetadata = {
    toolType: 'image-generation',
    imageUrl: 'https://blob.example/generated/fox.png',
    imageGenPrompt: 'a watercolor fox in a forest',
    imageGenAspect: 'square',
    imageGenModel: IMAGE_MODEL_ID,
  };

  it('persists the image card with the zero-width placeholder content (not empty string)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { message: { id: SAVED_ASSISTANT_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();

    const result = await persistImageGenerationAssistantMessage({
      conversationId: 'conv-1',
      messageId: ASSISTANT_MESSAGE_ID,
      model: IMAGE_MODEL_ID,
      metadata,
      getAuthToken: TOK,
      updateMessage,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = lastRequestBody(fetchMock);

    expect(body['content']).toBe(EMPTY_KEPT_ASSISTANT_CONTENT);
    expect(body['content']).not.toBe('');
    expect((body['content'] as string).trim().length).toBe(1);
    expect((body['content'] as string).length).toBe(1);

    expect(body['metadata']).toEqual(metadata);
    expect(body['role']).toBe('assistant');
    expect(body['model']).toBe(IMAGE_MODEL_ID);

    expect(updateMessage).toHaveBeenCalledWith(ASSISTANT_MESSAGE_ID, {
      id: SAVED_ASSISTANT_MESSAGE_ID,
    });
    expect(result).toEqual({ ok: true, messageId: SAVED_ASSISTANT_MESSAGE_ID });
  });

  it('upserts via the same message id on regenerate-in-place (idempotent, no duplicate row)', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { message: { id: ASSISTANT_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();

    await persistImageGenerationAssistantMessage({
      conversationId: 'conv-1',
      messageId: ASSISTANT_MESSAGE_ID,
      model: IMAGE_MODEL_ID,
      metadata: { ...metadata, imageUrl: 'https://blob.example/generated/fox-v2.png' },
      getAuthToken: TOK,
      updateMessage,
    });

    const body = lastRequestBody(fetchMock);
    expect(body['id']).toBe(ASSISTANT_MESSAGE_ID);
    expect((body['metadata'] as MessageMetadata).imageUrl).toBe(
      'https://blob.example/generated/fox-v2.png',
    );
    expect(updateMessage).not.toHaveBeenCalled();
  });

  it('persists a media billing refusal and its exact recovery metadata for reload/cross-device', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { message: { id: ASSISTANT_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();
    const refusalMetadata: MessageMetadata = {
      toolType: 'video-generation',
      paywall: {
        feature: 'video_generation',
        requiredTier: 'ultra',
        reason: 'Video generation requires Ultra.',
        recoveryAction: 'upgrade',
        showUpgradeCta: true,
        showResetTime: false,
        suggestStandardModel: false,
      },
    };

    await persistImageGenerationAssistantMessage({
      conversationId: 'conv-1',
      messageId: ASSISTANT_MESSAGE_ID,
      model: VIDEO_MODEL_ID,
      metadata: refusalMetadata,
      content: '',
      getAuthToken: TOK,
      updateMessage,
    });

    const body = lastRequestBody(fetchMock);
    expect(body).toMatchObject({
      id: ASSISTANT_MESSAGE_ID,
      role: 'assistant',
      content: EMPTY_KEPT_ASSISTANT_CONTENT,
      metadata: refusalMetadata,
    });
  });

  it('persists visible terminal media failure copy instead of replacing it with a placeholder', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse(200, { message: { id: ASSISTANT_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);

    await persistImageGenerationAssistantMessage({
      conversationId: 'conv-1',
      messageId: ASSISTANT_MESSAGE_ID,
      model: undefined,
      metadata: { toolType: 'video-generation' },
      content: 'Video generation failed: provider unavailable',
      getAuthToken: TOK,
      updateMessage: vi.fn(),
    });

    expect(lastRequestBody(fetchMock)['content']).toBe(
      'Video generation failed: provider unavailable',
    );
  });

  it('returns an explicit failure and logs it instead of toasting when the save fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(500, { error: 'boom' })));
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const updateMessage = vi.fn();

    const result = await persistImageGenerationAssistantMessage({
      conversationId: 'conv-1',
      messageId: '00000000-0000-4000-8000-000000000203',
      model: IMAGE_MODEL_ID,
      metadata,
      getAuthToken: TOK,
      updateMessage,
    });

    expect(result).toMatchObject({ ok: false });
    expect(() => requireImageMessagePersistence(result)).toThrow(/save message to DB/i);
    expect(toastError).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(String(consoleError.mock.calls[0]?.[0])).toMatch(/failed to save assistant message/i);
    expect(updateMessage).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});

describe('saving the card of an image that is stopped', () => {
  it('ends that save, so the stopped card is saved without waiting for it', async () => {
    vi.restoreAllMocks();
    const said = vi.spyOn(console, 'warn');
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          }),
      )
      .mockResolvedValue(jsonResponse(200, { message: { id: ASSISTANT_MESSAGE_ID } }));
    vi.stubGlobal('fetch', fetchMock);
    const card = {
      conversationId: 'conversation-stopped',
      messageId: ASSISTANT_MESSAGE_ID,
      model: IMAGE_MODEL_ID,
      metadata: { toolType: 'image-generation' } as MessageMetadata,
      getAuthToken: TOK,
    };
    const stop = new AbortController();
    const waiting = persistPendingImageCard({ ...card, stopped: stop.signal });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    stop.abort();
    const saved = persistImageGenerationAssistantMessage({
      ...card,
      content: 'Image generation stopped.',
      updateMessage: vi.fn(),
    });

    await expect(waiting).resolves.toBeUndefined();
    await expect(saved).resolves.toMatchObject({ ok: true });
    expect(lastRequestBody(fetchMock)['content']).toBe('Image generation stopped.');
    expect(said).not.toHaveBeenCalled();
  });
});

describe('media persistence session authority', () => {
  beforeEach(() => {
    toastError.mockReset();
    vi.restoreAllMocks();
  });

  it('carries authority through the queued save and refuses a retired token wait', async () => {
    let resolveToken!: (token: string) => void;
    let entered!: () => void;
    const token = new Promise<string>((resolve) => {
      resolveToken = resolve;
    });
    const reading = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const owner = createRequestAuthority({
      userId: 'original-user',
      sessionId: 'original-session',
      isCurrent: () => true,
      getToken: () => {
        entered();
        return token;
      },
    });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();
    const pending = persistImageGenerationUserMessage({
      conversationId: 'original-conversation',
      messageId: USER_MESSAGE_ID,
      content: 'original private prompt',
      getAuthToken: mediaPersistenceToken(owner),
      updateMessage,
    });
    await reading;
    owner.retire();
    resolveToken('original-token');
    expect(await pending).toMatchObject({ ok: false, error: { name: 'AbortError' } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(updateMessage).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('does not publish a late saved row id into a retired session', async () => {
    let resolveResponse!: (response: Response) => void;
    let dispatched!: () => void;
    const response = new Promise<Response>((resolve) => {
      resolveResponse = resolve;
    });
    const dispatch = new Promise<void>((resolve) => {
      dispatched = resolve;
    });
    const owner = createRequestAuthority({
      userId: 'original-user',
      sessionId: 'original-session',
      isCurrent: () => true,
      getToken: async () => 'original-token',
    });
    const fetchMock = vi.fn(() => {
      dispatched();
      return response;
    });
    vi.stubGlobal('fetch', fetchMock);
    const updateMessage = vi.fn();
    const pending = persistImageGenerationUserMessage({
      conversationId: 'original-conversation',
      messageId: USER_MESSAGE_ID,
      content: 'original private prompt',
      getAuthToken: mediaPersistenceToken(owner),
      updateMessage,
    });
    await dispatch;
    owner.retire();
    resolveResponse(jsonResponse(200, { message: { id: SAVED_USER_MESSAGE_ID } }));
    expect(await pending).toMatchObject({ ok: false });
    expect(updateMessage).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });
});
