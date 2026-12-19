import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { killE2BSession } from '@/lib/e2b/runtime';
import { unpublishArtifactsForConversations } from '@/lib/services/published-artifact-service';
import { revokeSharesOfDeletedConversations } from '@/lib/services/shared-session-revocation';
import { managedCloudE2BSessionScope } from '@/lib/e2b/session-store';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { cancelMcpBackgroundTasksQuietly } from '@/lib/connectors/mcp-background-task-jobs';

const PENDING_REVOCATION_SQL = `
  select c.id
    from web_conversations c
   where c.user_id = $1
     and c.organization_id is not distinct from $2
     and c.deleted_at is not null
     and exists (
       select 1
         from public.published_artifacts pa
        where pa.conversation_id = c.id
          and pa.user_id = $1
     )
`;

const BulkConversationActionSchema = z.object({
  action: z.enum(['archive_all', 'delete_all', 'delete_archived']),
});

async function handleBulkConversationAction(request: NextRequest) {
  const { db, userId, organizationId } = await getUserScopedDb(request);

  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'chat-conversation', `user:${userId}`);
  if (rateLimitResponse) return rateLimitResponse;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid JSON in request body');
  }

  const parsed = BulkConversationActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw createError.validation('Invalid bulk conversation action', parsed.error);
  }

  const { action } = parsed.data;
  const isDelete = action !== 'archive_all';
  const archivedOnly = action === 'delete_archived';

  const bulkUpdateSql = isDelete
    ? `
        update web_conversations
           set deleted_at = now(),
               updated_at = now(),
               compaction_summary = null,
               compaction_summary_through_message_id = null,
               compaction_summary_digest = null
         where user_id = $1
           and organization_id is not distinct from $2
           and deleted_at is null
           ${archivedOnly ? 'and archived = true' : ''}
         returning id
      `
    : `
        update web_conversations
           set archived = true, pinned = false, updated_at = now()
         where user_id = $1
           and organization_id is not distinct from $2
           and deleted_at is null
           and archived = false
         returning id
      `;

  let affected: Array<{ id: string }>;
  try {
    if (isDelete) {
      // A soft delete never fires the 0095 FK cascade, so revocation must commit
      // with it or the public token outlives the chat, and the pending sweep must
      // stay unfiltered by this call so a retry finishes an earlier partial failure.
      const outcome = await db.transaction(async (tx) => {
        const deleted = await tx.query<{ id: string }>(bulkUpdateSql, [userId, organizationId]);
        const pending = await tx.query<{ id: string }>(PENDING_REVOCATION_SQL, [
          userId,
          organizationId,
        ]);
        const revoked = await unpublishArtifactsForConversations(tx, {
          userId,
          conversationIds: pending.map(({ id }) => id),
        });
        const revokedShares = await revokeSharesOfDeletedConversations(tx, {
          userId,
          organizationId,
        });
        return { deleted, revoked, revokedShares };
      });
      affected = outcome.deleted;
      if (outcome.revoked.length > 0) {
        logger.info(
          { userId, action, revoked: outcome.revoked.length },
          'Revoked published artifacts for bulk-deleted conversations',
        );
      }
    } else {
      affected = await db.query<{ id: string }>(bulkUpdateSql, [userId, organizationId]);
    }
  } catch (error) {
    logger.error({ error, userId, action }, 'Failed to apply bulk conversation action');
    throw createError.internal('Failed to update conversations');
  }

  if (isDelete) {
    await Promise.all(
      affected.map(async ({ id }) => {
        try {
          await killE2BSession(managedCloudE2BSessionScope(userId, id));
        } catch (error) {
          logger.warn(
            { error, conversationId: id, userId },
            '[e2b] failed to release sandbox after bulk conversation delete',
          );
        }
        // Queued rather than awaited: a bulk delete can name many chats.
        await cancelMcpBackgroundTasksQuietly(
          { userId, organizationId: organizationId ?? null },
          { conversationId: id },
        );
      }),
    );
  }

  return NextResponse.json({ success: true, action, affectedCount: affected.length });
}

export const POST = withCorsRoute(withErrorHandler(handleBulkConversationAction));

export function OPTIONS(request: NextRequest): NextResponse {
  return handleCorsPreflightRequest(request) ?? new NextResponse(null, { status: 204 });
}
