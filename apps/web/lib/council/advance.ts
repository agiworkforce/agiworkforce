import 'server-only';

import { randomUUID } from 'node:crypto';

import type {
  CouncilHoldReason,
  CouncilOutcome,
  CouncilStage,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { AGENT_EVENT_SCHEMA_VERSION, TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';

import { logger } from '@/lib/logger';
import {
  appendCloudAgentEvents,
  takeCloudAgentRunSteers,
  transitionCloudAgentRun,
} from '@/lib/services/cloud-agent-run-service';
import { recordCloudAgentRunAlive } from '@/lib/services/cloud-agent-run-liveness';

import { readCouncilAccess } from './access';
import { finalMessageText, writeCouncilMessage } from './finish';
import { planCouncil, type CouncilStep } from './planner';
import { plannerEnv, readCouncilModels } from './resources';
import { settleCouncilAnswers, type CouncilTaskReport } from './run-task';
import { readCouncilSettings } from './settings';
import type { CouncilState } from './state';
import { loadCouncil, parkCouncilRun, saveCouncilMove, type CouncilKey } from './store';
import { listUnsettledAnswers } from './task-store';

/** What the workflow does next. Ids only: the council itself never leaves the database. */
export type CouncilDirective =
  | { kind: 'run'; taskIds: string[] }
  | { kind: 'wait'; ms: number }
  /** Over, held for the person, or driven by another workflow now. */
  | { kind: 'stop' };

const STAGE_TEXT: Readonly<Record<CouncilStage, string>> = {
  plan: 'Planning the work',
  challenge: 'Challenging the plan',
  work: 'Preparing the material',
  respond: 'Answering independently',
  review: 'Criticising the answers',
  revise: 'Correcting the answers',
  decide: 'Writing the final answer',
  verify: 'Checking the final answer',
  done: 'Finished',
};

const RUN_STATE: Readonly<
  Record<CouncilOutcome, 'completed' | 'partial' | 'failed' | 'cancelled'>
> = { completed: 'completed', partial: 'partial', failed: 'failed', cancelled: 'cancelled' };

/** Stops the clock while nobody works. */
function rest(state: CouncilState, now: number): void {
  if (state.workingSince !== null) state.activeMs += Math.max(0, now - state.workingSince);
  state.workingSince = null;
}

function hold(state: CouncilState, reason: CouncilHoldReason, message: string, now: number): void {
  state.holdReason = reason;
  state.holdMessage = message;
  rest(state, now);
}

/**
 * The one writer of a council. Decides the next step under a lock on the
 * council’s row and stores it before anything is started, so a repeated or
 * raced step finds what the first one decided.
 */
export async function advanceCouncil(input: {
  db: DatabaseAdapter;
  key: CouncilKey;
  launchId: string;
  reports: readonly CouncilTaskReport[];
}): Promise<CouncilDirective> {
  const { db, key, launchId, reports } = input;
  const access = await readCouncilAccess({ db, ...key });
  const settings = await readCouncilSettings();
  const { models } = await readCouncilModels({ db, ...key, planTier: access.planTier });
  const limited = reports.find((report) => report.outcome === 'usage_limit');

  const decided = await db.transaction(async (tx) => {
    const before = await loadCouncil(tx, key, { lock: true });
    if (!before || before.launchId !== launchId) return null;
    const now = Date.now();
    if (before.outcome !== null) return { before, after: before, step: null };

    const after = structuredClone(before);
    // Written to the task from an app without a council screen: said to everyone.
    for (const steer of await takeCloudAgentRunSteers(tx, key)) {
      after.messages.push({
        id: randomUUID(),
        kind: 'instruction',
        author: 'person',
        fromAgentId: null,
        toAgentId: null,
        team: null,
        taskId: null,
        body: steer.text,
        handled: false,
        createdAt: now + after.messages.length,
      });
    }
    let step: CouncilStep;
    if (TERMINAL_AGENT_TASK_STATES.has(before.runState)) {
      // Ended from outside: stopped while it was held, or swept after its worker went silent.
      step = { kind: 'end', outcome: before.runState === 'cancelled' ? 'cancelled' : 'failed' };
    } else if (!access.allowed && !before.cancelRequested) {
      hold(after, 'usage_limit', access.message, now);
      step = { kind: 'hold', reason: 'usage_limit', message: access.message };
    } else if (limited?.outcome === 'usage_limit' && !before.cancelRequested) {
      step = { kind: 'hold', reason: 'usage_limit', message: limited.message };
    } else {
      const move = planCouncil(
        { ...after, workingSince: after.workingSince ?? now },
        plannerEnv({ models, settings, planTier: access.planTier, now }),
      );
      Object.assign(after, move.state);
      step = move.step;
    }
    if (step.kind === 'hold') hold(after, step.reason, step.message, now);
    if (step.kind === 'end') {
      after.outcome = step.outcome;
      after.stage = 'done';
      after.holdReason = null;
      after.holdMessage = null;
      rest(after, now);
      for (const task of after.tasks) {
        if (task.status === 'completed' || task.status === 'failed') continue;
        if (task.status === 'under_review') task.status = 'completed';
        else if (task.status !== 'cancelled' && task.status !== 'skipped')
          task.status = 'cancelled';
        task.completedAt ??= now;
      }
    }
    await saveCouncilMove(tx, before, after);
    return { before, after, step };
  });
  if (!decided) return { kind: 'stop' };

  const { before, after, step } = decided;
  await settleCouncilAnswers(db, key, await listUnsettledAnswers(db, key), after.conversationId);
  if (after.outcome !== null) {
    await closeCouncil(db, key, after);
    return { kind: 'stop' };
  }
  if (before.stage !== after.stage) await tellStage(db, key, after.stage);
  if (step?.kind === 'hold') {
    await writeCouncilMessage(db, key, after, 'paused');
    await parkCouncilRun(db, key);
    return { kind: 'stop' };
  }
  await recordCloudAgentRunAlive(db, key);
  if (step?.kind === 'run') return { kind: 'run', taskIds: step.taskIds };
  if (step?.kind === 'wait') return { kind: 'wait', ms: step.ms };
  return { kind: 'stop' };
}

/** Puts the result in the chat and ends the run. Safe to repeat. */
export async function closeCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
): Promise<void> {
  const outcome = state.outcome;
  if (!outcome) return;
  await writeCouncilMessage(db, key, state, outcome);
  if (TERMINAL_AGENT_TASK_STATES.has(state.runState)) return;
  await tell(db, key, [{ type: 'text-delta', delta: finalMessageText(state) }]).catch(
    (error: unknown) => {
      logger.warn(
        { error, runId: key.runId },
        '[council] the answer was not added to the run journal',
      );
    },
  );
  await transitionCloudAgentRun(db, {
    userId: key.userId,
    runId: key.runId,
    state: RUN_STATE[outcome],
  });
}

async function tellStage(db: DatabaseAdapter, key: CouncilKey, stage: CouncilStage): Promise<void> {
  try {
    await tell(db, key, [
      {
        type: 'progress-update',
        progressId: `council:${stage}`,
        summary: STAGE_TEXT[stage],
        status: 'running',
      } as AgentEvent,
    ]);
  } catch (error) {
    // Other apps read progress from the journal. The council does not depend on it.
    logger.warn({ error, runId: key.runId }, '[council] progress was not added to the run journal');
  }
}

async function tell(
  db: DatabaseAdapter,
  key: CouncilKey,
  events: readonly AgentEvent[],
): Promise<void> {
  const [row] = await db.query<{ last_event_sequence: number | string }>(
    `select last_event_sequence from public.cloud_agent_runs
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid`,
    [key.runId, key.userId, key.organizationId],
  );
  if (!row) return;
  const first = Number(row.last_event_sequence) + 1;
  const now = Date.now();
  const envelopes = events.map((event, index): AgentEventEnvelope => ({
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: key.runId,
    turnId: key.runId,
    sequence: first + index,
    emittedAtMs: now,
    event,
  }));
  await appendCloudAgentEvents(db, { userId: key.userId, runId: key.runId, envelopes });
}

/**
 * Writes the end of a council whose run ended without it: one stopped while it
 * was held, or swept after its worker went silent. Nothing else would tell the
 * chat. Null when there is nothing to write.
 */
export async function reconcileCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
): Promise<CouncilState | null> {
  const ended = await db.transaction(async (tx) => {
    const before = await loadCouncil(tx, key, { lock: true });
    if (!before || before.outcome !== null) return null;
    if (!TERMINAL_AGENT_TASK_STATES.has(before.runState)) return null;
    const after = structuredClone(before);
    after.outcome = before.runState === 'cancelled' ? 'cancelled' : 'failed';
    after.stage = 'done';
    after.holdReason = null;
    after.holdMessage = null;
    rest(after, Date.now());
    if (after.outcome === 'failed') {
      after.limitations.push({
        text: 'The council was interrupted before it finished. Continue it to go on from here.',
        material: true,
      });
    }
    for (const task of after.tasks) {
      if (['pending', 'assigned', 'in_progress', 'blocked'].includes(task.status)) {
        task.status = 'cancelled';
        task.completedAt ??= Date.now();
      } else if (task.status === 'under_review') task.status = 'completed';
    }
    await saveCouncilMove(tx, before, after);
    return after;
  });
  if (!ended) return null;
  await settleCouncilAnswers(db, key, await listUnsettledAnswers(db, key), ended.conversationId);
  await writeCouncilMessage(db, key, ended, ended.outcome ?? 'failed');
  return ended;
}
