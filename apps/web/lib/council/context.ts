import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { createError } from '@/lib/errors';
import { loadManagedMemoryPolicy } from '@/lib/services/managed-memory-context-service';
import {
  formatProjectSystemPrompt,
  loadProjectContext,
} from '@/lib/services/project-context-service';

import { COUNCIL_WORKING_TEXT } from './finish';

/**
 * What every agent is told about the chat the request comes from. Prepared once
 * and stored with the council, so nobody rebuilds it and everybody reads the
 * same thing.
 */

const MOST_MESSAGES = 40;
const MOST_MESSAGE_CHARS = 12_000;
const MOST_HISTORY_CHARS = 80_000;
const MOST_PROJECT_CHARS = 60_000;

interface MessageRow {
  role: string;
  content: string;
}

/** The visible path up to the message the request answers, newest kept when it is long. */
async function readHistory(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    userId: string;
    organizationId: string | null;
    from: string | null;
  },
): Promise<string> {
  const rows = await db.query<MessageRow>(
    `with recursive conversation as (
       select id, active_leaf_message_id from public.web_conversations
        where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
          and deleted_at is null
     ), path as (
       select message.id, message.parent_id, message.role, message.content, 1 as depth
         from public.web_messages message, conversation
        where message.conversation_id = conversation.id and message.deleted_at is null
          and message.id = coalesce($4::uuid, conversation.active_leaf_message_id)
       union all
       select earlier.id, earlier.parent_id, earlier.role, earlier.content, path.depth + 1
         from public.web_messages earlier
         join path on earlier.id = path.parent_id
        where earlier.conversation_id = $1 and earlier.deleted_at is null and path.depth < $5
     )
     select role, content from path order by depth`,
    [input.conversationId, input.userId, input.organizationId, input.from, MOST_MESSAGES],
  );
  const flat =
    rows.length > 0
      ? rows
      : // A chat that never branched keeps no path, only an order.
        await db.query<MessageRow>(
          `select message.role, message.content
             from public.web_messages message
             join public.web_conversations conversation on conversation.id = message.conversation_id
            where message.conversation_id = $1 and conversation.user_id = $2
              and conversation.organization_id is not distinct from $3::uuid
              and message.deleted_at is null and conversation.deleted_at is null
            order by message.created_at desc
            limit $4`,
          [input.conversationId, input.userId, input.organizationId, MOST_MESSAGES],
        );
  const kept: string[] = [];
  let length = 0;
  for (const row of flat) {
    const content = row.content.trim();
    if (!content || content === COUNCIL_WORKING_TEXT || row.role === 'system') continue;
    const speaker = row.role === 'user' ? 'Person' : 'Assistant';
    const text = `${speaker}: ${content.length > MOST_MESSAGE_CHARS ? `${content.slice(0, MOST_MESSAGE_CHARS)} [cut]` : content}`;
    if (length + text.length > MOST_HISTORY_CHARS) {
      kept.push('[Earlier messages left out for length.]');
      break;
    }
    kept.push(text);
    length += text.length;
  }
  return kept.reverse().join('\n\n');
}

async function readProject(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    userId: string;
    organizationId: string | null;
    question: string;
  },
): Promise<string> {
  const [conversation] = await db.query<{
    project_id: string | null;
    instructions: string | null;
    is_temporary: boolean;
  }>(
    `select project_id, instructions, is_temporary from public.web_conversations
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
        and deleted_at is null`,
    [input.conversationId, input.userId, input.organizationId],
  );
  const isTemporary = conversation?.is_temporary === true;
  if (isTemporary) {
    // A council is kept with its run. A temporary chat promises that nothing is.
    throw createError
      .conflict('Council needs a saved chat. Turn off temporary chat, then try again.', {
        code: 'council_needs_saved_chat',
      })
      .asUserSafe();
  }
  const parts: string[] = [];
  if (conversation?.instructions?.trim()) {
    parts.push(`Standing instructions for this chat:\n${conversation.instructions.trim()}`);
  }
  if (conversation?.project_id) {
    const memory = await loadManagedMemoryPolicy(db, {
      userId: input.userId,
      organizationId: input.organizationId,
    });
    const project = await loadProjectContext(db, {
      projectId: conversation.project_id,
      userId: input.userId,
      organizationId: input.organizationId,
      currentConversationId: input.conversationId,
      currentUserQuery: input.question,
      // Every agent, of every maker, would read them, so only a person who lets chats be searched shares them.
      includeChats: memory.enabled && memory.searchPastChats,
    });
    const text = project ? formatProjectSystemPrompt(project) : null;
    if (text) parts.push(text.slice(0, MOST_PROJECT_CHARS));
  }
  return parts.join('\n\n');
}

export async function readCouncilContext(
  db: DatabaseAdapter,
  input: {
    conversationId: string;
    userId: string;
    organizationId: string | null;
    /** The message the request follows. Null reads from the end of the chat. */
    from: string | null;
    question: string;
  },
): Promise<string> {
  const [history, project] = await Promise.all([
    readHistory(db, input),
    // Answering without the project would look like an answer about it, so a failure here is one.
    readProject(db, input),
  ]);
  return [project, history].filter((part) => part !== '').join('\n\n---\n\n');
}
