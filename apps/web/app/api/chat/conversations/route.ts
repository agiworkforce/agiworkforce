import { NextRequest, NextResponse } from 'next/server';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { CreateConversationSchema } from '@/lib/validations/chat';
import {
  CONVERSATION_NEEDS_YOU_SELECT,
  CONVERSATION_WORK_MODE_SELECT,
  type ChatConversationRow,
} from '@/lib/server/neon-chat';
import { CONVERSATION_ANSWERING_SELECT } from '@/lib/server/conversation-answering';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { LIKE_ESCAPE_CLAUSE, containsLikePattern } from '@/lib/server/sql-like-pattern';
import { restorableScopeSql } from '@/lib/resources/lifecycle-sql';
import { notAgentScheduleRunChatSql } from '@/lib/agents/schedule-run-chat-visibility';
import { buildPage, decodeKeysetCursor, keysetSql } from '@/lib/identity/pagination';
import { assertSessionInvariants } from '@agiworkforce/types';
import {
  MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE,
  MANAGED_CLOUD_CHAT_MAX_PAGE_SIZE,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
} from '@agiworkforce/cloud-contracts';
import { buildCloudChatSessionLabel } from '@/lib/services/chat-session-label-service';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { isConfiguredManagedModelRoute } from '@/lib/server/model-catalogue';
import { assertFreeDailyAllowance } from '@/lib/services/tier-unit-quota-service';
import { TEMPORARY_CHAT_PROJECT_REFUSAL } from '@/lib/temporary-chat-policy';
import { selectChatProject } from '@/lib/server/project-read-access';
import { formatMaintenanceEnd, maintenanceUnderway } from '@/lib/server/service-notices';

const PAGE_SORT_COLUMN = 'page_sort_key';
// Pinned-first then newest-first, as one fixed-width text key: lexicographic
// order is the product's order, so a single cursor can name a row in it.
const PAGE_SORT_KEY_FORMAT = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

function parsePositiveInt(raw: string | null, fallback: number, max?: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return max !== undefined ? Math.min(parsed, max) : parsed;
}

