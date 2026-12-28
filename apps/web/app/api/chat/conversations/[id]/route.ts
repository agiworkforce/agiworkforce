import { NextRequest, NextResponse } from 'next/server';
import {
  MANAGED_CLOUD_TRANSCRIPT_VERSION_HEADER,
  ManagedCloudMessageWireSchema,
} from '@agiworkforce/cloud-contracts';
import { withErrorHandler } from '@/lib/error-handler';
import { CONVERSATION_API_ROUTE_DEADLINE_MS } from '@/lib/deadline-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { withIsoTimestamps } from '@/lib/server/iso-timestamps';
import { withClientMessageRole } from '@/lib/server/client-message-role';
import { withObjectMessageMetadata } from '@/lib/server/message-metadata-repair';
import { withoutStoredCitationMarkup } from '@/lib/server/stored-assistant-text';
import { UpdateConversationSchema } from '@/lib/validations/chat';
import { killE2BSession } from '@/lib/e2b/runtime';
import { unpublishArtifactsForConversations } from '@/lib/services/published-artifact-service';
import { revokeSharesOfDeletedConversations } from '@/lib/services/shared-session-revocation';
import { managedCloudE2BSessionScope } from '@/lib/e2b/session-store';
import {
  CONVERSATION_WORK_MODE_SELECT,
  type ChatConversationRow,
  type ChatMessageRow,
} from '@/lib/server/neon-chat';
import { getUserScopedDb } from '@/lib/server/rls-db';
import {
  conversationContinuationSchemaReady,
  readConversationContinuation,
} from '@/app/api/llm/v1/chat/completions/lib/conversation-continuation';
import {
  END_HAS_TURNS_BELOW_SQL,
  mendThread,
  newestDescendants,
  readAsMended,
  resolveUnrecordedLeaves,
  THREAD_HAS_GAPS_SQL,
  withMendedParent,
} from './messages/lib/message-thread';
import { isConfiguredManagedModelRoute } from '@/lib/server/model-catalogue';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { endMcpBackgroundTasksForConversation } from '@/lib/connectors/mcp-background-task-jobs';
import { TEMPORARY_CHAT_PROJECT_REFUSAL } from '@/lib/temporary-chat-policy';
import { selectChatProject } from '@/lib/server/project-read-access';
import {
  preconditionFailedResponse,
  readIfMatchVersion,
  versionEtag,
} from '@/lib/http-preconditions';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** What a request changes without the chat counting as used in workspace retention. */
const NO_CHAT_ACTIVITY: ReadonlySet<string> = new Set([
  'title',
  'expectedTitle',
  'pinned',
  'activeLeafMessageId',
  'draft',
  'draftUpdatedAt',
]);

// The cached compaction summary is model-facing text written from this
// conversation, so it goes when the conversation does rather than waiting for a
// restore to hand it back.
const DELETE_CONVERSATION_SQL = `
  update web_conversations
     set deleted_at = now(),
         updated_at = now(),
         compaction_summary = null,
         compaction_summary_through_message_id = null,
         compaction_summary_digest = null
   where id = $1
     and user_id = $2
     and organization_id is not distinct from $3
     and deleted_at is null
  returning id
`;

const MARK_TEMPORARY_IMAGE_JOBS_SQL = `
  update public.image_generation_jobs
     set temporary_chat = true
   where conversation_id = $1
     and user_id = $2
     and not temporary_chat
`;

const MARK_TEMPORARY_VIDEO_JOBS_SQL = `
  update public.video_generation_jobs
     set temporary_chat = true
   where conversation_id = $1
     and user_id = $2
     and not temporary_chat
`;

const PENDING_REVOCATION_SQL = `
  select c.id
    from web_conversations c
   where c.id = $3
     and c.user_id = $1
     and c.organization_id is not distinct from $2
     and c.deleted_at is not null
     and exists (
       select 1
         from public.published_artifacts pa
        where pa.conversation_id = c.id
          and pa.user_id = $1
     )
`;

