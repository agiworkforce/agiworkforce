import 'server-only';

import { randomUUID } from 'node:crypto';

import type { CloudAgentRun, CouncilAction } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getModelMetadataById, TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';

import { applySecretHandlingToTexts } from '@/app/api/llm/v1/chat/completions/lib/secret-handling-gate';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  cancelHumanHeldCloudAgentRun,
  createCloudAgentRun,
  getCloudAgentRun,
  requestCloudAgentRunCancellation,
  requestCloudAgentRunPause,
  withdrawCloudAgentRunPauseRequest,
} from '@/lib/services/cloud-agent-run-service';
import { startCouncilWorkflow } from '@/lib/workflows/start-council-workflow';

import { readCouncilAccess } from './access';
import { reconcileCouncil } from './advance';
import { limitToMicrousd } from './estimate';
import { writeCouncilMessage } from './finish';
import { readCouncilPayer } from './prepare';
import { COUNCIL_REQUEST_PREFIX, isCouncilRequestId } from './run-id';
import { readCouncilSettings } from './settings';
import { agentById, agentsWith, spentMicrousd, type CouncilState } from './state';
import {
  insertCouncil,
  insertMessage,
  insertTask,
  loadCouncil,
  parkCouncilRun,
  relaunchCouncil,
  setAgentControl,
  unparkCouncilRun,
  updateCouncilControls,
  type CouncilKey,
} from './store';

/** What a person does to a council while it works. Each leaves it in a state the engine reads next. */

const MOST_PERSON_MESSAGES = 50;

function refuse(message: string): never {
  throw createError.conflict(message).asUserSafe();
}

function assertOpen(state: CouncilState): void {
  if (state.outcome !== null || TERMINAL_AGENT_TASK_STATES.has(state.runState)) {
    refuse('This council has ended.');
  }
}

async function load(db: DatabaseAdapter, key: CouncilKey): Promise<CouncilState> {
  const state = await loadCouncil(db, key);
  if (!state) throw createError.notFound('Council not found');
  return state;
}

/** Sets a held council to work again under a new launch. One that is working is left to itself. */
export async function resumeCouncil(db: DatabaseAdapter, key: CouncilKey): Promise<void> {
  const state = await load(db, key);
  assertOpen(state);
  if (state.runState !== 'paused') {
    if (state.pauseRequested) await withdrawCloudAgentRunPauseRequest(db, key);
    return;
  }
  const launchId = await db.transaction(async (tx) =>
    (await unparkCouncilRun(tx, key)) ? relaunchCouncil(tx, key) : null,
  );
  // Somebody else resumed or stopped it first.
  if (!launchId) return;
  try {
    await startCouncilWorkflow(db, { ...key, launchId });
  } catch (error) {
    logger.error({ error, runId: key.runId }, '[council] a council could not be resumed');
    await parkCouncilRun(db, key);
    throw createError
      .serviceUnavailable('The council could not go on just now. Try again in a moment.')
      .asUserSafe();
  }
  await writeCouncilMessage(db, key, state, 'running');
}

/**
 * Resume as the task list of every app sends it, for a run that is a council.
 * Null for any other run, which is resumed the way it was paused.
 */
export async function resumeCouncilRun(
  db: DatabaseAdapter,
  input: CouncilKey & { guidance?: string },
): Promise<CloudAgentRun | null> {
  const key = { runId: input.runId, userId: input.userId, organizationId: input.organizationId };
  const before = await getCloudAgentRun(db, { ...key, limit: 1 });
  if (!before || !isCouncilRequestId(before.run.requestId)) return null;
  const access = await readCouncilAccess({ db, ...key });
  if (!access.allowed) refuse(access.message);
  if (input.guidance) {
    await say(db, key, await load(db, key), { agentId: null, body: input.guidance });
  }
  await resumeCouncil(db, key);
  return (await getCloudAgentRun(db, { ...key, limit: 1 }))?.run ?? before.run;
}

