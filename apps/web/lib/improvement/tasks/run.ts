import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  type ImprovementTaskState,
  type RunnerFinishRequest,
  type RunnerHeartbeatRequest,
  type RunnerHeartbeatResponse,
  type RunnerStepRequest,
} from '@agiworkforce/cloud-contracts/improvement';
import { riskNow } from '@agiworkforce/cloud-contracts/improvement-risk';

import { readAgentPolicy } from '../agents/agent-service';
import type { ImprovementAgentKey } from '../agents/catalog';
import { pausedAreasOf, readPausedAreas } from '../delivery/areas';
import {
  ENGINE_ACTOR,
  recordIssueEvent,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';
import { improvementEngineOn } from '../settings';

import { ImprovementTaskNotFoundError } from './errors';
import {
  ENGINE_ID,
  TASK_LEASE_SECONDS,
  TASK_MAX_MINUTES,
  TASK_OVERTIME_MINUTES,
  TASK_STEPS_MAX,
} from './limits';
import { startNeedsApproval } from './queue';
import { applyFixResult, applyInvestigation, keepPullRequest, type TaskEnd } from './results';
import { safeTail, safeText, safeTextOrNull } from './safe-text';
import { lockTask, returnIssue, settleTask, type TaskRecord } from './store';

const LEASE_LOST: RunnerHeartbeatResponse = {
  stop: true,
  reason: 'This task is no longer yours. Stop and discard what you have.',
};

function overtimeMinutes(kind: TaskRecord['kind']): number {
  return TASK_MAX_MINUTES[kind] + TASK_OVERTIME_MINUTES;
}

async function lockLeasedTask(
  tx: DatabaseAdapter,
  taskId: string,
  leaseToken: string,
): Promise<{ task: TaskRecord; issue: IssueRecord } | null> {
  const [known] = await tx.query<{ kind: TaskRecord['kind'] }>(
    'select kind from public.improvement_tasks where id = $1::uuid',
    [taskId],
  );
  if (!known) throw new ImprovementTaskNotFoundError(taskId);
  const locked = await lockTask(tx, taskId, overtimeMinutes(known.kind));
  return locked.task.state === 'running' && locked.task.leaseToken === leaseToken ? locked : null;
}

interface Stop {
  readonly state: 'cancelled' | 'failed';
  readonly reason: string;
  /** Set when the engine stopped it, so the planner may start it again when the cause is gone. */
  readonly stoppedBy?: string;
}

/** Why a running task has to end now, or null. */
async function stopReason(
  tx: DatabaseAdapter,
  task: TaskRecord,
  issue: IssueRecord,
  spentMicrousd: number,
  engineOn: boolean,
): Promise<Stop | null> {
  if (task.cancelRequestedAt) return { state: 'cancelled', reason: 'The task was cancelled.' };
  if (!engineOn) {
    return {
      state: 'cancelled',
      reason: 'The product improvement engine was switched off.',
      stoppedBy: ENGINE_ID,
    };
  }
  const working = task.kind === 'fix' ? 'in_progress' : 'investigating';
  if (issue.status !== working) {
    return {
      state: 'cancelled',
      reason: 'The problem moved on while the task was running.',
      stoppedBy: ENGINE_ID,
    };
  }
  if (spentMicrousd > task.budgetMicrousd) {
    return { state: 'failed', reason: 'The task spent more than its budget.' };
  }
  if (task.overtime) return { state: 'failed', reason: 'The task ran longer than it may.' };
  // It was started and described to the runner as an ordinary problem, which it no longer is.
  if (task.kind === 'fix' && (await startNeedsApproval(tx, issue.id, riskNow('low', issue.kind)))) {
    return {
      state: 'cancelled',
      reason: 'The problem turned out to need approval before a fix may start.',
      stoppedBy: ENGINE_ID,
    };
  }
  const agent = await readAgentPolicy(tx, task.agent as ImprovementAgentKey);
  if (!agent.enabled) {
    return {
      state: 'cancelled',
      reason: 'The AI employee doing this was switched off.',
      stoppedBy: ENGINE_ID,
    };
  }
  const paused = pausedAreasOf(issue, await readPausedAreas(tx));
  if (paused.length > 0) {
    return {
      state: 'cancelled',
      reason: `Autonomous work was stopped in ${paused.join(', ')}.`,
      stoppedBy: ENGINE_ID,
    };
  }
  return null;
}

async function endTask(
  tx: DatabaseAdapter,
  locked: { task: TaskRecord; issue: IssueRecord },
  end: TaskEnd & { spentMicrousd: number; stoppedBy?: string },
  actor: IssueActor,
): Promise<void> {
  const { task, issue } = locked;
  await settleTask(tx, task.id, {
    state: end.state,
    reason: end.reason,
    spentMicrousd: end.spentMicrousd,
    result: end.result ?? null,
    stoppedBy: end.stoppedBy ?? null,
  });
  if (end.state !== 'succeeded') {
    await returnIssue(tx, {
      issue,
      kind: task.kind,
      actor,
      note: end.reason ?? 'The task ended without a result.',
    });
  }
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'task_ended',
    actor,
    note: end.reason,
    detail: {
      taskId: task.id,
      task: task.kind,
      attempt: task.attempt,
      state: end.state,
      ...(end.detail ?? {}),
    },
  });
}

