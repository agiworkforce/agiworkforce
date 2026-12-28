import 'server-only';

import type {
  CloudAgentOriginSurface,
  CloudAgentRun,
  CloudAgentWorkMode,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { NextResponse } from 'next/server';
import { getPlanMaxConcurrentTurns } from '@agiworkforce/types';
import {
  createCloudAgentRun,
  EXECUTOR_HELD_TASK_STATES,
  findActiveCloudAgentRunForConversation,
} from '@/lib/services/cloud-agent-run-service';
import { recordAnsweringRun } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { logger } from '@/lib/logger';
import { isCouncilRequestId } from '@/lib/council/run-id';
import { CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS } from '@/lib/services/cloud-agent-run-reaper';
import { managedTurnSlotExhaustedResponse, type RunningChat } from './turn-slot';

const CONVERSATION_TURN_LOCK_PREFIX = 'agi:conversation-turn:';
const USER_TURNS_LOCK_PREFIX = 'agi:user-turns:';
const ACQUIRE_TURN_LOCK = 'select pg_advisory_xact_lock(hashtextextended($1, 0))';
// The agent comes from the conversation, never from the request: a thread opened
// for an agent is bound to it, and a caller cannot bind a run to another. The run
// takes its workspace from the same connection, so the thread is read in it too.
const READ_CONVERSATION_AGENT = `select agent_id from public.web_conversations
  where id = $1 and user_id = $2
    and organization_id is not distinct from public.current_app_org_id()`;
// A chat run outlives the reader that started it, so the plan's concurrent-turn
// ceiling counts the runs an executor still holds, not the open streams. A run
// the executor stopped touching for longer than the reaper allows is an orphan
// waiting to be reaped and does not hold a turn. Code sessions and Slack tasks
// also keep their runs here and are not chat turns.
const IS_LIVE_CHAT_RUN = `runs.state = any($2::text[])
   and runs.cancellation_requested_at is null
   and runs.updated_at >= now() - make_interval(secs => $3)
   and not exists (
     select 1 from public.cloud_code_agent_turns code
      where code.user_id = runs.user_id and code.idempotency_key = runs.request_id
   )
   and not exists (
     select 1 from public.slack_assistant_runs slack where slack.agent_run_id = runs.id
   )`;
const LIVE_CHAT_RUNS = `select count(*)::int as active
  from public.cloud_agent_runs runs
 where runs.user_id = $1
   and ${IS_LIVE_CHAT_RUN}`;
// Only a chat that can be opened from here is named: not one in another workspace, in Recently
// deleted, or temporary.
const FIND_RUNNING_CHAT = `select c.id, c.title
  from public.cloud_agent_runs runs
  join public.web_conversations c on c.id = runs.conversation_id
 where runs.user_id = $1
   and ${IS_LIVE_CHAT_RUN}
   and c.user_id = runs.user_id
   and c.organization_id is not distinct from public.current_app_org_id()
   and c.deleted_at is null
   and coalesce(c.is_temporary, false) = false
 order by runs.created_at asc
 limit 1`;
const COUNT_LIVE_CHAT_RUNS = `${LIVE_CHAT_RUNS}
   and runs.request_id <> $4`;
// A resumed run is already back in an executor-held state when this runs: its
// claim moved it there. It is the turn being admitted, so it is left out.
const COUNT_OTHER_LIVE_CHAT_RUNS = `${LIVE_CHAT_RUNS}
   and runs.id <> $4::uuid`;
const EXECUTOR_HELD_STATE_VALUES: string[] = [...EXECUTOR_HELD_TASK_STATES];

export interface ConversationTurnAdmissionInput {
  userId: string;
  requestId: string;
  conversationId?: string;
  originSurface: CloudAgentOriginSurface;
  workMode: CloudAgentWorkMode;
  provider: string;
  model: string;
  /** The message this turn answers. Only a question the chat holds already is tied to the run. */
  questionId?: string | undefined;
  /** The plan whose concurrent-turn ceiling the user's live chat runs are held to. */
  planTier: string | null | undefined;
}

export type ConversationTurnAdmission =
  | { admitted: true; run: CloudAgentRun }
  | { admitted: false; activeRun: CloudAgentRun }
  | { admitted: false; concurrentTurns: { limit: number; active: number } };

export function conversationTurnLockKey(userId: string, conversationId: string): string {
  return `${CONVERSATION_TURN_LOCK_PREFIX}${userId}:${conversationId}`;
}

export function userTurnsLockKey(userId: string): string {
  return `${USER_TURNS_LOCK_PREFIX}${userId}`;
}

/** The chat whose answer takes the plan's place, for a refusal to name. Null when none can be opened. */
export async function findRunningChat(
  db: DatabaseAdapter,
  userId: string,
): Promise<RunningChat | null> {
  try {
    const [chat] = await db.query<{ id: string; title: string | null }>(FIND_RUNNING_CHAT, [
      userId,
      EXECUTOR_HELD_STATE_VALUES,
      CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS,
    ]);
    return chat ? { conversationId: chat.id, title: chat.title } : null;
  } catch (error) {
    logger.warn({ error, userId }, 'The chat that is being answered could not be read');
    return null;
  }
}

async function liveChatRunCount(
  tx: DatabaseAdapter,
  input: Pick<ConversationTurnAdmissionInput, 'userId' | 'requestId'>,
): Promise<number> {
  const [row] = await tx.query<{ active: number | string }>(COUNT_LIVE_CHAT_RUNS, [
    input.userId,
    EXECUTOR_HELD_STATE_VALUES,
    CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS,
    input.requestId,
  ]);
  return Number(row?.active ?? 0);
}

export type RunlessTurnAdmission =
  { admitted: true } | { admitted: false; concurrentTurns: { limit: number; active: number } };

/**
 * The plan's concurrent-turn ceiling for a turn that keeps no run. The slot of a run is free once
 * its reader has left, so what still runs is counted here as it is for a turn with a run.
 */
export async function admitRunlessTurn(
  db: DatabaseAdapter,
  input: Pick<ConversationTurnAdmissionInput, 'userId' | 'requestId' | 'planTier'>,
): Promise<RunlessTurnAdmission> {
  const limit = getPlanMaxConcurrentTurns(input.planTier);
  if (limit === null) return { admitted: true };
  const active = await liveChatRunCount(db, input);
  return active >= limit
    ? { admitted: false, concurrentTurns: { limit, active } }
    : { admitted: true };
}

export async function admitConversationTurn(
  db: DatabaseAdapter,
  input: ConversationTurnAdmissionInput,
): Promise<ConversationTurnAdmission> {
  const { conversationId, questionId, planTier, ...runInput } = input;
  const limit = getPlanMaxConcurrentTurns(planTier);

  return db.transaction(async (tx) => {
    // One user's admissions are taken one at a time, so two turns that race
    // for the last free turn cannot both see it free.
    await tx.query(ACQUIRE_TURN_LOCK, [userTurnsLockKey(input.userId)]);

    let agentId: string | null | undefined;
    if (conversationId) {
      await tx.query(ACQUIRE_TURN_LOCK, [conversationTurnLockKey(input.userId, conversationId)]);
      const [conversation] = await tx.query<{ agent_id: string | null }>(READ_CONVERSATION_AGENT, [
        conversationId,
        input.userId,
      ]);
      const activeRun = await findActiveCloudAgentRunForConversation(tx, {
        userId: input.userId,
        conversationId,
        excludeRequestId: input.requestId,
        ...(isCouncilRequestId(input.requestId) ? { councilsToo: true } : {}),
      });
      if (activeRun) return { admitted: false, activeRun };
      agentId = conversation?.agent_id ?? null;
    }

    if (limit !== null) {
      const active = await liveChatRunCount(tx, input);
      if (active >= limit) return { admitted: false, concurrentTurns: { limit, active } };
    }

    const run = await createCloudAgentRun(tx, {
      ...runInput,
      ...(conversationId ? { conversationId } : {}),
      ...(agentId === undefined ? {} : { agentId }),
    });
    // Committed with the run, so whoever is refused because of the run can read it.
    if (conversationId && questionId) {
      await recordAnsweringRun(tx, {
        userId: input.userId,
        conversationId,
        questionId,
        runId: run.id,
      });
    }
    return { admitted: true, run };
  });
}

export type ResumedTurnAdmission =
  { admitted: true } | { admitted: false; concurrentTurns: { limit: number; active: number } };

/**
 * The plan's concurrent-turn ceiling for a paused run that is resuming. Call it
 * after the run's checkpoint is claimed, so a new turn admitted at the same
 * moment sees the resumed run as running; release the claim when it refuses.
 */
export async function admitResumedTurn(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; planTier: string | null | undefined },
): Promise<ResumedTurnAdmission> {
  if (getPlanMaxConcurrentTurns(input.planTier) === null) return { admitted: true };
  return db.transaction((tx) => admitResumedTurnWithin(tx, input));
}

