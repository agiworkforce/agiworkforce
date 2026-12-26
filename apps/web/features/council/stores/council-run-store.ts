'use client';

import { create } from 'zustand';
import {
  councilAnswerIn,
  isCouncilSettled,
  keepsEarlierAnswer,
  type CouncilRun,
  type CouncilRunPollReply,
} from '@agiworkforce/cloud-contracts';

import { clerkSessionEnded, subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { announceInFlightTurnSettled } from '@/lib/hooks/inFlightTurnRecovery';
import { notifyJobComplete } from '@/features/desktop-host/lib/notify';
import { completionNotificationBody } from '@features/chat/lib/completion-notification';
import { translateUi } from '@agiworkforce/ui';
import { useChatStore, type Message } from '@shared/stores/web-chat-store';

import { councilApi, CouncilRequestError, type CouncilApi } from '../lib/council-client';
import {
  councilReferenceFrom,
  isCouncilMoving,
  sameCouncilReference,
} from '../lib/council-reference';

import { forgetUnansweredStarts } from './council-start-store';

export const COUNCIL_POLL_MS = 2_000;
/** A council in a tab nobody is looking at is asked less often, so a finished one can still notify. */
export const COUNCIL_HIDDEN_POLL_MS = 10_000;
const RETRY_CEILING_MS = 30_000;
/**
 * The council ends a moment before its message in the chat is finished, so the
 * chat is read again a little later as well.
 */
const LATER_ANSWER_READS_MS = [3_000, 12_000] as const;
const GONE_STATUSES: ReadonlySet<number> = new Set([403, 404, 410]);

interface CouncilRunState {
  runs: Record<string, CouncilRun>;
  /** Runs whose last read failed: for now, or for good where the account may not read them. */
  unreachable: Record<string, 'retrying' | 'gone'>;
}

export const useCouncilRunStore = create<CouncilRunState>()(() => ({
  runs: {},
  unreachable: {},
}));

export const selectCouncilRun =
  (runId: string | null) =>
  (state: CouncilRunState): CouncilRun | null =>
    runId === null ? null : (state.runs[runId] ?? null);

/** Whether the council goes on by itself, as far as this account may still see it. */
export function selectCouncilWorks({ runs, unreachable }: CouncilRunState, runId: string): boolean {
  const run = runs[runId];
  return run !== undefined && isCouncilMoving(run) && unreachable[runId] !== 'gone';
}

interface Follower {
  timer: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
  failures: number;
}

const followers = new Map<string, Follower>();

function pollDelay(failures: number): number {
  const base =
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
      ? COUNCIL_HIDDEN_POLL_MS
      : COUNCIL_POLL_MS;
  return Math.min(base * 2 ** failures, Math.max(base, RETRY_CEILING_MS));
}

/** The message the council writes into, when its chat is loaded. A branched chat's copy is not it. */
export function councilMessage(run: CouncilRun): Message | undefined {
  if (run.conversationId === null) return undefined;
  const rows = useChatStore.getState().messagesByConversation[run.conversationId] ?? [];
  return rows.find((message) => message.id === run.messageId);
}

/** What the message says now, as far as the council has written it. */
function messageText(run: CouncilRun, shown: string): string {
  if (keepsEarlierAnswer(run)) return isCouncilSettled(run) ? shown : councilAnswerIn(shown);
  // Until it ends, the row holds only a sentence for apps without this view.
  return run.answer ?? (isCouncilSettled(run) ? shown : '');
}

/**
 * Copies the council's state onto its answer's message: the text as it is
 * written, and what the message keeps about the council. The conversation
 * counts as busy only while the council moves by itself, so a paused council
 * leaves the composer to the person.
 */
function syncCouncilMessage(runId: string): void {
  const run = useCouncilRunStore.getState().runs[runId];
  const message = run && councilMessage(run);
  if (!run || !message || run.conversationId === null) return;
  const { conversationId } = run;
  const chat = useChatStore.getState();

  const reference = councilReferenceFrom(run);
  const content = messageText(run, message.content);
  if (message.content !== content || !sameCouncilReference(message.metadata?.council, reference)) {
    chat.updateMessage(
      message.id,
      { content, metadata: { ...message.metadata, council: reference } },
      conversationId,
    );
  }

  if (selectCouncilWorks(useCouncilRunStore.getState(), run.id)) {
    if (!message.isStreaming || !chat.streamingConversationIds.includes(conversationId)) {
      chat.startStreaming(message.id, conversationId);
    }
    return;
  }
  if (message.isStreaming) endCouncilStreaming(message.id, conversationId);
}

/** The chat stays busy while another reply is written in it. */
export function endCouncilStreaming(messageId: string, conversationId: string): void {
  const chat = useChatStore.getState();
  const replyBeside = (chat.messagesByConversation[conversationId] ?? []).some(
    (row) => row.isStreaming && row.id !== messageId,
  );
  if (replyBeside) chat.updateMessage(messageId, { isStreaming: false }, conversationId);
  else chat.stopStreaming(conversationId);
}

/** The desktop app says so when a council finishes behind another window. */
function announceCouncilResult(run: CouncilRun, conversationId: string): void {
  const body = completionNotificationBody(run.answer ?? undefined);
  void notifyJobComplete({
    title:
      run.outcome === 'failed'
        ? translateUi('chat', 'council.done.failed', 'The council could not finish.')
        : translateUi('chat', 'council.done.ready', 'Your council has an answer'),
    ...(body ? { body } : {}),
    conversationId,
  });
}

function store(run: CouncilRun): void {
  const known = useCouncilRunStore.getState().runs[run.id];
  if (known && known.revision > run.revision) return;
  useCouncilRunStore.setState((state) => {
    const { [run.id]: _reached, ...unreachable } = state.unreachable;
    return { runs: { ...state.runs, [run.id]: run }, unreachable };
  });
  syncCouncilMessage(run.id);
  if (isCouncilSettled(run) && known && !isCouncilSettled(known)) {
    const { conversationId } = run;
    if (conversationId) {
      announceInFlightTurnSettled(conversationId);
      for (const delay of LATER_ANSWER_READS_MS) {
        setTimeout(() => announceInFlightTurnSettled(conversationId), delay);
      }
      if (run.outcome !== 'cancelled') announceCouncilResult(run, conversationId);
    }
  }
}

function stop(runId: string): void {
  const follower = followers.get(runId);
  if (!follower) return;
  if (follower.timer !== null) clearTimeout(follower.timer);
  follower.controller?.abort();
  followers.delete(runId);
}

function schedule(runId: string, follower: Follower, api: CouncilApi): void {
  follower.timer = setTimeout(() => {
    follower.timer = null;
    void read(runId, follower, api);
  }, pollDelay(follower.failures));
}

function receive(reply: CouncilRunPollReply): void {
  if (reply.changed) store(reply.run);
}

async function read(runId: string, follower: Follower, api: CouncilApi): Promise<void> {
  const controller = new AbortController();
  follower.controller = controller;
  const known = useCouncilRunStore.getState().runs[runId];
  try {
    const reply = await api.poll(runId, known?.revision ?? null, controller.signal);
    if (followers.get(runId) !== follower) return;
    follower.failures = 0;
    receive(reply);
    if (!reply.changed && useCouncilRunStore.getState().unreachable[runId]) {
      useCouncilRunStore.setState((state) => {
        const { [runId]: _reached, ...unreachable } = state.unreachable;
        return { unreachable };
      });
      syncCouncilMessage(runId);
    }
  } catch (error) {
    if (followers.get(runId) !== follower) return;
    follower.failures += 1;
    const gone = error instanceof CouncilRequestError && GONE_STATUSES.has(error.status);
    useCouncilRunStore.setState((state) => ({
      unreachable: { ...state.unreachable, [runId]: gone ? 'gone' : 'retrying' },
    }));
    if (gone) {
      stop(runId);
      // Its chat must not go on looking busy.
      syncCouncilMessage(runId);
      return;
    }
  }
  follower.controller = null;
  const run = useCouncilRunStore.getState().runs[runId];
  if (run && !isCouncilMoving(run)) {
    stop(runId);
    return;
  }
  schedule(runId, follower, api);
}

/**
 * Reads the council now and keeps reading while it moves by itself. A paused or
 * finished council is read once; an action that wakes it follows it again.
 */
export function followCouncil(runId: string, api: CouncilApi = councilApi): void {
  if (followers.has(runId)) return;
  const follower: Follower = { timer: null, controller: null, failures: 0 };
  followers.set(runId, follower);
  void read(runId, follower, api);
}

/** Takes a council's state from a reply that carries it whole. */
export function receiveCouncilRun(run: CouncilRun, api: CouncilApi = councilApi): void {
  store(run);
  if (!isCouncilMoving(run)) {
    stop(run.id);
    return;
  }
  if (followers.has(run.id)) return;
  const follower: Follower = { timer: null, controller: null, failures: 0 };
  followers.set(run.id, follower);
  schedule(run.id, follower, api);
}

/** Shows a council that has not ended in its message, and reads it first when it is not known. */
export function openCouncilMessage(runId: string, message: Message, conversationId: string): void {
  if (useCouncilRunStore.getState().runs[runId]) {
    syncCouncilMessage(runId);
    return;
  }
  const content = councilAnswerIn(message.content);
  if (message.content !== content) {
    useChatStore.getState().updateMessage(message.id, { content }, conversationId);
  }
  if (useCouncilRunStore.getState().unreachable[runId] !== 'gone') followCouncil(runId);
}

export function resetCouncilRuns(): void {
  for (const runId of [...followers.keys()]) stop(runId);
  useCouncilRunStore.setState({ runs: {}, unreachable: {} });
  forgetUnansweredStarts();
}

if (typeof window !== 'undefined') {
  subscribeToClerkSessionChange(() => {
    if (clerkSessionEnded()) resetCouncilRuns();
  });
}
