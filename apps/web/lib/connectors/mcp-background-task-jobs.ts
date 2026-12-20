import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { McpCreateTaskResult } from '@agiworkforce/mcp';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { enqueueJob, PermanentJobError } from '@/lib/jobs/job-service';
import type { JobHandler } from '@/lib/jobs/job-drain';
import { evaluateToolResultSecretPolicy } from '@/lib/security/tool-result-secret-policy';
import { mcpResultToText, withUserConnectorMcpHandle } from '@/lib/user-connector-tools';
import { loadConnectorToolPermissions } from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';

import {
  MCP_TASK_RESULT_MAX_CHARS,
  activeMcpBackgroundTasksForTurn,
  clearMcpBackgroundTaskContent,
  confirmMcpBackgroundTaskDelivery,
  pollMcpBackgroundTask,
  recordMcpBackgroundTask,
  hasFinishedMcpBackgroundTasks,
  releaseMcpBackgroundTaskDelivery,
  requestMcpBackgroundTaskCancellation,
  takeFinishedMcpBackgroundTasks,
  type McpBackgroundTaskCancelScope,
  type McpBackgroundTaskRow,
  type McpTaskPollDeps,
  type McpTaskPollOutcome,
  McpTaskServerTooSlowError,
} from './mcp-background-tasks';

// The side of the background-task runtime that reaches outside one account's
// rows through the job queue and the connector handle. Every task statement
// here runs under the owner's claimed scope; the cross-tenant recovery sweep
// lives in mcp-background-task-recovery.ts.

const POLL_JOB_KIND = 'mcp-tasks.poll' as const;
/**
 * The longest a stop, disconnect or chat deletion waits on a remote cancel,
 * opening the connector included. The host records the cancel before it.
 */
export const MCP_TASK_IMMEDIATE_CANCEL_MS = 5_000;
/**
 * One poll of one task, start to finish: a server that hangs is cut off here
 * (the poll then counts as failed and is rescheduled) instead of holding a
 * queue slot for the SDK's own minute.
 */
export const MCP_TASK_POLL_ROUND_MS = 20_000;
/**
 * Polls one account may have running at once. The queue's slots are shared by
 * every account; past this an account's next poll steps aside and waits.
 */
export const MCP_TASK_POLLS_PER_OWNER = 2;
const MCP_TASK_OWNER_BUSY_DELAY_MS = 10_000;

function timerSignal(ms: number, reason: () => unknown): AbortSignal {
  const controller = new AbortController();
  const timer: unknown = setTimeout(() => controller.abort(reason()), Math.max(0, ms));
  (timer as { unref?: () => void }).unref?.();
  return controller.signal;
}

/**
 * The signal one poll or cancel round runs under. `serverMs` is how long the
 * server may take, and running past it counts against the task; the caller's
 * own signal and `callerMs` (what is left of a live wait) end the round too,
 * without counting.
 */
function pollRoundSignal(
  caller?: AbortSignal,
  options: { serverMs?: number; callerMs?: number } = {},
): AbortSignal {
  const serverMs = options.serverMs ?? MCP_TASK_POLL_ROUND_MS;
  const signals = [timerSignal(serverMs, () => new McpTaskServerTooSlowError())];
  if (options.callerMs !== undefined && options.callerMs < serverMs) {
    signals.push(
      timerSignal(
        options.callerMs,
        () => new DOMException('The wait for this poll ended.', 'AbortError'),
      ),
    );
  }
  if (caller) signals.push(caller);
  return signals.length === 1 ? signals[0]! : AbortSignal.any(signals);
}

/**
 * Waits for `work` no longer than `signal` allows. The handle open also takes
 * the signal, which closes its client and ends the dial; this bound holds even
 * for a step that does not listen, and the abandoned rejection is dropped.
 */
function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      work.catch(() => undefined);
      reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export interface McpTaskOwner {
  userId: string;
  organizationId: string | null;
}

function ownerDb(owner: McpTaskOwner, signal?: AbortSignal): DatabaseAdapter {
  return createClaimedUserScopedDb(getNeonDb(), owner, signal ? { signal } : {});
}

