import 'server-only';

import type { Metadata } from 'next';
import { z } from 'zod';
import { conversationDocumentTitle } from '@/features/chat/lib/conversation-document-title';
import { logger } from '@/lib/logger';
import { getCurrentUserRlsDb } from '@/lib/server/rls-db';

const ConversationIdSchema = z.string().uuid();

/**
 * The title of a conversation the caller owns, `{ title: null }` for one that
 * has no title yet, and null when nothing could be read: not theirs, not found,
 * or the lookup failed. The two nulls must not look alike, because only the
 * first is a chat that is genuinely new.
 */
export async function readOwnConversation(
  conversationId: string,
): Promise<{ title: string | null } | null> {
  if (!ConversationIdSchema.safeParse(conversationId).success) return null;
  const scoped = await getCurrentUserRlsDb().catch(() => null);
  if (!scoped) return null;
  try {
    const [conversation] = await scoped.db.query<{ title: string | null }>(
      `select title
         from web_conversations
        where id = $1
          and user_id = $2
          and deleted_at is null
        limit 1`,
      [conversationId, scoped.userId],
    );
    return conversation ? { title: conversation.title } : null;
  } catch (error) {
    logger.warn({ error, conversationId }, 'Could not read the conversation title for its tab');
    return null;
  }
}

export async function conversationMetadata(
  params: Promise<{ sessionId: string }>,
): Promise<Metadata> {
  const { sessionId } = await params;
  const conversation = await readOwnConversation(sessionId);
  return {
    title: {
      absolute: conversation
        ? conversationDocumentTitle(conversation.title, true)
        : conversationDocumentTitle(null, false),
    },
  };
}
