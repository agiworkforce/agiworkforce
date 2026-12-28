import type { Message } from '@shared/stores/web-chat-store';
import {
  CloudAgentRunSchema,
  MANAGED_CLOUD_AGENT_RUNS_BASE_PATH,
  answeringRunOf,
  type CloudAgentRun,
} from '@agiworkforce/cloud-contracts';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import { DURABLE_STREAM_SILENCE_DEADLINE_MS } from '@/lib/deadline-policy';

export const IN_FLIGHT_TURN_RECHECK_MS = 5_000;

/**
 * Fired on window when the recovery check finds that a turn this page could not
 * watch has ended on the server, for example after a reload mid-answer. The
 * page loaded the conversation before the answer was saved, so whoever shows
 * the conversation must read it again; without that the answer stays missing
 * until a second manual reload and the empty turn reads as "no response".
 */
export const IN_FLIGHT_TURN_SETTLED_EVENT = 'agi:in-flight-turn-settled';

export interface InFlightTurnSettledDetail {
  conversationId: string;
}

export function announceInFlightTurnSettled(conversationId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<InFlightTurnSettledDetail>(IN_FLIGHT_TURN_SETTLED_EVENT, {
      detail: { conversationId },
    }),
  );
}

/**
 * Fired on window when the open chat was read again. The read can bring a question another tab
 * asked, whose answer is still being written, so whoever follows answers asks after it.
 */
export const TRANSCRIPT_REREAD_EVENT = 'agi:transcript-reread';

export function announceTranscriptReread(conversationId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<InFlightTurnSettledDetail>(TRANSCRIPT_REREAD_EVENT, {
      detail: { conversationId },
    }),
  );
}

/**
 * Fired on window when an earlier load of this page sent a message the chat does not hold. Its
 * answer can be on its way all the same: a message that replaces an earlier turn is saved only
 * once the answer begins.
 */
export const TURN_MAY_RUN_EVENT = 'agi:turn-may-run';

export function announceTurnMayRun(conversationId: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<InFlightTurnSettledDetail>(TURN_MAY_RUN_EVENT, { detail: { conversationId } }),
  );
}

/**
 * How long an active run row may sit untouched before the client stops
 * believing it. The durable transport bounds its own silence at this deadline,
 * so a row quieter than that has no executor left to move it: the function
 * behind it died, and nothing but the reaper will ever end the row, at best at
 * the next quarter hour. Until this bound existed the conversation showed
 * "Generating response" with a Stop button for as long as the row survived.
 */
export const IN_FLIGHT_TURN_STALL_DEADLINE_MS = DURABLE_STREAM_SILENCE_DEADLINE_MS;

export interface InFlightTurnQuestion {
  conversationId: string | null;
  messages: readonly Message[];
  isLoading: boolean;
  isTemporaryConversation: boolean;
  /** Every row the page has of the chat, with the versions `messages` leaves out. */
  rows?: readonly Message[];
  /** The server refused a message here because a turn is running, whatever the page ends on. */
  knownToRun?: boolean;
}

/** Whether a question names a run whose answer the page does not have: it is asked again, or was. */
function waitsForNamedRun(rows: readonly Message[]): boolean {
  const answered = new Set(rows.map((row) => row.metadata?.cloudAgentRun?.runId));
  return rows.some((row) => {
    const runId = row.role === 'user' ? answeringRunOf(row) : null;
    return runId !== null && !answered.has(runId);
  });
}

/**
 * `running`, a run is alive and the composer should stay in its loading state.
 * `stalled`, a row is still active but nothing has touched it inside the
 * silence deadline; the turn is gone and the user is owed an error and a retry.
 * `idle`, no active run, which is also what an unreadable answer degrades to.
 */
export type InFlightTurnVerdict = 'running' | 'stalled' | 'idle';

export interface InFlightTurnRecovery {
  verdict: InFlightTurnVerdict;
  verified: boolean;
  runId?: CloudAgentRun['id'];
  assistantMessageId?: string;
  model?: string;
  startedAtMs?: number;
}

const RUN_REQUEST_ASSISTANT_ID =
  /^agi\.chat\.[a-z0-9-]+\.send\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-retry)?$/iu;

export function assistantMessageIdFromRunRequest(requestId: string): string | undefined {
  return RUN_REQUEST_ASSISTANT_ID.exec(requestId)?.[1];
}

export interface InFlightRunLiveness {
  state: string;
  /**
   * Absent from a server older than the field. Unknown age is not zero age and
   * is not a stall; it reads as alive, which is how the client behaved before
   * the field existed.
   */
  staleForMs?: number | undefined;
}

export function shouldAskWhetherTurnIsRunning(question: InFlightTurnQuestion): boolean {
  if (!question.conversationId) return false;
  if (question.isTemporaryConversation) return false;
  if (question.isLoading) return false;
  if (question.knownToRun) return true;
  const last = question.messages[question.messages.length - 1];
  if (!last) return false;
  if (last.isStreaming) return false;
  return last.role === 'user' || waitsForNamedRun(question.rows ?? question.messages);
}