function runnerActor(task: TaskRecord): IssueActor {
  return task.runnerId ? { kind: 'runner', id: task.runnerId } : ENGINE_ACTOR;
}

/**
 * Renews a lease, or tells the runner to stop. A model call may be in progress whose cost
 * nobody knows yet, so a stopped task keeps running here until its runner hands in the whole
 * sum, or until its lease, which is not renewed any more, ends. The spend it reports only ever
 * goes up, so a repeated or late heartbeat cannot give budget back.
 */
export async function heartbeatTask(
  db: DatabaseAdapter,
  taskId: string,
  body: RunnerHeartbeatRequest,
): Promise<RunnerHeartbeatResponse> {
  const engineOn = await improvementEngineOn(db);
  return db.transaction(async (tx) => {
    const locked = await lockLeasedTask(tx, taskId, body.leaseToken);
    if (!locked) return LEASE_LOST;
    const { task, issue } = locked;
    const spentMicrousd = Math.max(task.spentMicrousd, body.spentMicrousd);
    const stop = await stopReason(tx, task, issue, spentMicrousd, engineOn);
    await tx.execute(
      `update public.improvement_tasks
          set spent_microusd = $2,
              lease_expires_at = case when $4 then lease_expires_at
                                      else now() + make_interval(secs => $3::int) end,
              cancel_requested_at = case when $5::text is null then cancel_requested_at
                                         else coalesce(cancel_requested_at, now()) end,
              cancel_requested_by = coalesce(cancel_requested_by, $5::text)
        where id = $1::uuid`,
      [task.id, spentMicrousd, TASK_LEASE_SECONDS, stop !== null, stop?.stoppedBy ?? null],
    );
    return { stop: stop !== null, reason: stop?.reason ?? null };
  });
}

export interface StepOutcome extends RunnerHeartbeatResponse {
  /** False when the lease was no longer this runner's: the step was not stored. */
  readonly recorded: boolean;
}

const STEP_SUMMARY_MAX = 600;
const STEP_COMMAND_MAX = 1_000;
const STEP_OUTPUT_MAX = 4_000;

/**
 * Stores what a runner ran and what came back. The text comes from commands and models, so
 * it is cleared of secrets and cut first. A step sent again after a lost answer is stored
 * once.
 */
export async function recordTaskStep(
  db: DatabaseAdapter,
  taskId: string,
  body: RunnerStepRequest,
): Promise<StepOutcome> {
  return db.transaction(async (tx) => {
    const locked = await lockLeasedTask(tx, taskId, body.leaseToken);
    if (!locked) return { ...LEASE_LOST, recorded: false };
    const summary = safeText(body.summary, STEP_SUMMARY_MAX) || body.step;
    await tx.execute(
      `insert into public.improvement_task_steps
         (task_id, step, state, summary, command, exit_code, duration_ms, cost_microusd, output_tail)
       select $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::int, $7::int, $8::bigint, $9::text
        where (select count(*) from public.improvement_task_steps where task_id = $1::uuid) < ${TASK_STEPS_MAX}
          and not exists (
            select 1 from (
              select step, state, summary, duration_ms from public.improvement_task_steps
               where task_id = $1::uuid order by id desc limit 1) last
             where last.step = $2 and last.state = $3 and last.summary = $4 and last.duration_ms = $7)`,
      [
        locked.task.id,
        body.step,
        body.state,
        summary,
        safeTextOrNull(body.command, STEP_COMMAND_MAX),
        body.exitCode ?? null,
        body.durationMs,
        body.costMicrousd ?? 0,
        safeTail(body.outputTail, STEP_OUTPUT_MAX),
      ],
    );
    const cancelled = locked.task.cancelRequestedAt !== null;
    return {
      recorded: true,
      stop: cancelled,
      reason: cancelled ? 'The task was cancelled.' : null,
    };
  });
}

