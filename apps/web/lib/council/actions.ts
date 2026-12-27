import 'server-only';

import { randomUUID } from 'node:crypto';

import type { CloudAgentRun, CouncilAction } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getModelMetadataById, TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';

import { admitConversationTurn } from '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission';
import { createError } from '@/lib/errors';
import {
  cancelHumanHeldCloudAgentRun,
  CloudAgentRunNotPausableError,
  getCloudAgentRun,
  requestCloudAgentRunCancellation,
  requestCloudAgentRunPause,
} from '@/lib/services/cloud-agent-run-service';

import { readCouncilAccess } from './access';
import { reconcileCouncil } from './advance';
import { carriedTasks, firstGap } from './carry';
import { limitToMicrousd } from './estimate';
import {
  changeCouncil,
  COUNCIL_ALREADY_WORKS,
  handOver,
  launchCouncil,
  PLAN_IS_BUSY,
} from './launch';
import { readCouncilFunds } from './prepare';
import { readWorkspaceMaxEffort } from './resources';
import { COUNCIL_REQUEST_PREFIX, isCouncilRequestId } from './run-id';
import { screenCouncilTexts } from './screen';
import { readCouncilSettings } from './settings';
import {
  agentById,
  agentsWith,
  hasResult,
  spentMicrousd,
  type CouncilMessageState,
  type CouncilState,
} from './state';
import {
  insertCouncil,
  insertMessage,
  insertTask,
  loadCouncil,
  relaunchCouncil,
  setAgentControl,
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

/** Sets a held council to work again. One that is working is left to itself. */
async function resumeCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  planTier: string,
  guidance: CouncilMessageState | null = null,
): Promise<void> {
  await changeCouncil(db, key, planTier, async (tx, state) => {
    assertOpen(state);
    if (guidance) await addMessage(tx, key, guidance);
    // A council that waits only for agents the person paused would wait again at once.
    if (state.holdReason === 'agent_paused') {
      for (const agent of state.agents) {
        if (agent.control === 'paused') await setAgentControl(tx, key, agent.id, 'active');
      }
    }
    return 'wake';
  });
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
  const guidance = input.guidance
    ? await checkedMessage(db, key, await load(db, key), { agentId: null, body: input.guidance })
    : null;
  await resumeCouncil(db, key, access.planTier, guidance);
  return (await getCloudAgentRun(db, { ...key, limit: 1 }))?.run ?? before.run;
}

async function cancel(db: DatabaseAdapter, key: CouncilKey, state: CouncilState): Promise<void> {
  if (state.outcome !== null) return;
  const run = await requestCloudAgentRunCancellation(db, key);
  if (run.state !== 'paused') {
    // A workflow ends it. One that never began has to be started for that.
    if (!state.driven) await launchCouncil(db, key, await relaunchCouncil(db, key));
    return;
  }
  // Nobody drives a held council, so its end is written here.
  await cancelHumanHeldCloudAgentRun(db, key);
  await reconcileCouncil(db, key);
}

/** What a person wants to say, once it may be said and as it may be stored. */
async function checkedMessage(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  input: { agentId: string | null; body: string },
): Promise<CouncilMessageState> {
  assertOpen(state);
  if (input.agentId !== null && !agentById(state, input.agentId)) {
    throw createError.notFound('This agent is not in the council');
  }
  if (
    state.messages.filter((message) => message.author === 'person').length >= MOST_PERSON_MESSAGES
  ) {
    refuse('This council has all the messages it can take.');
  }
  const { written } = await screenCouncilTexts(db, key.userId, { written: [input.body] });
  return {
    id: randomUUID(),
    kind: 'instruction',
    author: 'person',
    fromAgentId: null,
    toAgentId: input.agentId,
    team: null,
    taskId: null,
    body: written[0] ?? input.body,
    handled: false,
    createdAt: Date.now(),
  };
}

async function addMessage(
  tx: DatabaseAdapter,
  key: CouncilKey,
  message: CouncilMessageState,
): Promise<void> {
  await insertMessage(tx, key, message);
  await updateCouncilControls(tx, key, {});
}

async function say(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  input: { agentId: string | null; body: string },
): Promise<void> {
  const message = await checkedMessage(db, key, state, input);
  await db.transaction((tx) => addMessage(tx, key, message));
}

