import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

/**
 * An UPDATE, not a DELETE: callers pass a user-scoped `app_rls` transaction, and 0186 gives that
 * role an owner UPDATE policy on `shared_sessions` but no DELETE policy, so DELETE matched no rows.
 * Only live links are expired; an already expired link keeps its expiry, its retention clock.
 */
export async function revokeSharesOfDeletedConversations(
  db: Pick<DatabaseAdapter, 'query'>,
  input: { userId: string; organizationId: string | null; conversationId?: string },
): Promise<number> {
  const userId = input.userId?.trim();
  if (!userId) return 0;
  const rows = await db.query<{ token: string }>(
    `update public.shared_sessions share
        set expires_at = now()
       from public.web_conversations conversation
      where share.owner_id = $1
        and share.conversation_id = conversation.id
        and conversation.user_id = $1
        and conversation.organization_id is not distinct from $2
        and conversation.deleted_at is not null
        and ($3::uuid is null or conversation.id = $3::uuid)
        and share.expires_at > now()
      returning share.token`,
    [userId, input.organizationId, input.conversationId ?? null],
  );
  return rows.length;
}