async function cancel(db: DatabaseAdapter, key: CouncilKey, state: CouncilState): Promise<void> {
  if (state.outcome !== null) return;
  await requestCloudAgentRunCancellation(db, key);
  if (state.runState !== 'paused') return;
  // Nobody drives a held council, so its end is written here.
  await cancelHumanHeldCloudAgentRun(db, key);
  await reconcileCouncil(db, key);
}

async function say(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  input: { agentId: string | null; body: string },
): Promise<void> {
  assertOpen(state);
  if (input.agentId !== null && !agentById(state, input.agentId)) {
    throw createError.notFound('This agent is not in the council');
  }
  if (
    state.messages.filter((message) => message.author === 'person').length >= MOST_PERSON_MESSAGES
  ) {
    refuse('This council has all the messages it can take.');
  }
  const secrets = await applySecretHandlingToTexts(key.userId, [input.body]);
  if (secrets.action === 'blocked') {
    throw createError
      .badRequest(
        'This was not sent because it appears to contain a secret, such as an API key or access token.',
      )
      .asUserSafe();
  }
  await db.transaction(async (tx) => {
    await insertMessage(tx, key, {
      id: randomUUID(),
      kind: 'instruction',
      author: 'person',
      fromAgentId: null,
      toAgentId: input.agentId,
      team: null,
      taskId: null,
      body: secrets.texts[0] ?? input.body,
      handled: false,
      createdAt: Date.now(),
    });
    await updateCouncilControls(tx, key, {});
  });
}

async function setLimit(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  spend: Extract<CouncilAction, { action: 'set_limit' }>['spend'],
): Promise<void> {
  assertOpen(state);
  const [{ payer }, settings] = await Promise.all([
    readCouncilPayer(db, key.userId),
    readCouncilSettings(),
  ]);
  const wanted = limitToMicrousd(spend, payer);
  if (wanted === null) {
    throw createError
      .badRequest('This limit does not fit how your usage is paid for. Set it again.')
      .asUserSafe();
  }
  const limit = Math.min(settings.runCeilingMicrousd, wanted);
  if (limit <= spentMicrousd(state)) {
    throw createError.badRequest('The council has already used more than that.').asUserSafe();
  }
  await updateCouncilControls(db, key, { spendLimitMicrousd: limit });
}

/**
 * Starts a new council that goes on from one that ended early. Every finished
 * result is carried over with what it cost already paid, so only what is missing
 * is worked on. The old one stays as it ended.
 */
async function continueCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
): Promise<string> {
  if (!canContinue(state)) refuse('This council has nothing left to go on with.');
  const [adjudicator] = agentsWith(state, 'adjudicator');
  if (!adjudicator || !state.conversationId) refuse('This council cannot go on.');
  const ended = await getCloudAgentRun(db, { ...key, limit: 1 });
  if (!ended) throw createError.notFound('Council not found');
  const run = await createCloudAgentRun(db, {
    userId: key.userId,
    // One continuation per ended council: a second press finds the first one.
    requestId: `${COUNCIL_REQUEST_PREFIX}continue-${key.runId}`,
    conversationId: state.conversationId,
    originSurface: ended.run.originSurface,
    workMode: 'agiwork',
    provider: getModelMetadataById(adjudicator.model)?.provider ?? 'council',
    model: adjudicator.model,
  });
  const next: CouncilKey = { ...key, runId: run.id };
  const agentIds = new Map(state.agents.map((agent) => [agent.id, randomUUID()] as const));
  const taskIds = new Map(state.tasks.map((task) => [task.id, randomUUID()] as const));
  const agentId = (id: string) => agentIds.get(id) ?? id;

  const created = await db.transaction(async (tx) => {
    const inserted = await insertCouncil(tx, {
      runId: run.id,
      userId: key.userId,
      userMessageId: state.userMessageId,
      assistantMessageId: state.assistantMessageId,
      continuedFromRunId: key.runId,
      objective: state.objective,
      contextText: state.contextText,
      config: state.config,
      estimate: state.estimate,
      funding: state.funding,
      spendLimitMicrousd: Math.max(1, state.spendLimitMicrousd - spentMicrousd(state)),
      agents: state.agents.map((agent) => ({
        ...agent,
        id: agentId(agent.id),
        parentId: agent.parentId ? agentId(agent.parentId) : null,
        control: 'active' as const,
      })),
    });
    if (!inserted) return false;
    for (const task of state.tasks) {
      if (task.status !== 'completed') continue;
      await insertTask(tx, next, {
        ...task,
        id: taskIds.get(task.id) ?? randomUUID(),
        agentId: agentId(task.agentId),
        dependsOn: task.dependsOn.flatMap((id) => taskIds.get(id) ?? []),
        reusedFrom: task.reusedFrom ?? task.id,
        // Paid for in the council it was made in, and never again.
        chargeMicrousd: 0,
        heldMicrousd: 0,
        billingState: 'none',
      });
    }
    for (const message of state.messages) {
      if (message.author !== 'person') continue;
      await insertMessage(tx, next, {
        ...message,
        id: randomUUID(),
        toAgentId: message.toAgentId ? agentId(message.toAgentId) : null,
        taskId: null,
        handled: true,
      });
    }
    return true;
  });
  if (!created) return run.id;
  const council = await load(db, next);
  try {
    await writeCouncilMessage(db, next, council, 'running');
    await startCouncilWorkflow(db, { ...next, launchId: council.launchId });
  } catch (error) {
    logger.error({ error, runId: next.runId }, '[council] a council could not be continued');
    await parkCouncilRun(db, next);
    throw createError
      .serviceUnavailable('The council could not go on just now. Try again in a moment.')
      .asUserSafe();
  }
  return run.id;
}

