import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { admitResumedTurnWithin } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withdrawCloudAgentRunPauseRequest } from '@/lib/services/cloud-agent-run-service';
import { startCouncilWorkflow } from '@/lib/workflows/start-council-workflow';

import { writeCouncilMessage } from './finish';
import { COUNCIL_REQUEST_PREFIX } from './run-id';
import type { CouncilState } from './state';
import {
  holdAgain,
  loadCouncil,
  relaunchCouncil,
  unparkCouncilRun,
  type CouncilKey,
} from './store';

/** Hands councils to their workflow: a new one, one that was held, and one whose start was lost. */

export const COUNCIL_ALREADY_WORKS =
  'A council is already working in this chat. Wait for it, or stop it first.';
export const PLAN_IS_BUSY =
  'Your plan’s other work is still running. Wait for some of it to finish, then start the council.';
const NOT_STARTED = 'The council could not go on just now. Try again in a moment.';
export const WAITS_AFTER_FAILURE = 'The council could not go on. Resume it to try again.';

/** Whether another council works in the chat now. One that is held does not. */
export async function anotherCouncilWorks(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    conversationId: string;
    except?: string;
    /** The request that asks, whose own council is not another one. */
    requestId?: string;
  },
): Promise<boolean> {
  const [row] = await db.query<{ id: string }>(
    `select run.id from public.cloud_agent_runs run
      where run.user_id = $1 and run.conversation_id = $2
        and run.organization_id is not distinct from $3::uuid
        and starts_with(run.request_id, $4)
        and run.completed_at is null and run.cancellation_requested_at is null
        and run.state <> 'paused' and ($5::uuid is null or run.id <> $5::uuid)
        and ($6::text is null or run.request_id <> $6::text)
      limit 1`,
    [
      input.userId,
      input.conversationId,
      input.organizationId,
      COUNCIL_REQUEST_PREFIX,
      input.except ?? null,
      input.requestId ?? null,
    ],
  );
  return row !== undefined;
}

/**
 * Starts the workflow of a council that is not held. A start that fails is tried
 * once more under a new launch id, so one that did begin without being heard
 * gives way to the second.
 */
export async function launchCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  launchId: string,
): Promise<void> {
  try {
    await startCouncilWorkflow(db, { ...key, launchId });
  } catch (error) {
    logger.warn({ error, runId: key.runId }, '[council] a workflow did not start; trying again');
    await startCouncilWorkflow(db, { ...key, launchId: await relaunchCouncil(db, key) });
  }
}

/**
 * Changes a council under its lock and, where the change lets it go on, wakes it.
 * All of it happens in one transaction with what is read here, so a council that is
 * just being held cannot miss it, and a press that is refused changes nothing. A
 * council that should be working and that no workflow has is started again.
 */
export async function changeCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  planTier: string,
  change: (tx: DatabaseAdapter, state: CouncilState) => Promise<'wake' | 'keep'>,
): Promise<void> {
  const woken = await db.transaction(async (tx) => {
    const state = await loadCouncil(tx, key, { lock: true });
    if (!state) throw createError.notFound('Council not found');
    const wakes = (await change(tx, state)) === 'wake';
    const held = state.runState === 'paused';
    if (!wakes && (held || state.driven)) return null;
    if (!held) {
      if (wakes && state.pauseRequested) await withdrawCloudAgentRunPauseRequest(tx, key);
      if (state.driven) return null;
    } else if (!(await unparkCouncilRun(tx, key))) {
      // Somebody else woke or stopped it first.
      return null;
    }
    const turn = await admitResumedTurnWithin(tx, {
      userId: key.userId,
      runId: key.runId,
      planTier,
    });
    if (!turn.admitted) throw createError.conflict(PLAN_IS_BUSY).asUserSafe();
    const { conversationId } = state;
    if (
      conversationId &&
      (await anotherCouncilWorks(tx, { ...key, conversationId, except: key.runId }))
    ) {
      throw createError.conflict(COUNCIL_ALREADY_WORKS).asUserSafe();
    }
    return { state, launchId: await relaunchCouncil(tx, key) };
  });
  if (woken) await handOver(db, key, woken.state, woken.launchId);
}

/** Gives a council that was made to work to the engine. One that cannot start is held as it was. */
export async function handOver(
  db: DatabaseAdapter,
  key: CouncilKey,
  before: CouncilState,
  launchId: string,
): Promise<void> {
  try {
    // Before the start: a council that is held again at once must have the last word.
    await writeCouncilMessage(db, key, before, 'running');
    await launchCouncil(db, key, launchId);
  } catch (error) {
    logger.error({ error, runId: key.runId }, '[council] a council could not be handed over');
    await holdAgain(db, key, before, {
      reason: before.holdReason ?? 'person',
      message: before.holdMessage ?? WAITS_AFTER_FAILURE,
    });
    await writeCouncilMessage(db, key, before, 'paused');
    throw createError.serviceUnavailable(NOT_STARTED).asUserSafe();
  }
}
