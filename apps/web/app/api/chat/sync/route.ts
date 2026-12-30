import { NextRequest, NextResponse } from 'next/server';
import { notAgentScheduleRunChatSql } from '@/lib/agents/schedule-run-chat-visibility';
import { stripCitationMarkup } from '@agiworkforce/provider-protocol';
import type { ArtifactType } from '@agiworkforce/types';
import { markSyncedConversationsGoogleUserData } from '@/lib/connectors/google-user-data';
import {
  CHAT_SYNC_ARTIFACTS_SCOPE,
  CHAT_SYNC_CONVERSATIONS_SCOPE,
  ChatSyncPullResponseSchema,
  ChatSyncPushRequestSchema,
  ChatSyncPushResponseSchema,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  SYNC_PROTOCOL_VERSION,
  ServerVersionSchema,
  resolveSyncProtocolVersion,
  syncProtocolRefusalMessage,
  type ArtifactWireDelta,
  type ConversationSyncPushItem,
  type ConversationWireDelta,
  type MessageSyncPushItem,
  type MessageWireDelta,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withIsoTimestamps } from '@/lib/server/iso-timestamps';
import { withClientMessageRole } from '@/lib/server/client-message-role';
import {
  withoutStoredCitationMarkup,
  withoutStoredCitationMarkupRow,
} from '@/lib/server/stored-assistant-text';
import { retryLockConflict } from '@/lib/server/lock-conflict-retry';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { commitOrderCeiling, settledCursor } from '@/lib/server/commit-order';
import {
  conversationContinuationSchemaReady,
  resolveContinuedFrom,
} from '@/app/api/llm/v1/chat/completions/lib/conversation-continuation';
import { jsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import { withObjectMessageMetadata } from '@/lib/server/message-metadata-repair';
import { buildChatSyncGateResponse } from '@/lib/managed-compute-gate';
import { assertFreeDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import { unpublishArtifactsForConversations } from '@/lib/services/published-artifact-service';
import { revokeSharesOfDeletedConversations } from '@/lib/services/shared-session-revocation';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { scheduleArtifactIndexing } from '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { ASSISTANT_CONTENT_EDIT_METADATA_KEY } from '@agiworkforce/cloud-contracts';
import { SYNC_ASSISTANT_CONTENT_PRESERVED_METADATA_SQL } from '@/lib/server/assistant-content-edits';
import { withServerOwnedMetadataKeptSql } from '@/lib/server/server-owned-message-metadata';
import { SYNCABLE_PROJECT_ACCESS_SQL } from '@/lib/server/project-read-access';
import {
  recordStoppedRunAssistantTurn,
  recordedTurnEndingKeptSql,
  referencedCloudAgentRunId,
} from '@/app/api/llm/v1/chat/completions/lib/stopped-run-turn';
import {
  conversationIsUnbranched,
  detachMessage,
  END_HAS_TURNS_BELOW_SQL,
  lineNeedsRecording,
  lockConversationThread,
  mendThread,
  newestDescendants,
  nextMessageTimeSql,
  readAsMended,
  recordLine,
  resolveShownEnd,
  resolveThreadEnd,
  resolveUnrecordedLeaves,
  setActiveLeaf,
  withMendedParent,
  type MendedThread,
  type ThreadScope,
} from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';

const MAX_CONVERSATIONS_PULL = 500;
const MAX_MESSAGES_PULL = 1000;
const MAX_ARTIFACTS_PULL = 500;

type ConversationDelta = ConversationWireDelta;
type MessageDelta = MessageWireDelta;
type ArtifactDelta = ArtifactWireDelta;
type PulledConversation = ConversationDelta & {
  end_deleted: boolean;
  end_has_turns_below: boolean;
  workspace_id: string | null;
};
type PulledMessage = MessageDelta & { parent_deleted: boolean; workspace_id: string | null };

const PROSE_ARTIFACT_TYPES: ReadonlySet<string> = new Set<ArtifactType>(['document', 'markdown']);

function withObjectMetadata(message: MessageDelta, userId: string): MessageDelta {
  return withObjectMessageMetadata(message, { userId, conversationId: message.conversation_id });
}

function withoutStoredCitationMarkupArtifact(artifact: ArtifactDelta): ArtifactDelta {
  if (!PROSE_ARTIFACT_TYPES.has(artifact.artifact_type)) return artifact;
  const content = stripCitationMarkup(artifact.content);
  return content === artifact.content ? artifact : { ...artifact, content };
}

async function assertProjectsBelongToActiveWorkspace(
  db: Awaited<ReturnType<typeof getUserScopedDb>>['db'],
  userId: string,
  organizationId: string | null,
  conversations: ConversationSyncPushItem[],
): Promise<void> {
  const projectIds = [
    ...new Set(
      conversations.flatMap((conversation) =>
        typeof conversation.projectId === 'string' && conversation.projectId.length > 0
          ? [conversation.projectId]
          : [],
      ),
    ),
  ];
  if (projectIds.length === 0) return;

  const owned = await db.query<{ id: string }>(
    `select p.id::text as id
       from public.user_projects p
      where p.id::text = any($1::text[])
        and ${SYNCABLE_PROJECT_ACCESS_SQL}`,
    [projectIds, userId, organizationId],
  );
  const ownedIds = new Set(owned.map((row) => row.id));
  if (projectIds.some((projectId) => !ownedIds.has(projectId))) {
    throw createError.validation('projectId is not available in the active workspace');
  }
}

async function handlePull(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation-read');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId, surface } = await getUserScopedDb(request);

  const syncGate = await buildChatSyncGateResponse(userId, request, surface ?? 'unknown');
  if (syncGate) return syncGate;

  const url = new URL(request.url);
  const sinceRaw = url.searchParams.get('since') ?? '0';
  const parsedSince = ServerVersionSchema.safeParse(sinceRaw);
  if (!parsedSince.success) {
    throw createError.validation('Invalid chat sync cursor', parsedSince.error);
  }
  const since = parsedSince.data;
  const scope = url.searchParams.get('scope');
  const conversationsOnly = scope === CHAT_SYNC_CONVERSATIONS_SCOPE;
  const artifactsOnly = scope === CHAT_SYNC_ARTIFACTS_SCOPE;

  try {
    // Before the pulls, which read at three moments: a row that commits between them, or after
    // them with a lower version, stays above the cursor this answer allows.
    const ceiling = await commitOrderCeiling(db, 'cloud_sync', userId);
    // Asked beside the pulls, not after them; cached, so most pulls pay nothing.
    const continuationReady = artifactsOnly
      ? Promise.resolve(false)
      : conversationContinuationSchemaReady(db, { cached: true }).catch((error: unknown) => {
          logger.warn({ error, userId }, 'Conversation continuation schema probe failed');
          return false;
        });
    const readDeltas = () =>
      Promise.all([
        artifactsOnly
          ? Promise.resolve<PulledConversation[]>([])
          : db.query<PulledConversation>(
              `
        select id, title, model, project_id, pinned, starred, archived,
               active_leaf_message_id::text as active_leaf_message_id,
               exists (
                 select 1
                   from public.web_messages gone
                  where gone.id = web_conversations.active_leaf_message_id
                    and gone.deleted_at is not null
               ) as end_deleted,
               ${END_HAS_TURNS_BELOW_SQL},
               organization_id::text as workspace_id,
               created_at, updated_at, deleted_at, server_version
        from web_conversations
        where user_id = $1 and server_version > $2 and is_temporary = false
          and ${notAgentScheduleRunChatSql('web_conversations')}
        order by server_version asc
        limit ${MAX_CONVERSATIONS_PULL}
      `,
              [userId, since],
            ),
        conversationsOnly || artifactsOnly
          ? Promise.resolve<PulledMessage[]>([])
          : db.query<PulledMessage>(
              `
        select m.id, m.conversation_id, m.parent_id::text as parent_id,
               c.deleted_at is null and exists (
                 select 1
                   from public.web_messages gone
                  where gone.id = m.parent_id and gone.deleted_at is not null
               ) as parent_deleted,
               c.organization_id::text as workspace_id,
               m.role, case when m.deleted_at is null then m.content else '' end as content,
               m.model, m.provider,
               m.input_tokens, m.output_tokens, m.metadata,
               m.created_at, m.updated_at, m.deleted_at, m.server_version
        from web_messages m
        join web_conversations c on c.id = m.conversation_id
        where c.user_id = $1 and m.server_version > $2 and c.is_temporary = false
          and ${notAgentScheduleRunChatSql('c')}
        order by m.server_version asc
        limit ${MAX_MESSAGES_PULL}
      `,
              [userId, since],
            ),
        conversationsOnly
          ? Promise.resolve<ArtifactDelta[]>([])
          : db.query<ArtifactDelta>(
              `
        select artifact.id, artifact.conversation_id, artifact.message_id, artifact.title,
               artifact.artifact_type, artifact.language,
               case when deleted_at is null then artifact.content else '' end as content,
               artifact.current_version, artifact.pinned, artifact.tags, artifact.created_at,
               -- Unqualified on purpose: qualifying deleted_at makes the lifecycle
               -- guard treat this tombstone read as a filter and drop its exemption.
               artifact.updated_at, deleted_at, artifact.server_version
        from web_artifacts as artifact
        where artifact.user_id = $1 and artifact.server_version > $2
          and not exists (
            select 1 from web_conversations c
             where c.id = artifact.conversation_id and c.is_temporary
          )
        order by artifact.server_version asc
        limit ${MAX_ARTIFACTS_PULL}
      `,
              [userId, since],
            ),
      ]);
    let [conversations, messages, artifacts] = await readDeltas();
    const chatsWithGaps = () =>
      new Map([
        ...conversations.flatMap((row) =>
          row.end_deleted && !row.deleted_at ? [[row.id, row.workspace_id] as const] : [],
        ),
        ...messages.flatMap((row) =>
          row.parent_deleted && !row.deleted_at
            ? [[row.conversation_id, row.workspace_id] as const]
            : [],
        ),
      ]);
    const broken = chatsWithGaps();
    const unmended = new Map<string, MendedThread>();
    if (broken.size > 0) {
      for (const [conversationId, workspaceId] of broken) {
        await mendThread(db, { conversationId, userId, organizationId: workspaceId });
      }
      [conversations, messages, artifacts] = await readDeltas();
      for (const conversationId of chatsWithGaps().keys()) {
        const recordedEndId = conversations.find(
          (row) => row.id === conversationId,
        )?.active_leaf_message_id;
        unmended.set(conversationId, await readAsMended(db, conversationId, recordedEndId ?? null));
      }
    }

    const convSaturated = conversations.length >= MAX_CONVERSATIONS_PULL;
    const msgSaturated = messages.length >= MAX_MESSAGES_PULL;
    const artSaturated = artifacts.length >= MAX_ARTIFACTS_PULL;
    const cursor = settledCursor(
      since,
      computePullCursor(
        since,
        conversations,
        messages,
        convSaturated,
        msgSaturated,
        artifacts,
        artSaturated,
      ),
      ceiling,
    );
    // Asking again at once is worth it only when the next page starts further on.
    const hasMore = (convSaturated || msgSaturated || artSaturated) && cursor !== since;

    // Resolved live per pull, never stored on the delta: a deleted original
    // reads as null here. A database without 0464 sends the delta as before.
    const continuedFrom =
      (await continuationReady) && conversations.length > 0
        ? await resolveContinuedFrom(db, {
            userId,
            conversationIds: conversations.map((conversation) => conversation.id),
          })
        : null;
    const kept = conversations.filter((conversation) => conversation.deleted_at === null);
    const shownEnds = new Map<string, string | null>([
      ...(await resolveUnrecordedLeaves(
        db,
        kept.flatMap((row) => (row.active_leaf_message_id === null ? [row.id] : [])),
      )),
      ...(await newestDescendants(
        db,
        new Map(
          kept.flatMap((row) =>
            row.end_has_turns_below && row.active_leaf_message_id
              ? [[row.id, row.active_leaf_message_id] as const]
              : [],
          ),
        ),
      )),
      ...[...unmended].map(([id, thread]) => [id, thread.endId] as const),
    ]);

    return NextResponse.json(
      ChatSyncPullResponseSchema.parse({
        conversations: withIsoTimestamps(
          conversations.map((conversation) => ({
            ...conversation,
            active_leaf_message_id: shownEnds.has(conversation.id)
              ? shownEnds.get(conversation.id)
              : (conversation.active_leaf_message_id ?? null),
            ...(continuedFrom
              ? { continued_from: continuedFrom.get(conversation.id) ?? null }
              : {}),
          })),
        ),
        messages: withIsoTimestamps(
          withoutStoredCitationMarkup(
            messages.map((message) =>
              withObjectMetadata(
                message.deleted_at === null
                  ? withMendedParent(message, unmended.get(message.conversation_id))
                  : message,
                userId,
              ),
            ),
          ),
        ).map(withClientMessageRole),
        artifacts: withIsoTimestamps(artifacts.map(withoutStoredCitationMarkupArtifact)),
        cursor,
        hasMore,
        workspaceScope: organizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
      }),
    );
  } catch (error) {
    logger.error({ error, userId }, 'Cloud sync pull failed');
    throw createError.internal('Failed to pull sync changes');
  }
}

type BatchRow<T> = {
  kind: 'applied' | 'conflict';
  id: string;
  server_version: string | null;
  current: T | null;
};

const SYNC_PUSHED_MESSAGE_METADATA_SQL = withServerOwnedMetadataKeptSql(
  'existing',
  jsonbObjectSql(
    recordedTurnEndingKeptSql('existing', SYNC_ASSISTANT_CONTENT_PRESERVED_METADATA_SQL),
  ),
);

const PUSH_MESSAGES_SQL = `
          with input as materialized (
            select (item ->> 'id')::uuid as id,
                   (item ->> 'conversationId')::uuid as conversation_id,
                   item ->> 'role' as role, item ->> 'content' as content,
                   item ->> 'model' as model, item ->> 'provider' as provider,
                   item ? 'model' as has_model, item ? 'provider' as has_provider,
                   coalesce((item ->> 'inputTokens')::integer, 0) as input_tokens,
                   item ? 'inputTokens' as has_input_tokens,
                   coalesce((item ->> 'outputTokens')::integer, 0) as output_tokens,
                   item ? 'outputTokens' as has_output_tokens,
                   ${jsonbObjectSql("item -> 'metadata'")} as metadata,
                   item ? 'metadata' as has_metadata,
                   (item ->> 'baseVersion')::bigint as base_version,
                   coalesce((item ->> 'isDeleted')::boolean, false) as should_delete,
                   source.position
              from jsonb_array_elements($2::jsonb) with ordinality as source(item, position)
          ), thread as (
            select (item ->> 'id')::uuid as id,
                   (item ->> 'parentId')::uuid as parent_id
              from jsonb_array_elements($3::jsonb) as source(item)
          ), updated as (
            update web_messages as existing
               set content = incoming.content,
                   model = case when incoming.has_model then incoming.model else existing.model end,
                   provider = case when incoming.has_provider then incoming.provider else existing.provider end,
                   input_tokens = case when incoming.has_input_tokens then incoming.input_tokens else existing.input_tokens end,
                   output_tokens = case when incoming.has_output_tokens then incoming.output_tokens else existing.output_tokens end,
                   metadata = ${SYNC_PUSHED_MESSAGE_METADATA_SQL},
                   updated_at = now()
              from input as incoming, web_conversations as parent
             where not incoming.should_delete
               and incoming.base_version > 0
               and existing.id = incoming.id
               and existing.conversation_id = incoming.conversation_id
               and existing.role = incoming.role
               and existing.deleted_at is null
               and existing.server_version = incoming.base_version
               and parent.id = existing.conversation_id and parent.user_id = $1
               and not parent.is_temporary
               and (
                 existing.content is distinct from incoming.content
                 or (incoming.has_model and existing.model is distinct from incoming.model)
                 or (incoming.has_provider and existing.provider is distinct from incoming.provider)
                 or (incoming.has_input_tokens and existing.input_tokens is distinct from incoming.input_tokens)
                 or (incoming.has_output_tokens and existing.output_tokens is distinct from incoming.output_tokens)
                   or (incoming.has_metadata and coalesce(existing.metadata, '{}'::jsonb) is distinct from ${SYNC_PUSHED_MESSAGE_METADATA_SQL})
               )
            returning existing.id, existing.server_version
          ), inserted as (
            insert into web_messages
              (id, conversation_id, role, content, model, provider, input_tokens,
               output_tokens, metadata, created_at, updated_at, deleted_at, parent_id)
            select incoming.id, incoming.conversation_id, incoming.role, incoming.content,
                   incoming.model, incoming.provider, incoming.input_tokens,
                   incoming.output_tokens,
                   case when jsonb_typeof(incoming.metadata) = 'object'
                     then incoming.metadata - '${ASSISTANT_CONTENT_EDIT_METADATA_KEY}'
                     else incoming.metadata end,
                   -- One now() for every row of a batch tied a question and its
                   -- answer, and readers order by created_at at millisecond precision.
                   ${nextMessageTimeSql('incoming.conversation_id')}
                     + (incoming.position - 1) * interval '1 millisecond',
                   now() + (incoming.position - 1) * interval '1 millisecond',
                   case when incoming.should_delete then now() else null end,
                   thread.parent_id
              from input as incoming
              left join thread on thread.id = incoming.id
             where incoming.base_version = 0
               and exists (
               select 1 from web_conversations parent
                where parent.id = incoming.conversation_id and parent.user_id = $1
                  and parent.deleted_at is null
                  and not parent.is_temporary
             )
            on conflict (id) do nothing
            returning id, server_version
          ), tombstoned as (
            update web_messages as existing
               set deleted_at = now(), updated_at = now()
              from input as incoming, web_conversations as parent
             where incoming.should_delete
               and incoming.base_version > 0
               and existing.id = incoming.id
               and existing.conversation_id = incoming.conversation_id
               and existing.deleted_at is null
               and existing.server_version = incoming.base_version
               and parent.id = existing.conversation_id and parent.user_id = $1
            returning existing.id, existing.server_version
          ), idempotent as (
            select existing.id, existing.server_version
              from input as incoming
              join web_messages as existing on existing.id = incoming.id
              join web_conversations as parent
                on parent.id = existing.conversation_id and parent.user_id = $1
             where existing.conversation_id = incoming.conversation_id
               and (
                 (incoming.should_delete and existing.deleted_at is not null)
                 or (
                   not incoming.should_delete and existing.deleted_at is null
                   and existing.role = incoming.role and existing.content = incoming.content
                   and (not incoming.has_model or existing.model is not distinct from incoming.model)
                   and (not incoming.has_provider or existing.provider is not distinct from incoming.provider)
                   and (not incoming.has_input_tokens or existing.input_tokens = incoming.input_tokens)
                   and (not incoming.has_output_tokens or existing.output_tokens = incoming.output_tokens)
                   and (not incoming.has_metadata or coalesce(existing.metadata, '{}'::jsonb) = ${SYNC_PUSHED_MESSAGE_METADATA_SQL})
                 )
               )
          ), applied_rows as materialized (
            select id, server_version from updated
            union all select id, server_version from inserted
            union all select id, server_version from tombstoned
            union all select id, server_version from idempotent
          ), conflict_rows as (
            select incoming.id,
                   case when current.id is null or owner.id is null then null else jsonb_build_object(
                     'id', current.id::text, 'conversation_id', current.conversation_id::text,
                     'parent_id', current.parent_id::text,
                     'role', current.role, 'content', current.content, 'model', current.model,
                     'provider', current.provider, 'input_tokens', current.input_tokens,
                     'output_tokens', current.output_tokens,
                     'metadata', current.metadata, 'created_at', current.created_at,
                     'updated_at', current.updated_at, 'deleted_at', current.deleted_at,
                     'server_version', current.server_version::text
                   ) end as current
              from input as incoming
              left join web_messages as current on current.id = incoming.id
             left join web_conversations as owner
                on owner.id = current.conversation_id and owner.user_id = $1
             where not exists (select 1 from applied_rows where applied_rows.id = incoming.id)
          )
          select 'applied'::text as kind, id::text, server_version::text, null::jsonb as current
            from applied_rows
          union all
          select 'conflict'::text, id::text, null::text, current from conflict_rows
        `;

// The phone sends every field of a changed chat, so what it changed is read from the values.
const ONLY_NAME_OR_PIN_CHANGED_SQL = `(
                     (incoming.has_title and incoming.title is distinct from existing.title)
                     or (incoming.has_pinned and incoming.pinned is distinct from existing.pinned)
                   ) and not (
                     (incoming.has_model and incoming.model is distinct from existing.model)
                     or (incoming.has_project_id and incoming.project_id is distinct from existing.project_id)
                   )`;

const CLEAR_COMPACTION_SUMMARY_SQL = `update web_conversations
             set compaction_summary = null,
                 compaction_summary_through_message_id = null,
                 compaction_summary_digest = null
           where user_id = $1
             and id = any($2::uuid[])
             and compaction_summary is not null`;

const RECORD_ARTIFACT_VERSIONS_SQL = `insert into web_artifact_versions
             (artifact_id, version, content, content_hash)
           select artifact.id, artifact.current_version, artifact.content,
                  encode(sha256(convert_to(artifact.content, 'UTF8')), 'hex')
             from web_artifacts as artifact
            where artifact.user_id = $1
              and artifact.id = any($2::uuid[])
              and artifact.deleted_at is null
           on conflict (artifact_id, version) do nothing`;

/**
 * The conversations whose turns this batch actually changed. A push that only
 * conflicts leaves every row as it was, so the summary covering them still
 * answers for what it summarised.
 */
function conversationsApplied(
  messages: MessageSyncPushItem[],
  rows: Array<BatchRow<MessageDelta>>,
): string[] {
  const applied = new Set(rows.flatMap((row) => (row.kind === 'applied' ? [row.id] : [])));
  return [
    ...new Set(messages.filter((item) => applied.has(item.id)).map((item) => item.conversationId)),
  ];
}

type UserScopedDb = Awaited<ReturnType<typeof getUserScopedDb>>['db'];
type ThreadParent = { id: string; parentId: string | null };

/** What the message DELETE route does to a thread, for rows this push withdrew. */
async function detachDeletedMessages(
  tx: UserScopedDb,
  scope: ThreadScope,
  messageIds: readonly string[],
  activeLeafMessageId: string | null,
  wasInLine: boolean,
): Promise<void> {
  let readerLeafId = activeLeafMessageId;
  for (const messageId of messageIds) {
    // Read one at a time: detaching the row before it may have moved this one.
    const [target] = await tx.query<{ id: string; parent_id: string | null }>(
      'select id, parent_id from web_messages where id = $1 and conversation_id = $2 limit 1',
      [messageId, scope.conversationId],
    );
    if (!target) continue;
    const movedLeafId = await detachMessage(tx, scope, target, readerLeafId, wasInLine);
    if (movedLeafId !== undefined) readerLeafId = movedLeafId;
  }
}

/**
 * Closing a thread up around a deleted row writes to the rows beside it, which
 * can be rows of this same push; reported at their earlier version, the client's
 * next push of them would conflict with itself.
 */
async function refreshAppliedVersions(
  tx: UserScopedDb,
  rows: Array<BatchRow<MessageDelta>>,
): Promise<void> {
  const applied = rows.filter((row) => row.kind === 'applied');
  if (applied.length === 0) return;
  const current = await tx.query<{ id: string; server_version: string }>(
    `select id::text as id, server_version::text as server_version
       from web_messages
      where id = any($1::uuid[])`,
    [applied.map((row) => row.id)],
  );
  const versions = new Map(current.map((row) => [row.id, row.server_version]));
  for (const row of applied) row.server_version = versions.get(row.id) ?? row.server_version;
}

/**
 * Applies one push batch of messages, giving the new rows of any conversation
 * that has been branched a place in its tree.
 *
 * A conversation whose messages name no parents is still linear, and stays that
 * way: its new rows name no parents either. Every conversation that gains or loses
 * a message pays for the row lock, once for the whole batch, because another device
 * can branch it between a read and the insert and the new rows would then be
 * stored outside the thread. A batch of edits changes no thread and takes no lock.
 *
 * The scope carried into the lock is the conversation's own workspace, not the
 * request's. A push writes any row its owner owns, the insert below asks only
 * for `user_id`, so scoping the thread by the active workspace instead would
 * leave a device syncing a conversation from another one writing rows with no
 * parent, which is the defect this exists to close.
 */
async function pushMessages(
  db: UserScopedDb,
  userId: string,
  messages: MessageSyncPushItem[],
): Promise<Array<BatchRow<MessageDelta>>> {
  const leafRows = await db.query<{
    id: string;
    organization_id: string | null;
  }>(
    `select id::text as id,
            organization_id::text as organization_id
       from web_conversations
      where id = any($1::uuid[])
        and user_id = $2
        and deleted_at is null`,
    [[...new Set(messages.map((item) => item.conversationId))], userId],
  );

  const deletions = messages.filter((item) => item.isDeleted && Number(item.baseVersion) > 0);
  const losesMessage = new Set(deletions.map((item) => item.conversationId));
  // Only the rows this batch creates take a parent. An edit or a tombstone
  // carries a base version, which means the row it names already has a lineage,
  // and re-deciding it here would move a turn the reader has kept.
  const newRows = messages.filter((item) => Number(item.baseVersion) === 0 && !item.isDeleted);
  const reshaped = new Set([...losesMessage, ...newRows.map((item) => item.conversationId)]);

  // Locked in a stable order so two pushes carrying the same pair of
  // conversations queue behind each other rather than deadlock. Compared by
  // code unit, not collation: the guarantee holds only while every writer
  // agrees on the order, and localeCompare would hand a server with different
  // locale data its own idea of where a hyphen sorts.
  const threadScopes: ThreadScope[] = leafRows
    .flatMap((row) =>
      reshaped.has(row.id)
        ? [{ conversationId: row.id, userId, organizationId: row.organization_id ?? null }]
        : [],
    )
    .sort((left, right) => {
      if (left.conversationId === right.conversationId) return 0;
      return left.conversationId < right.conversationId ? -1 : 1;
    });

  if (threadScopes.length === 0) {
    const rows = await db.query<BatchRow<MessageDelta>>(PUSH_MESSAGES_SQL, [
      userId,
      JSON.stringify(messages),
      JSON.stringify([]),
    ]);
    const touched = conversationsApplied(messages, rows);
    if (touched.length > 0) await db.execute(CLEAR_COMPACTION_SUMMARY_SQL, [userId, touched]);
    return rows;
  }

  return db.transaction(async (tx) => {
    // An id the table already holds is skipped by the insert's on-conflict, so
    // it never becomes a row of this conversation, and the row behind it in the
    // batch must not be chained onto it: that parent would point out of the
    // conversation, and because 0156's parent_id is NO ACTION while the delete
    // route splices only same-conversation children, it would pin the row it
    // names against deletion permanently.
    //
    // Deliberately unscoped. The conflict fires on the primary key, so
    // ownership does not narrow which ids are already taken. The same-statement
    // membership check that would make this structural is not available: a
    // chained parent is itself inserted by this statement, so a join back to
    // web_messages cannot see it and would null out every link but the first.
    const takenRows = await tx.query<{ id: string }>(
      'select id::text as id from web_messages where id = any($1::uuid[])',
      [newRows.map((item) => item.id)],
    );
    const taken = new Set(takenRows.map((row) => row.id));

    const chainable = new Map<string, MessageSyncPushItem[]>();
    for (const item of newRows) {
      if (taken.has(item.id)) continue;
      const bucket = chainable.get(item.conversationId);
      if (bucket) bucket.push(item);
      else chainable.set(item.conversationId, [item]);
    }

    const threadParents: ThreadParent[] = [];
    const advanceTo = new Map<ThreadScope, string>();
    const readerLeaves = new Map<ThreadScope, string | null>();
    const linesToRecord = new Set<ThreadScope>();

    for (const scope of threadScopes) {
      const bucket = chainable.get(scope.conversationId);
      // Every new row of this conversation was already stored, so its shape stays.
      if (!bucket && !losesMessage.has(scope.conversationId)) continue;

      let leafMessageId = await lockConversationThread(tx, scope);
      readerLeaves.set(scope, leafMessageId);
      // Recorded after the batch and not here: chaining the turns gives them new
      // versions, and the edits and deletes of this batch name the ones they have.
      if (await lineNeedsRecording(tx, scope.conversationId, leafMessageId)) {
        linesToRecord.add(scope);
        continue;
      }
      if (!bucket) continue;
      if (leafMessageId === null && (await conversationIsUnbranched(tx, scope.conversationId))) {
        continue;
      }
      const continuesFrom = bucket[0]?.role === 'user' ? resolveShownEnd : resolveThreadEnd;
      leafMessageId = await continuesFrom(tx, scope.conversationId, leafMessageId);

      for (const item of bucket) {
        threadParents.push({ id: item.id, parentId: leafMessageId });
        leafMessageId = item.id;
        advanceTo.set(scope, item.id);
      }
    }

    const rows = await tx.query<BatchRow<MessageDelta>>(PUSH_MESSAGES_SQL, [
      userId,
      JSON.stringify(messages),
      JSON.stringify(threadParents),
    ]);

    // Only a row this batch actually wrote into this conversation may become
    // its leaf. An id already taken elsewhere is skipped by the insert's
    // on-conflict and reported as a conflict, and pointing the visible path at
    // it would land the reader on a message that is not in the thread.
    //
    // Matching on the id alone is sound only because one id appears at most
    // once in a push, which `rejectDuplicateIds` in the request schema
    // enforces. Were an id allowed to repeat across two conversations, an
    // applied row of one would answer for the other.
    const appliedIds = new Set(rows.flatMap((row) => (row.kind === 'applied' ? [row.id] : [])));
    for (const [scope, leafMessageId] of advanceTo) {
      if (!appliedIds.has(leafMessageId)) continue;
      await setActiveLeaf(tx, scope, leafMessageId);
      readerLeaves.set(scope, leafMessageId);
    }
    for (const [scope, leafMessageId] of readerLeaves) {
      const deletedIds = deletions
        .filter((item) => item.conversationId === scope.conversationId && appliedIds.has(item.id))
        .map((item) => item.id);
      const wasInLine = linesToRecord.has(scope);
      await detachDeletedMessages(tx, scope, deletedIds, leafMessageId, wasInLine);
      if (wasInLine) await recordLine(tx, scope);
    }
    if (deletions.length > 0 || linesToRecord.size > 0) await refreshAppliedVersions(tx, rows);
    const touched = conversationsApplied(messages, rows);
    if (touched.length > 0) await tx.execute(CLEAR_COMPACTION_SUMMARY_SQL, [userId, touched]);
    return rows;
  });
}

function countNewSyncItems(items: ReadonlyArray<{ baseVersion: string }>): number {
  return items.filter((item) => Number(item.baseVersion) === 0).length;
}

async function handlePush(request: NextRequest) {
  const { db, userId, organizationId, surface } = await getUserScopedDb(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const syncGate = await buildChatSyncGateResponse(userId, request, surface ?? 'unknown');
  if (syncGate) return syncGate;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON body');
  }
  if (isLegacyNoopPush(rawBody)) {
    return NextResponse.json({
      protocolVersion: SYNC_PROTOCOL_VERSION,
      applied: { conversations: [], messages: [], artifacts: [] },
      conflicts: { conversations: [], messages: [], artifacts: [] },
      cursor: '0',
    });
  }
  assertReadableSyncProtocol(rawBody);
  const parsed = ChatSyncPushRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw createError.validation('Invalid sync payload', parsed.error);
  }
  const { conversations = [], messages = [], artifacts = [] } = parsed.data;

  await assertProjectsBelongToActiveWorkspace(db, userId, organizationId, conversations);
  await assertFreeDailyAllowance({
    db,
    userId,
    requested: {
      conversation_creates: countNewSyncItems(conversations),
      message_writes: countNewSyncItems(messages),
    },
  });

  const applied = {
    conversations: [] as Array<{ id: string; server_version: string }>,
    messages: [] as Array<{ id: string; server_version: string }>,
    artifacts: [] as Array<{ id: string; server_version: string }>,
  };
  const conflicts = {
    conversations: [] as Array<{ id: string; current: ConversationDelta | null }>,
    messages: [] as Array<{ id: string; current: MessageDelta | null }>,
    artifacts: [] as Array<{ id: string; current: ArtifactDelta | null }>,
  };

  try {
    if (conversations.length > 0) {
      const deletedIds = new Set(
        conversations.filter((conversation) => conversation.isDeleted).map(({ id }) => id),
      );
      const pushConversations = async (tx: typeof db) => {
        const pushed = await tx.query<BatchRow<ConversationDelta>>(
          `
          with input as materialized (
            select (item ->> 'id')::uuid as id,
                   item ->> 'title' as title,
                   item ? 'title' as has_title,
                   item ->> 'model' as model,
                   item ? 'model' as has_model,
                   item ->> 'projectId' as project_id,
                   item ? 'projectId' as has_project_id,
                   coalesce((item ->> 'pinned')::boolean, false) as pinned,
                   item ? 'pinned' as has_pinned,
                   (item ->> 'baseVersion')::bigint as base_version,
                   coalesce((item ->> 'isDeleted')::boolean, false) as should_delete
              from jsonb_array_elements($1::jsonb) as source(item)
          ), updated as (
            update web_conversations as existing
               set title = case when incoming.has_title then incoming.title else existing.title end,
                   model = case when incoming.has_model then incoming.model else existing.model end,
                   project_id = case when incoming.has_project_id then incoming.project_id else existing.project_id end,
                   pinned = case when incoming.has_pinned then incoming.pinned else existing.pinned end,
                   updated_at = case when incoming.should_delete then now() else existing.updated_at end,
                   last_activity_at = case when ${ONLY_NAME_OR_PIN_CHANGED_SQL} then existing.last_activity_at else now() end,
                   deleted_at = case when incoming.should_delete then now() else null end
              from input as incoming
             where existing.id = incoming.id
               and existing.user_id = $2
               and existing.server_version = incoming.base_version
               and (existing.deleted_at is null or incoming.should_delete)
               and not (
                 incoming.has_project_id
                 and nullif(incoming.project_id, '') is not null
                 and coalesce(existing.is_temporary, false)
               )
               and (
                 not incoming.has_project_id
                 or incoming.project_id is null
                 or exists (
                   select 1 from public.user_projects as p
                    where p.id::text = incoming.project_id
                      and ${SYNCABLE_PROJECT_ACCESS_SQL}
                 )
               )
            returning existing.id, existing.server_version
          ), inserted as (
            insert into web_conversations
              (id, user_id, title, model, project_id, pinned, created_at, updated_at, deleted_at)
            select incoming.id, $2, incoming.title, incoming.model, incoming.project_id,
                   incoming.pinned, now(), now(),
                   case when incoming.should_delete then now() else null end
              from input as incoming
             where incoming.base_version = 0
               and (
                 not incoming.has_project_id
                 or incoming.project_id is null
                 or exists (
                   select 1 from public.user_projects as p
                    where p.id::text = incoming.project_id
                      and ${SYNCABLE_PROJECT_ACCESS_SQL}
                 )
               )
            on conflict (id) do nothing
            returning id, server_version
          ), applied_rows as materialized (
            select id, server_version from updated
            union all select id, server_version from inserted
          ), conflict_rows as (
            select incoming.id,
                   case when current.id is null then null else jsonb_build_object(
                     'id', current.id::text, 'title', current.title, 'model', current.model,
                     'project_id', current.project_id, 'pinned', current.pinned,
                     'starred', current.starred, 'archived', current.archived,
                     'active_leaf_message_id', current.active_leaf_message_id::text,
                     'created_at', current.created_at, 'updated_at', current.updated_at,
                     'deleted_at', current.deleted_at,
                     'server_version', current.server_version::text
                   ) end as current
              from input as incoming
              left join web_conversations as current
                on current.id = incoming.id and current.user_id = $2
             where not exists (select 1 from applied_rows where applied_rows.id = incoming.id)
          )
          select 'applied'::text as kind, id::text, server_version::text, null::jsonb as current
            from applied_rows
          union all
          select 'conflict'::text, id::text, null::text, current from conflict_rows
        `,
          [JSON.stringify(conversations), userId, organizationId],
        );
        const deletedNow = pushed
          .filter((row) => row.kind === 'applied' && deletedIds.has(row.id))
          .map((row) => row.id);
        if (deletedNow.length > 0) {
          await unpublishArtifactsForConversations(tx, { userId, conversationIds: deletedNow });
          await revokeSharesOfDeletedConversations(tx, { userId, organizationId });
        }
        return pushed;
      };
      const rows =
        deletedIds.size > 0 ? await db.transaction(pushConversations) : await pushConversations(db);
      collectBatchRows(rows, applied.conversations, conflicts.conversations);
    }

    if (messages.length > 0) {
      await markSyncedConversationsGoogleUserData(db, userId, organizationId ?? null, messages);
      const rows = await retryLockConflict(() => pushMessages(db, userId, messages));
      collectBatchRows(rows, applied.messages, conflicts.messages);

      // Every message insert touches its conversation's timestamp
      // (update_conversation_on_message), which assigns the conversation a
      // new server_version. A conversation applied earlier in this same push
      // would otherwise be reported at its pre-message version, and the
      // client's next push of it, carrying that version as its base, came back
      // as a conflict with itself on every second turn.
      if (applied.conversations.length > 0) {
        const settled = await db.query<{ id: string; server_version: string }>(
          `select id::text as id, server_version::text as server_version
             from web_conversations
            where user_id = $1 and id = any($2::uuid[])`,
          [userId, applied.conversations.map((row) => row.id)],
        );
        const settledById = new Map(settled.map((row) => [row.id, row.server_version]));
        for (const row of applied.conversations) {
          row.server_version = settledById.get(row.id) ?? row.server_version;
        }
      }
      conflicts.messages = conflicts.messages.map((conflict) =>
        conflict.current
          ? {
              ...conflict,
              current: withClientMessageRole(
                withoutStoredCitationMarkupRow(withObjectMetadata(conflict.current, userId)),
              ),
            }
          : conflict,
      );

      // Device sync (desktop/mobile) is another real path that writes
      // assistant-authored web_messages rows, index the same way the live
      // chat turn does, so the web gallery can discover artifacts from
      // conversations synced in from another surface. Fire-and-forget: a
      // discovery aid, never allowed to fail or slow the sync response.
      // Indexed from the stored row, never from the payload that asked for the
      // write. The client's copy is a request; what the row holds after the
      // push is the fact, and the two differ whenever the write was rejected,
      // transformed, or raced by another device. Reading back also settles the
      // role and the conversation without trusting the same request twice.
      const pushedById = new Map(messages.map((item) => [item.id, item]));
      const candidateIds = applied.messages
        .filter((row) => {
          const pushed = pushedById.get(row.id);
          return pushed?.role === 'assistant' && !pushed.isDeleted;
        })
        .map((row) => row.id);

      if (candidateIds.length > 0) {
        const stored = await db.query<{
          id: string;
          conversation_id: string;
          organization_id: string | null;
          content: string;
          metadata: Record<string, unknown> | null;
        }>(
          `select message.id::text as id,
                  message.conversation_id::text as conversation_id,
                  conversation.organization_id::text as organization_id,
                  message.content,
                  message.metadata
             from web_messages as message
             join web_conversations as conversation
               on conversation.id = message.conversation_id
            where message.id = any($1::uuid[])
              and conversation.user_id = $2
              and message.role = 'assistant'
              and message.deleted_at is null`,
          [candidateIds, userId],
        );
        for (const row of stored) {
          scheduleArtifactIndexing({
            db,
            userId,
            conversationId: row.conversation_id,
            messageId: row.id,
            content: row.content,
            ...(row.metadata?.['artifactDerivation'] === EXPLICIT_ARTIFACT_DERIVATION_POLICY
              ? { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY }
              : {}),
          });
        }
        await Promise.all(
          stored.flatMap((row) => {
            const metadata = row.metadata ?? {};
            const runId = referencedCloudAgentRunId(metadata);
            if (!runId || 'finishReason' in metadata) return [];
            return [
              recordStoppedRunAssistantTurn({
                userId,
                organizationId: row.organization_id ?? null,
                runId,
                messageId: row.id,
              }),
            ];
          }),
        );
      }
    }

    if (artifacts.length > 0) {
      const rows = await db.query<BatchRow<ArtifactDelta>>(
        `
          with input as materialized (
            select (item ->> 'id')::uuid as id,
                   (item ->> 'conversationId')::uuid as conversation_id,
                   nullif(item ->> 'messageId', '')::uuid as message_id,
                   item ->> 'title' as title, item ->> 'artifactType' as artifact_type,
                   item ->> 'language' as language, item ->> 'content' as content,
                   coalesce((item ->> 'currentVersion')::integer, 1) as current_version,
                   coalesce((item ->> 'pinned')::boolean, false) as pinned,
                   coalesce(array(select jsonb_array_elements_text(item -> 'tags')), '{}') as tags,
                   (item ->> 'baseVersion')::bigint as base_version,
                   coalesce((item ->> 'isDeleted')::boolean, false) as should_delete
              from jsonb_array_elements($2::jsonb) as source(item)
          ), valid_input as materialized (
            select incoming.*
              from input as incoming
             where incoming.message_id is null or exists (
               select 1
                 from web_messages as source_message
                 join web_conversations as source_parent
                   on source_parent.id = source_message.conversation_id
                where source_message.id = incoming.message_id
                  and source_message.conversation_id = incoming.conversation_id
                  and source_parent.user_id = $1
                  and source_parent.deleted_at is null
                  and source_message.deleted_at is null
             )
          ), updated as (
            update web_artifacts as existing
               set title = incoming.title, artifact_type = incoming.artifact_type,
                   language = incoming.language, content = incoming.content,
                   current_version = incoming.current_version, pinned = incoming.pinned,
                   tags = incoming.tags,
                   message_id = coalesce(incoming.message_id, existing.message_id),
                   updated_at = now(),
                   deleted_at = case when incoming.should_delete then now() else null end
              from valid_input as incoming, web_conversations as parent
             where existing.id = incoming.id and existing.user_id = $1
               and existing.server_version = incoming.base_version
               and existing.conversation_id = incoming.conversation_id
               and (existing.deleted_at is null or incoming.should_delete)
               and parent.id = incoming.conversation_id and parent.user_id = $1
               and not parent.is_temporary
            returning existing.id, existing.server_version
          ), inserted as (
            insert into web_artifacts
              (id, user_id, conversation_id, message_id, title, artifact_type, language,
               content, current_version, pinned, tags, created_at, updated_at, deleted_at)
            select incoming.id, $1, incoming.conversation_id, incoming.message_id,
                   incoming.title, incoming.artifact_type, incoming.language, incoming.content,
                   incoming.current_version, incoming.pinned, incoming.tags, now(), now(),
                   case when incoming.should_delete then now() else null end
              from valid_input as incoming
             where incoming.base_version = 0 and exists (
               select 1 from web_conversations parent
                where parent.id = incoming.conversation_id and parent.user_id = $1
                  and parent.deleted_at is null
                  and not parent.is_temporary
             )
            on conflict (id) do nothing
            returning id, server_version
          ), applied_rows as materialized (
            select id, server_version from updated union all select id, server_version from inserted
          ), conflict_rows as (
            select incoming.id,
                   case when current.id is null then null else jsonb_build_object(
                     'id', current.id::text, 'conversation_id', current.conversation_id::text,
                     'message_id', current.message_id::text, 'title', current.title,
                     'artifact_type', current.artifact_type, 'language', current.language,
                     'content', current.content, 'current_version', current.current_version,
                     'pinned', current.pinned, 'tags', current.tags,
                     'created_at', current.created_at, 'updated_at', current.updated_at,
                     'deleted_at', current.deleted_at,
                     'server_version', current.server_version::text
                   ) end as current
              from input as incoming
              left join web_artifacts as current on current.id = incoming.id and current.user_id = $1
             where not exists (select 1 from applied_rows where applied_rows.id = incoming.id)
          )
          select 'applied'::text as kind, id::text, server_version::text, null::jsonb as current
            from applied_rows
          union all
          select 'conflict'::text, id::text, null::text, current from conflict_rows
        `,
        [userId, JSON.stringify(artifacts)],
      );
      collectBatchRows(rows, applied.artifacts, conflicts.artifacts);
      conflicts.artifacts = conflicts.artifacts.map((conflict) =>
        conflict.current
          ? { ...conflict, current: withoutStoredCitationMarkupArtifact(conflict.current) }
          : conflict,
      );
      if (applied.artifacts.length > 0) {
        await db.query(RECORD_ARTIFACT_VERSIONS_SQL, [
          userId,
          applied.artifacts.map((row) => row.id),
        ]);
      }
    }

    const conflictRows = [
      ...conflicts.conversations.flatMap((c) => (c.current ? [c.current] : [])),
      ...conflicts.messages.flatMap((c) => (c.current ? [c.current] : [])),
      ...conflicts.artifacts.flatMap((c) => (c.current ? [c.current] : [])),
    ];
    const cursor = maxServerVersion(
      '0',
      applied.conversations,
      applied.messages,
      applied.artifacts,
      conflictRows,
    );
    return NextResponse.json(
      ChatSyncPushResponseSchema.parse({
        protocolVersion: SYNC_PROTOCOL_VERSION,
        applied,
        conflicts,
        cursor,
      }),
    );
  } catch (error) {
    logger.error({ error, userId }, 'Cloud sync push failed');
    throw createError.internal('Failed to push sync changes');
  }
}

function collectBatchRows<T>(
  rows: Array<BatchRow<T>>,
  applied: Array<{ id: string; server_version: string }>,
  conflicts: Array<{ id: string; current: T | null }>,
): void {
  for (const row of rows) {
    if (row.kind === 'applied' && row.server_version !== null) {
      applied.push({ id: row.id, server_version: row.server_version });
    } else if (row.kind === 'conflict') {
      conflicts.push({ id: row.id, current: row.current });
    } else {
      throw new Error('Chat sync database returned an invalid batch result');
    }
  }
}

/**
 * The floor the shared contract defines, applied before the batch is parsed so
 * a caller below it reads a sentence naming the remedy rather than a list of
 * fields it has never heard of.
 */
function assertReadableSyncProtocol(value: unknown): void {
  const body = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const decision = resolveSyncProtocolVersion((body as Record<string, unknown>)['protocolVersion']);
  if (decision.compatibility === 'readable') return;
  const message = syncProtocolRefusalMessage(decision, 'chat sync');
  if (decision.compatibility === 'too_new') throw createError.validation(message);
  throw createError.clientUpdateRequired(message);
}

function isLegacyNoopPush(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  if ('protocolVersion' in body) return false;
  return ['conversations', 'messages', 'artifacts'].every(
    (key) => body[key] === undefined || (Array.isArray(body[key]) && body[key].length === 0),
  );
}

/**
 * Compute the SAFE next pull cursor.
 *
 * `conversations` and `messages` are paginated INDEPENDENTLY (separate LIMITs) but
 * share one `server_version` sequence, and a row's version is reassigned on every
 * update (so a conversation can be re-versioned ABOVE its own older messages). If we
 * advanced the cursor to the global max, the lagging table's rows whose version
 * falls in the gap would be `> since` no longer and never returned again, silent
 * loss. So when a table saturates its page, the cursor must not pass the LOWEST
 * saturated frontier (the last/highest version that table delivered); the next page
 * re-requests the overlap, which the client UPSERTs idempotently. When nothing
 * saturates, every row `> since` was delivered, so advance to the global max.
 *
 * Inputs are ordered `by server_version asc`, so the last element is each table's
 * frontier. Exported for direct unit testing.
 */
export function computePullCursor(
  since: string,
  conversations: Array<{ server_version: string }>,
  messages: Array<{ server_version: string }>,
  convSaturated: boolean,
  msgSaturated: boolean,
  artifacts: Array<{ server_version: string }> = [],
  artSaturated = false,
): string {
  if (!convSaturated && !msgSaturated && !artSaturated) {
    return maxServerVersion(since, conversations, messages, artifacts);
  }
  const frontiers: string[] = [];
  if (convSaturated && conversations.length > 0) {
    frontiers.push(conversations[conversations.length - 1]!.server_version);
  }
  if (msgSaturated && messages.length > 0) {
    frontiers.push(messages[messages.length - 1]!.server_version);
  }
  if (artSaturated && artifacts.length > 0) {
    frontiers.push(artifacts[artifacts.length - 1]!.server_version);
  }
  if (frontiers.length === 0) return since;
  return frontiers.reduce((min, v) => (bigintGreater(min, v) ? v : min), frontiers[0]!);
}

function maxServerVersion(
  base: string,
  ...lists: Array<Array<{ server_version: string }>>
): string {
  let max = base;
  for (const list of lists) {
    for (const row of list) {
      if (bigintGreater(row.server_version, max)) max = row.server_version;
    }
  }
  return max;
}

function bigintGreater(a: string, b: string): boolean {
  const na = a.replace(/^0+/, '') || '0';
  const nb = b.replace(/^0+/, '') || '0';
  if (na.length !== nb.length) return na.length > nb.length;
  return na > nb;
}

export const GET = withCorsRoute(withErrorHandler(handlePull));
export const POST = withCorsRoute(withErrorHandler(handlePush));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
