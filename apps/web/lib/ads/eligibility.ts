import 'server-only';

import { ADS_CANDIDATE_PLAN_TIERS, ADS_SURFACES } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { ADS_MAX_PATH_MESSAGES } from './constants';

/**
 * Eligibility from facts the server recorded when it saved each answer
 * (`ad_turn_facts`), never from anything the client or the answer says.
 *
 * A decision may show an ad only if the conversation passes, the answer asked
 * about is the newest message on the conversation's active path and was saved
 * moments ago, and every assistant answer on that path has a facts row that
 * passes. Whatever writes answers without going through the chat route leaves
 * no row, so it fails closed without an exclusion of its own.
 */

/** Facts that must be recorded and false. Null is ineligible: the server did not record it. */
export const AD_BLOCKING_FACTS = [
  'workspace_turn',
  'temporary_chat',
  'work_mode',
  'agent_turn',
  'cloud_host',
  'research_mode',
  'cloud_run',
  'tool_used',
  'sources_cited',
  'google_user_data',
  'untrusted_context',
  'attachments_present',
  'large_file_turn',
  'project_sources_present',
  'health_space',
  'memory_in_context',
  'memory_cited',
  'past_chats_cited',
] as const;

/**
 * Facts that only block when recorded true. `sensitive_context` is the one: the
 * chat route never sets it (only Slack and scheduled runs do), and every source
 * it would stand for (connectors, uploaded and project files, memory, past
 * chats, a workspace, Google user data, outside content) is already a blocking
 * fact of its own, while the turn's own text is screened by the lexical list and
 * the classifier. Read as null-blocks, it would make every chat answer ineligible.
 */
export const AD_BLOCKING_WHEN_TRUE_FACTS = ['sensitive_context'] as const;

export type AdBlockingFact = (typeof AD_BLOCKING_FACTS)[number];

export interface AdTurnFactsRow {
  surface: string | null;
  plan_tier: string | null;
  task_type: string | null;
  zero_data_retention_only: boolean | null;
  no_training_only: boolean | null;
  workspace_turn: boolean | null;
  temporary_chat: boolean | null;
  work_mode: boolean | null;
  agent_turn: boolean | null;
  cloud_host: boolean | null;
  research_mode: boolean | null;
  cloud_run: boolean | null;
  tool_used: boolean | null;
  sources_cited: boolean | null;
  google_user_data: boolean | null;
  untrusted_context: boolean | null;
  attachments_present: boolean | null;
  large_file_turn: boolean | null;
  project_sources_present: boolean | null;
  health_space: boolean | null;
  memory_in_context: boolean | null;
  memory_cited: boolean | null;
  past_chats_cited: boolean | null;
  sensitive_context: boolean | null;
}

/** Whether one answer's recorded facts allow an ad on its conversation. */
export function adTurnFactsEligible(row: AdTurnFactsRow): boolean {
  if (row.surface === null || !(ADS_SURFACES as readonly string[]).includes(row.surface)) {
    return false;
  }
  if (
    row.plan_tier === null ||
    !(ADS_CANDIDATE_PLAN_TIERS as readonly string[]).includes(row.plan_tier)
  ) {
    return false;
  }
  if (row.task_type === null) return false;
  return (
    AD_BLOCKING_FACTS.every((fact) => row[fact] === false) &&
    AD_BLOCKING_WHEN_TRUE_FACTS.every((fact) => row[fact] !== true)
  );
}

export const AD_ELIGIBILITY_DENIALS = [
  'conversation',
  'path_too_long',
  'not_newest',
  'stale',
  'facts_missing',
  'facts_block',
] as const;
export type AdEligibilityDenial = (typeof AD_ELIGIBILITY_DENIALS)[number];

export interface AdEligibleTurn {
  /** The user message the answer replied to, when the path names one. */
  userMessageId: string | null;
  taskType: string;
  /** Provider limits are inputs to the classifier's route admission. Unrecorded reads as strictest. */
  providerLimits: { zeroDataRetentionOnly: boolean; noTrainingOnly: boolean };
}

export type AdEligibility =
  { eligible: true; turn: AdEligibleTurn } | { eligible: false; reason: AdEligibilityDenial };

interface ConversationRow {
  active_leaf_message_id: string | null;
}

interface PathRow extends AdTurnFactsRow {
  id: string;
  role: string;
  age_ms: string | number;
  fact_message_id: string | null;
}

const CONVERSATION_SQL = `
  select active_leaf_message_id
    from public.web_conversations
   where id = $1::uuid
     and user_id = $2
     and deleted_at is null
     and is_temporary = false
     and organization_id is null
     and continued_from_conversation_id is null
   limit 1`;

