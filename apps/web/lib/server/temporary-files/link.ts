import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { logger } from '@/lib/logger';

/**
 * Ties files attached before their temporary chat had an id to that chat, so
 * ending it takes them too. The turn goes on if this fails: every later turn
 * sends the same files and tries again, and an untied file still ages out.
 */
export async function linkTemporaryChatFiles(
  db: Pick<DatabaseAdapter, 'query'>,
  input: {
    conversationId: string;
    userId: string;
    organizationId: string | null;
    assetIds: readonly string[];
  },
): Promise<void> {
  if (input.assetIds.length === 0) return;
  try {
    await db.query(
      `update public.media_assets
          set conversation_id = $1::uuid
        where id = any($4::uuid[])
          and user_id = $2
          and organization_id is not distinct from $3::uuid
          and temporary_chat
          and conversation_id is null
          and deleted_at is null`,
      [input.conversationId, input.userId, input.organizationId, input.assetIds],
    );
  } catch (error) {
    logger.warn(
      { error, userId: input.userId, conversationId: input.conversationId },
      'Temporary chat files could not be tied to their chat',
    );
  }
}