async function handleGetConversations(request: NextRequest) {
  const rateLimitResponse = await withRateLimit(request, 'chat-conversation-list');
  if (rateLimitResponse) return rateLimitResponse;

  const { db, userId, organizationId } = await getUserScopedDb(request);

  const url = new URL(request.url);
  const rawQ = url.searchParams.get('q') ?? '';
  const q = rawQ.slice(0, 200).trim();
  const rawProjectId = url.searchParams.get('projectId');
  const projectId = rawProjectId?.trim() ?? null;
  if (rawProjectId !== null && (!projectId || projectId.length > 128)) {
    throw createError.validation('Invalid projectId');
  }
  const archivedFilter = url.searchParams.get('archived') ?? 'include';
  if (!['include', 'only', 'exclude'].includes(archivedFilter)) {
    throw createError.validation('Invalid archived filter');
  }
  const deletedFilter = url.searchParams.get('deleted') ?? 'exclude';
  if (!['exclude', 'only'].includes(deletedFilter)) {
    throw createError.validation('Invalid deleted filter');
  }

  const limit =
    parsePositiveInt(
      url.searchParams.get('limit'),
      MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE,
      MANAGED_CLOUD_CHAT_MAX_PAGE_SIZE,
    ) || MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE;
  const offset = parsePositiveInt(url.searchParams.get('offset'), 0);
  // A cursor avoids offset shifts, but pin, timestamp or filter-membership
  // changes can still affect later pages. Offset stays for clients still sending it.
  const cursor = decodeKeysetCursor(url.searchParams.get('cursor'));
  const includeHistoryStats = url.searchParams.get('includeHistoryStats') === '1';
  const statsOnly = includeHistoryStats && url.searchParams.get('statsOnly') === '1';

  try {
    const where = [
      'user_id = $1',
      'organization_id is not distinct from $2',
      // The promise is kept by the turns that write no rows, so this listing
      // saw a temporary chat only if a writer slipped. Then it stays hidden.
      'coalesce(is_temporary, false) = false',
      'exists (select 1 from web_messages where web_messages.conversation_id = web_conversations.id and web_messages.deleted_at is null)',
      notAgentScheduleRunChatSql('web_conversations'),
    ];
    where.push(
      deletedFilter === 'only' ? restorableScopeSql('web_conversations') : 'deleted_at is null',
    );
    const params: unknown[] = [userId, organizationId];
    if (projectId) {
      params.push(projectId);
      where.push(`project_id = $${params.length}`);
    }
    if (q) {
      params.push(containsLikePattern(q));
      where.push(`title ilike $${params.length} ${LIKE_ESCAPE_CLAUSE}`);
    }
    if (archivedFilter === 'only') {
      where.push('archived = true');
    } else if (archivedFilter === 'exclude') {
      where.push('archived = false');
    }
    params.push(limit + 1);
    const limitParameter = params.length;
    let offsetClause = '';
    if (!cursor) {
      params.push(offset);
      offsetClause = `offset $${params.length}`;
    }
    const keyset = keysetSql({
      sortColumn: PAGE_SORT_COLUMN,
      idColumn: 'id',
      ...(cursor ? { cursor } : {}),
      firstParamIndex: params.length + 1,
    });
    params.push(...keyset.params);

    const [rows, historyStatsRows] = await Promise.all([
      statsOnly
        ? Promise.resolve([])
        : db.query<ChatConversationRow & { page_sort_key: string }>(
            `
          select * from (
            select id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, created_at, updated_at, deleted_at,
              server_version::text as server_version,
              (case when pinned then '1' else '0' end)
                || to_char(updated_at at time zone 'utc', ${PAGE_SORT_KEY_FORMAT}) as ${PAGE_SORT_COLUMN},
              ${CONVERSATION_WORK_MODE_SELECT},
              ${CONVERSATION_NEEDS_YOU_SELECT},
              ${CONVERSATION_ANSWERING_SELECT}
            from web_conversations
            where ${where.join(' and ')}
          ) conversations
          ${keyset.where ? `where ${keyset.where}` : ''}
          ${keyset.orderBy}
          limit $${limitParameter} ${offsetClause}
        `,
            params,
          ),
      includeHistoryStats
        ? db.query<{
            conversation_count: string;
            active_conversation_count: string;
            message_count: string;
          }>(
            `
              select
                count(*)::text as conversation_count,
                (count(*) filter (where archived = false))::text as active_conversation_count,
                coalesce(
                  sum(
                    (select count(*)
                       from web_messages
                      where web_messages.conversation_id = web_conversations.id
                        and web_messages.deleted_at is null)
                  ),
                  0
                )::text as message_count
              from web_conversations
              where user_id = $1
                and organization_id is not distinct from $2
                and deleted_at is null
                and is_temporary = false
            `,
            [userId, organizationId],
          )
        : Promise.resolve([]),
    ]);

    const page = buildPage(rows, limit, (row) => ({
      sortValue: row.page_sort_key,
      id: row.id,
    }));
    const conversations = page.items.map(({ page_sort_key: _sortKey, ...row }) => row);
    const historyStatsRow = historyStatsRows[0];
    const historyStats = historyStatsRow
      ? {
          conversationCount: Number(historyStatsRow.conversation_count),
          activeConversationCount: Number(historyStatsRow.active_conversation_count),
          messageCount: Number(historyStatsRow.message_count),
        }
      : undefined;

    return NextResponse.json({
      conversations,
      hasMore: page.hasMore,
      nextOffset: offset + conversations.length,
      nextCursor: page.nextCursor,
      ...(historyStats ? { historyStats } : {}),
    });
  } catch (error) {
    logger.error({ error, userId }, 'Failed to fetch conversations');
    throw createError.internal('Failed to fetch conversations');
  }
}

