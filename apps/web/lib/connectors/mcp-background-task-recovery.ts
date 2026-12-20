import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';

import {
  MCP_TASK_DELIVERED_RETENTION_DAYS,
  MCP_TASK_HOST_MAX_LIFETIME_DAYS,
  MCP_TASK_MAXIMUM_AGE_DAYS,
} from './mcp-background-task-retention';
import { cancelMcpBackgroundTasksQuietly, enqueueMcpTaskPoll } from './mcp-background-task-jobs';
import type { McpBackgroundTaskRow } from './mcp-background-tasks';

// The only statements over MCP background tasks that read across accounts.
// Each returns ids, owners, workspaces and schedule columns; any work it files
// runs under the owner's claimed scope.

/** How late a due poll may be before the sweep files it again. */
const RECOVERY_GRACE_MS = 2 * 60_000;
/** A claim no turn confirmed or released within this long is released. */
const STALE_CLAIM_MS = 60 * 60_000;
const RECOVERY_BATCH = 200;
const PRUNE_BATCH = 500;
const DAY_MS = 24 * 60 * 60_000;

interface TaskRef {
  id: string;
  user_id: string;
  organization_id: string | null;
  poll_seq: number;
  next_poll_at: string | Date;
}

/** The workspaces in which a person has running tasks of one connector. */
export async function workspacesHoldingMcpTasks(
  userId: string,
  connectorId: string,
): Promise<(string | null)[]> {
  const rows = await getNeonDb().query<{ organization_id: string | null }>(
    `select distinct organization_id from public.mcp_background_tasks
      where user_id = $1 and connector_id = $2`,
    [userId, connectorId],
  );
  return rows.map((row) => row.organization_id);
}

/**
 * Run by the queue drain. Files a poll for every running task whose poll is
 * overdue; releases claims a crashed turn never confirmed; past the hard age
 * limit cancels any task still running at its server and deletes every row
 * whatever its status; deletes confirmed deliveries past their retention.
 */
export async function recoverMcpBackgroundTasks(db: DatabaseAdapter): Promise<{
  refiled: number;
  released: number;
  pruned: number;
}> {
  const due = await db.query<TaskRef>(
    `select id, user_id, organization_id, poll_seq, next_poll_at
       from public.mcp_background_tasks
      where status in ('working', 'input_required')
        and next_poll_at < now() - ($1 * interval '1 millisecond')
        and created_at >= now() - ($3 * interval '1 day')
      order by next_poll_at
      limit $2`,
    [RECOVERY_GRACE_MS, RECOVERY_BATCH, MCP_TASK_MAXIMUM_AGE_DAYS],
  );
  const window = String(Math.floor(Date.now() / RECOVERY_GRACE_MS));
  let refiled = 0;
  for (const row of due) {
    if (await enqueueMcpTaskPoll(row as McpBackgroundTaskRow, { delayMs: 0, recovery: window })) {
      refiled += 1;
    }
  }

  const released = await db.execute(
    `update public.mcp_background_tasks
        set delivered_at = null, updated_at = now()
      where delivered_at < now() - ($1 * interval '1 millisecond')
        and delivery_confirmed_at is null`,
    [STALE_CLAIM_MS],
  );

  const overAge = await db.query<TaskRef>(
    `select id, user_id, organization_id, poll_seq, next_poll_at
       from public.mcp_background_tasks
      where status in ('working', 'input_required')
        and created_at < now() - ($1 * interval '1 day')
      limit $2`,
    [MCP_TASK_MAXIMUM_AGE_DAYS, RECOVERY_BATCH],
  );
  for (const row of overAge) {
    await cancelMcpBackgroundTasksQuietly(
      { userId: row.user_id, organizationId: row.organization_id },
      { taskRowId: row.id },
      { immediate: true },
    );
  }

  // A finished task of a turn with no conversation has no later turn to reach:
  // its result goes at the task's own TTL (capped at the host's limit), not at
  // the 37-day bound.
  const pruned = await db.execute(
    `delete from public.mcp_background_tasks
      where id in (
        select id from public.mcp_background_tasks
         where created_at < now() - ($2 * interval '1 day')
            or delivery_confirmed_at < now() - ($1 * interval '1 day')
            or (
              conversation_id is null
              and delivered_at is null
              and status not in ('working', 'input_required')
              and coalesce(server_created_at, created_at)
                  + (least(coalesce(ttl_ms, $4), $4) * interval '1 millisecond') < now()
            )
         limit $3
      )`,
    [
      MCP_TASK_DELIVERED_RETENTION_DAYS,
      MCP_TASK_MAXIMUM_AGE_DAYS,
      PRUNE_BATCH,
      MCP_TASK_HOST_MAX_LIFETIME_DAYS * DAY_MS,
    ],
  );
  if (released > 0) logger.info({ released }, '[mcp-tasks] released unconfirmed result claims');
  return { refiled, released, pruned };
}
