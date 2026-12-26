import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { admitResumedTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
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
const WAITS_AFTER_FAILURE = 'The council could not go on. Resume it to try again.';

/** Whether another council works in the chat now. One that is held does not. */
export async function anotherCouncilWorks(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    conversationId: string;
    except?: string;
  },
): Promise<boolean> {
  const [row] = await db.query<{ id: string }>(
    `select run.id from public.cloud_agent_runs run
      where run.user_id = $1 and run.conversation_id = $2
        and run.organization_id is not distinct from $3::uuid
        and starts_with(run.request_id, $4)
        and run.completed_at is null and run.cancellation_requested_at is null
        and run.state <> 'paused' and ($5::uuid is null or run.id <> $5::uuid)
      limit 1`,
    [
      input.userId,
      input.conversationId,
      input.organizationId,
      COUNCIL_REQUEST_PREFIX,
      input.except ?? null,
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
 * Both happen in one transaction with what is read here, so a council that is
 * just being held cannot miss it.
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
    if ((await change(tx, state)) === 'keep') return null;
    if (state.runState !== 'paused') {
      if (state.pauseRequested) await withdrawCloudAgentRunPauseRequest(tx, key);
      return null;
    }
    // Somebody else woke or stopped it first.
    if (!(await unparkCouncilRun(tx, key))) return null;
    return { state, launchId: await relaunchCouncil(tx, key) };
  });
  if (!woken) return;

  const { state, launchId } = woken;
  const back = {
    reason: state.holdReason ?? ('person' as const),
    message: state.holdMessage ?? WAITS_AFTER_FAILURE,
  };
  const turn = await admitResumedTurn(db, { userId: key.userId, runId: key.runId, planTier });
  const crowded =
    state.conversationId !== null &&
    (await anotherCouncilWorks(db, {
      ...key,
      conversationId: state.conversationId,
      except: key.runId,
    }));
  if (!turn.admitted || crowded) {
    await holdAgain(db, key, back);
    throw createError.conflict(crowded ? COUNCIL_ALREADY_WORKS : PLAN_IS_BUSY).asUserSafe();
  }
  // Before the start: a council that is held again at once must have the last word.
  await writeCouncilMessage(db, key, state, 'running');
  try {
    await launchCouncil(db, key, launchId);
  } catch (error) {
    logger.error({ error, runId: key.runId }, '[council] a council could not be resumed');
    await holdAgain(db, key, back);
    await writeCouncilMessage(db, key, state, 'paused');
    throw createError.serviceUnavailable(NOT_STARTED).asUserSafe();
  }
}