async function handleCreateConversation(request: NextRequest) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation');
  if (rateLimitResponse) return rateLimitResponse;

  const maintenance = maintenanceUnderway();
  if (maintenance) {
    throw createError
      .serviceUnavailable(
        `New chats are paused for planned maintenance until ${formatMaintenanceEnd(maintenance)}. Try again after it ends.`,
      )
      .asUserSafe();
  }

  const bodyText = await request.text();
  let rawBody: unknown = {};
  if (bodyText !== '') {
    try {
      rawBody = JSON.parse(bodyText);
    } catch {
      throw createError.validation('Invalid JSON body');
    }
  }

  const validationResult = CreateConversationSchema.safeParse(rawBody);
  if (!validationResult.success) {
    throw createError.validation('Invalid request body', validationResult.error);
  }
  const body = validationResult.data;
  if (body.selectedRouteId && !isConfiguredManagedModelRoute(body.model, body.selectedRouteId)) {
    throw createError.validation('The selected provider route cannot serve this model');
  }

  // The selection is one per account, so another tab or device can have moved it since this
  // page was loaded. The chat would then be kept, and read, in a workspace the page never named.
  if (
    body.shownWorkspace !== undefined &&
    body.shownWorkspace !== (organizationId ?? MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE)
  ) {
    return NextResponse.json(
      {
        error: {
          code: 'workspace_changed',
          message:
            'Your workspace changed after this page was opened, so this chat was not started. Reload this page, then send it again.',
        },
      },
      { status: 409 },
    );
  }

  if (body.projectId && body.isTemporary) {
    throw createError.validation(TEMPORARY_CHAT_PROJECT_REFUSAL);
  }

  if (body.projectId) {
    let project: { id: string } | undefined;
    try {
      project = await selectChatProject(db, { userId, organizationId }, body.projectId);
    } catch (error) {
      logger.error({ error, userId }, 'Failed to validate conversation project');
      throw createError.internal('Failed to validate project');
    }
    if (!project) {
      throw createError.notFound('Project not found');
    }
    if (body.id) {
      const [existing] = await db.query<{ is_temporary: boolean | null }>(
        `select is_temporary
           from web_conversations
          where id = $1
            and user_id = $2
            and organization_id is not distinct from $3
            and deleted_at is null`,
        [body.id, userId, organizationId],
      );
      if (existing?.is_temporary) {
        throw createError.validation(TEMPORARY_CHAT_PROJECT_REFUSAL);
      }
    }
  }

  await assertFreeDailyAllowance({ db, userId, requested: { conversation_creates: 1 } });

  try {
    const [conversation] = await db.query<ChatConversationRow>(
      `
        insert into web_conversations
          (id, user_id, organization_id, title, model, project_id, is_temporary, selected_route_id)
        values (coalesce($5::uuid, gen_random_uuid()), $1, $7, $2, $3, $4, $6, $8)
        on conflict (id) do update set
          title = excluded.title,
          model = excluded.model,
          selected_route_id = coalesce(excluded.selected_route_id, web_conversations.selected_route_id),
          project_id = excluded.project_id,
          last_activity_at = now()
        where web_conversations.user_id = $1
          and web_conversations.organization_id is not distinct from $7
          and web_conversations.deleted_at is null
          and not (
            coalesce(web_conversations.is_temporary, false)
            and nullif(excluded.project_id, '') is not null
          )
        returning id, organization_id, title, model, selected_route_id, project_id, pinned, starred, archived, is_temporary, created_at, updated_at,
          server_version::text as server_version
      `,
      [
        userId,
        body.title,
        body.model ?? null,
        body.projectId ?? null,
        body.id ?? null,
        body.isTemporary ?? false,
        organizationId,
        body.selectedRouteId ?? null,
      ],
    );
    if (!conversation) {
      return NextResponse.json(
        {
          error: {
            code: 'conversation_unavailable',
            message: 'This conversation is no longer available. Start a new conversation.',
          },
        },
        { status: 409 },
      );
    }

    assertSessionInvariants(
      buildCloudChatSessionLabel({
        conversationId: conversation.id,
        ownerUserId: userId,
        projectId: conversation.project_id,
        createdAt: conversation.created_at,
        updatedAt: conversation.updated_at,
      }),
    );

    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    logger.error({ error, userId }, 'Failed to create conversation');
    throw createError.internal('Failed to create conversation');
  }
}

export const GET = withCorsRoute(withErrorHandler(handleGetConversations));
export const POST = withCorsRoute(withErrorHandler(handleCreateConversation));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
