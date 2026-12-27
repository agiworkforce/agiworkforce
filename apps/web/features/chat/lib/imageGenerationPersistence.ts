import type { RequestAuthority } from '@/lib/identity/request-authority';
import { saveMessageToDb, notifyPersistenceFailure } from '@/lib/hooks/useChatStream';
import { EMPTY_KEPT_ASSISTANT_CONTENT } from '@/lib/chat-kept-messages';
import { CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS } from '@shared/config/network';
import { ManagedCloudChatHttpError } from '@agiworkforce/cloud-contracts';
import type {
  Attachment,
  Message,
  MessageMetadata,
  PendingImage,
} from '@shared/stores/web-chat-store';
import { durableAttachmentDescriptors } from './persisted-attachments';

type AuthTokenProvider = (() => Promise<string>) & { authority?: RequestAuthority };

export function mediaPersistenceToken(authority: RequestAuthority): AuthTokenProvider {
  return Object.assign(() => authority.getToken(), { authority });
}
type UpdateMessageFn = (id: string, updates: Partial<Message>) => void;

export type ImageMessagePersistenceResult =
  { ok: true; messageId: string } | { ok: false; error: unknown };

async function withImageMessagePersistenceDeadline<T>(
  save: (signal: AbortSignal) => Promise<T>,
  stopped?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const deadline = setTimeout(
    () => controller.abort(new Error('Image transcript persistence timed out')),
    CHAT_MESSAGE_PERSISTENCE_TIMEOUT_MS,
  );
  try {
    return await save(stopped ? AbortSignal.any([controller.signal, stopped]) : controller.signal);
  } finally {
    clearTimeout(deadline);
  }
}

export function mergeImageGenerationMetadata(
  previous: MessageMetadata | undefined,
  patch: Partial<MessageMetadata>,
): MessageMetadata {
  return { ...(previous ?? {}), ...patch };
}

export function imageRegenerationPendingMetadata(
  previous: MessageMetadata | undefined,
  opts: { prompt: string; aspectRatio: string; modelId?: string },
): MessageMetadata {
  return mergeImageGenerationMetadata(previous, {
    toolType: 'image-generation',
    imageGenPrompt: opts.prompt,
    imageGenAspect: opts.aspectRatio,
    ...(opts.modelId !== undefined ? { imageGenModel: opts.modelId } : {}),
    imageRetryAt: undefined,
  });
}

export function imageGenerationFailureMetadata(
  previous: MessageMetadata | undefined,
  options: { paywall?: MessageMetadata['paywall']; retryAt?: string; jobId?: string } = {},
): MessageMetadata {
  return mergeImageGenerationMetadata(previous, {
    toolType: 'image-generation',
    ...(options.paywall ? { paywall: options.paywall } : {}),
    imageRetryAt: options.retryAt,
    imageJobId: options.jobId,
    imagePending: undefined,
  });
}

/** The card as it is saved before the image is asked for, so a reload finds the image again. */
export function imagePendingMetadata(
  previous: MessageMetadata | undefined,
  imagePending: PendingImage,
): MessageMetadata {
  return mergeImageGenerationMetadata(previous, {
    toolType: 'image-generation',
    imagePending,
    imageRetryAt: undefined,
    imageJobId: undefined,
    errorCode: undefined,
    paywall: undefined,
  });
}

/** A card after its new image arrived; the image it showed before becomes an earlier version. */
export function imageRevisionMetadata(
  previous: MessageMetadata | undefined,
  request: { prompt: string; aspect: string; model?: string },
  imageUrl: string,
): MessageMetadata {
  return mergeImageGenerationMetadata(previous, {
    toolType: 'image-generation',
    imageUrl,
    imageGenPrompt: request.prompt,
    imageGenAspect: request.aspect,
    imageRetryAt: undefined,
    imageJobId: undefined,
    imagePending: undefined,
    errorCode: undefined,
    paywall: undefined,
    ...(request.model ? { imageGenModel: request.model } : {}),
    ...(previous?.imageUrl
      ? {
          imageVersions: [
            ...(previous.imageVersions ?? []),
            {
              imageUrl: previous.imageUrl,
              ...(previous.imageGenPrompt ? { prompt: previous.imageGenPrompt } : {}),
              ...(previous.imageGenAspect ? { aspect: previous.imageGenAspect } : {}),
              ...(previous.imageGenModel ? { model: previous.imageGenModel } : {}),
            },
          ],
        }
      : {}),
  });
}