/** Whether an ended council left work that another try could finish. */
export function canContinue(state: CouncilState): boolean {
  if (state.outcome === null || state.outcome === 'completed') return false;
  if (state.assistantMessageId === null || state.conversationId === null) return false;
  if (state.outcome === 'partial') {
    return state.tasks.some((task) => ['failed', 'skipped', 'cancelled'].includes(task.status));
  }
  return true;
}

/** Does what the person asked, and answers with the council it leaves: a continued one is new. */
export async function applyCouncilAction(
  db: DatabaseAdapter,
  key: CouncilKey,
  action: CouncilAction,
): Promise<string> {
  const state = await load(db, key);
  switch (action.action) {
    case 'pause':
      assertOpen(state);
      if (state.runState !== 'paused') await requestCloudAgentRunPause(db, key);
      return key.runId;
    case 'resume':
      await resumeCouncil(db, key);
      return key.runId;
    case 'cancel':
      await cancel(db, key, state);
      return key.runId;
    case 'finish':
      assertOpen(state);
      await updateCouncilControls(db, key, { wrapUp: 'person' });
      await resumeCouncil(db, key);
      return key.runId;
    case 'approve_plan':
      assertOpen(state);
      await updateCouncilControls(db, key, { approvePlan: true });
      if (state.holdReason === 'plan_approval') await resumeCouncil(db, key);
      return key.runId;
    case 'set_limit':
      await setLimit(db, key, state, action.spend);
      if (state.holdReason === 'spend_limit') await resumeCouncil(db, key);
      return key.runId;
    case 'message':
      await say(db, key, state, action);
      // Writing is not approving: a council that waits for a yes keeps waiting, and reads this after it.
      return key.runId;
    case 'pause_agent':
    case 'resume_agent':
    case 'cancel_agent': {
      assertOpen(state);
      const control = { pause_agent: 'paused', resume_agent: 'active', cancel_agent: 'cancelled' }[
        action.action
      ] as 'paused' | 'active' | 'cancelled';
      const agent = agentById(state, action.agentId);
      if (!agent) throw createError.notFound('This agent is not in the council');
      if (control === 'cancelled' && agent.function === 'adjudicator') {
        refuse('The council cannot decide without this agent. Stop the council instead.');
      }
      if (!(await setAgentControl(db, key, action.agentId, control))) {
        refuse('This agent was already stopped.');
      }
      if (state.holdReason === 'agent_paused' && control !== 'paused') await resumeCouncil(db, key);
      return key.runId;
    }
    case 'continue':
      return continueCouncil(db, key, state);
  }
}