export interface FinishOutcome {
  /** False when the lease was no longer this runner's: nothing it sent was used. */
  readonly accepted: boolean;
  readonly state: ImprovementTaskState;
}

/**
 * What a runner says about a task that was taken from it. Its result is too late to count. Its
 * money was spent and its pull request is open all the same, so both go on record, once.
 */
async function takeLate(
  tx: DatabaseAdapter,
  task: TaskRecord,
  issue: IssueRecord,
  body: RunnerFinishRequest,
): Promise<void> {
  if (task.state !== 'failed' && task.state !== 'cancelled') return;
  await tx.execute(
    `update public.improvement_tasks set spent_microusd = greatest(spent_microusd, $2::bigint)
      where id = $1::uuid`,
    [task.id, body.spentMicrousd],
  );
  if (body.outcome !== 'fixed' || task.kind !== 'fix') return;
  const known = await tx.query(
    `select 1 from public.improvement_fixes where pull_request_number = $1
     union all
     select 1 from public.improvement_tasks where id = $2::uuid and failure_reason like $3`,
    [body.result.pullRequest.number, task.id, `%pull request ${body.result.pullRequest.number}.%`],
  );
  if (known.length > 0) return;
  const note = await keepPullRequest(tx, task, issue, body.result);
  await tx.execute(
    `update public.improvement_tasks
        set failure_reason = left(concat_ws(' ', failure_reason, $2::text), 600)
      where id = $1::uuid`,
    [task.id, safeText(note, 400)],
  );
}

/**
 * Takes a runner's result. It counts only while the runner still holds the lease and the
 * task was not stopped in the meantime. A stopped task ends here, with all it spent.
 */
export async function finishTask(
  db: DatabaseAdapter,
  taskId: string,
  body: RunnerFinishRequest,
): Promise<FinishOutcome> {
  const engineOn = await improvementEngineOn(db);
  return db.transaction(async (tx) => {
    const locked = await lockLeasedTask(tx, taskId, body.leaseToken);
    if (!locked) {
      const { task, issue } = await lockTask(tx, taskId);
      if (task.leaseToken === body.leaseToken) await takeLate(tx, task, issue, body);
      return { accepted: false, state: task.state };
    }
    const { task, issue } = locked;
    const spentMicrousd = Math.max(task.spentMicrousd, body.spentMicrousd);
    // Work that is already done is not thrown away for its last cent or minute, so only a
    // stop someone or something else decided counts here.
    const stop = await stopReason(
      tx,
      { ...task, overtime: false },
      issue,
      Math.min(spentMicrousd, task.budgetMicrousd),
      engineOn,
    );
    if (stop) {
      // A stop decided earlier is best told by what the runner was told then.
      const told = task.cancelRequestedAt && body.outcome === 'failed' ? body.reason : stop.reason;
      const kept =
        body.outcome === 'fixed' && task.kind === 'fix'
          ? await keepPullRequest(tx, task, issue, body.result)
          : '';
      await endTask(
        tx,
        locked,
        { ...stop, reason: `${told} ${kept}`.trim(), spentMicrousd },
        ENGINE_ACTOR,
      );
      return { accepted: false, state: stop.state };
    }
    const end = await resultOf(tx, task, issue, body);
    await endTask(tx, locked, { ...end, spentMicrousd }, runnerActor(task));
    return { accepted: true, state: end.state };
  });
}

async function resultOf(
  tx: DatabaseAdapter,
  task: TaskRecord,
  issue: IssueRecord,
  body: RunnerFinishRequest,
): Promise<TaskEnd> {
  if (body.outcome === 'failed') {
    return { state: body.blocked ? 'blocked' : 'failed', reason: body.reason };
  }
  if (body.outcome === 'investigated' && task.kind === 'investigate') {
    return applyInvestigation(tx, task, issue, body.result);
  }
  if (body.outcome === 'fixed' && task.kind === 'fix') {
    return applyFixResult(tx, task, issue, body.result);
  }
  return { state: 'failed', reason: 'The runner sent the result of another kind of task.' };
}