async function setLimit(
  db: DatabaseAdapter,
  key: CouncilKey,
  planTier: string,
  spend: Extract<CouncilAction, { action: 'set_limit' }>['spend'],
): Promise<void> {
  const [{ payer }, settings] = await Promise.all([
    readCouncilFunds(db, key.userId),
    readCouncilSettings(),
  ]);
  const wanted = limitToMicrousd(spend, payer);
  if (wanted === null) {
    throw createError
      .badRequest('This limit does not fit how your usage is paid for. Set it again.')
      .asUserSafe();
  }
  const limit = Math.min(settings.runCeilingMicrousd, wanted);
  await changeCouncil(db, key, planTier, async (tx, state) => {
    assertOpen(state);
    if (limit <= spentMicrousd(state)) {
      throw createError.badRequest('The council has already used more than that.').asUserSafe();
    }
    if (limit < wanted && limit <= state.spendLimitMicrousd) {
      refuse('This is the most a council may use. Finish it with what is there, or stop it.');
    }
    await updateCouncilControls(tx, key, { spendLimitMicrousd: limit });
    return state.holdReason === 'spend_limit' ? 'wake' : 'keep';
  });
}

/** Goes on with a continuation that exists: one that waits, or one whose start was lost. */
async function wakeContinuation(
  db: DatabaseAdapter,
  key: CouncilKey,
  planTier: string,
): Promise<string> {
  const state = await load(db, key);
  if (state.outcome !== null || TERMINAL_AGENT_TASK_STATES.has(state.runState)) return key.runId;
  if (state.runState === 'paused' || !state.driven) await resumeCouncil(db, key, planTier);
  return key.runId;
}

/**
 * Starts a new council that goes on from one that ended early. What is finished
 * and does not depend on anything missing is carried over, already paid for. The
 * old one stays as it ended.
 */
async function continueCouncil(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  planTier: string,
): Promise<string> {
  // One continuation per ended council: a second press finds the first one.
  const requestId = `${COUNCIL_REQUEST_PREFIX}continue-${key.runId}`;
  const { conversationId } = state;
  const [adjudicator] = agentsWith(state, 'adjudicator');
  if (!canContinue(state) || !conversationId || !adjudicator) {
    refuse('This council has nothing left to go on with.');
  }
  const [chat] = await db.query<{ open: boolean; continuation: string | null }>(
    `select exists (
              select 1 from public.web_conversations
               where id = $2 and user_id = $1 and deleted_at is null
                 and organization_id is not distinct from $3::uuid
            ) as open,
            (select id from public.cloud_agent_runs
              where user_id = $1 and request_id = $4
                and organization_id is not distinct from $3::uuid) as continuation`,
    [key.userId, conversationId, key.organizationId, requestId],
  );
  if (!chat?.open) refuse('This chat was deleted, so its council cannot go on.');
  if (chat.continuation) {
    const known = { ...key, runId: chat.continuation };
    if (await loadCouncil(db, known)) return wakeContinuation(db, known, planTier);
  }
  const ended = await getCloudAgentRun(db, { ...key, limit: 1 });
  if (!ended) throw createError.notFound('Council not found');
  const admission = await admitConversationTurn(db, {
    userId: key.userId,
    requestId,
    conversationId,
    originSurface: ended.run.originSurface,
    workMode: 'agiwork',
    provider: getModelMetadataById(adjudicator.model)?.provider ?? 'council',
    model: adjudicator.model,
    planTier,
  });
  if (!admission.admitted) {
    refuse('activeRun' in admission ? COUNCIL_ALREADY_WORKS : PLAN_IS_BUSY);
  }
  const next: CouncilKey = { ...key, runId: admission.run.id };
  const maxEffort = await readWorkspaceMaxEffort(db, key);
  const created = await db.transaction((tx) =>
    insertContinuation(tx, next, { ...state, maxEffort }),
  );
  if (!created) return wakeContinuation(db, next, planTier);
  const council = await load(db, next);
  await handOver(db, next, council, council.launchId);
  return next.runId;
}

