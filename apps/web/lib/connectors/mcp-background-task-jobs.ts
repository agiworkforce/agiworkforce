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
  MCP_TASK_DELIVERED_RETENTION_DAYS,
  MCP_TASK_MAXIMUM_AGE_DAYS,
} from './mcp-background-task-retention';
import {
  MCP_TASK_RESULT_MAX_CHARS,
  activeMcpBackgroundTasksForTurn,
  pollMcpBackgroundTask,
  recordMcpBackgroundTask,
  hasFinishedMcpBackgroundTasks,
  requestMcpBackgroundTaskCancellation,
  takeFinishedMcpBackgroundTasks,
  type McpBackgroundTaskCancelScope,
  type McpBackgroundTaskRow,
  type McpTaskPollDeps,
  type McpTaskPollOutcome,
} from './mcp-background-tasks';

// The side of the background-task runtime that reaches outside one account's
// rows: the job queue (privileged, cross-tenant by design), the connector
// handle, and the recovery sweep. Each per-task statement still runs under the
// owner's claimed scope.

const POLL_JOB_KIND = 'mcp-tasks.poll' as const;
/** How late a due poll may be before the sweep files it again. */
const RECOVERY_GRACE_MS = 2 * 60_000;
const RECOVERY_BATCH = 200;
const PRUNE_BATCH = 500;
/** The longest a stop, disconnect or chat deletion waits on a remote cancel. */
const IMMEDIATE_CANCEL_TIMEOUT_MS = 5_000;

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
      const outcome = await withUserConnectorMcpHandle(
        owner.userId,
        row.connector_id,
        async ({ handle }) => (handle.tasks ? { value: await operation(handle.tasks) } : null),
        { organizationId: owner.organizationId, allowSelective: true, reportUnreachable: true },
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
  };
}

/** One poll, and the next poll filed when the task is still running. */
export async function pollMcpTaskAndSchedule(
  owner: McpTaskOwner,
  input: { taskRowId: string; expectedSeq?: number; ignoreSchedule?: boolean },
  signal?: AbortSignal,
): Promise<McpTaskPollOutcome> {
  const outcome = await pollMcpBackgroundTask(
    ownerDb(owner, signal),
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
  const cancelUntracked = () =>
    mcpTaskPollDeps(owner)
      .withTaskServer(
        { connector_id: input.connectorId, tool_name: input.toolName } as McpBackgroundTaskRow,
        (server) => server.cancel(input.task.taskId),
      )
      .catch(() => undefined);
  let recorded: Awaited<ReturnType<typeof recordMcpBackgroundTask>>;
  try {
    recorded = await recordMcpBackgroundTask(ownerDb(owner), input);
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
): Promise<{ active: number; nextDueInMs: number | null }> {
  const db = ownerDb(owner, signal);
  const rows = await activeMcpBackgroundTasksForTurn(db, owner.userId, turnId);
  let active = 0;
  let nextDueInMs: number | null = null;
  for (const row of rows) {
    const outcome = await pollMcpTaskAndSchedule(owner, { taskRowId: row.id }, signal).catch(
      (error: unknown) => {
        logger.warn({ error, taskRowId: row.id }, '[mcp-tasks] live poll failed');
        return { kind: 'skipped' } as const;
      },
    );
    if (outcome.kind === 'finished') continue;
    active += 1;
    const dueAt =
      outcome.kind === 'pending'
        ? outcome.nextPollInMs
        : Math.max(0, new Date(row.next_poll_at).getTime() - Date.now());
    nextDueInMs = nextDueInMs === null ? dueAt : Math.min(nextDueInMs, dueAt);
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

/**
 * Cancels the scope's running tasks: marks them, then sends tasks/cancel now
 * when asked to (bounded), else on the next poll. A task the remote cancel
 * does not reach is still ended on the host by the next poll.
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
        const signal = AbortSignal.timeout(IMMEDIATE_CANCEL_TIMEOUT_MS);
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
 * A disconnect cancels the connector's tasks in every workspace the person
 * started them from, while its credentials still work. The workspaces are read
 * across scopes by owner and connector only; each cancel runs in its scope.
 */
export async function cancelMcpBackgroundTasksForConnector(
  userId: string,
  connectorId: string,
): Promise<void> {
  try {
    const scopes = await getNeonDb().query<{ organization_id: string | null }>(
      `select distinct organization_id from public.mcp_background_tasks
        where user_id = $1 and connector_id = $2 and status in ('working', 'input_required')`,
      [userId, connectorId],
    );
    for (const scope of scopes) {
      await cancelMcpBackgroundTasksQuietly(
        { userId, organizationId: scope.organization_id },
        { connectorId },
        { immediate: true },
      );
    }
  } catch (error) {
    logger.warn({ error, connectorId }, '[mcp-tasks] disconnect could not cancel background tasks');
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
  const outcome = await pollMcpTaskAndSchedule(
    { userId, organizationId: context.job.organizationId },
    { taskRowId, expectedSeq },
    context.signal,
  );
  return {
    outcome: outcome.kind,
    ...(outcome.kind !== 'skipped' ? { status: outcome.row.status } : {}),
  };
};

interface DueTaskRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  poll_seq: number;
  next_poll_at: string | Date;
}

/**
 * Files a poll for every running task whose poll is overdue (its job was lost,
 * dead-lettered or never filed), and deletes finished tasks past retention.
 * Cross-tenant on purpose: it reads ids and schedule columns only, and every
 * poll it files runs under the owner's scope. Run by the queue drain.
 */
export async function recoverMcpBackgroundTasks(db: DatabaseAdapter): Promise<{
  refiled: number;
  pruned: number;
}> {
  const due = await db.query<DueTaskRow>(
    `select id, user_id, organization_id, poll_seq, next_poll_at
       from public.mcp_background_tasks
      where status in ('working', 'input_required')
        and next_poll_at < now() - ($1 * interval '1 millisecond')
      order by next_poll_at
      limit $2`,
    [RECOVERY_GRACE_MS, RECOVERY_BATCH],
  );
  const window = String(Math.floor(Date.now() / RECOVERY_GRACE_MS));
  let refiled = 0;
  for (const row of due) {
    if (await enqueueMcpTaskPoll(row as McpBackgroundTaskRow, { delayMs: 0, recovery: window })) {
      refiled += 1;
    }
  }
  const pruned = await db.execute(
    `delete from public.mcp_background_tasks
      where id in (
        select id from public.mcp_background_tasks
         where status in ('completed', 'failed', 'cancelled', 'expired', 'lost')
           and (
             delivered_at < now() - ($1 * interval '1 day')
             or created_at < now() - ($2 * interval '1 day')
           )
         limit $3
      )`,
    [MCP_TASK_DELIVERED_RETENTION_DAYS, MCP_TASK_MAXIMUM_AGE_DAYS, PRUNE_BATCH],
  );
  return { refiled, pruned };
}
