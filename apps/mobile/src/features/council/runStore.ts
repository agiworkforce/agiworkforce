import { create } from 'zustand';
import { followCouncil, type CouncilApi } from '@agiworkforce/client-runtime';
import {
  councilAnswerIn,
  isCouncilSettled,
  keepsEarlierAnswer,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useChatMessageStore } from '@/stores/chat/chatMessageStore';
import type { ChatMessage } from '@/types/chat';
import {
  councilReferenceFrom,
  councilReferenceOf,
  isCouncilMoving,
  isOpenCouncil,
} from './presentation';
import { councilApi, statusOfFailure } from './service';

export type CouncilReportView = 'findings' | 'agents' | 'usage';

interface CouncilReport {
  conversationId: string;
  runId: string;
  view: CouncilReportView;
  /** Opened to write to the council, so the message field is ready. */
  writing: boolean;
}

interface CouncilRunState {
  runs: Record<string, CouncilRun>;
  /** Set while the council's state could not be read; the last state read stays on screen. */
  unreachable: Record<string, true>;
  /** Chats whose council was asked for and has not been answered yet. */
  starting: Record<string, true>;
  report: CouncilReport | null;
}

export const useCouncilRunStore = create<CouncilRunState>(() => ({
  runs: {},
  unreachable: {},
  starting: {},
  report: null,
}));

function without<V>(record: Record<string, V>, key: string): Record<string, V> {
  if (!(key in record)) return record;
  const { [key]: _removed, ...rest } = record;
  return rest;
}

export function setCouncilStarting(conversationId: string, starting: boolean): void {
  useCouncilRunStore.setState((state) => ({
    starting: starting
      ? { ...state.starting, [conversationId]: true }
      : without(state.starting, conversationId),
  }));
}

export function openCouncilReport(
  conversationId: string,
  runId: string,
  view: CouncilReportView = 'findings',
  writing = false,
): void {
  useCouncilRunStore.setState({ report: { conversationId, runId, view, writing } });
}

export function closeCouncilReport(): void {
  useCouncilRunStore.setState({ report: null });
}

function answerRow(run: CouncilRun): { conversationId: string; message: ChatMessage } | null {
  if (!run.conversationId) return null;
  const rows = useChatCloudMessageStore.getState().messages[run.conversationId] ?? [];
  const message = rows.find(
    (row) => row.id === run.messageId || councilReferenceOf(row)?.runId === run.id,
  );
  return message ? { conversationId: run.conversationId, message } : null;
}

/** Whether the chat holds an answer that going on with this council could replace. */
export function councilHasAnswer(run: CouncilRun): boolean {
  return councilAnswerIn(answerRow(run)?.message.content ?? '') !== '';
}

/**
 * Puts the council's state on its answer. The row is not marked for sync: the
 * server writes this message itself, and its text can say more than the bare
 * answer, so it is taken from here only when the council ends, and the chat is
 * read again then.
 */
function showOnAnswer(run: CouncilRun, justEnded: boolean): void {
  const row = answerRow(run);
  if (!row) return;
  const { conversationId, message } = row;
  const known = councilReferenceOf(message);
  const next = councilReferenceFrom(run);
  if (
    known?.runId === next.runId &&
    known.status === next.status &&
    known.agents === next.agents &&
    known.endedAt === next.endedAt
  ) {
    return;
  }
  const ends = run.outcome !== null && (known?.runId !== next.runId || isOpenCouncil(known));
  const text =
    run.answer && !keepsEarlierAnswer(run) ? run.answer : councilAnswerIn(message.content);
  const store = useChatCloudMessageStore.getState();
  store.setCloudMessages(
    conversationId,
    (store.messages[conversationId] ?? []).map((candidate) =>
      candidate.id === message.id
        ? {
            ...candidate,
            ...(ends ? { content: text } : {}),
            metadata: { ...candidate.metadata, council: next },
          }
        : candidate,
    ),
  );
  if (justEnded && ends) {
    void useChatMessageStore.getState().loadMessages(conversationId);
  }
}

