import {
  isCouncilLimitOutdated,
  isCouncilStartRefusal,
  type CouncilApi,
} from '@agiworkforce/client-runtime';
import { COUNCIL_LIMITS, type CouncilStartReply } from '@agiworkforce/cloud-contracts';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import i18next from 'i18next';
import { ApiHttpError } from '@/services/apiErrors';
import { syncNow } from '@/services/cloudSyncEngine';
import {
  captureCloudAccountEpoch,
  isCloudAccountEpochCurrent,
} from '@/src/features/auth/services/cloudAccountSession';
import { sharingWithProvidersAllowed } from '@/src/features/chat/actions/mediaGenerationConsent';
import { refuseFilteredSend } from '@/src/features/chat/utils/refuseFilteredSend';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '@/stores/chat/cloudSyncStateStore';
import type { ChatMessage } from '@/types/chat';
import {
  forgetUnansweredStart,
  rememberUnansweredStart,
  useCouncilComposerStore,
  type ArmedCouncil,
  type UnansweredStart,
} from './composerStore';
import { councilToStart } from './estimate';
import { councilReferenceFrom } from './presentation';
import { receiveCouncilRun, setCouncilStarting } from './runStore';
import { councilApi, councilFailureMessage, statusOfFailure } from './service';

export interface CouncilTurnInput {
  conversationId: string;
  objective: string;
  council: ArmedCouncil;
  onConsentDeclined?: () => void;
}

export type CouncilTurnResult =
  | { started: true }
  /**
   * `message` is null when the person already knows why: they declined, or were told.
   * With `mayHaveStarted` a try got no answer, so the chat has to stay, whatever was said
   * after it.
   */
  | { started: false; message: string | null; mayHaveStarted?: true };

const NOT_STARTED = { started: false, message: null } as const;
const SYNC_TRIES = 3;
const SYNC_RETRY_MS = 500;

function hasUnsentMessages(conversationId: string): boolean {
  return useCloudSyncStateStore
    .getState()
    .dirtyMessages.some((dirty) => dirty.conversationId === conversationId);
}

/** The council reads the chat on the server, so what this phone has not sent yet goes first. */
async function sendEarlierMessages(conversationId: string): Promise<void> {
  for (let attempt = 0; attempt < SYNC_TRIES && hasUnsentMessages(conversationId); attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, SYNC_RETRY_MS));
    await syncNow();
  }
}

/** The start this one repeats, unless its council has reached the chat since. */
function unansweredBefore(input: CouncilTurnInput, objective: string): UnansweredStart | null {
  const { conversationId, council } = input;
  const start = useCouncilComposerStore.getState().unanswered[conversationId];
  if (!start || start.objective !== objective || start.council.config !== council.config) {
    return null;
  }
  const rows = useChatCloudMessageStore.getState().messages[conversationId] ?? [];
  return rows.some((row) => row.id === start.assistantMessageId) ? null : start;
}

function changeRows(
  conversationId: string,
  change: (rows: readonly ChatMessage[]) => ChatMessage[],
): void {
  const store = useChatCloudMessageStore.getState();
  store.setCloudMessages(conversationId, change(store.messages[conversationId] ?? []));
}

/**
 * Shows the question and an answer in waiting at once and starts the council in
 * a saved Cloud chat. The server saves both messages itself under these ids, so
 * neither is queued for sync, and a start that failed takes both off the screen.
 */
