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
import { moderateManagedPrompt } from '@/lib/moderation';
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
import { endLostCalls, settleCouncilAnswers, type CouncilTaskReport } from './run-task';
import { readCouncilSettings } from './settings';
import { hasResult, type CouncilState } from './state';
import { loadCouncil, markClosed, parkCouncilRun, saveCouncilMove, type CouncilKey } from './store';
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

const STEER_REFUSED = 'A message you sent was not used, because it is not allowed by our policy.';

const OUTCOME_TEXT: Readonly<Record<CouncilOutcome, string>> = {
  completed: 'The council has an answer.',
  partial: 'The council has an answer, with gaps.',
  failed: 'The council could not finish.',
  cancelled: 'The council was stopped.',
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
  const [run] = await db.query<{ conversation_id: string | null }>(
    `select conversation_id from public.cloud_agent_runs
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid`,
    [key.runId, key.userId, key.organizationId],
  );
  const { choices } = await readCouncilModels({
    db,
    ...key,
    conversationId: run?.conversation_id ?? null,
    planTier: access.planTier,
  });
  const limited = reports.find((report) => report.outcome === 'usage_limit');

  const decided = await db.transaction(async (tx) => {
    const before = await loadCouncil(tx, key, { lock: true });
    if (!before || before.launchId !== launchId) return null;
    const now = Date.now();
    if (before.outcome !== null) return { before, after: before, step: null };
    // This step ran before and did not hear it: the council was held, and nobody woke it since.
    if (before.runState === 'paused' && before.holdReason) {
      const { holdReason: reason, holdMessage } = before;
      const step: CouncilStep = { kind: 'hold', reason, message: holdMessage ?? '' };
      return { before, after: before, step };
    }

    const after = structuredClone(before);
    // Written to the task from an app without a council screen: said to everyone.
    for (const steer of await takeCloudAgentRunSteers(tx, key)) {
      if (!moderateManagedPrompt({ userId: key.userId, segments: [steer.text] }).allowed) {
        after.limitations.push({ text: STEER_REFUSED, material: false });
        continue;
      }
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
      step = { kind: 'end', outcome: wasStopped(before) ? 'cancelled' : 'failed' };
    } else if (!access.allowed && !before.cancelRequested) {
      hold(after, 'usage_limit', access.message, now);
      step = { kind: 'hold', reason: 'usage_limit', message: access.message };
    } else if (limited?.outcome === 'usage_limit' && !before.cancelRequested) {
      step = { kind: 'hold', reason: 'usage_limit', message: limited.message };
    } else {
      const move = planCouncil(
        { ...after, workingSince: after.workingSince ?? now },
        plannerEnv({ models: choices, settings, planTier: access.planTier, now }),
      );
      Object.assign(after, move.state);
      step = move.step;
    }
    if (step.kind === 'hold') {
      // Held and parked together, so nobody can act on a hold that is not yet one. A stop that
      // came in between finds a council that ends.
      if (await parkCouncilRun(tx, key)) hold(after, step.reason, step.message, now);
      else step = { kind: 'end', outcome: 'cancelled' };
    }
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
      takeWrittenAnswer(after);
    }
    await saveCouncilMove(tx, before, after);
    return { before, after, step };
  });
  if (!decided) return { kind: 'stop' };

  const { before, after, step } = decided;
  await settleCouncilAnswers(db, key, await listUnsettledAnswers(db, key), after.conversationId);
  if (after.outcome !== null) {
    await endLostCalls(db, key);
    await closeCouncil(db, key, after);
    return { kind: 'stop' };
  }
  if (before.stage !== after.stage) await tellStage(db, key, after.stage);
  if (step?.kind === 'hold') {
    await writeCouncilMessage(db, key, after, 'paused');
    return { kind: 'stop' };
  }
  await recordCloudAgentRunAlive(db, key);
  if (step?.kind === 'run') return { kind: 'run', taskIds: step.taskIds };
  if (step?.kind === 'wait') return { kind: 'wait', ms: step.ms };
  return { kind: 'stop' };
}

/**
 * Puts the result in the chat and ends the run. Safe to repeat: the text and the
 * end of the run are journalled together, so a run that has ended has both.
 */
