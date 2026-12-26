import 'server-only';

import { randomUUID } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import type { ObservedProviderUsage } from '@/lib/services/managed-usage-accounting-service';

import type { CouncilHold, CouncilReceipt } from './model-call';
import type { CouncilBillingState, CouncilTaskState } from './state';
import { publishArtifact, touchCouncil, type CouncilKey } from './store';

/**
 * What one running call writes about itself. Every statement carries the lease
 * the call was given, so a process that lost its task cannot write over the one
 * that has it now.
 */

const TASK_LEASE_SECONDS = 90;

const HoldSchema = z.object({
  idempotencyKey: z.string(),
  requestHash: z.string(),
  leaseToken: z.string(),
  provider: z.string(),
  model: z.string(),
  routeId: z.string().nullable(),
  estimatedCostMicrousd: z.number(),
});

export interface TaskClaim {
  leaseToken: string;
  attempt: number;
  billingState: CouncilBillingState;
  /** The hold an earlier process left, when it did not end it. */
  hold: CouncilHold | null;
  usage: ObservedProviderUsage | null;
}

/**
 * Takes a task for this process: one that is waiting, or one whose process
 * stopped renewing its lease. Null when somebody else has it, it is finished, or
 * the council was handed to another workflow.
 */
export async function claimTask(
  db: DatabaseAdapter,
  key: CouncilKey,
  input: { taskId: string; launchId: string },
): Promise<TaskClaim | null> {
  const leaseToken = randomUUID();
  const [row] = await db.query<{
    attempt: number | string;
    billing_state: CouncilBillingState;
    usage: Record<string, unknown> | null;
  }>(
    `with previous as (
       select id, billing_state, usage from public.council_tasks
        where id = $3 and run_id = $1 and user_id = $2
        for update
     )
     update public.council_tasks task
        set status = 'in_progress', lease_token = $4::uuid,
            lease_expires_at = now() + make_interval(secs => $6),
            started_at = coalesce(task.started_at, now()), note = null, not_before = null
       from previous
      where task.id = previous.id and task.user_id = $2
        and (task.status in ('pending', 'assigned')
             or (task.status = 'in_progress' and task.lease_expires_at <= now()))
        and exists (
          select 1 from public.councils council
           where council.run_id = $1 and council.user_id = $2 and council.launch_id = $5::uuid
             and council.outcome is null
        )
      returning task.attempt, previous.billing_state, previous.usage`,
    [key.runId, key.userId, input.taskId, leaseToken, input.launchId, TASK_LEASE_SECONDS],
  );
  if (!row) return null;
  await touchCouncil(db, key);
  const stored = row.usage ?? {};
  const hold = HoldSchema.safeParse(stored['hold']);
  const observed = stored['observed'];
  return {
    leaseToken,
    attempt: Number(row.attempt),
    billingState: row.billing_state,
    hold: hold.success ? hold.data : null,
    usage: observed && typeof observed === 'object' ? (observed as ObservedProviderUsage) : null,
  };
}

export async function recordHold(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  hold: CouncilHold,
): Promise<void> {
  await db.execute(
    `update public.council_tasks
        set billing_state = 'reserved', held_microusd = $5,
            usage = jsonb_build_object('hold', $6::jsonb),
            served_provider = $7, served_route = $8
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid`,
    [
      key.runId,
      key.userId,
      task.taskId,
      task.leaseToken,
      Math.round(hold.estimatedCostMicrousd),
      JSON.stringify(hold),
      hold.provider,
      hold.routeId,
    ],
  );
}

export async function recordStarted(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
): Promise<void> {
  await db.execute(
    `update public.council_tasks set billing_state = 'started'
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid`,
    [key.runId, key.userId, task.taskId, task.leaseToken],
  );
}

