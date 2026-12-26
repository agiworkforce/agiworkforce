'use client';

import { create } from 'zustand';
import {
  isCouncilSettled,
  type CouncilRun,
  type CouncilRunPollReply,
} from '@agiworkforce/cloud-contracts';

import { clerkSessionEnded, subscribeToClerkSessionChange } from '@/lib/clerk-session';
import { announceInFlightTurnSettled } from '@/lib/hooks/inFlightTurnRecovery';
import { notifyJobComplete } from '@/features/desktop-host/lib/notify';
import { completionNotificationBody } from '@features/chat/lib/completion-notification';
import { translateUi } from '@agiworkforce/ui';
import { useChatStore } from '@shared/stores/web-chat-store';

import { councilApi, CouncilRequestError, type CouncilApi } from '../lib/council-client';
import {
  councilReferenceFrom,
  isCouncilMoving,
  sameCouncilReference,
} from '../lib/council-reference';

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
  /** Set while the council's state could not be read; the last state read stays on screen. */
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

interface CouncilMessageAddress {
  conversationId: string;
  messageId: string;
}

interface Follower {
  timer: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
  failures: number;
}

const followers = new Map<string, Follower>();
const addresses = new Map<string, CouncilMessageAddress>();

function pollDelay(failures: number): number {
  const base =
    typeof document !== 'undefined' && document.visibilityState === 'hidden'
      ? COUNCIL_HIDDEN_POLL_MS
      : COUNCIL_POLL_MS;
  return Math.min(base * 2 ** failures, Math.max(base, RETRY_CEILING_MS));
}

/**
 * Copies the council's state onto its answer's message: the text as it is
 * written, and what the message keeps about the council. The conversation
 * counts as busy only while the council moves by itself, so a paused council
 * leaves the composer to the person.
 */
export function syncCouncilMessage(run: CouncilRun): void {
  const address = addresses.get(run.id);
  if (!address) return;
  const chat = useChatStore.getState();
  const { conversationId, messageId } = address;
  const message = (chat.messagesByConversation[conversationId] ?? []).find(
    (row) => row.id === messageId,
  );
  if (!message) return;

  const reference = councilReferenceFrom(run);
  // Until it ends, the row holds only a sentence for apps without this view.
  const content = run.answer ?? (isCouncilSettled(run) ? message.content : '');
  if (message.content !== content || !sameCouncilReference(message.metadata?.council, reference)) {
    chat.updateMessage(
      messageId,
      { content, metadata: { ...message.metadata, council: reference } },
      conversationId,
    );
  }

  if (isCouncilMoving(run)) {
    if (!message.isStreaming || !chat.streamingConversationIds.includes(conversationId)) {
      chat.startStreaming(messageId, conversationId);
    }
    return;
  }
  if (message.isStreaming) chat.stopStreaming(conversationId);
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
  syncCouncilMessage(run);
  if (isCouncilSettled(run) && known && !isCouncilSettled(known)) {
    const conversationId = addresses.get(run.id)?.conversationId ?? run.conversationId;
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
      releaseConversation(runId);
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

/** A council that can no longer be read must not leave its chat looking busy. */
function releaseConversation(runId: string): void {
  const address = addresses.get(runId);
  if (!address) return;
  const chat = useChatStore.getState();
  if (chat.streamingConversationIds.includes(address.conversationId)) {
    chat.stopStreaming(address.conversationId);
  }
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

/** Says which message the council writes into, so its text and state reach the transcript. */
export function attachCouncilMessage(runId: string, address: CouncilMessageAddress): void {
  addresses.set(runId, address);
  const run = useCouncilRunStore.getState().runs[runId];
  if (run) {
    syncCouncilMessage(run);
    return;
  }
  const chat = useChatStore.getState();
  const message = (chat.messagesByConversation[address.conversationId] ?? []).find(
    (row) => row.id === address.messageId,
  );
  if (message?.content) {
    chat.updateMessage(address.messageId, { content: '' }, address.conversationId);
  }
}

export function resetCouncilRuns(): void {
  for (const runId of [...followers.keys()]) stop(runId);
  addresses.clear();
  useCouncilRunStore.setState({ runs: {}, unreachable: {} });
}

if (typeof window !== 'undefined') {
  subscribeToClerkSessionChange(() => {
    if (clerkSessionEnded()) resetCouncilRuns();
  });
}
