import 'server-only';

import { councilAnswerIn } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { conversationContinuationSchemaReady } from '@/app/api/llm/v1/chat/completions/lib/conversation-continuation';
import { createError } from '@/lib/errors';
import { buildCustomInstructionsPreamble } from '@/lib/server/user-identity';
import { loadManagedMemoryPolicy } from '@/lib/services/managed-memory-context-service';
import {
  formatProjectSystemPrompt,
  loadProjectContext,
} from '@/lib/services/project-context-service';

/**
 * What every agent is told about the chat the request comes from. Prepared once
 * and stored with the council, so nobody rebuilds it and everybody reads the
 * same thing.
 */

const MOST_MESSAGES = 40;
const MOST_MESSAGE_CHARS = 12_000;
const MOST_HISTORY_CHARS = 80_000;
const MOST_PROJECT_CHARS = 60_000;

const PROJECT_UNAVAILABLE =
  'This project is archived, deleted, or unavailable. Remove the conversation from the project or restore the project before retrying.';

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
    const content = councilAnswerIn(row.content.trim());
    if (!content || row.role === 'system') continue;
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

async function readChatSettings(
  db: DatabaseAdapter,
  input: { conversationId: string; userId: string; organizationId: string | null },
): Promise<{ projectId: string | null; instructions: string; continues: string }> {
  const continues = await conversationContinuationSchemaReady(db, { cached: true });
  const [conversation] = await db.query<{
    project_id: string | null;
    instructions: string | null;
    is_temporary: boolean;
    continuation_summary?: string | null;
  }>(
    `select project_id, instructions, is_temporary${continues ? ', continuation_summary' : ''}
       from public.web_conversations
      where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
        and deleted_at is null`,
    [input.conversationId, input.userId, input.organizationId],
  );
  const isTemporary = conversation?.is_temporary === true;
  if (isTemporary) {
    // A council is kept with its run. A temporary chat promises that nothing is.
    throw createError
      .conflict('Council needs a saved chat. Turn off temporary chat, then try again.')
      .asUserSafe();
  }
  return {
    projectId: conversation?.project_id ?? null,
    instructions: conversation?.instructions?.trim() ?? '',
    continues: conversation?.continuation_summary?.trim() ?? '',
  };
}

async function readProject(
  db: DatabaseAdapter,
  input: {
    projectId: string;
    conversationId: string | null;
    userId: string;
    organizationId: string | null;
    question: string;
  },
): Promise<{ instructions: string; material: string }> {
  const memory = await loadManagedMemoryPolicy(db, {
    userId: input.userId,
    organizationId: input.organizationId,
  });
  const project = await loadProjectContext(db, {
    projectId: input.projectId,
    userId: input.userId,
    organizationId: input.organizationId,
    ...(input.conversationId ? { currentConversationId: input.conversationId } : {}),
    currentUserQuery: input.question,
    // Every agent, of every maker, would read them, so only a person who lets chats be searched shares them.
    includeChats: memory.enabled && memory.searchPastChats,
  });
  // Answering without it would look like an answer about it. A message in this chat is refused too.
  if (!project) throw createError.conflict(PROJECT_UNAVAILABLE).asUserSafe();
  return {
    instructions: project.instructions?.trim() ?? '',
    material: (formatProjectSystemPrompt({ ...project, instructions: null }) ?? '').slice(
      0,
      MOST_PROJECT_CHARS,
    ),
  };
}

export interface CouncilContext {
  /** What the person set to be followed in every reply, of their account, this project or this chat. */
  instructionsText: string;
  /** The chat so far and the project’s files: read, and never followed. */
  contextText: string;
}

export async function readCouncilContext(
  db: DatabaseAdapter,
  input: {
    /** Null for a chat that is not saved yet, which holds nothing but its project. */
    conversationId: string | null;
    projectId?: string | null;
    userId: string;
    organizationId: string | null;
    /** The message the request follows. Null reads from the end of the chat. */
    from: string | null;
    question: string;
  },
): Promise<CouncilContext> {
  const { conversationId } = input;
  const chat = conversationId ? await readChatSettings(db, { ...input, conversationId }) : null;
  const projectId = chat ? chat.projectId : (input.projectId ?? null);
  const [history, project, account] = await Promise.all([
    conversationId ? readHistory(db, { ...input, conversationId }) : '',
    projectId ? readProject(db, { ...input, projectId }) : null,
    buildCustomInstructionsPreamble(db, input.userId, { projectId }),
  ]);
  const continues =
    chat && chat.continues !== '' ? `This chat continues an earlier one:\n${chat.continues}` : '';
  const joined = (parts: ReadonlyArray<string | undefined>, by: string) =>
    parts.filter(Boolean).join(by);
  return {
    instructionsText: joined([project?.instructions, account ?? '', chat?.instructions], '\n\n'),
    contextText: joined([project?.material, continues, history], '\n\n---\n\n'),
  };
}
