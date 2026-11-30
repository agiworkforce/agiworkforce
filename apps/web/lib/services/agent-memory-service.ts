import 'server-only';

import { AGENT_MEMORY_MAX_PAGE_SIZE } from '@agiworkforce/cloud-contracts';

import { toIsoTimestamp } from '@/lib/server/iso-timestamps';
import {
  DELETED_MEMORY_ASSIGNMENTS,
  activeMemoryPredicate,
  workspaceMemoryPredicate,
  type ManagedMemoryContextDb,
} from '@/lib/services/managed-memory-context-service';

/**
 * The person's own view of one agent's memory: list, delete one, delete all.
 * Every statement names the person, the agent and the workspace, and reads or
 * changes only rows that carry that agent, so account memory and every other
 * agent's memory are out of reach of this module by construction.
 */

export interface AgentMemoryEntry {
  id: string;
  content: string;
  category: string | null;
  source: string | null;
  pinned: boolean;
  sourceConversationId: string | null;
  sourceConversationTitle: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentMemoryList {
  memories: AgentMemoryEntry[];
  hasMore: boolean;
}

/** The list with the person's two switches for this agent, so the Memory tab can show them. */
export interface AgentMemoryListResponse extends AgentMemoryList {
  memoryEnabled: boolean;
  usesAccountMemory: boolean;
}

export interface AgentMemoryDeleteResult {
  deleted: number;
}

interface AgentMemoryRow {
  id: string;
  content: string;
  category: string | null;
  source: string | null;
  pinned: boolean;
  expires_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  source_conversation_id: string | null;
  source_conversation_title: string | null;
}

export async function listAgentMemories(
  db: ManagedMemoryContextDb,
  params: {
    userId: string;
    agentId: string;
    organizationId: string | null;
    limit: number;
    offset: number;
  },
): Promise<AgentMemoryList> {
  const limit = Math.max(1, Math.min(params.limit, AGENT_MEMORY_MAX_PAGE_SIZE));
  const rows = await db.query<AgentMemoryRow>(
    `select m.id::text as id, m.content, m.category, m.source, m.pinned, m.expires_at,
            m.created_at, m.updated_at,
            c.id::text as source_conversation_id,
            c.title as source_conversation_title
       from user_memories m
       left join web_conversations c
         on c.id = m.source_conversation_id
        and c.user_id = m.user_id
        and c.deleted_at is null
        and coalesce(c.is_temporary, false) = false
      where m.user_id = $1
        and m.agent_id = $2::uuid
        and ${activeMemoryPredicate('m.')}
        and ${workspaceMemoryPredicate(3, 'm.')}
      order by m.pinned desc, m.updated_at desc, m.id desc
      limit $4 offset $5`,
    [params.userId, params.agentId, params.organizationId, limit + 1, Math.max(0, params.offset)],
  );
  return {
    hasMore: rows.length > limit,
    memories: rows.slice(0, limit).map((row) => ({
      id: row.id,
      content: row.content,
      category: row.category,
      source: row.source,
      pinned: row.pinned,
      sourceConversationId: row.source_conversation_id,
      sourceConversationTitle: row.source_conversation_title,
      expiresAt: toIsoTimestamp(row.expires_at),
      createdAt: toIsoTimestamp(row.created_at) ?? '',
      updatedAt: toIsoTimestamp(row.updated_at) ?? '',
    })),
  };
}

/**
 * A deleted memory keeps a text-free row so other devices and the sweeps learn
 * of the deletion (`DELETED_MEMORY_ASSIGNMENTS`); the content is gone with it.
 * A memory of another agent or of the account matches nothing here, so the
 * count says 0 rather than reaching across.
 */
export async function deleteAgentMemory(
  db: ManagedMemoryContextDb,
  params: { userId: string; agentId: string; organizationId: string | null; memoryId: string },
): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update user_memories
        set ${DELETED_MEMORY_ASSIGNMENTS}
      where user_id = $1
        and agent_id = $2::uuid
        and id = $3::uuid
        and is_deleted = false
        and ${workspaceMemoryPredicate(4)}
      returning id::text as id`,
    [params.userId, params.agentId, params.memoryId, params.organizationId],
  );
  return rows.length;
}

export async function deleteAllAgentMemories(
  db: ManagedMemoryContextDb,
  params: { userId: string; agentId: string; organizationId: string | null },
): Promise<number> {
  const rows = await db.query<{ id: string }>(
    `update user_memories
        set ${DELETED_MEMORY_ASSIGNMENTS}
      where user_id = $1
        and agent_id = $2::uuid
        and is_deleted = false
        and ${workspaceMemoryPredicate(3)}
      returning id::text as id`,
    [params.userId, params.agentId, params.organizationId],
  );
  return rows.length;
}
