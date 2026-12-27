import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ANSWERING_RUN_METADATA_KEY,
  RESEARCH_PLAN_CANCELLED_CODE,
  RESEARCH_PLAN_CANCELLED_LABEL,
  RESEARCH_PLAN_CANCELLED_METADATA_KEY,
  RESEARCH_PLAN_REPLACED_CODE,
} from '@agiworkforce/cloud-contracts';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';

const CANCELLED_PLAN_SQL = `jsonb_build_object(
  '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}', true,
  'research', (metadata -> 'research')
    || jsonb_build_object('phase', 'interrupted', 'label', '${RESEARCH_PLAN_CANCELLED_LABEL}')
)`;

/** The answers beside `plan` that a later research wrote: neither plans nor cancelled ones. */
const researchAfterPlanSql = (plan: string): string => `from web_messages later
      where later.conversation_id = ${plan}.conversation_id
        and later.parent_id = ${plan}.parent_id
        and later.role = 'assistant'
        and later.deleted_at is null
        and later.created_at > ${plan}.created_at
        and later.metadata -> 'research' ->> 'phase' <> 'awaiting_approval'
        and not later.metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}'`;

/**
 * A research that runs since `plan` was proposed and has no answer in the chat yet. It is this
 * plan's unless another question names it: a Start that replaces its plan names none for a moment.
 */
const researchRunsForPlanSql = (plan: string): string => `select 1 from cloud_agent_runs run
      where run.user_id = $3
        and run.organization_id is not distinct from $4::uuid
        and run.conversation_id = ${plan}.conversation_id
        and run.work_mode = 'research'
        and run.state = any($5::text[])
        and run.cancellation_requested_at is null
        and run.created_at > ${plan}.created_at
        and run.id::text is distinct from ${plan}.metadata -> 'cloudAgentRun' ->> 'runId'
        and not exists (
          select 1 from web_messages question
           where question.conversation_id = ${plan}.conversation_id
             and question.role = 'user' and question.deleted_at is null
             and question.id is distinct from ${plan}.parent_id
             and question.metadata ->> '${ANSWERING_RUN_METADATA_KEY}' = run.id::text
        )`;

/**
 * Cancels a plan that waits for its Start: $1 its message, $2 the chat, $3 and $4 its owner and
 * workspace, $5 the states of a run that is worked on. No row otherwise, and none once its research
 * was started.
 */
export const CANCEL_RESEARCH_PLAN_SQL = `update web_messages
   set metadata = ${mergeJsonbObjectSql('metadata', CANCELLED_PLAN_SQL)}
 where id = $1::uuid and conversation_id = $2::uuid
   and role = 'assistant' and deleted_at is null
   and metadata -> 'research' ->> 'phase' = 'awaiting_approval'
   and exists (
     select 1 from web_conversations c
      where c.id = web_messages.conversation_id
        and c.user_id = $3
        and c.organization_id is not distinct from $4::uuid
        and c.deleted_at is null
   )
   and not exists (select 1 ${researchAfterPlanSql('web_messages')})
   and not exists (${researchRunsForPlanSql('web_messages')})
 returning metadata -> 'research' as research`;

// A plan is known by its message, or by the run id its Start sends back, which every client has.
const READ_PLAN_STANDING_SQL = `select
       m.id = $4::uuid as named,
       coalesce(m.id = $4::uuid or m.id = any($6::uuid[]), false) as acted_on,
       m.metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}' as cancelled,
       m.metadata -> 'research' ->> 'phase' = 'awaiting_approval' as waiting,
       became.started,
       became.finished
  from web_messages m
  join web_conversations c on c.id = m.conversation_id
  cross join lateral (
    select count(*) > 0 as started,
           coalesce(bool_and(later.metadata -> 'research' ->> 'phase' = 'complete'), false)
             as finished
      ${researchAfterPlanSql('m')}
  ) became
 where c.id = $1::uuid
   and c.user_id = $2
   and c.organization_id is not distinct from $3::uuid
   and c.deleted_at is null
   and m.deleted_at is null
   and m.role = 'assistant'
   and (m.id = $4::uuid or m.metadata -> 'research' ->> 'runId' = $5)`;

interface PlanStanding extends Record<string, unknown> {
  /** The message the request names as its plan. */
  named: boolean | null;
  /** That one, or one this request replaces: what the person's page acts on. */
  acted_on: boolean;
  cancelled: boolean | null;
  waiting: boolean | null;
  started: boolean;
  finished: boolean;
}

export interface ResearchPlanRefusal {
  code: typeof RESEARCH_PLAN_CANCELLED_CODE | typeof RESEARCH_PLAN_REPLACED_CODE;
  message: string;
}

const REPLACED: ResearchPlanRefusal = {
  code: RESEARCH_PLAN_REPLACED_CODE,
  message: 'This research plan was already started or replaced, so it was not started again.',
};

// An older app sends the same for its countdown and for the person's Start again, so it is told
// what works in any version.
const CANCELLED: ResearchPlanRefusal = {
  code: RESEARCH_PLAN_CANCELLED_CODE,
  message:
    'This research plan was cancelled, so it was not started. To research it after all, send your question again, or reload or update the app and start the plan again.',
};

/**
 * Why a plan may not be started, or null when it may. A page can hold a plan that was cancelled or
 * started in another tab or on another device since; one that was started is gone or has its
 * research beside it. A Retry is not a Start: the research it goes on from ended without an answer,
 * and what became of the plan before it says nothing about that. `retriesRun` is the person's own
 * Retry or Start again, and it names a plan only when the page shows that plan as cancelled. A
 * client that cannot say so is refused only where its request cannot be such a Retry, and on a
 * cancelled plan that nothing followed.
 */
export async function researchPlanStartRefusal(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    conversationId: string;
    planMessageId?: string | undefined;
    runId?: string | undefined;
    replacesMessageIds: readonly string[];
    retriesRun: boolean;
  },
): Promise<ResearchPlanRefusal | null> {
  const { planMessageId, runId, retriesRun } = input;
  if (!planMessageId && (retriesRun || !runId)) return null;
  const standing = await db.query<PlanStanding>(READ_PLAN_STANDING_SQL, [
    input.conversationId,
    input.userId,
    input.organizationId,
    planMessageId ?? null,
    runId ?? null,
    [...input.replacesMessageIds],
  ]);
  const plans = standing.filter((plan) => plan.waiting || plan.cancelled);
  if (planMessageId && !standing.some((message) => message.named)) return REPLACED;
  if (plans.some((plan) => plan.acted_on && plan.started)) return REPLACED;
  if (retriesRun) return null;
  if (plans.some((plan) => plan.cancelled && !plan.started)) return CANCELLED;
  if (plans.some((plan) => plan.waiting && plan.finished)) return REPLACED;
  return null;
}