/** Renews the lease, stores what is written so far, and says whether the call may go on. */
export async function renewTask(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string; launchId: string },
  draft: string | null,
): Promise<boolean> {
  const [row] = await db.query<{ stop: boolean }>(
    `update public.council_tasks task
        set lease_expires_at = now() + make_interval(secs => $6),
            output = coalesce($7, task.output)
       from public.councils council, public.cloud_agent_runs run, public.council_agents agent
      where task.id = $3 and task.run_id = $1 and task.user_id = $2
        and task.lease_token = $4::uuid and task.status = 'in_progress'
        and council.run_id = task.run_id and council.user_id = task.user_id
        and run.id = task.run_id and run.user_id = task.user_id
        and run.organization_id is not distinct from $8::uuid
        and agent.id = task.agent_id and agent.user_id = task.user_id
      returning (council.launch_id <> $5::uuid
                 or run.cancellation_requested_at is not null
                 or run.completed_at is not null
                 or agent.control = 'cancelled') as stop`,
    [
      key.runId,
      key.userId,
      task.taskId,
      task.leaseToken,
      task.launchId,
      TASK_LEASE_SECONDS,
      draft,
      key.organizationId,
    ],
  );
  if (draft !== null) await touchCouncil(db, key);
  return row !== undefined && row.stop !== true;
}

export interface StoredAnswer {
  output: string;
  structured: unknown;
  note: string | null;
  inputHash: string | null;
  artifact: { agentId: string; name: string } | null;
}

/**
 * Stores an answer and its charge in one transaction. From here the task is
 * finished whatever happens to this process, and only the ledger is left.
 */
export async function recordAnswer(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  answer: StoredAnswer,
  receipt: CouncilReceipt,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx.execute(
      `update public.council_tasks
          set status = 'completed', output = $5, structured = $6::jsonb, note = $7,
              input_hash = $8, sources = $9::jsonb, tools_used = $10::text[],
              usage = usage || jsonb_build_object('observed', $11::jsonb),
              input_tokens = $12, output_tokens = $13, cached_input_tokens = $14,
              charge_microusd = $15, held_microusd = 0, paid_by_credits = $16,
              billing_state = 'answered', lease_expires_at = null, completed_at = now()
        where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid
          and status = 'in_progress'`,
      [
        key.runId,
        key.userId,
        task.taskId,
        task.leaseToken,
        answer.output,
        answer.structured === null ? null : JSON.stringify(answer.structured),
        answer.note,
        answer.inputHash,
        JSON.stringify(receipt.sources),
        receipt.toolsUsed,
        JSON.stringify(receipt.usage),
        receipt.usage.inputTokens,
        receipt.usage.outputTokens,
        receipt.usage.cacheReadTokens,
        Math.round(receipt.chargeMicrousd),
        receipt.paidByCredits,
      ],
    );
    if (updated === 0) return false;
    if (answer.artifact && answer.output) {
      await publishArtifact(tx, key, {
        ...answer.artifact,
        taskId: task.taskId,
        content: answer.output,
      });
    }
    await touchCouncil(tx, key);
    return true;
  });
}

export async function markSettled(
  db: DatabaseAdapter,
  key: CouncilKey,
  taskId: string,
): Promise<void> {
  await db.execute(
    `update public.council_tasks set billing_state = 'settled'
      where id = $3 and run_id = $1 and user_id = $2 and billing_state = 'answered'`,
    [key.runId, key.userId, taskId],
  );
}

/** Gives a task back: to be tried again later, or to wait as it was. */
export async function returnTask(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  change: { attempt: number; delayMs: number; note: string | null },
): Promise<void> {
  await db.execute(
    `update public.council_tasks
        set status = 'pending', attempt = $5,
            not_before = now() + make_interval(secs => $6::double precision / 1000),
            note = $7, output = '', held_microusd = 0, billing_state = 'none',
            usage = '{}'::jsonb, lease_token = null, lease_expires_at = null
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid
        and status = 'in_progress'`,
    [
      key.runId,
      key.userId,
      task.taskId,
      task.leaseToken,
      change.attempt,
      change.delayMs,
      change.note,
    ],
  );
  await touchCouncil(db, key);
}