/**
 * A run paused on purpose is not stalled however long it waits: the user, or an
 * MCP server, owes it an answer and nothing is executing meanwhile.
 */
const WAITING_STATES = new Set(['paused', 'awaiting_input', 'ready_for_review']);

function isAlive(run: InFlightRunLiveness, stallDeadlineMs: number): boolean {
  if (WAITING_STATES.has(run.state)) return true;
  if (typeof run.staleForMs !== 'number') return true;
  return run.staleForMs < stallDeadlineMs;
}

/** Whether our servers do anything for the run now: neither ended, dead nor waiting for the person. */
export function isRunWorking(run: InFlightRunLiveness): boolean {
  return (
    !TERMINAL_AGENT_TASK_STATES.has(run.state as CloudAgentRun['state']) &&
    !WAITING_STATES.has(run.state) &&
    isAlive(run, IN_FLIGHT_TURN_STALL_DEADLINE_MS)
  );
}

export function readInFlightTurnVerdict(
  runs: readonly InFlightRunLiveness[],
  stallDeadlineMs: number = IN_FLIGHT_TURN_STALL_DEADLINE_MS,
): InFlightTurnVerdict {
  if (runs.length === 0) return 'idle';
  return runs.some((run) => isAlive(run, stallDeadlineMs)) ? 'running' : 'stalled';
}

/** The runs the server lists for a chat, or null when it does not say. */
async function readRunsOf(
  conversationId: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
): Promise<{ runs: unknown[] } | null> {
  const response = await fetchImpl(
    `${MANAGED_CLOUD_AGENT_RUNS_BASE_PATH}?conversationId=${encodeURIComponent(conversationId)}`,
    init,
  );
  if (!response.ok) return null;
  const payload = (await response.json()) as { runs?: unknown[] } | null;
  return Array.isArray(payload?.runs) ? { runs: payload.runs } : null;
}

/**
 * Whether the server works on an answer in the chat now. A run that waits for the person has saved
 * its question already, and a chat that cannot be asked about counts as idle.
 */
export async function isChatBeingAnswered(
  conversationId: string,
  getToken: () => Promise<string | null>,
): Promise<boolean> {
  try {
    const token = await getToken();
    if (!token) return false;
    const listed = await readRunsOf(
      conversationId,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(IN_FLIGHT_TURN_RECHECK_MS),
      },
      fetch,
    );
    return (listed?.runs ?? []).some((run) => {
      const parsed = CloudAgentRunSchema.safeParse(run);
      return parsed.success && parsed.data.conversationId === conversationId
        ? isRunWorking(run as InFlightRunLiveness)
        : false;
    });
  } catch {
    return false;
  }
}

export async function askWhetherTurnIsRunning(
  conversationId: string,
  signal: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<InFlightTurnRecovery> {
  const payload = await readRunsOf(conversationId, { signal }, fetchImpl);
  if (!payload) return { verdict: 'idle', verified: false };
  const runs = payload.runs.filter(
    (run): run is InFlightRunLiveness =>
      typeof run === 'object' &&
      run !== null &&
      typeof (run as InFlightRunLiveness).state === 'string',
  );
  // Rows this client cannot read at all are a contract mismatch, not an idle
  // conversation; keep waiting rather than invent an error the server never
  // reported.
  if (runs.length === 0)
    return {
      verdict: payload.runs.length > 0 ? 'running' : 'idle',
      verified: payload.runs.length === 0,
    };
  const verdict = readInFlightTurnVerdict(runs);
  const parsedRuns = payload.runs.map((run) => CloudAgentRunSchema.safeParse(run));
  const verified = parsedRuns.every(
    (parsed) => parsed.success && parsed.data.conversationId === conversationId,
  );
  if (
    verified &&
    parsedRuns.every(
      (parsed) => parsed.success && TERMINAL_AGENT_TASK_STATES.has(parsed.data.state),
    )
  )
    return { verdict: 'idle', verified: true };
  if (verdict !== 'running' || payload.runs.length !== 1) return { verdict, verified };
  const parsed = parsedRuns[0];
  if (
    !parsed ||
    !parsed.success ||
    parsed.data.conversationId !== conversationId ||
    parsed.data.cancellationRequestedAt !== null ||
    parsed.data.completedAt !== null ||
    TERMINAL_AGENT_TASK_STATES.has(parsed.data.state)
  ) {
    return { verdict, verified };
  }
  const assistantMessageId = assistantMessageIdFromRunRequest(parsed.data.requestId);
  return {
    verdict,
    verified,
    runId: parsed.data.id,
    ...(assistantMessageId
      ? {
          assistantMessageId,
          model: parsed.data.model,
          startedAtMs: Date.parse(parsed.data.createdAt),
        }
      : {}),
  };
}