/** The same, for a caller that wakes the run in this transaction. */
export async function admitResumedTurnWithin(
  tx: DatabaseAdapter,
  input: { userId: string; runId: string; planTier: string | null | undefined },
): Promise<ResumedTurnAdmission> {
  const limit = getPlanMaxConcurrentTurns(input.planTier);
  if (limit === null) return { admitted: true };
  await tx.query(ACQUIRE_TURN_LOCK, [userTurnsLockKey(input.userId)]);
  const [row] = await tx.query<{ active: number | string }>(COUNT_OTHER_LIVE_CHAT_RUNS, [
    input.userId,
    EXECUTOR_HELD_STATE_VALUES,
    CLOUD_AGENT_ORPHANED_RUN_AGE_SECONDS,
    input.runId,
  ]);
  const active = Number(row?.active ?? 0);
  return active >= limit
    ? { admitted: false, concurrentTurns: { limit, active } }
    : { admitted: true };
}

/** The 429 a resume over the plan's ceiling answers with, or null when it may run. */
export async function resumedTurnLimitResponse(
  db: DatabaseAdapter,
  input: { userId: string; runId: string; planTier: string | null | undefined },
): Promise<NextResponse | null> {
  const admission = await admitResumedTurn(db, input);
  if (admission.admitted) return null;
  return managedTurnSlotExhaustedResponse(
    {
      admitted: false,
      limit: admission.concurrentTurns.limit,
      active: admission.concurrentTurns.active,
      slot: null,
      denial: 'ceiling-reached',
    },
    await findRunningChat(db, input.userId),
  );
}