// Every write gives its row a higher version, so the sum moves with an edit, a
// soft delete or a new message even when an older version commits after a newer one.
const TRANSCRIPT_VERSION_SQL = `
  select count(*)::text as rows, coalesce(sum(server_version), 0)::text as versions
    from web_messages
   where conversation_id = $1
`;

type RouteContext = { params: Promise<{ id: string }> };

type VersionedConversationRow = ChatConversationRow & {
  server_version: string;
  thread_has_gaps?: boolean;
  end_has_turns_below?: boolean;
};

function withVersion({
  thread_has_gaps: _mended,
  end_has_turns_below: _passed,
  ...conversation
}: VersionedConversationRow) {
  return { conversation, version: conversation.server_version };
}

async function handleGetConversation(request: NextRequest, context: RouteContext) {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation-read');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);
  const { id } = await context.params;

  if (!UUID_RE.test(id)) {
    throw createError.notFound('Conversation not found');
  }

  const url = new URL(request.url);
  const rawLimit = parseInt(url.searchParams.get('limit') ?? '100', 10);
  const rawOffset = parseInt(url.searchParams.get('offset') ?? '0', 10);
  const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 100, 1), 500);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

  const heldTranscript = request.headers.get(MANAGED_CLOUD_TRANSCRIPT_VERSION_HEADER);
  // Every message is looked at for a gap, so only the first page of a chat asks.
  const readVersions = () =>
    Promise.all([
      db.query<VersionedConversationRow>(
        `
      select id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, active_leaf_message_id, draft, draft_updated_at, instructions, created_at, updated_at,
        server_version::text as server_version,
        ${offset === 0 ? THREAD_HAS_GAPS_SQL : 'false as thread_has_gaps'},
        ${END_HAS_TURNS_BELOW_SQL},
        ${CONVERSATION_WORK_MODE_SELECT}
      from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1
    `,
        [id, userId, organizationId],
      ),
      // Read before the messages: a write landing in between leaves the reader
      // with an older version than its rows, which costs one more read and hides nothing.
      heldTranscript === null
        ? Promise.resolve<{ rows: string; versions: string }[]>([])
        : db.query<{ rows: string; versions: string }>(TRANSCRIPT_VERSION_SQL, [id]),
    ]);
  let [[versionedConversation], [messageVersions]] = await readVersions();
  if (versionedConversation?.thread_has_gaps) {
    await mendThread(db, { conversationId: id, userId, organizationId });
    [[versionedConversation], [messageVersions]] = await readVersions();
  }

  if (!versionedConversation) {
    throw createError.notFound('Conversation not found');
  }
  const { conversation, version } = withVersion(versionedConversation);
  const transcriptVersion = messageVersions
    ? `${version}.${messageVersions.rows}.${messageVersions.versions}`
    : null;
  if (transcriptVersion !== null && heldTranscript === transcriptVersion) {
    return new NextResponse(null, {
      status: 304,
      headers: { [MANAGED_CLOUD_TRANSCRIPT_VERSION_HEADER]: transcriptVersion },
    });
  }

  try {
    const recordedLeafId = conversation.active_leaf_message_id ?? null;
    const [messages, countRows, continuation, shownEnds] = await Promise.all([
      db.query<ChatMessageRow & { parent_deleted?: boolean }>(
        `
          select id, parent_id, role, content, model, provider, input_tokens, output_tokens, created_at, metadata,
            exists (
              select 1
                from public.web_messages gone
               where gone.id = web_messages.parent_id and gone.deleted_at is not null
            ) as parent_deleted
          from web_messages
          where conversation_id = $1
            and deleted_at is null
          order by created_at asc, id asc
          limit $2 offset $3
        `,
        [id, limit, offset],
      ),
      db.query<{ total: string }>(
        'select count(*)::text as total from web_messages where conversation_id = $1 and deleted_at is null',
        [id],
      ),
      // Resolved live, so a deleted original reads as "an earlier chat". The
      // header is a nicety: a failure here leaves it off, never the chat.
      conversationContinuationSchemaReady(db, { cached: true })
        .then((ready) =>
          ready
            ? readConversationContinuation(db, { conversationId: id, userId, organizationId })
            : null,
        )
        .catch((error: unknown) => {
          logger.warn({ error, conversationId: id }, 'Conversation continuation read failed');
          return null;
        }),
      recordedLeafId === null
        ? resolveUnrecordedLeaves(db, [id])
        : versionedConversation.end_has_turns_below
          ? newestDescendants(db, new Map([[id, recordedLeafId]]))
          : new Map<string, string>(),
    ]);

    const unmended =
      versionedConversation.thread_has_gaps || messages.some((message) => message.parent_deleted)
        ? await readAsMended(db, id, recordedLeafId)
        : null;
    const shownEndId = unmended ? unmended.endId : shownEnds.get(id);
    const total = parseInt(countRows[0]?.total ?? '0', 10);
    const hasMore = offset + messages.length < total;

    const response = NextResponse.json({
      conversation: {
        ...conversation,
        ...(continuation ?? {}),
        ...(shownEndId === undefined ? {} : { active_leaf_message_id: shownEndId }),
      },
      messages: withIsoTimestamps(
        withoutStoredCitationMarkup(
          messages.map(({ parent_deleted: _gap, ...message }) =>
            withObjectMessageMetadata(withMendedParent(message, unmended), {
              userId,
              conversationId: id,
            }),
          ),
        ),
      ).map((message) => ManagedCloudMessageWireSchema.parse(withClientMessageRole(message))),
      total,
      hasMore,
    });
    if (version) response.headers.set('etag', versionEtag(version));
    if (transcriptVersion) {
      response.headers.set(MANAGED_CLOUD_TRANSCRIPT_VERSION_HEADER, transcriptVersion);
    }
    return response;
  } catch (error) {
    logger.error({ error, conversationId: id }, 'Failed to fetch messages');
    throw createError.internal('Failed to fetch messages');
  }
}

