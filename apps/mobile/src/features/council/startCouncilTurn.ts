import type { CouncilApi } from '@agiworkforce/client-runtime';
import {
  COUNCIL_LIMITS,
  type CouncilConfig,
  type CouncilSpendLimit,
  type CouncilStartRequest,
} from '@agiworkforce/cloud-contracts';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import i18next from 'i18next';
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
  unansweredStart,
  type UnansweredStart,
} from './composerStore';
import { councilReferenceFrom } from './presentation';
import { receiveCouncilRun, setCouncilStarting } from './runStore';
import { councilApi, councilFailureMessage, isStartRefusal } from './service';

export interface CouncilTurnInput {
  conversationId: string;
  objective: string;
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  /** The limit the person was shown, where the configuration sets none. */
  limit: CouncilSpendLimit | null;
  onConsentDeclined?: () => void;
}

export type CouncilTurnResult =
  | { started: true }
  /**
   * `message` is null when the person already knows why: they declined, or were told.
   * `unanswered` means that it may have started: the chat must stay, and the same message
   * sent in it again asks for the same council.
   */
  | { started: false; message: string | null; unanswered?: true };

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
  const { conversationId, config } = input;
  const start = unansweredStart(conversationId);
  if (!start || start.objective !== objective || start.config !== config) return null;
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

  const conversation = useChatCloudMessageStore
    .getState()
    .conversations.find((candidate) => candidate.id === conversationId);
  // Without a leaf the chat has one line, and the server puts the question at its end.
  const parentId = conversation?.activeLeafMessageId ?? null;
  const threaded = parentId !== null;
  const repeated = unansweredBefore(input, objective);
  const turn = repeated ?? {
    userMessageId: uuidv7(),
    assistantMessageId: uuidv7(),
    objective,
    config: input.config,
  };
  const { userMessageId, assistantMessageId } = turn;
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

  let mayHaveStarted = repeated !== null;
  try {
    await sendEarlierMessages(conversationId);
    const request: CouncilStartRequest = {
      requestId: assistantMessageId,
      conversationId,
      userMessageId,
      assistantMessageId,
      ...(threaded ? { parentMessageId: parentId } : {}),
      objective,
      ...(input.config ? { config: input.config } : {}),
      ...(input.limit ? { limit: input.limit } : {}),
      surface: 'mobile',
    };
    const reply = await api.start(request).catch((error: unknown) => {
      if (isStartRefusal(error, mayHaveStarted)) throw error;
      mayHaveStarted = true;
      return api.start(request);
    });
    if (!isCloudAccountEpochCurrent(account)) return { started: true };
    changeRows(conversationId, (rows) =>
      rows.map((row) =>
        row.id === assistantMessageId
          ? { ...row, isStreaming: false, metadata: { council: councilReferenceFrom(reply.run) } }
          : row,
      ),
    );
    forgetUnansweredStart(conversationId);
    receiveCouncilRun(reply.run);
    return { started: true };
  } catch (error) {
    if (!isCloudAccountEpochCurrent(account)) return NOT_STARTED;
    changeRows(conversationId, (rows) =>
      rows.filter((row) => row.id !== userMessageId && row.id !== assistantMessageId),
    );
    store.patchCloudConversation(conversationId, {
      lastMessage: conversation?.lastMessage,
      ...(conversation ? { updatedAt: conversation.updatedAt } : {}),
      ...(threaded ? { activeLeafMessageId: parentId } : {}),
    });
    const message = councilFailureMessage(
      error,
      i18next.t('council.composer.refused', { ns: 'chat' }),
    );
    if (isStartRefusal(error, mayHaveStarted)) {
      forgetUnansweredStart(conversationId);
      return { started: false, message };
    }
    rememberUnansweredStart(conversationId, turn);
    return { started: false, message, unanswered: true };
  } finally {
    setCouncilStarting(conversationId, false);
  }
}
