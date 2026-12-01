import 'server-only';

import { readPersistedAttachments } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { Message } from '@shared/stores/web-chat-store';

import { buildModelHistory, type ModelHistoryMessage } from '@/features/chat/lib/model-history';

// A thread is read whole up to this many messages; request processing compacts what the model's
// window cannot hold, as it does for a turn the page sends.
const MAX_THREAD_MESSAGES = 1_000;

interface ThreadRow {
  id: string;
  role: string;
  content: string | null;
  metadata: unknown;
}

/**
 * The stored thread as the model reads it, through the same history builder
 * the page uses, so a turn the server starts reads the same conversation,
 * earlier tool calls and their results included.
 */
export async function loadThreadModelMessages(
  db: DatabaseAdapter,
  conversationId: string,
): Promise<{ messages: ModelHistoryMessage[]; leafId: string | null }> {
  const rows = (
    await db.query<ThreadRow>(
      `select id, role, content, metadata
         from public.web_messages
        where conversation_id = $1::uuid
          and deleted_at is null
          and role in ('user', 'assistant')
        order by created_at desc
        limit $2`,
      [conversationId, MAX_THREAD_MESSAGES],
    )
  ).reverse();

  const messages = buildModelHistory(
    rows.map((row) => {
      const metadata =
        row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
          ? (row.metadata as Record<string, unknown>)
          : undefined;
      return {
        id: row.id,
        role: row.role as 'user' | 'assistant',
        content: row.content ?? '',
        attachments: readPersistedAttachments(metadata?.['attachments']),
        metadata,
        isStreaming: false,
      } as unknown as Message;
    }),
  );
  return { messages, leafId: rows.at(-1)?.id ?? null };
}