async function handleUpdateConversation(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    throw createError.notFound('Conversation not found');
  }

  const precondition = readIfMatchVersion(request);
  if (precondition.kind === 'malformed') {
    throw createError.validation('If-Match must be a conversation version from its ETag');
  }
  const expectedVersion = precondition.kind === 'version' ? precondition.version : null;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }

  const validationResult = UpdateConversationSchema.safeParse(rawBody);
  if (!validationResult.success) {
    throw createError.validation('Invalid request body', validationResult.error);
  }
  const body = validationResult.data;
  if (body.selectedRouteId !== undefined && !body.model) {
    throw createError.validation('Select a model together with its provider route');
  }
  if (body.selectedRouteId && !isConfiguredManagedModelRoute(body.model!, body.selectedRouteId)) {
    throw createError.validation('The selected provider route cannot serve this model');
  }
  if (body.draftUpdatedAt !== undefined && !Object.prototype.hasOwnProperty.call(body, 'draft')) {
    throw createError.validation('A draft revision requires a draft');
  }

  /**
   * A draft is written on its own statement, never as part of the conversation
   * update: it must not move `updated_at` (which orders the sidebar) or
   * `server_version` (which guards real edits), and it arrives on every
   * debounce while someone is typing. A temporary chat refuses it outright,
   * for the reason its transcript is not stored either.
   */
  if (Object.prototype.hasOwnProperty.call(body, 'draft')) {
    const draft = body.draft || null;
    let [saved] = await db.query<{ id: string; draft_updated_at: string | Date | null }>(
      `update web_conversations
          set draft = case when is_temporary then null else $3::text end,
              draft_updated_at = case
                when is_temporary then null
                else greatest(
                  date_trunc('milliseconds', clock_timestamp()),
                  date_trunc('milliseconds', draft_updated_at) + interval '1 millisecond'
                )
              end
        where id = $1
          and user_id = $2
          and organization_id is not distinct from $4
          and deleted_at is null
          and draft is distinct from $3::text
          and date_trunc('milliseconds', draft_updated_at)
            is not distinct from date_trunc('milliseconds', $5::timestamptz)
        returning id, draft_updated_at`,
      [id, userId, draft, organizationId, body.draftUpdatedAt ?? null],
    );
    if (!saved) {
      const [current] = await db.query<{
        id: string;
        draft: string | null;
        draft_updated_at: string | Date | null;
      }>(
        `select id, draft, draft_updated_at
           from web_conversations
          where id = $1
            and user_id = $2
            and organization_id is not distinct from $3
            and deleted_at is null`,
        [id, userId, organizationId],
      );
      if (!current) throw createError.notFound('Conversation not found');
      if (current.draft !== draft) {
        return NextResponse.json(
          {
            saved: false,
            conflict: true,
            current: {
              draft: current.draft ?? '',
              draftUpdatedAt: current.draft_updated_at,
            },
          },
          { status: 409 },
        );
      }
      saved = current;
    }
    if (Object.keys(body).every((key) => key === 'draft' || key === 'draftUpdatedAt')) {
      return NextResponse.json({ saved: true, draftUpdatedAt: saved.draft_updated_at ?? null });
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'instructions')) {
    const [written] = await db.query<{ id: string }>(
      `update web_conversations
          set instructions = nullif(btrim($3::text), '')
        where id = $1
          and user_id = $2
          and organization_id is not distinct from $4
          and deleted_at is null
        returning id`,
      [id, userId, body.instructions ?? null, organizationId],
    );
    if (!written) throw createError.notFound('Conversation not found');
  }

  const updates: Record<string, unknown> = {};
  if (body['title']) updates['title'] = body['title'];
  if (body['model']) updates['model'] = body['model'];
  const hasRouteSelectionUpdate =
    Object.prototype.hasOwnProperty.call(body, 'selectedRouteId') || body.model !== undefined;
  const hasProjectIdUpdate = Object.prototype.hasOwnProperty.call(body, 'projectId');
  if (hasProjectIdUpdate) updates['projectId'] = body['projectId'];
  const hasPinnedUpdate = Object.prototype.hasOwnProperty.call(body, 'pinned');
  if (hasPinnedUpdate) updates['pinned'] = body['pinned'];
  const hasStarredUpdate = Object.prototype.hasOwnProperty.call(body, 'starred');
  if (hasStarredUpdate) updates['starred'] = body['starred'];
  const hasArchivedUpdate = Object.prototype.hasOwnProperty.call(body, 'archived');
  if (hasArchivedUpdate) updates['archived'] = body['archived'];
  const hasIsTemporaryUpdate = Object.prototype.hasOwnProperty.call(body, 'isTemporary');
  if (hasIsTemporaryUpdate) updates['isTemporary'] = body['isTemporary'];
  const hasActiveLeafUpdate = Object.prototype.hasOwnProperty.call(body, 'activeLeafMessageId');
  if (hasActiveLeafUpdate) updates['activeLeafMessageId'] = body['activeLeafMessageId'];

  const targetProjectId = updates['projectId'];
  const movesIntoProject =
    hasProjectIdUpdate && typeof targetProjectId === 'string' && targetProjectId.length > 0;
  const turnsTemporaryOn = hasIsTemporaryUpdate && updates['isTemporary'] === true;
  if (movesIntoProject && turnsTemporaryOn) {
    throw createError.validation(TEMPORARY_CHAT_PROJECT_REFUSAL);
  }
  if (movesIntoProject) {
    let project: { id: string } | undefined;
    try {
      project = await selectChatProject(db, { userId, organizationId }, targetProjectId);
    } catch (error) {
      logger.error({ error, userId }, 'Failed to validate conversation project');
      throw createError.internal('Failed to validate project');
    }
    if (!project) {
      throw createError.notFound('Project not found');
    }
  }

  // Joined rather than looked up by id alone: an unscoped existence check on a
  // conversation the caller does not own answers "is this message id in that
  // thread" for someone else's thread.
  //
  // A null names no message, so there is nothing to look up: it is the reset to
  // linear, and running the check on it would answer "Message not found" for the
  // one request that is allowed to leave the conversation without a leaf.
  if (hasActiveLeafUpdate && updates['activeLeafMessageId'] !== null) {
    let leafMessage: { id: string } | undefined;
    try {
      [leafMessage] = await db.query<{ id: string }>(
        `select message.id
           from web_messages message
           join web_conversations conversation on conversation.id = message.conversation_id
          where message.id = $1
            and message.conversation_id = $2
            and message.deleted_at is null
            and conversation.user_id = $3
            and conversation.organization_id is not distinct from $4
            and conversation.deleted_at is null
          limit 1`,
        [updates['activeLeafMessageId'], id, userId, organizationId],
      );
    } catch (error) {
      logger.error({ error, conversationId: id }, 'Failed to validate conversation active leaf');
      throw createError.internal('Failed to validate active leaf');
    }
    if (!leafMessage) {
      throw createError.notFound('Message not found');
    }
  }

  // `updated_at` orders every list of chats and moves when a message is added, so
  // nothing here moves it: `server_version`, which every write raises, tells other
  // devices. `last_activity_at` keeps the change for workspace retention.
  const [updated] = await db.query<VersionedConversationRow>(
    `
      update web_conversations
      set
        title = coalesce($3, title),
        model = coalesce($4, model),
        selected_route_id = case when $19::boolean then $20::text else selected_route_id end,
        project_id = case when $5::boolean then $6::text else project_id end,
        pinned = case
          when $11::boolean and $12::boolean then false
          when $7::boolean then $8::boolean
          else pinned
        end,
        starred = case when $9::boolean then $10::boolean else starred end,
        archived = case when $11::boolean then $12::boolean else archived end,
        is_temporary = case when $13::boolean then $14::boolean else is_temporary end,
        active_leaf_message_id = case when $16::boolean then $17::uuid else active_leaf_message_id end,
        last_activity_at = case when $22::boolean then now() else last_activity_at end
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $15
        and deleted_at is null
        and ($18::bigint is null or server_version = $18::bigint)
        and ($21::text is null or title = $21::text)
        and not (
          (
            $13::boolean and $14::boolean
            and nullif(case when $5::boolean then $6::text else project_id end, '') is not null
          )
          or (
            $5::boolean and nullif($6::text, '') is not null
            and coalesce(case when $13::boolean then $14::boolean else is_temporary end, false)
          )
        )
      returning id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, active_leaf_message_id, instructions, created_at, updated_at,
        server_version::text as server_version
    `,
    [
      id,
      userId,
      updates['title'] ?? null,
      updates['model'] ?? null,
      hasProjectIdUpdate,
      updates['projectId'] ?? null,
      hasPinnedUpdate,
      updates['pinned'] ?? false,
      hasStarredUpdate,
      updates['starred'] ?? false,
      hasArchivedUpdate,
      updates['archived'] ?? false,
      hasIsTemporaryUpdate,
      updates['isTemporary'] ?? false,
      organizationId,
      hasActiveLeafUpdate,
      updates['activeLeafMessageId'] ?? null,
      expectedVersion,
      hasRouteSelectionUpdate,
      body.selectedRouteId ?? null,
      body.expectedTitle ?? null,
      Object.keys(body).some((key) => !NO_CHAT_ACTIVITY.has(key)),
    ],
  );

  if (!updated) {
    if (body.expectedTitle !== undefined) {
      const [unchanged] = await db.query<VersionedConversationRow>(
        `
          select id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, active_leaf_message_id, instructions, created_at, updated_at,
            server_version::text as server_version
          from web_conversations
          where id = $1
            and user_id = $2
            and organization_id is not distinct from $3
            and deleted_at is null
            and title <> $4
          limit 1
        `,
        [id, userId, organizationId, body.expectedTitle],
      );
      if (unchanged) {
        const kept = withVersion(unchanged);
        const response = NextResponse.json({ conversation: kept.conversation });
        if (kept.version) response.headers.set('etag', versionEtag(kept.version));
        return response;
      }
    }
    if (movesIntoProject || turnsTemporaryOn) {
      const [current] = await db.query<{ is_temporary: boolean | null; project_id: string | null }>(
        `select is_temporary, project_id
           from web_conversations
          where id = $1
            and user_id = $2
            and organization_id is not distinct from $3
            and deleted_at is null`,
        [id, userId, organizationId],
      );
      if (current) {
        const endsTemporary = hasIsTemporaryUpdate
          ? turnsTemporaryOn
          : Boolean(current.is_temporary);
        const endsInProject = hasProjectIdUpdate ? movesIntoProject : Boolean(current.project_id);
        if (endsTemporary && endsInProject) {
          throw createError.validation(TEMPORARY_CHAT_PROJECT_REFUSAL);
        }
      }
    }
    if (expectedVersion !== null) {
      const [current] = await db.query<VersionedConversationRow>(
        `
          select id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, active_leaf_message_id, created_at, updated_at,
            server_version::text as server_version
          from web_conversations
          where id = $1
            and user_id = $2
            and organization_id is not distinct from $3
            and deleted_at is null
          limit 1
        `,
        [id, userId, organizationId],
      );
      if (current) {
        const latest = withVersion(current);
        return preconditionFailedResponse(
          'This conversation changed since you loaded it. Reload it and apply your change again.',
          latest.conversation,
          latest.version,
        );
      }
    }
    throw createError.notFound('Conversation not found');
  }

  if (updates['isTemporary'] === true) {
    try {
      await db.query(MARK_TEMPORARY_IMAGE_JOBS_SQL, [id, userId]);
      await db.query(MARK_TEMPORARY_VIDEO_JOBS_SQL, [id, userId]);
    } catch (error) {
      logger.error({ error, conversationId: id }, 'Media jobs were not marked temporary');
    }
  }

  const { conversation, version } = withVersion(updated);
  const response = NextResponse.json({ conversation });
  if (version) response.headers.set('etag', versionEtag(version));
  return response;
}

