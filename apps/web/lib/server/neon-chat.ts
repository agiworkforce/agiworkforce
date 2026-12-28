import 'server-only';

import type { NextRequest } from 'next/server';
import { createError } from '@/lib/errors';
import {
  INTERACTIVE_CARDS_MAX_PER_MESSAGE,
  INTERACTIVE_CARDS_METADATA_KEY,
} from '@agiworkforce/types';
import {
  MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH,
  managedCloudMetadataLength,
  readPersistedInteractiveCards,
} from '@agiworkforce/cloud-contracts';
import { COUNCIL_REQUEST_PREFIX } from '@/lib/council/run-id';
import {
  APPROVAL_CHECKPOINT_TTL_HOURS,
  DEVICE_CHECKPOINT_TTL_MINUTES,
} from '@/lib/services/checkpoint-ttl';

export type ChatConversationRow = {
  id: string;
  organization_id?: string | null;
  title: string;
  model: string | null;
  selected_route_id?: string | null;
  project_id: string | null;
  pinned: boolean;
  starred: boolean;
  archived: boolean;
  is_temporary: boolean;
  active_leaf_message_id?: string | null;
  work_mode?: string | null;
  needs_you?: boolean;
  answering?: boolean;
  draft?: string | null;
  draft_updated_at?: string | null;
  instructions?: string | null;
  created_at: string;
  updated_at: string;
  server_version?: string;
  deleted_at?: string | null;
};

export type ChatMessageRow = {
  id: string;
  parent_id?: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model: string | null;
  provider: string | null;
  input_tokens: number;
  output_tokens: number;
  created_at: string;
  metadata: Record<string, unknown> | null;
};

/**
 * A conversation is Work once any of its turns ran as Work, since the server
 * may decide a later turn is a task; otherwise it keeps its earliest run's mode.
 * `cloud_agent_runs` already records `work_mode` per turn under the same RLS
 * scope, so the badge needs no column of its own, and a later Chat turn in a
 * Work task cannot retitle it. A council runs as Work beside the chat it answers
 * in, and does not make a task of that chat.
 */
export const CONVERSATION_WORK_MODE_SELECT = `(
      select r.work_mode
        from cloud_agent_runs r
       where r.conversation_id = web_conversations.id
         and not starts_with(r.request_id, '${COUNCIL_REQUEST_PREFIX}')
       order by (r.work_mode = 'agiwork') desc, r.created_at asc
       limit 1
    ) as work_mode`;

/**
 * A run that asked is still asking only while its open request can be answered:
 * the request has not run out of time, and nothing newer in the chat has taken
 * its place. The run itself keeps its waiting state after either, so the state
 * alone would mark the chat for good. A message is newer when it stands after the
 * answer that asks, never when it is only stored after the request: the phone can
 * save a turn's own question once that turn has paused. Turns of one chat follow
 * one another; a council runs beside them and replaces none.
 */
export const CONVERSATION_NEEDS_YOU_SELECT = `exists (
      select 1
        from cloud_agent_runs r
       where r.conversation_id = web_conversations.id
         and (
           r.state = 'paused'
           or (
             r.state in ('awaiting_input', 'awaiting_approval')
             and exists (
               select 1
                 from cloud_agent_approval_checkpoints k
                where k.run_id = r.id
                  and k.user_id = r.user_id
                  and k.state = 'pending'
                  and k.created_at > now() - case
                        when k.checkpoint_kind = 'device'
                          then make_interval(mins => ${DEVICE_CHECKPOINT_TTL_MINUTES})
                        else make_interval(hours => ${APPROVAL_CHECKPOINT_TTL_HOURS})
                      end
                  and not exists (
                    select 1
                      from web_messages asking
                      join web_messages newer on newer.conversation_id = asking.conversation_id
                     where asking.conversation_id = r.conversation_id
                       and asking.role = 'assistant'
                       and asking.deleted_at is null
                       and (
                         asking.id::text = k.request ->> 'assistant_message_id'
                         or asking.metadata -> 'cloudAgentRun' ->> 'runId' = r.id::text
                       )
                       and newer.role = 'user'
                       and newer.deleted_at is null
                       and newer.created_at > asking.created_at
                  )
                  and not exists (
                    select 1
                      from cloud_agent_runs later
                     where later.conversation_id = r.conversation_id
                       and later.created_at > k.created_at
                       and not starts_with(later.request_id, '${COUNCIL_REQUEST_PREFIX}')
                  )
             )
           )
         )
    ) as needs_you`;

export async function requireCurrentUserId(request?: NextRequest): Promise<string> {
  if (request) {
    const { getClerkAuthUser } = await import('@/lib/api-auth');
    return (await getClerkAuthUser(request)).userId;
  }
  const { getRequestIdentity } = await import('@/lib/server/identity');
  const { subject, sessionId } = await getRequestIdentity();
  if (!subject) {
    throw createError.unauthorized();
  }
  const { resolveAuthenticatedAccount } = await import('@/lib/server/identity-account');
  const resolution = await resolveAuthenticatedAccount(subject);
  if (resolution.outcome !== 'resolved') {
    throw createError.unauthorized();
  }
  const userId = resolution.account.accountId;
  const { assertAccountActive } = await import('@/lib/api-auth');
  await assertAccountActive(userId);
  const { PasskeyRequiredError, sessionPassesAccountSecurity } =
    await import('@/lib/server/account-security/gate');
  if (!(await sessionPassesAccountSecurity(userId, sessionId))) {
    throw new PasskeyRequiredError();
  }
  return userId;
}

export function normalizeMessageMetadata(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const normalized = { ...(value as Record<string, unknown>) };
  const rawCards = normalized[INTERACTIVE_CARDS_METADATA_KEY];
  if (Array.isArray(rawCards) && rawCards.length > INTERACTIVE_CARDS_MAX_PER_MESSAGE) {
    throw createError.validation(
      `Message metadata contains too many interactive cards (${rawCards.length}, limit ${INTERACTIVE_CARDS_MAX_PER_MESSAGE}).`,
    );
  }
  if (rawCards !== undefined) {
    const cards = readPersistedInteractiveCards(normalized);
    if (cards.length > 0) normalized[INTERACTIVE_CARDS_METADATA_KEY] = cards;
    else delete normalized[INTERACTIVE_CARDS_METADATA_KEY];
  }
  const length = managedCloudMetadataLength(normalized);
  if (length > MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH) {
    throw createError.validation(
      `Message metadata is too large (${length} characters, limit ${MANAGED_CLOUD_CHAT_MAX_METADATA_LENGTH}). Upload large payloads such as generated images to storage and reference them by id instead of embedding them in the message.`,
    );
  }
  return normalized;
}