export async function endTask(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  status: 'failed' | 'cancelled',
  note: string,
): Promise<void> {
  await db.execute(
    `update public.council_tasks
        set status = $5, note = $6, output = '', held_microusd = 0, billing_state = 'released',
            lease_expires_at = null, completed_at = now()
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid
        and status = 'in_progress'`,
    [key.runId, key.userId, task.taskId, task.leaseToken, status, note.slice(0, 1_000)],
  );
  await touchCouncil(db, key);
}

/** An attempt whose process went away before it had an answer: the next one starts clean. */
export async function startNextAttempt(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  attempt: number,
): Promise<void> {
  await db.execute(
    `update public.council_tasks
        set attempt = $5, billing_state = 'none', held_microusd = 0, usage = '{}'::jsonb, output = ''
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid`,
    [key.runId, key.userId, task.taskId, task.leaseToken, attempt],
  );
}

export interface ReusableResult {
  id: string;
  output: string;
  structured: unknown;
}

/**
 * The same person’s earlier result of exactly the same call: same model, same
 * words, same limits, in the same workspace. Row security keeps it to them.
 */
export async function findReusableResult(
  db: DatabaseAdapter,
  key: CouncilKey,
  input: { inputHash: string; kind: CouncilTaskState['kind']; withinMinutes: number },
): Promise<ReusableResult | null> {
  if (input.withinMinutes <= 0) return null;
  const [row] = await db.query<{ id: string; output: string; structured: unknown }>(
    `select task.id, task.output, task.structured
       from public.council_tasks task
       join public.cloud_agent_runs run on run.id = task.run_id and run.user_id = task.user_id
      where task.user_id = $1 and task.input_hash = $2 and task.kind = $3
        and task.status = 'completed' and task.structured is not null and task.output <> ''
        and task.completed_at > now() - make_interval(mins => $4)
        and run.organization_id is not distinct from $5::uuid
      order by task.completed_at desc
      limit 1`,
    [key.userId, input.inputHash, input.kind, input.withinMinutes, key.organizationId],
  );
  return row ?? null;
}

export async function recordReuse(
  db: DatabaseAdapter,
  key: CouncilKey,
  task: { taskId: string; leaseToken: string },
  result: ReusableResult,
): Promise<boolean> {
  const updated = await db.execute(
    `update public.council_tasks
        set status = 'completed', output = $5, structured = $6::jsonb, reused_from = $7,
            held_microusd = 0, charge_microusd = 0, billing_state = 'none',
            lease_expires_at = null, completed_at = now()
      where id = $3 and run_id = $1 and user_id = $2 and lease_token = $4::uuid
        and status = 'in_progress'`,
    [
      key.runId,
      key.userId,
      task.taskId,
      task.leaseToken,
      result.output,
      JSON.stringify(result.structured),
      result.id,
    ],
  );
  if (updated > 0) await touchCouncil(db, key);
  return updated > 0;
}

export interface UnsettledAnswer {
  taskId: string;
  kind: string;
  hold: CouncilHold;
  usage: ObservedProviderUsage;
}

/** Answers that are stored and paid for in the council, but not yet in the ledger. */
export async function listUnsettledAnswers(
  db: DatabaseAdapter,
  key: CouncilKey,
): Promise<UnsettledAnswer[]> {
  const rows = await db.query<{ id: string; kind: string; usage: Record<string, unknown> }>(
    `select id, kind, usage from public.council_tasks
      where run_id = $1 and user_id = $2 and billing_state = 'answered'`,
    [key.runId, key.userId],
  );
  return rows.flatMap((row) => {
    const hold = HoldSchema.safeParse(row.usage['hold']);
    const observed = row.usage['observed'];
    if (!hold.success || !observed || typeof observed !== 'object') return [];
    return [
      {
        taskId: row.id,
        kind: row.kind,
        hold: hold.data,
        usage: observed as ObservedProviderUsage,
      },
    ];
  });
}