export async function enqueueMcpTaskPoll(
  row: McpBackgroundTaskRow,
  options: { delayMs?: number; recovery?: string } = {},
): Promise<boolean> {
  try {
    await enqueueJob(getNeonDb(), {
      kind: POLL_JOB_KIND,
      userId: row.user_id,
      organizationId: row.organization_id,
      payload: { taskRowId: row.id, expectedSeq: row.poll_seq },
      idempotencyKey:
        `mcp-task-poll:${row.id}:${row.poll_seq}` +
        (options.recovery ? `:recovery:${options.recovery}` : ''),
      runAfter:
        options.delayMs !== undefined
          ? new Date(Date.now() + Math.max(0, options.delayMs))
          : new Date(row.next_poll_at),
    });
    return true;
  } catch (error) {
    // The recovery sweep files a poll for any due task that has none.
    logger.warn({ error, taskRowId: row.id }, '[mcp-tasks] poll job not filed; recovery will');
    return false;
  }
}

/** The most of one server-written status or error message the host keeps. */
const SERVER_TEXT_MAX_CHARS = 2_000;

export function mcpTaskPollDeps(owner: McpTaskOwner, signal?: AbortSignal): McpTaskPollDeps {
  return {
    ...(signal ? { signal } : {}),
    withTaskServer: async (row, operation) => {
      const permissions = await loadConnectorToolPermissions(
        ownerDb(owner, signal),
        owner.userId,
        owner.organizationId,
      );
      if (
        permissions.isConnectorDenied(row.connector_id) ||
        permissions.isConnectorToolDenied(row.connector_id, row.tool_name)
      ) {
        return { ran: false, reason: 'The connector or this tool was turned off.' };
      }
      const outcome = await untilAborted(
        withUserConnectorMcpHandle(
          owner.userId,
          row.connector_id,
          async ({ handle }) => {
            // A handle that opened after the caller stopped waiting sends nothing.
            signal?.throwIfAborted();
            return handle.tasks ? { value: await operation(handle.tasks) } : null;
          },
          {
            organizationId: owner.organizationId,
            allowSelective: true,
            reportUnreachable: true,
            ...(signal ? { signal } : {}),
          },
        ),
        signal,
      );
      if (outcome === null) {
        return {
          ran: false,
          reason: 'The connector is no longer connected or no longer offers tasks.',
        };
      }
      return { ran: true, value: outcome.value };
    },
    resultText: async (row, result) => {
      const content =
        result &&
        typeof result === 'object' &&
        Array.isArray((result as { content?: unknown }).content)
          ? (result as { content: Parameters<typeof mcpResultToText>[0]['content'] }).content
          : [];
      const text = mcpResultToText({ content }) || '(no output)';
      const policed = await evaluateToolResultSecretPolicy(
        owner.userId,
        `mcp__${row.connector_id}__${row.tool_name}`,
        text.slice(0, MCP_TASK_RESULT_MAX_CHARS),
      );
      return policed.content;
    },
    serverText: async (row, text) => {
      if (text === null || text.trim().length === 0) return null;
      const policed = await evaluateToolResultSecretPolicy(
        owner.userId,
        `mcp__${row.connector_id}__${row.tool_name}`,
        text.slice(0, SERVER_TEXT_MAX_CHARS),
      );
      return policed.content;
    },
  };
}

/** One poll, and the next poll filed when the task is still running. */
export async function pollMcpTaskAndSchedule(
  owner: McpTaskOwner,
  input: { taskRowId: string; expectedSeq?: number; ignoreSchedule?: boolean },
  signal?: AbortSignal,
): Promise<McpTaskPollOutcome> {
  signal?.throwIfAborted();
  // The store writes take no round signal: a round that ran out must still
  // count its failure, reschedule or end the task. Only the server leg is bound.
  const outcome = await pollMcpBackgroundTask(
    ownerDb(owner),
    { userId: owner.userId, ...input },
    mcpTaskPollDeps(owner, signal),
  );
  if (outcome.kind === 'pending') {
    await enqueueMcpTaskPoll(outcome.row, { delayMs: outcome.nextPollInMs });
  }
  return outcome;
}