/** Writes the new council with what it keeps of the ended one. False when it is there already. */
async function insertContinuation(
  tx: DatabaseAdapter,
  next: CouncilKey,
  state: CouncilState,
): Promise<boolean> {
  const kept = carriedTasks(state);
  const agentIds = new Map(state.agents.map((agent) => [agent.id, randomUUID()] as const));
  const taskIds = new Map(kept.map((task) => [task.id, randomUUID()] as const));
  const agentId = (id: string) => agentIds.get(id) ?? id;
  const inserted = await insertCouncil(tx, {
    runId: next.runId,
    userId: next.userId,
    userMessageId: state.userMessageId,
    assistantMessageId: state.assistantMessageId,
    continuedFromRunId: state.runId,
    objective: state.objective,
    instructionsText: state.instructionsText,
    contextText: state.contextText,
    maxEffort: state.maxEffort,
    config: state.config,
    estimate: state.estimate,
    funding: state.funding,
    spendLimitMicrousd: Math.max(1, state.spendLimitMicrousd - spentMicrousd(state)),
    planApproved: state.planApproved,
    limitations: state.limitations.filter((entry) => entry.about === 'plan'),
    agents: state.agents.map((agent) => ({
      ...agent,
      id: agentId(agent.id),
      parentId: agent.parentId ? agentId(agent.parentId) : null,
      // A pause was for the council that ended. Somebody who was stopped stays out.
      control: agent.control === 'cancelled' ? ('cancelled' as const) : ('active' as const),
    })),
  });
  if (!inserted) return false;
  for (const task of kept) {
    await insertTask(tx, next, {
      ...task,
      id: taskIds.get(task.id) ?? randomUUID(),
      agentId: agentId(task.agentId),
      dependsOn: task.dependsOn.flatMap((id) => taskIds.get(id) ?? []),
      reusedFrom: hasResult(task) ? (task.reusedFrom ?? task.id) : null,
      attempt: 1,
      tries: 0,
      // Used and paid for in the council it was made in, and never again.
      inputTokens: 0,
      outputTokens: 0,
      cachedInputTokens: 0,
      chargeMicrousd: 0,
      creditMicrousd: 0,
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
}

/** Whether an ended council left work that another try could finish. */
export function canContinue(state: CouncilState): boolean {
  if (state.outcome === null || state.outcome === 'completed') return false;
  if (state.assistantMessageId === null || state.conversationId === null) return false;
  return firstGap(state) !== null;
}

/** Does what the person asked, and answers with the council it leaves: a continued one is new. */
export async function applyCouncilAction(
  db: DatabaseAdapter,
  key: CouncilKey,
  action: CouncilAction,
  planTier: string,
): Promise<string> {
  const state = await load(db, key);
  switch (action.action) {
    case 'pause':
      assertOpen(state);
      if (state.runState !== 'paused') {
        await requestCloudAgentRunPause(db, key).catch((error: unknown) => {
          // It was stopped, or ended, in the same moment.
          if (error instanceof CloudAgentRunNotPausableError) refuse('This council is ending.');
          throw error;
        });
      }
      return key.runId;
    case 'resume':
      await resumeCouncil(db, key, planTier);
      return key.runId;
    case 'cancel':
      await cancel(db, key, state);
      return key.runId;
    case 'finish':
      await changeCouncil(db, key, planTier, async (tx, now) => {
        assertOpen(now);
        await updateCouncilControls(tx, key, { wrapUp: 'person' });
        return 'wake';
      });
      return key.runId;
    case 'approve_plan':
      await changeCouncil(db, key, planTier, async (tx, now) => {
        assertOpen(now);
        await updateCouncilControls(tx, key, { approvePlan: true });
        return now.holdReason === 'plan_approval' ? 'wake' : 'keep';
      });
      return key.runId;
    case 'set_limit':
      await setLimit(db, key, planTier, action.spend);
      return key.runId;
    case 'message':
      assertOpen(state);
      if (
        state.tasks.some(
          (task) => task.kind === 'decide' && (task.status === 'in_progress' || hasResult(task)),
        )
      ) {
        refuse('The final answer is already being written, so a message would not change it.');
      }
      await say(db, key, state, action);
      // Writing is not approving: a council that waits for a yes keeps waiting, and reads this after it.
      return key.runId;
    case 'pause_agent':
    case 'resume_agent':
    case 'cancel_agent': {
      const control = { pause_agent: 'paused', resume_agent: 'active', cancel_agent: 'cancelled' }[
        action.action
      ] as 'paused' | 'active' | 'cancelled';
      await changeCouncil(db, key, planTier, async (tx, now) => {
        assertOpen(now);
        const agent = agentById(now, action.agentId);
        if (!agent) throw createError.notFound('This agent is not in the council');
        if (control === 'cancelled' && agent.function === 'adjudicator') {
          refuse('The council cannot decide without this agent. Stop the council instead.');
        }
        if (!(await setAgentControl(tx, key, action.agentId, control))) {
          refuse('This agent was already stopped.');
        }
        return now.holdReason === 'agent_paused' && control !== 'paused' ? 'wake' : 'keep';
      });
      return key.runId;
    }
    case 'continue':
      return continueCouncil(db, key, state, planTier);
  }
}