async function handleDeleteConversation(request: NextRequest, context: RouteContext) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    throw createError.notFound('Conversation not found');
  }

  let deletedConversation: { id: string } | undefined;
  let revokedCount = 0;
  try {
    const outcome = await db.transaction(async (tx) => {
      const [row] = await tx.query<{ id: string }>(DELETE_CONVERSATION_SQL, [
        id,
        userId,
        organizationId,
      ]);
      const pending = await tx.query<{ id: string }>(PENDING_REVOCATION_SQL, [
        userId,
        organizationId,
        id,
      ]);
      const revoked = pending.length
        ? await unpublishArtifactsForConversations(tx, {
            userId,
            conversationIds: pending.map(({ id: pendingId }) => pendingId),
          })
        : [];
      const revokedShares = await revokeSharesOfDeletedConversations(tx, {
        userId,
        organizationId,
        conversationId: id,
      });
      return { row, revoked, revokedShares };
    });
    deletedConversation = outcome.row;
    revokedCount = outcome.revoked.length + outcome.revokedShares;
  } catch (error) {
    logger.error({ error, conversationId: id }, 'Failed to delete conversation');
    throw createError.internal('Failed to delete conversation');
  }

  if (!deletedConversation && revokedCount === 0) {
    throw createError.notFound('Conversation not found');
  }

  if (revokedCount > 0) {
    logger.info(
      { conversationId: id, revoked: revokedCount },
      'Revoked published artifacts for deleted conversation',
    );
  }

  // TTL (session-store.ts) is the safety net if this ever throws.
  try {
    await killE2BSession(managedCloudE2BSessionScope(userId, id));
  } catch (error) {
    logger.warn({ error, conversationId: id }, '[e2b] failed to release sandbox on delete');
  }
  await endMcpBackgroundTasksForConversation(
    { userId, organizationId: organizationId ?? null },
    id,
    { immediate: true },
  );

  return NextResponse.json({ success: true });
}

const GATEWAY_POLICY = {
  deadlineMs: CONVERSATION_API_ROUTE_DEADLINE_MS,
  circuit: 'chat.conversation',
} as const;

export const GET = withCorsRoute(withErrorHandler(handleGetConversation, GATEWAY_POLICY));
export const PUT = withCorsRoute(withErrorHandler(handleUpdateConversation, GATEWAY_POLICY));
export const DELETE = withCorsRoute(withErrorHandler(handleDeleteConversation, GATEWAY_POLICY));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