/** Takes a council's state from a reply that carries it whole. */
export function receiveCouncilRun(run: CouncilRun): void {
  const known = useCouncilRunStore.getState().runs[run.id];
  if (known && known.revision > run.revision) return;
  useCouncilRunStore.setState((state) => ({
    runs: { ...state.runs, [run.id]: run },
    unreachable: without(state.unreachable, run.id),
  }));
  showOnAnswer(run, isCouncilSettled(run) && !(known && isCouncilSettled(known)));
}

const RECONNECT_MS = 15_000;
const FAILURES_BEFORE_SAYING_SO = 3;
const GONE_STATUSES: ReadonlySet<number> = new Set([403, 404, 410]);

const watched = new Map<string, number>();
const followers = new Map<string, AbortController>();

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

async function follow(runId: string, api: CouncilApi): Promise<void> {
  if (followers.has(runId)) return;
  const controller = new AbortController();
  followers.set(runId, controller);
  const { signal } = controller;
  try {
    while (!signal.aborted) {
      try {
        await followCouncil(api, runId, {
          signal,
          mostFailures: FAILURES_BEFORE_SAYING_SO,
          onChange: (run) => {
            if (!signal.aborted) receiveCouncilRun(run);
          },
        });
        return;
      } catch (error) {
        if (signal.aborted) return;
        const status = statusOfFailure(error);
        const gone = status !== null && GONE_STATUSES.has(status);
        // A council that can no longer be read must not leave its chat looking busy.
        useCouncilRunStore.setState((state) => ({
          unreachable: { ...state.unreachable, [runId]: true },
          ...(gone ? { runs: without(state.runs, runId) } : {}),
        }));
        if (gone) return;
        await pause(RECONNECT_MS, signal);
      }
    }
  } finally {
    if (followers.get(runId) === controller) followers.delete(runId);
  }
}

/**
 * Reads the council now and keeps reading while it moves by itself, until the
 * returned function is called. Stopping only ends the reading; the council goes
 * on. A held council is read once, and an action that wakes it follows it again.
 */
export function watchCouncil(runId: string, api: CouncilApi = councilApi): () => void {
  watched.set(runId, (watched.get(runId) ?? 0) + 1);
  void follow(runId, api);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const left = (watched.get(runId) ?? 1) - 1;
    if (left > 0) {
      watched.set(runId, left);
      return;
    }
    watched.delete(runId);
    followers.get(runId)?.abort();
    followers.delete(runId);
  };
}

/** Takes the council an action left behind, and goes on following it where it is on screen. */
export function receiveCouncilAction(
  previousRunId: string,
  run: CouncilRun,
  api: CouncilApi = councilApi,
): void {
  receiveCouncilRun(run);
  if (run.id !== previousRunId) {
    // Going on from an ended council opens a new one, which takes over its message.
    const { report } = useCouncilRunStore.getState();
    if (report?.runId === previousRunId) {
      useCouncilRunStore.setState({ report: { ...report, runId: run.id } });
    }
    if (run.conversationId && !answerRow(run)) {
      void useChatMessageStore.getState().loadMessages(run.conversationId);
    }
  }
  if (watched.has(run.id) && isCouncilMoving(run)) void follow(run.id, api);
}

/** Reads a council once, for a report or an ended council nobody follows. */
export async function readCouncil(
  runId: string,
  signal?: AbortSignal,
  api: CouncilApi = councilApi,
): Promise<void> {
  try {
    const reply = await api.poll(runId, null, signal);
    if (!signal?.aborted && reply.changed) receiveCouncilRun(reply.run);
  } catch (error) {
    if (signal?.aborted) return;
    useCouncilRunStore.setState((state) => ({
      unreachable: { ...state.unreachable, [runId]: true },
    }));
  }
}

export function clearCouncilRuns(): void {
  for (const controller of followers.values()) controller.abort();
  followers.clear();
  watched.clear();
  useCouncilRunStore.setState({ runs: {}, unreachable: {}, starting: {}, report: null });
}