export function isTemporaryConversationById(
  conversations: Array<{ id: string; isTemporary?: boolean }>,
  conversationId: string,
): boolean {
  return Boolean(conversations.find((c) => c.id === conversationId)?.isTemporary);
}

/**
 * A message can follow one the server never got or no longer has, which it cannot
 * hang it from. The server then places it after the last one it has.
 */
export async function saveUnderParent<Parent>(
  parentId: Parent | undefined,
  save: (parent: { parentId?: Parent }) => Promise<{ id: string }>,
): Promise<{ id: string }> {
  if (parentId === undefined) return save({});
  try {
    return await save({ parentId });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause instanceof ManagedCloudChatHttpError && cause.status === 404) return save({});
    throw error;
  }
}

export async function persistImageGenerationUserMessage(params: {
  conversationId: string;
  messageId: string;
  parentId?: string;
  content: string;
  attachments?: Attachment[];
  getAuthToken: AuthTokenProvider;
  updateMessage: UpdateMessageFn;
}): Promise<ImageMessagePersistenceResult> {
  const { conversationId, messageId, content, getAuthToken, updateMessage } = params;
  const attachments = durableAttachmentDescriptors(params.attachments);
  try {
    const saved = await withImageMessagePersistenceDeadline((signal) =>
      saveUnderParent(params.parentId, (parent) =>
        saveMessageToDb(
          conversationId,
          {
            id: messageId,
            role: 'user',
            content,
            ...(attachments ? { metadata: { attachments } } : {}),
            ...parent,
            continues: true,
          },
          getAuthToken,
          { signal },
        ),
      ),
    );
    getAuthToken.authority?.assertCurrent();
    if (saved?.id && saved.id !== messageId) {
      updateMessage(messageId, { id: saved.id });
    }
    return { ok: true, messageId: saved.id };
  } catch (err) {
    if (getAuthToken.authority?.isCurrent() ?? true) notifyPersistenceFailure('user', err);
    return { ok: false, error: err };
  }
}

export async function persistImageGenerationAssistantMessage(params: {
  conversationId: string;
  messageId: string;
  parentId?: string;
  model: string | undefined;
  metadata: MessageMetadata;
  content?: string;
  getAuthToken: AuthTokenProvider;
  updateMessage: UpdateMessageFn;
}): Promise<ImageMessagePersistenceResult> {
  const { conversationId, messageId, model, metadata, content, getAuthToken, updateMessage } =
    params;
  try {
    const saved = await withImageMessagePersistenceDeadline((signal) =>
      saveUnderParent(params.parentId, (parent) =>
        saveMessageToDb(
          conversationId,
          {
            id: messageId,
            role: 'assistant',
            content: content || EMPTY_KEPT_ASSISTANT_CONTENT,
            model,
            metadata,
            ...parent,
          },
          getAuthToken,
          { signal },
        ),
      ),
    );
    getAuthToken.authority?.assertCurrent();
    if (saved?.id && saved.id !== messageId) {
      updateMessage(messageId, { id: saved.id });
    }
    return { ok: true, messageId: saved.id };
  } catch (err) {
    if (getAuthToken.authority?.isCurrent() ?? true) notifyPersistenceFailure('assistant', err);
    return { ok: false, error: err };
  }
}

/**
 * Saves the card before its image is asked for. A refused save stops nothing and says nothing: the
 * finished card is saved again, and reports its own failure.
 */
export async function persistPendingImageCard(params: {
  conversationId: string;
  messageId: string;
  parentId?: string;
  model: string | undefined;
  metadata: MessageMetadata;
  getAuthToken: AuthTokenProvider;
  /** Ends the save when the person stops the image, so the stopped card is saved without a wait. */
  stopped?: AbortSignal;
}): Promise<void> {
  try {
    await withImageMessagePersistenceDeadline(
      (signal) =>
        saveUnderParent(params.parentId, (parent) =>
          saveMessageToDb(
            params.conversationId,
            {
              id: params.messageId,
              role: 'assistant',
              content: EMPTY_KEPT_ASSISTANT_CONTENT,
              model: params.model,
              metadata: params.metadata,
              ...parent,
            },
            params.getAuthToken,
            { signal },
          ),
        ),
      params.stopped,
    );
  } catch (error) {
    if (params.stopped?.aborted) return;
    console.warn('[image] The card could not be saved before its image was asked for.', error);
  }
}

export function requireImageMessagePersistence(result: ImageMessagePersistenceResult): {
  messageId: string;
} {
  if (result.ok) return { messageId: result.messageId };
  throw result.error instanceof Error
    ? result.error
    : new Error('Image transcript persistence failed');
}
