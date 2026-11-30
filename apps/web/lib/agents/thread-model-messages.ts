import 'server-only';

import { readPersistedAttachments } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { Message } from '@shared/stores/web-chat-store';

import { cardOnlyAssistantTurnContent } from '@/features/chat/lib/assistant-history-turn';
import {
  buildApiMessageContent,
  createdFilesHistoryTurn,
  type ApiContentPart,
} from '@/features/chat/lib/persisted-attachments';
import { researchTurnHistoryContent } from '@/features/chat/utils/research-plan';

// A thread is read whole up to this many messages; request processing compacts what the model's
// window cannot hold, as it does for a turn the page sends.
const MAX_THREAD_MESSAGES = 1_000;

export interface ThreadModelMessage {
  role: 'user' | 'assistant';
  content: string | ApiContentPart[];
}

interface ThreadRow {
  id: string;
  role: string;
  content: string | null;
  metadata: unknown;
}

/**
 * The conversation as the model reads it on a turn the page sends: each stored
 * message as text or as text with its attachments, a reply that was only cards
 * as the sentence that says so, a research reply with its sources, and the
 * files a reply created as a turn of their own. The page assembles its history
 * with the same helpers, so a turn the server starts reads the same thread.
 */
export async function loadThreadModelMessages(
  db: DatabaseAdapter,
  conversationId: string,
): Promise<{ messages: ThreadModelMessage[]; leafId: string | null }> {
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

  const messages: ThreadModelMessage[] = [];
  for (const row of rows) {
    const metadata =
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : undefined;
    const message = {
      id: row.id,
      role: row.role as 'user' | 'assistant',
      content: row.content ?? '',
      attachments: readPersistedAttachments(metadata?.['attachments']),
      metadata,
      isStreaming: false,
    } as unknown as Message;
    messages.push({
      role: message.role as 'user' | 'assistant',
      content:
        researchTurnHistoryContent(message) ??
        cardOnlyAssistantTurnContent(message) ??
        buildApiMessageContent(message),
    });
    const created = createdFilesHistoryTurn(message);
    if (created) messages.push(created);
  }
  return { messages, leafId: rows.at(-1)?.id ?? null };
}
