import { toast } from 'sonner';
import type { CouncilConfig, CouncilRun, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';
import { isCouncilStartRefusal } from '@agiworkforce/client-runtime';
import { translateUi } from '@agiworkforce/ui';

import { linearTail } from '@/features/chat/lib/messageThread';
import { selectConversationMessages, useChatStore } from '@shared/stores/web-chat-store';

import { endCouncilStreaming, receiveCouncilRun } from '../stores/council-run-store';
import {
  changeCouncilStart,
  endCouncilStart,
  useCouncilStartStore,
} from '../stores/council-start-store';
import { councilApi, CouncilRequestError, councilSurface, type CouncilApi } from './council-client';
import { councilReferenceFrom } from './council-reference';

export interface CouncilTurnInput {
  content: string;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  /** Where the person was told it stops, when the configuration itself sets no limit. */
  limit: CouncilSpendLimit | null;
  /** Where the turn is shown at once; a new chat's own placeholder id until it is saved. */
  conversationId: string;
  /** Saves a new chat and returns its real id. Absent for a chat that already exists. */
  ensureConversationId?: () => Promise<string | null>;
  userMessageId: string;
  /** False once the account that asked for this turn is no longer signed in. */
  isCurrent?: () => boolean;
  /** Called once when a try gets no answer: from then on the turn waits here, not at its sender. */
  onUnanswered?: () => void;
}

export type CouncilTurnResult = { started: true } | { started: false; error: unknown };

const RETRY_MS = 2_000;
const RETRY_CEILING_MS = 30_000;

/** Waits a little longer after each lost try, and no longer than until the connection is back. */
function nextTry(lost: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, Math.min(RETRY_MS * 2 ** (lost - 1), RETRY_CEILING_MS));
    window.addEventListener('online', done);
  });
}

/**
 * Asks until the server says that the council began or that it does not. The
 * same request id returns the same council, so asking again never starts a second.
 */
async function startUntilAnswered(
  api: CouncilApi,
  request: Parameters<CouncilApi['start']>[0],
  stillCurrent: () => boolean,
  onUnanswered: () => void,
): ReturnType<CouncilApi['start']> {
  for (let lost = 0; ;) {
    try {
      return await api.start(request);
    } catch (error) {
      const status = error instanceof CouncilRequestError ? error.status : null;
      if (isCouncilStartRefusal(status, lost > 0)) throw error;
      if (lost === 0 && stillCurrent()) onUnanswered();
      lost += 1;
      await nextTry(lost);
      if (!stillCurrent()) throw error;
    }
  }
}

/** Passes on a Stop that was pressed before there was a council to stop. */
async function stopAtOnce(api: CouncilApi, run: CouncilRun): Promise<CouncilRun> {
  try {
    return await api.act(run.id, { action: 'cancel' });
  } catch {
    toast.error(
      translateUi(
        'chat',
        'council.actions.stopFailed',
        'Your stop did not reach the council, so it is running. Stop it again.',
      ),
    );
    return run;
  }
}

/**
 * Shows the question and an answer in waiting at once, saves the chat when it
 * is new, and starts the council. The server saves both messages itself, so a
 * refused start takes them off the screen again and leaves nothing behind. A
 * start without an answer is no refusal: both stay until it is known.
 */
export async function startCouncilTurn(
  input: CouncilTurnInput,
  api: CouncilApi = councilApi,
): Promise<CouncilTurnResult> {
  const chat = useChatStore.getState();
  const objective = input.content.trim();
  const visible = selectConversationMessages(input.conversationId)(chat);
  const threaded =
    (chat.activeLeafByConversation[input.conversationId] ?? null) !== null ||
    visible.some((message) => message.parentId);
  const parentId = threaded
    ? (chat.activeLeafByConversation[input.conversationId] ?? linearTail(visible) ?? null)
    : null;
  const assistantMessageId = globalThis.crypto.randomUUID();
  const askedAt = Date.now();

  chat.addMessage(
    {
      id: input.userMessageId,
      role: 'user',
      content: objective,
      createdAt: new Date(askedAt).toISOString(),
      ...(threaded ? { parentId } : {}),
    },
    input.conversationId,
  );
  chat.addMessage(
    {
      id: assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: new Date(askedAt + 1).toISOString(),
      isStreaming: true,
      ...(threaded ? { parentId: input.userMessageId } : {}),
    },
    input.conversationId,
  );
  changeCouncilStart(assistantMessageId, {});
  if (threaded) chat.setActiveLeaf(input.conversationId, assistantMessageId);
  chat.startStreaming(assistantMessageId, input.conversationId);
  chat.setError(null, input.conversationId);

  let conversationId = input.conversationId;
  const withdraw = () => {
    const current = useChatStore.getState();
    endCouncilStreaming(assistantMessageId, conversationId);
    current.deleteMessage(assistantMessageId, conversationId);
    current.deleteMessage(input.userMessageId, conversationId);
  };
  const stillCurrent = () => input.isCurrent?.() !== false;

  try {
    if (input.ensureConversationId) {
      const saved = await input.ensureConversationId();
      if (!saved) {
        withdraw();
        return { started: false, error: null };
      }
      conversationId = saved;
    }
    const reply = await startUntilAnswered(
      api,
      {
        requestId: assistantMessageId,
        conversationId,
        userMessageId: input.userMessageId,
        assistantMessageId,
        ...(threaded ? { parentMessageId: parentId } : {}),
        objective,
        ...(input.config ? { config: input.config } : {}),
        ...(input.limit && !input.config?.limits.spend ? { limit: input.limit } : {}),
        surface: councilSurface(),
      },
      stillCurrent,
      () => {
        changeCouncilStart(assistantMessageId, { unanswered: true });
        input.onUnanswered?.();
      },
    );
    if (!stillCurrent()) return { started: true };
    const stopped = useCouncilStartStore.getState().starts[assistantMessageId]?.stopped;
    const run = stopped ? await stopAtOnce(api, reply.run) : reply.run;
    if (!stillCurrent()) return { started: true };
    useChatStore
      .getState()
      .updateMessage(
        assistantMessageId,
        { metadata: { council: councilReferenceFrom(run) } },
        conversationId,
      );
    receiveCouncilRun(run, api);
    return { started: true };
  } catch (error) {
    if (stillCurrent()) withdraw();
    return { started: false, error };
  } finally {
    endCouncilStart(assistantMessageId);
  }
}