export interface TrackMcpBackgroundTaskInput extends McpTaskOwner {
  conversationId: string | null;
  runId: string | null;
  turnId: string;
  toolCallId: string;
  connectorId: string;
  toolName: string;
  googleUserData: boolean;
  task: McpCreateTaskResult;
}

/**
 * Records a task a connector call just created and files its first poll. Past
 * the account's limit the task is cancelled at the server and not tracked.
 */
export async function trackMcpBackgroundTask(
  input: TrackMcpBackgroundTaskInput,
): Promise<McpBackgroundTaskRow | 'over_limit'> {
  const owner = { userId: input.userId, organizationId: input.organizationId };
  // A task the host will not follow is cancelled at the server rather than
  // left running with nobody to read its result.
  // Bounded like any immediate cancel, so a slow server cannot hold the turn.
  const cancelUntracked = () => {
    const signal = pollRoundSignal(undefined, { serverMs: MCP_TASK_IMMEDIATE_CANCEL_MS });
    return mcpTaskPollDeps(owner, signal)
      .withTaskServer(
        { connector_id: input.connectorId, tool_name: input.toolName } as McpBackgroundTaskRow,
        (server) => server.cancel(input.task.taskId, { signal }),
      )
      .catch(() => undefined);
  };
  let recorded: Awaited<ReturnType<typeof recordMcpBackgroundTask>>;
  try {
    const policedStatusMessage = await mcpTaskPollDeps(owner).serverText(
      { connector_id: input.connectorId, tool_name: input.toolName } as McpBackgroundTaskRow,
      typeof input.task.statusMessage === 'string' ? input.task.statusMessage : null,
    );
    recorded = await recordMcpBackgroundTask(ownerDb(owner), {
      ...input,
      policedStatusMessage,
    });
  } catch (error) {
    await cancelUntracked();
    throw error;
  }
  if (recorded.kind === 'over_limit') {
    await cancelUntracked();
    return 'over_limit';
  }
  await enqueueMcpTaskPoll(recorded.row);
  return recorded.row;
}

/**
 * Polls the turn's own running tasks now, at most once each and only when
 * due, so a live turn picks up results without waiting for the queue.
 */
export async function pollMcpTasksForTurn(
  owner: McpTaskOwner,
  turnId: string,
  signal?: AbortSignal,
  /** What is left of the turn's wait; no round starts or runs past it. */
  withinMs?: number,
): Promise<{ active: number; nextDueInMs: number | null }> {
  const deadlineAt = withinMs === undefined ? null : Date.now() + Math.max(0, withinMs);
  const db = ownerDb(owner, signal);
  const rows = await activeMcpBackgroundTasksForTurn(db, owner.userId, turnId);
  let active = 0;
  let nextDueInMs: number | null = null;
  // At most the owner's share at a time, each poll under its own deadline, so
  // one hung server costs a turn one round, not one round per task.
  for (let start = 0; start < rows.length; start += MCP_TASK_POLLS_PER_OWNER) {
    const left = deadlineAt === null ? MCP_TASK_POLL_ROUND_MS : deadlineAt - Date.now();
    if (left <= 0) {
      // The wait is over: the rest stay running and are polled from the queue.
      active += rows.length - start;
      break;
    }
    const batch = rows.slice(start, start + MCP_TASK_POLLS_PER_OWNER);
    const outcomes = await Promise.all(
      batch.map((row) =>
        pollMcpTaskAndSchedule(
          owner,
          { taskRowId: row.id },
          pollRoundSignal(signal, { callerMs: left }),
        ).catch((error: unknown) => {
          logger.warn({ error, taskRowId: row.id }, '[mcp-tasks] live poll failed');
          return { kind: 'skipped' } as const;
        }),
      ),
    );
    for (const [index, outcome] of outcomes.entries()) {
      if (outcome.kind === 'finished') continue;
      active += 1;
      const dueAt =
        outcome.kind === 'pending'
          ? outcome.nextPollInMs
          : Math.max(0, new Date(batch[index]!.next_poll_at).getTime() - Date.now());
      nextDueInMs = nextDueInMs === null ? dueAt : Math.min(nextDueInMs, dueAt);
    }
  }
  return { active, nextDueInMs };
}

