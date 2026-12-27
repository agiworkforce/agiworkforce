import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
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

/**
 * Cancels a plan that waits for its Start: $1 its message, $2 the chat, $3 and $4 its owner and workspace. No
 * row otherwise.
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
 returning metadata -> 'research' as research`;

// A plan is known by its message, or by the run id its Start sends back, which every client has.
const READ_PLAN_STANDING_SQL = `select
       bool_or(m.metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}') as cancelled,
       bool_or(m.id = $4::uuid) as held,
       bool_or(m.metadata -> 'research' ->> 'phase' = 'awaiting_approval' and became.id is not null)
         as started
  from web_messages m
  join web_conversations c on c.id = m.conversation_id
  left join lateral (
    select started.id
      from web_messages started
     where started.conversation_id = m.conversation_id
       and started.parent_id = m.parent_id
       and started.role = 'assistant'
       and started.deleted_at is null
       and started.created_at > m.created_at
       and started.metadata -> 'research' ->> 'phase' <> 'awaiting_approval'
       and not started.metadata ? '${RESEARCH_PLAN_CANCELLED_METADATA_KEY}'
     limit 1
  ) became on true
 where c.id = $1::uuid
   and c.user_id = $2
   and c.organization_id is not distinct from $3::uuid
   and c.deleted_at is null
   and m.deleted_at is null
   and m.role = 'assistant'
   and (m.id = $4::uuid or m.metadata -> 'research' ->> 'runId' = $5)`;

export interface ResearchPlanRefusal {
  code: typeof RESEARCH_PLAN_CANCELLED_CODE | typeof RESEARCH_PLAN_REPLACED_CODE;
  message: string;
}

/**
 * Why a plan may not be started, or null when it may. A page can hold a plan that was cancelled or
 * started in another tab or on another device since; one that was started is gone, because its
 * answer took its place. `restartsCancelled` is the person's own Start again on a plan the page
 * shows as cancelled.
 */
export async function researchPlanStartRefusal(
  db: DatabaseAdapter,
  input: {
    userId: string;
    organizationId: string | null;
    conversationId: string;
    planMessageId?: string | undefined;
    runId?: string | undefined;
    restartsCancelled: boolean;
  },
): Promise<ResearchPlanRefusal | null> {
  if (!input.planMessageId && !input.runId) return null;
  const [plan] = await db.query<{
    cancelled: boolean | null;
    held: boolean | null;
    started: boolean | null;
  }>(READ_PLAN_STANDING_SQL, [
    input.conversationId,
    input.userId,
    input.organizationId,
    input.planMessageId ?? null,
    input.runId ?? null,
  ]);
  if ((input.planMessageId && !plan?.held) || plan?.started) {
    return {
      code: RESEARCH_PLAN_REPLACED_CODE,
      message: 'This research plan was already started or replaced, so it was not started again.',
    };
  }
  if (plan?.cancelled && !input.restartsCancelled) {
    return {
      code: RESEARCH_PLAN_CANCELLED_CODE,
      message: 'This research plan was cancelled, so it was not started.',
    };
  }
  return null;
}