export async function closeCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
): Promise<void> {
  const outcome = state.outcome;
  if (!outcome) return;
  await writeCouncilMessage(db, key, state, outcome);
  if (!(await endIsTold(db, key))) {
    try {
      await tell(db, key, [
        { type: 'text-delta', delta: finalMessageText(state) },
        {
          type: 'task-state-changed',
          taskId: key.runId,
          state: RUN_STATE[outcome],
          previousState: state.runState,
          summary: OUTCOME_TEXT[outcome],
        },
      ]);
    } catch (error) {
      logger.warn(
        { error, runId: key.runId },
        '[council] the end was not added to the run journal',
      );
      if (!TERMINAL_AGENT_TASK_STATES.has(state.runState)) {
        await transitionCloudAgentRun(db, {
          userId: key.userId,
          runId: key.runId,
          state: RUN_STATE[outcome],
        });
      }
    }
  }
  if (state.runState === 'archived') {
    // The end of a run is told as its state. The person had put this one away.
    await transitionCloudAgentRun(db, { ...key, state: 'archived' });
  }
  await markClosed(db, key);
}

/**
 * Whether the run’s journal says how it ended. One stopped while it was held is over
 * without having said so, and an archived task is restored to what its journal says.
 */
async function endIsTold(db: DatabaseAdapter, key: CouncilKey): Promise<boolean> {
  const [row] = await db.query<{ told: boolean }>(
    `select exists (
       select 1 from public.cloud_agent_events
        where run_id = $1 and user_id = $2 and event_type = 'task-state-changed'
          and envelope -> 'event' ->> 'state' = any($3::text[])
     ) as told`,
    [key.runId, key.userId, Object.values(RUN_STATE)],
  );
  return row?.told === true;
}

/**
 * A final answer that was written while the council was being ended is paid for, and the person’s.
 * So is the start of one they had read when they stopped the council.
 */
function takeWrittenAnswer(state: CouncilState): void {
  if (state.answer !== null) return;
  const decisions = state.tasks.filter((task) => task.kind === 'decide');
  const written = decisions.filter(hasResult).at(-1);
  const begun =
    state.outcome === 'cancelled'
      ? decisions.findLast((task) => task.status === 'cancelled' && task.output !== '')
      : undefined;
  const kept = written ?? begun;
  if (!kept) return;
  state.answer = kept.output;
  state.limitations.push({
    text: written
      ? 'The council ended before this answer was checked.'
      : 'You stopped the council before this answer was finished.',
    material: false,
  });
}

/** Whether a run that is over was stopped by the person, whatever they did with it since. */
function wasStopped(state: CouncilState): boolean {
  return state.runState === 'cancelled' || state.cancelRequested;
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

/** Adds events to the run’s journal, which other apps and the notifications read. */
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
 * Tells the end of a council that nobody told: one stopped while it was held, one
 * swept after its worker went silent, or one whose result was stored just before
 * the chat could be written. Null when there is nothing to tell.
 */
export async function reconcileCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
): Promise<CouncilState | null> {
  const ended = await db.transaction(async (tx) => {
    const before = await loadCouncil(tx, key, { lock: true });
    if (!before || before.closed) return null;
    if (before.outcome !== null) return before;
    if (!TERMINAL_AGENT_TASK_STATES.has(before.runState)) return null;
    const after = structuredClone(before);
    after.outcome = wasStopped(before) ? 'cancelled' : 'failed';
    after.stage = 'done';
    after.holdReason = null;
    after.holdMessage = null;
    rest(after, Date.now());
    if (after.outcome === 'failed') {
      after.limitations.push({
        text: 'The council was interrupted. Continue to go on.',
        material: true,
      });
    }
    for (const task of after.tasks) {
      if (['pending', 'assigned', 'in_progress', 'blocked'].includes(task.status)) {
        task.status = 'cancelled';
        task.completedAt ??= Date.now();
      } else if (task.status === 'under_review') task.status = 'completed';
    }
    takeWrittenAnswer(after);
    await saveCouncilMove(tx, before, after);
    return after;
  });
  if (!ended) return null;
  await settleCouncilAnswers(db, key, await listUnsettledAnswers(db, key), ended.conversationId);
  await endLostCalls(db, key);
  await closeCouncil(db, key, ended);
  return ended;
}
