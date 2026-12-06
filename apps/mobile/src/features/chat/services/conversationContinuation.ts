import {
  ManagedCloudCreateConversationContinuationResponseSchema,
  managedCloudConversationContinuationsPath,
  normalizeManagedCloudConversation,
} from '@agiworkforce/cloud-contracts';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import { TIMEOUTS } from '@/lib/constants';
import { api } from '@/services/api';
import { ApiHttpError } from '@/services/apiErrors';
import { freeUsageLimitMessage } from '@/services/failureCopy';
import { toUserMessage } from '@/services/userMessage';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { normalizeManagedCloudConversationForMobile } from '@/stores/chat/managedCloudConversationSummary';
import { CONTEXT_FULL_COPY } from '../contextWindowFull';

// The route writes a summary with a model call before it answers.
const CONTINUATION_TIMEOUT_MS = TIMEOUTS.STREAMING;
export const CONTINUATION_RESEND_DELAY_MS = 2_000;
export const CONTINUATION_MAX_ATTEMPTS = 4;

const SUMMARY_FAILED_CODE = 'continuation_summary_failed';
const IN_PROGRESS_CODE = 'continuation_in_progress';

/** `userMessage` is always app-authored recovery copy, safe to show as it is. */
export class ConversationContinuationError extends Error {
  readonly userMessage: string;

  constructor(
    userMessage: string,
    readonly code: string | null,
  ) {
    super(userMessage);
    this.name = 'ConversationContinuationError';
    this.userMessage = userMessage;
  }
}

/** The request may have reached the server, so only the same id may be sent again. */
function noAnswer(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && error.name === 'AbortError');
}

function stillRunning(error: unknown): boolean {
  return error instanceof ApiHttpError && error.code === IN_PROGRESS_CODE;
}

function continuationFailure(error: unknown): ConversationContinuationError {
  if (error instanceof ApiHttpError) {
    if (error.code === SUMMARY_FAILED_CODE) {
      return new ConversationContinuationError(CONTEXT_FULL_COPY.summaryFailed, error.code);
    }
    const freeLimit = freeUsageLimitMessage(error);
    if (freeLimit) return new ConversationContinuationError(freeLimit, error.code);
  }
  return new ConversationContinuationError(
    toUserMessage(error, CONTEXT_FULL_COPY.summaryFailed),
    error instanceof ApiHttpError ? error.code : null,
  );
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Opens a new chat that carries a summary of `sourceConversationId`
 * (spec plan-context-window R3). One id is minted per call and reused only to
 * resend after no answer or while the first request is still running; any
 * other error ends the call, and Try again is a new call with a new id,
 * because the usage ledger answers a released key as a replay.
 */
export async function continueConversationWithSummary(
  sourceConversationId: string,
  options: { draft?: string } = {},
): Promise<string> {
  const body = { id: uuidv7(), ...(options.draft ? { draft: options.draft } : {}) };
  for (let attempt = 1; ; attempt += 1) {
    let raw: unknown;
    try {
      raw = await api.post<unknown>(
        managedCloudConversationContinuationsPath(sourceConversationId),
        body,
        { timeout: CONTINUATION_TIMEOUT_MS },
      );
    } catch (error) {
      if (attempt < CONTINUATION_MAX_ATTEMPTS && (noAnswer(error) || stillRunning(error))) {
        await wait(CONTINUATION_RESEND_DELAY_MS);
        continue;
      }
      throw continuationFailure(error);
    }
    const response = ManagedCloudCreateConversationContinuationResponseSchema.parse(raw);
    const conversation = normalizeManagedCloudConversation(response.conversation);
    const summary = normalizeManagedCloudConversationForMobile(conversation);
    const store = useChatCloudMessageStore.getState();
    // A resend's answer may name a chat a sync pull already brought in.
    if (store.conversations.some((candidate) => candidate.id === summary.id)) {
      store.patchCloudConversation(summary.id, summary);
    } else {
      store.addCloudConversation(summary);
    }
    return conversation.id;
  }
}