const PATH_SQL = `
  with recursive chain as (
    select m.id, m.parent_id, m.role, m.created_at, 1 as depth
      from public.web_messages m
     where $2::uuid is not null
       and m.id = $2::uuid
       and m.conversation_id = $1::uuid
       and m.deleted_at is null
    union all
    select p.id, p.parent_id, p.role, p.created_at, chain.depth + 1
      from public.web_messages p
      join chain on p.id = chain.parent_id
     where p.conversation_id = $1::uuid
       and p.deleted_at is null
       and chain.depth < $3
  ), path as (
    select id, role, created_at from chain
    union all
    select m.id, m.role, m.created_at
      from public.web_messages m
     where $2::uuid is null
       and m.conversation_id = $1::uuid
       and m.deleted_at is null
  )
  select path.id,
         path.role,
         floor(extract(epoch from (now() - path.created_at)) * 1000)::bigint as age_ms,
         f.message_id as fact_message_id,
         f.surface, f.plan_tier, f.task_type,
         f.zero_data_retention_only, f.no_training_only,
         f.workspace_turn, f.temporary_chat, f.work_mode, f.agent_turn, f.cloud_host,
         f.research_mode, f.cloud_run, f.tool_used, f.sources_cited, f.google_user_data,
         f.untrusted_context, f.attachments_present, f.large_file_turn,
         f.project_sources_present, f.health_space, f.memory_in_context, f.memory_cited,
         f.past_chats_cited, f.sensitive_context
    from path
    left join public.ad_turn_facts f
      on f.message_id = path.id
     and f.user_id = $4
   order by path.created_at desc, path.id desc
   limit $3 + 1`;

export interface AdEligibilityInput {
  userId: string;
  conversationId: string;
  messageId: string;
  /** The longest an answer may have been saved before a decision is no longer asked for. */
  freshnessMs: number;
}

/**
 * `db` must be the user-scoped handle: the conversation, its messages and the
 * facts are all read under the person's own row security.
 */
export async function evaluateAdEligibility(
  db: DatabaseAdapter,
  input: AdEligibilityInput,
): Promise<AdEligibility> {
  const [conversation] = await db.query<ConversationRow>(CONVERSATION_SQL, [
    input.conversationId,
    input.userId,
  ]);
  if (!conversation) return { eligible: false, reason: 'conversation' };

  const rows = await db.query<PathRow>(PATH_SQL, [
    input.conversationId,
    conversation.active_leaf_message_id,
    ADS_MAX_PATH_MESSAGES,
    input.userId,
  ]);
  if (rows.length > ADS_MAX_PATH_MESSAGES) return { eligible: false, reason: 'path_too_long' };

  const newest = rows[0];
  if (!newest || newest.id !== input.messageId || newest.role !== 'assistant') {
    return { eligible: false, reason: 'not_newest' };
  }
  if (Number(newest.age_ms) > input.freshnessMs) return { eligible: false, reason: 'stale' };

  for (const row of rows) {
    if (row.role !== 'assistant') continue;
    if (row.fact_message_id === null) return { eligible: false, reason: 'facts_missing' };
    if (!adTurnFactsEligible(row)) return { eligible: false, reason: 'facts_block' };
  }

  const reply = rows[1];
  return {
    eligible: true,
    turn: {
      userMessageId: reply?.role === 'user' ? reply.id : null,
      taskType: newest.task_type as string,
      providerLimits: {
        zeroDataRetentionOnly: newest.zero_data_retention_only !== false,
        noTrainingOnly: newest.no_training_only !== false,
      },
    },
  };
}

export interface AdTurnTexts {
  userText: string;
  answerText: string;
}

/** The last user message and the answer, each cut to `maxChars`, read under the person's own handle. */
export async function readAdTurnTexts(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    messageId: string;
    userMessageId: string | null;
    maxChars: number;
  },
): Promise<AdTurnTexts | null> {
  if (input.userMessageId === null) return null;
  const rows = await db.query<{ id: string; text: string }>(
    `select id, left(content, $3::int) as text
       from public.web_messages
      where conversation_id = $1::uuid
        and id = any($2::uuid[])
        and deleted_at is null`,
    [input.conversationId, [input.messageId, input.userMessageId], input.maxChars],
  );
  const answer = rows.find((row) => row.id === input.messageId);
  const user = rows.find((row) => row.id === input.userMessageId);
  return answer && user ? { userText: user.text, answerText: answer.text } : null;
}