export async function startCouncilTurn(
  input: CouncilTurnInput,
  api: CouncilApi = councilApi,
): Promise<CouncilTurnResult> {
  const { conversationId } = input;
  const objective = input.objective.trim();
  if (!objective || objective.length > COUNCIL_LIMITS.maxObjectiveChars) {
    return { started: false, message: i18next.t('council.composer.refused', { ns: 'chat' }) };
  }
  if (refuseFilteredSend(objective)) return NOT_STARTED;
  if (!(await sharingWithProvidersAllowed(input.onConsentDeclined))) return NOT_STARTED;
  const account = captureCloudAccountEpoch();
  if (!isCloudAccountEpochCurrent(account)) return NOT_STARTED;

  const repeated = unansweredBefore(input, objective);
  const agreed =
    repeated?.council ??
    (await councilToStart({ conversationId, objective, council: input.council }, false, api));
  if (!isCloudAccountEpochCurrent(account)) return NOT_STARTED;
  if ('message' in agreed) return { started: false, message: agreed.message };
  let council = agreed;

  const conversation = useChatCloudMessageStore
    .getState()
    .conversations.find((candidate) => candidate.id === conversationId);
  // Without a leaf the chat has one line, and the server puts the question at its end.
  const parentId = conversation?.activeLeafMessageId ?? null;
  const threaded = parentId !== null;
  const userMessageId = repeated?.userMessageId ?? uuidv7();
  const assistantMessageId = repeated?.assistantMessageId ?? uuidv7();
  const askedAt = Date.now();
  const question: ChatMessage = {
    id: userMessageId,
    conversationId,
    role: 'user',
    content: objective,
    createdAt: new Date(askedAt).toISOString(),
    ...(threaded ? { parentId } : {}),
  };
  const answer: ChatMessage = {
    id: assistantMessageId,
    conversationId,
    role: 'assistant',
    content: '',
    createdAt: new Date(askedAt + 1).toISOString(),
    isStreaming: true,
    ...(threaded ? { parentId: userMessageId } : {}),
  };

  const store = useChatCloudMessageStore.getState();
  setCouncilStarting(conversationId, true);
  changeRows(conversationId, (rows) => [...rows, question, answer]);
  store.patchCloudConversation(conversationId, {
    lastMessage: objective,
    updatedAt: question.createdAt,
    ...(threaded ? { activeLeafMessageId: assistantMessageId } : {}),
  });

  const withdraw = () => {
    changeRows(conversationId, (rows) =>
      rows.filter((row) => row.id !== userMessageId && row.id !== assistantMessageId),
    );
    store.patchCloudConversation(conversationId, {
      lastMessage: conversation?.lastMessage,
      ...(conversation ? { updatedAt: conversation.updatedAt } : {}),
      ...(threaded ? { activeLeafMessageId: parentId } : {}),
    });
  };

  let mayHaveStarted = repeated !== null;
  const notStarted = (message: string | null): CouncilTurnResult => ({
    started: false,
    message,
    ...(mayHaveStarted ? { mayHaveStarted } : {}),
  });
  /** A start lost on the way is asked for once more: the same request id returns the same council. */
  const start = ({ config, limit }: ArmedCouncil): Promise<CouncilStartReply> => {
    const request = {
      requestId: assistantMessageId,
      conversationId,
      userMessageId,
      assistantMessageId,
      ...(threaded ? { parentMessageId: parentId } : {}),
      objective,
      ...(config ? { config } : {}),
      ...(limit ? { limit } : {}),
      surface: 'mobile' as const,
    };
    return api.start(request).catch((error: unknown) => {
      if (isCouncilStartRefusal(statusOfFailure(error), mayHaveStarted)) throw error;
      mayHaveStarted = true;
      return api.start(request);
    });
  };

  try {
    await sendEarlierMessages(conversationId);
    let reply: CouncilStartReply;
    try {
      reply = await start(council);
    } catch (error) {
      if (!(error instanceof ApiHttpError) || !isCouncilLimitOutdated(error.body)) throw error;
      const next = await councilToStart({ conversationId, objective, council }, true, api);
      if (!isCloudAccountEpochCurrent(account)) return NOT_STARTED;
      if ('message' in next) {
        withdraw();
        return notStarted(next.message);
      }
      council = next;
      reply = await start(council);
    }
    if (!isCloudAccountEpochCurrent(account)) return { started: true };
    forgetUnansweredStart(conversationId);
    changeRows(conversationId, (rows) =>
      rows.map((row) =>
        row.id === assistantMessageId
          ? { ...row, isStreaming: false, metadata: { council: councilReferenceFrom(reply.run) } }
          : row,
      ),
    );
    receiveCouncilRun(reply.run);
    return { started: true };
  } catch (error) {
    if (!isCloudAccountEpochCurrent(account)) return NOT_STARTED;
    withdraw();
    if (mayHaveStarted && !isCouncilStartRefusal(statusOfFailure(error), mayHaveStarted)) {
      const ids = { userMessageId, assistantMessageId };
      rememberUnansweredStart(conversationId, { ...ids, objective, council });
    } else forgetUnansweredStart(conversationId);
    return notStarted(
      councilFailureMessage(error, i18next.t('council.composer.refused', { ns: 'chat' })),
    );
  } finally {
    setCouncilStarting(conversationId, false);
  }
}
