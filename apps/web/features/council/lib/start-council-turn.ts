import { toast } from 'sonner';
import type { CouncilConfig, CouncilRun, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';
import { isCouncilStartRefusal } from '@agiworkforce/client-runtime';
import { translateUi } from '@agiworkforce/ui';

import {
  nearestHeldRow,
  noteMessageSaved,
  noteMessageUnsent,
} from '@/features/chat/lib/cached-transcript';
import { isUnbranchedThread, threadEnd } from '@/features/chat/lib/messageThread';
import { selectConversationAllRows, useChatStore } from '@shared/stores/web-chat-store';

import { endCouncilStreaming, receiveCouncilRun } from '../stores/council-run-store';
import {
  beginCouncilStart,
  changeCouncilStart,
  endCouncilStart,
  rememberUnansweredStart,
  takeUnansweredStart,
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

export type CouncilTurnResult =
  | { started: true }
  /** Refused, or given up on without an answer (`mayHaveStarted`): the words are the person's again. */
  | { started: false; stopped: false; error: unknown; mayHaveStarted: boolean }
  /** The person stopped it, and there is nothing to tell them or to give back. */
  | { started: false; stopped: true };

/** How long to wait after each lost try. After the last one the words go back to the person. */
const RETRY_WAITS_MS = [2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000] as const;

/** Waits, and no longer than until the connection is back. */
function nextTry(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}

type StartAnswer =
  | { reply: Awaited<ReturnType<CouncilApi['start']>> }
  /** `error` is the last thing the server said, where it said anything. */
  | { reply: null; error: unknown; mayHaveStarted: boolean };

/**
 * Asks until the server says that the council began or that it does not. The
 * same request id returns the same council, so asking again never starts a
 * second, and after a Stop it never starts one at all.
 */
async function startUntilAnswered(
  api: CouncilApi,
  request: Parameters<CouncilApi['start']>[0],
  {
    repeated,
    stillCurrent,
    onUnanswered,
  }: { repeated: boolean; stillCurrent: () => boolean; onUnanswered: () => void },
): Promise<StartAnswer> {
  let said: unknown;
  for (let lost = 0; ; lost += 1) {
    try {
      const stopped = wasStopped(request.assistantMessageId);
      return { reply: await api.start(stopped ? { ...request, onlyIfStarted: true } : request) };
    } catch (error) {
      const answered = error instanceof CouncilRequestError;
      if (isCouncilStartRefusal(answered ? error.status : null, repeated || lost > 0)) {
        return { reply: null, error, mayHaveStarted: false };
      }
      if (said === undefined || (answered && error.message)) said = error;
      if (lost === 0 && stillCurrent()) onUnanswered();
      const wait = RETRY_WAITS_MS[lost];
      if (wait !== undefined) await nextTry(wait);
      if (wait === undefined || !stillCurrent()) {
        return { reply: null, error: said, mayHaveStarted: true };
      }
    }
  }
}

const wasStopped = (messageId: string) =>
  useCouncilStartStore.getState().starts[messageId]?.stopped === true;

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

function sayStopIsUnknown(): void {
  toast.error(
    translateUi(
      'chat',
      'council.starting.stopUnknown',
      'No answer came back. If the council did start, it is still running. Reload this chat to see it and stop it.',
    ),
  );
}

const refused = (error: unknown): CouncilTurnResult => ({
  started: false,
  stopped: false,
  error,
  mayHaveStarted: false,
});

/**
 * Shows the question and an answer in waiting at once, saves the chat when it
 * is new, and starts the council. The server saves both messages itself, so a
 * refused start takes them off the screen again and leaves nothing behind. A
 * start without an answer is no refusal: both stay while it is asked for again,
 * and when that is given up on, the same words sent again ask for the same council.
 */
export async function startCouncilTurn(
  input: CouncilTurnInput,
  api: CouncilApi = councilApi,
): Promise<CouncilTurnResult> {
  const chat = useChatStore.getState();
  const objective = input.content.trim();
  const all = selectConversationAllRows(input.conversationId)(chat);
  const activeLeaf = chat.activeLeafByConversation[input.conversationId] ?? null;
  const threaded = !isUnbranchedThread(all, activeLeaf);
  const repeated = takeUnansweredStart(input.conversationId, objective, input.config);
  const userMessageId = repeated?.userMessageId ?? input.userMessageId;
  const assistantMessageId = repeated?.assistantMessageId ?? globalThis.crypto.randomUUID();
  // The council a lost start began can have reached the chat since. It is shown already.
  const shown = all.find((message) => message.id === userMessageId);
  const parentId = !threaded
    ? null
    : shown
      ? (shown.parentId ?? null)
      : nearestHeldRow(all, threadEnd(all, activeLeaf));
  if (!shown) {
    const askedAt = Date.now();
    chat.addMessage(
      {
        id: userMessageId,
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
        ...(threaded ? { parentId: userMessageId } : {}),
      },
      input.conversationId,
    );
    // Whether the server holds the two is not known before it answers.
    noteMessageUnsent(userMessageId);
    noteMessageUnsent(assistantMessageId);
    beginCouncilStart(assistantMessageId);
    if (threaded) chat.setActiveLeaf(input.conversationId, assistantMessageId);
    chat.startStreaming(assistantMessageId, input.conversationId);
  }
  chat.setError(null, input.conversationId);

  let conversationId = input.conversationId;
  const withdraw = () => {
    if (shown) return;
    const current = useChatStore.getState();
    endCouncilStreaming(assistantMessageId, conversationId);
    current.deleteMessage(assistantMessageId, conversationId);
    current.deleteMessage(userMessageId, conversationId);
  };
  const stillCurrent = () => input.isCurrent?.() !== false;

  try {
    if (input.ensureConversationId) {
      const saved = await input.ensureConversationId();
      if (!saved) {
        withdraw();
        return refused(null);
      }
      conversationId = saved;
    }
    const answer = await startUntilAnswered(
      api,
      {
        requestId: assistantMessageId,
        conversationId,
        userMessageId,
        assistantMessageId,
        ...(threaded ? { parentMessageId: parentId } : {}),
        objective,
        ...(input.config ? { config: input.config } : {}),
        ...(input.limit && !input.config?.limits.spend ? { limit: input.limit } : {}),
        surface: councilSurface(),
      },
      {
        repeated: repeated !== null,
        stillCurrent,
        onUnanswered: () => {
          changeCouncilStart(assistantMessageId, { unanswered: true });
          input.onUnanswered?.();
        },
      },
    );
    if (!stillCurrent()) return { started: true };
    const stopped = wasStopped(assistantMessageId);
    if (answer.reply === null) {
      const { error, mayHaveStarted } = answer;
      withdraw();
      if (stopped) {
        if (mayHaveStarted) sayStopIsUnknown();
        return { started: false, stopped };
      }
      if (mayHaveStarted) {
        rememberUnansweredStart(conversationId, {
          userMessageId,
          assistantMessageId,
          objective,
          config: input.config,
        });
      }
      return { started: false, stopped, error, mayHaveStarted };
    }
    noteMessageSaved(userMessageId);
    noteMessageSaved(assistantMessageId);
    const run = stopped ? await stopAtOnce(api, answer.reply.run) : answer.reply.run;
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
    return refused(error);
  } finally {
    endCouncilStart(assistantMessageId);
  }
}