/** How many of a turn's tasks are still running, for a turn resumed from a checkpoint. */
export async function countActiveMcpBackgroundTasksForTurn(
  owner: McpTaskOwner,
  turnId: string,
  signal?: AbortSignal,
): Promise<number> {
  return (await activeMcpBackgroundTasksForTurn(ownerDb(owner, signal), owner.userId, turnId))
    .length;
}

/** Whether finished results wait for a model turn, read without claiming them. */
export async function hasFinishedMcpBackgroundTasksFor(
  owner: McpTaskOwner,
  input: { conversationId: string | null; turnId: string; googleUserDataRouted: boolean },
  signal?: AbortSignal,
): Promise<boolean> {
  return hasFinishedMcpBackgroundTasks(ownerDb(owner, signal), { userId: owner.userId, ...input });
}

/** The finished results a model turn reads, claimed once under the owner's scope. */
export async function takeFinishedMcpBackgroundTasksFor(
  owner: McpTaskOwner,
  input: { conversationId: string | null; turnId: string; googleUserDataRouted: boolean },
  signal?: AbortSignal,
): Promise<McpBackgroundTaskRow[]> {
  return takeFinishedMcpBackgroundTasks(ownerDb(owner, signal), {
    userId: owner.userId,
    ...input,
  });
}

/** The turn that claimed these results committed, so their stored text goes. */
export async function confirmMcpBackgroundTaskDeliveryFor(
  owner: McpTaskOwner,
  taskRowIds: readonly string[],
): Promise<void> {
  await confirmMcpBackgroundTaskDelivery(ownerDb(owner), owner.userId, taskRowIds);
}

/** The turn that claimed these results failed, so the next turn receives them. */
export async function releaseMcpBackgroundTaskDeliveryFor(
  owner: McpTaskOwner,
  taskRowIds: readonly string[],
): Promise<void> {
  await releaseMcpBackgroundTaskDelivery(ownerDb(owner), owner.userId, taskRowIds);
}

/**
 * A chat was deleted: its running tasks are cancelled and every task's stored
 * server content is dropped, so nothing of it outlives the chat or reaches a
 * later turn.
 */
export async function endMcpBackgroundTasksForConversation(
  owner: McpTaskOwner,
  conversationId: string,
  options: { immediate?: boolean } = {},
): Promise<void> {
  await cancelMcpBackgroundTasksQuietly(owner, { conversationId }, options);
  try {
    await clearMcpBackgroundTaskContent(ownerDb(owner), owner.userId, { conversationId });
  } catch (error) {
    logger.warn({ error }, '[mcp-tasks] a deleted chat kept its background task content');
  }
}

/**
 * Cancels the scope's running tasks: marks them, then, when asked to, ends
 * each on the host at once and sends tasks/cancel within
 * MCP_TASK_IMMEDIATE_CANCEL_MS; otherwise, or if that fails, the next poll
 * does both.
 */
export async function cancelMcpBackgroundTasks(
  owner: McpTaskOwner,
  scope: McpBackgroundTaskCancelScope,
  options: { immediate?: boolean } = {},
): Promise<McpBackgroundTaskRow[]> {
  const marked = await requestMcpBackgroundTaskCancellation(ownerDb(owner), owner.userId, scope);
  // In parallel, so a stop or disconnect waits one timeout at most, not one per task.
  await Promise.all(
    marked.map(async (row) => {
      if (options.immediate) {
        const signal = pollRoundSignal(undefined, { serverMs: MCP_TASK_IMMEDIATE_CANCEL_MS });
        const outcome = await pollMcpTaskAndSchedule(
          owner,
          { taskRowId: row.id, ignoreSchedule: true },
          signal,
        ).catch(() => null);
        if (outcome?.kind === 'finished') return;
      }
      await enqueueMcpTaskPoll(row, { delayMs: 0 });
    }),
  );
  return marked;
}

/** Best-effort form for stop, disconnect and deletion paths that must not fail on it. */
export async function cancelMcpBackgroundTasksQuietly(
  owner: McpTaskOwner,
  scope: McpBackgroundTaskCancelScope,
  options: { immediate?: boolean } = {},
): Promise<void> {
  try {
    await cancelMcpBackgroundTasks(owner, scope, options);
  } catch (error) {
    logger.warn({ error, scope }, '[mcp-tasks] background task cancellation was not recorded');
  }
}

/**
 * A disconnect cancels the connector's tasks in each workspace the person
 * started them from (listed by the recovery module, which may read across
 * workspaces), while its credentials still work, and drops every stored
 * result of that connector.
 */
export async function cancelMcpBackgroundTasksForConnector(
  userId: string,
  connectorId: string,
): Promise<void> {
  try {
    const { workspacesHoldingMcpTasks } = await import('./mcp-background-task-recovery');
    // In parallel, so the remote leg costs a disconnect one bounded wait, not
    // one per workspace; each workspace's stored results are cleared either way.
    await Promise.all(
      (await workspacesHoldingMcpTasks(userId, connectorId)).map(async (organizationId) => {
        const owner = { userId, organizationId };
        await cancelMcpBackgroundTasksQuietly(owner, { connectorId }, { immediate: true });
        await clearMcpBackgroundTaskContent(ownerDb(owner), userId, { connectorId });
      }),
    );
  } catch (error) {
    logger.warn({ error, connectorId }, '[mcp-tasks] disconnect could not end background tasks');
  }
}

function readPayload(payload: Record<string, unknown>): { taskRowId: string; expectedSeq: number } {
  const taskRowId = payload['taskRowId'];
  const expectedSeq = payload['expectedSeq'];
  if (typeof taskRowId !== 'string' || typeof expectedSeq !== 'number') {
    throw new PermanentJobError('MCP task poll payload is malformed');
  }
  return { taskRowId, expectedSeq };
}

export const runMcpTaskPollJob: JobHandler = async (context) => {
  const userId = context.job.userId;
  if (!userId) throw new PermanentJobError('This job carries no account to act for');
  const { taskRowId, expectedSeq } = readPayload(context.job.payload);
  // The queue's slots are shared: an account already using its share steps
  // this poll aside for a moment rather than take another slot. Only the
  // account's polls that started before this one count, in a fixed order
  // (start time, then id), so of polls claimed together the first ones always
  // run and the account's queue never stalls.
  const running = await context.db.query<{ id: string; started_at: string | Date | null }>(
    `select id, started_at
       from public.background_jobs
      where user_id = $1 and kind = $2 and status = 'running'`,
    [userId, POLL_JOB_KIND],
  );
  const order = (job: { id: string; started_at: string | Date | null }): [number, string] => [
    job.started_at === null ? Number.POSITIVE_INFINITY : new Date(job.started_at).getTime(),
    job.id,
  ];
  const self = running.find((job) => job.id === context.job.id);
  const [selfStart, selfId] = self ? order(self) : [Number.POSITIVE_INFINITY, context.job.id];
  const ahead = running.filter((job) => {
    if (job.id === context.job.id) return false;
    const [start, id] = order(job);
    return start < selfStart || (start === selfStart && id < selfId);
  }).length;
  if (ahead >= MCP_TASK_POLLS_PER_OWNER) {
    await enqueueJob(context.db, {
      kind: POLL_JOB_KIND,
      userId,
      organizationId: context.job.organizationId,
      payload: { taskRowId, expectedSeq },
      idempotencyKey: `mcp-task-poll:${taskRowId}:${expectedSeq}:busy:${context.job.id}`,
      runAfter: new Date(Date.now() + MCP_TASK_OWNER_BUSY_DELAY_MS),
    });
    return { deferred: 'owner_busy' };
  }
  const outcome = await pollMcpTaskAndSchedule(
    { userId, organizationId: context.job.organizationId },
    { taskRowId, expectedSeq },
    pollRoundSignal(context.signal),
  );
  return {
    outcome: outcome.kind,
    ...(outcome.kind !== 'skipped' ? { status: outcome.row.status } : {}),
  };
};
