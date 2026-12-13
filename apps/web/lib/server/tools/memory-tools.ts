import 'server-only';

import { z } from 'zod';

import { OVERRULED_MEMORY_MESSAGE } from '@agiworkforce/agent-core';
import type {
  ProjectMemoryEditChange,
  ProjectMemoryEditRemoval,
} from '@agiworkforce/cloud-contracts';
import { SENSITIVE_MEMORY_SUBJECTS } from '@agiworkforce/context';
import {
  MemoryIneligibleError,
  activeMemoryPredicate,
  conversationAgentMemory,
  conversationProjectId,
  loadManagedMemoryContext,
  loadManagedMemoryPolicy,
  loadProjectMemoryScope,
  loadSuppressedMemorySources,
  memorySourceWithOrigin,
  workspaceMemoryPredicate,
  writeConsolidatedMemory,
  type ManagedMemoryContextDb,
  type MemoryScope,
} from '@/lib/services/managed-memory-context-service';
import {
  AGENT_MEMORY_OFF_MESSAGE,
  MEMORY_COMMAND_SOURCE,
  createMemoryCommandPorts,
} from '@/lib/services/memory-commands';

export const SAVE_MEMORY_TOOL_NAME = 'save_memory';
export const SEARCH_MEMORY_TOOL_NAME = 'search_memory';
export const FORGET_MEMORY_TOOL_NAME = 'forget_memory';

const MEMORY_TOOL_NAMES: ReadonlySet<string> = new Set([
  SAVE_MEMORY_TOOL_NAME,
  SEARCH_MEMORY_TOOL_NAME,
  FORGET_MEMORY_TOOL_NAME,
]);

const MAX_FACT_CHARS = 500;
const MAX_QUERY_CHARS = 200;
const MIN_SUBJECT_CHARS = 3;
const MAX_SEARCH_RESULTS = 10;
const MAX_PROJECT_FORGET_MATCHES = 25;

export function isMemoryTool(name: string): boolean {
  return MEMORY_TOOL_NAMES.has(name);
}

export function memoryToolSource(surface: string | null | undefined): string {
  return surface === 'mobile' || surface === 'desktop' ? surface : MEMORY_COMMAND_SOURCE;
}

export function memoryToolDefinitions() {
  return [
    {
      type: 'function' as const,
      function: {
        name: SAVE_MEMORY_TOOL_NAME,
        description: `Save one durable fact about the user to their Memory when they ask you to remember something, or when they state a lasting preference or detail they would want used in later chats. Save a single self-contained sentence in the third person. Do not save secrets, passwords, one-off task details or anything the user asked you not to remember. Save a fact about ${SENSITIVE_MEMORY_SUBJECTS} only when the user asks you to remember it; Memory keeps it only while Include sensitive topics in memory is on, and when the tool refuses one, pass its reason on to the user.`,
        parameters: {
          type: 'object',
          properties: {
            fact: {
              type: 'string',
              maxLength: MAX_FACT_CHARS,
              description: 'The fact to remember, as one sentence.',
            },
          },
          required: ['fact'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: SEARCH_MEMORY_TOOL_NAME,
        description:
          "Search the user's saved Memory for facts relevant to a topic, when the answer may depend on something the user told you in an earlier chat and it is not already in this conversation.",
        parameters: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              maxLength: MAX_QUERY_CHARS,
              description: 'What to look for, in a few words.',
            },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: FORGET_MEMORY_TOOL_NAME,
        description:
          'Delete saved memories when the user asks you to forget something. Every saved memory whose text contains the subject is deleted, so use the most specific words the user gave. The user approves the call before anything is deleted.',
        parameters: {
          type: 'object',
          properties: {
            subject: {
              type: 'string',
              minLength: MIN_SUBJECT_CHARS,
              maxLength: MAX_QUERY_CHARS,
              description: 'Words that appear in the memories to delete.',
            },
          },
          required: ['subject'],
        },
      },
    },
  ];
}

export interface MemoryToolContext {
  db: ManagedMemoryContextDb;
  userId: string;
  organizationId: string | null;
  source: string;
  temporaryChat: boolean;
  /**
   * A project the caller already fixed, such as a Health space. Without one the
   * tools take the project of `conversationId`, read on the server.
   */
  projectId?: string | null;
  /**
   * The conversation the tool runs in. When an agent owns it, the tools save,
   * search and forget that agent's memory; without it they act on account
   * memory.
   */
  conversationId?: string | null;
  /**
   * The turn held untrusted content, so a fact the model chose to save may
   * have been written by its author; the stored source records that.
   */
  untrustedContextPresent?: boolean;
  signal?: AbortSignal;
}

async function withResolvedProject(context: MemoryToolContext): Promise<MemoryToolContext> {
  if (context.projectId || !context.conversationId) return context;
  const projectId = await conversationProjectId(context.db, {
    userId: context.userId,
    conversationId: context.conversationId,
  });
  context.signal?.throwIfAborted();
  return projectId ? { ...context, projectId } : context;
}

const TEMPORARY_CHAT_MEMORY_MESSAGE =
  'This is a temporary chat, so it neither reads nor saves Memory.';

export interface MemoryToolResult {
  content: string;
  isError: boolean;
  /** A fact found was saved while outside content was in its turn; the result carries it. */
  untrustedContent?: true;
}

const FactArgs = z.object({ fact: z.string().trim().min(1).max(MAX_FACT_CHARS) });
const QueryArgs = z.object({ query: z.string().trim().min(1).max(MAX_QUERY_CHARS) });
const SubjectArgs = z.object({
  subject: z.string().trim().min(MIN_SUBJECT_CHARS).max(MAX_QUERY_CHARS),
});

function invalid(name: string): MemoryToolResult {
  return { content: `${name} was called with invalid arguments.`, isError: true };
}

async function saveMemory(
  args: Record<string, unknown>,
  context: MemoryToolContext,
): Promise<MemoryToolResult> {
  const parsed = FactArgs.safeParse(args);
  if (!parsed.success) return invalid(SAVE_MEMORY_TOOL_NAME);
  if (context.temporaryChat) {
    return {
      content: JSON.stringify({ saved: false, reason: TEMPORARY_CHAT_MEMORY_MESSAGE }),
      isError: false,
    };
  }
  const ports = createMemoryCommandPorts(context.db, {
    userId: context.userId,
    organizationId: context.organizationId,
    projectId: context.projectId ?? null,
    conversationId: context.conversationId ?? null,
    source: memorySourceWithOrigin(context.source, {
      untrustedContext: context.untrustedContextPresent === true,
    }),
    signal: context.signal,
  });
  const eligibility = await ports.checkEligibility(parsed.data.fact);
  if (!eligibility.eligible) {
    return {
      content: JSON.stringify({ saved: false, reason: eligibility.message }),
      isError: false,
    };
  }
  const stored = await ports.store({ fact: parsed.data.fact, category: 'fact' });
  return {
    content: JSON.stringify({
      saved: stored === 'stored',
      alreadyKnown: stored === 'already_known',
      ...(stored === 'overruled' ? { reason: OVERRULED_MEMORY_MESSAGE } : {}),
    }),
    isError: false,
  };
}

async function searchMemory(
  args: Record<string, unknown>,
  context: MemoryToolContext,
): Promise<MemoryToolResult> {
  const parsed = QueryArgs.safeParse(args);
  if (!parsed.success) return invalid(SEARCH_MEMORY_TOOL_NAME);
  if (context.temporaryChat) {
    return {
      content: JSON.stringify({ memories: [], reason: TEMPORARY_CHAT_MEMORY_MESSAGE }),
      isError: false,
    };
  }
  const agent = context.conversationId
    ? await conversationAgentMemory(context.db, {
        userId: context.userId,
        organizationId: context.organizationId,
        conversationId: context.conversationId,
        projectId: context.projectId ?? null,
      })
    : null;
  if (agent && !agent.enabled) {
    return {
      content: JSON.stringify({ memories: [], reason: AGENT_MEMORY_OFF_MESSAGE }),
      isError: false,
    };
  }
  return searchMemoryIn(
    context,
    agent?.enabled
      ? agent.scope
      : loadProjectMemoryScope(context.db, {
          userId: context.userId,
          organizationId: context.organizationId,
          projectId: context.projectId ?? null,
        }),
    parsed.data.query,
  );
}

async function searchMemoryIn(
  context: Pick<MemoryToolContext, 'db' | 'userId' | 'organizationId'>,
  memoryScope: Promise<MemoryScope> | MemoryScope,
  query: string,
): Promise<MemoryToolResult> {
  const [policy, suppressedSources, scope] = await Promise.all([
    loadManagedMemoryPolicy(context.db, {
      userId: context.userId,
      organizationId: context.organizationId,
    }),
    loadSuppressedMemorySources(context.db, { userId: context.userId }),
    memoryScope,
  ]);
  if (!policy.enabled) {
    return {
      content: JSON.stringify({ memories: [], reason: 'Memory is off for this account.' }),
      isError: false,
    };
  }
  const memories = await loadManagedMemoryContext(context.db, {
    userId: context.userId,
    organizationId: context.organizationId,
    suppressedSources,
    scope,
    policy,
    query,
  });
  const found = memories.slice(0, MAX_SEARCH_RESULTS);
  return {
    content: JSON.stringify({ memories: found.map((memory) => memory.content) }),
    isError: false,
    ...(found.some((memory) => memory.fromOutsideContent === true)
      ? { untrustedContent: true as const }
      : {}),
  };
}

async function forgetMemory(
  args: Record<string, unknown>,
  context: MemoryToolContext,
): Promise<MemoryToolResult> {
  const parsed = SubjectArgs.safeParse(args);
  if (!parsed.success) return invalid(FORGET_MEMORY_TOOL_NAME);
  const ports = createMemoryCommandPorts(context.db, {
    userId: context.userId,
    organizationId: context.organizationId,
    projectId: context.projectId ?? null,
    conversationId: context.conversationId ?? null,
    source: context.source,
    signal: context.signal,
  });
  const matches = await ports.find(parsed.data.subject);
  if (matches.length === 0) {
    return { content: JSON.stringify({ forgotten: [] }), isError: false };
  }
  const removed = await ports.remove(matches.map((match) => match.id));
  return {
    content: JSON.stringify({ forgotten: removed.map((memory) => memory.content) }),
    isError: false,
  };
}

export async function executeMemoryTool(
  name: string,
  args: Record<string, unknown>,
  context: MemoryToolContext,
): Promise<MemoryToolResult> {
  context.signal?.throwIfAborted();
  if (!isMemoryTool(name)) return { content: `Unknown tool: ${name}`, isError: true };
  const scoped = await withResolvedProject(context);
  if (name === SAVE_MEMORY_TOOL_NAME) return saveMemory(args, scoped);
  if (name === SEARCH_MEMORY_TOOL_NAME) return searchMemory(args, scoped);
  return forgetMemory(args, scoped);
}

export type ProjectMemoryChange = ProjectMemoryEditChange;
export type ProjectMemoryRemoval = ProjectMemoryEditRemoval;

export interface ProjectMemoryEditToolContext {
  db: ManagedMemoryContextDb;
  userId: string;
  organizationId: string | null;
  projectId: string;
  source: string;
  signal?: AbortSignal;
  changes: ProjectMemoryChange[];
  removals: ProjectMemoryRemoval[];
}

function toolReply(body: Record<string, unknown>): MemoryToolResult {
  return { content: JSON.stringify(body), isError: false };
}

function likePattern(subject: string): string {
  return `%${subject.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

async function saveProjectMemory(
  args: Record<string, unknown>,
  context: ProjectMemoryEditToolContext,
): Promise<MemoryToolResult> {
  const parsed = FactArgs.safeParse(args);
  if (!parsed.success) return invalid(SAVE_MEMORY_TOOL_NAME);
  const scope = {
    userId: context.userId,
    organizationId: context.organizationId,
    projectId: context.projectId,
    source: context.source,
    userRequested: true,
  };
  const eligibility = await createMemoryCommandPorts(context.db, {
    ...scope,
    signal: context.signal,
  }).checkEligibility(parsed.data.fact);
  if (!eligibility.eligible) return toolReply({ saved: false, reason: eligibility.message });
  let row: Awaited<ReturnType<typeof writeConsolidatedMemory>>;
  try {
    row = await writeConsolidatedMemory(
      context.db,
      { ...scope, content: parsed.data.fact, category: 'fact' },
      { signal: context.signal },
    );
  } catch (error) {
    if (context.signal?.aborted && error === context.signal.reason) throw error;
    if (error instanceof MemoryIneligibleError) {
      return toolReply({ saved: false, reason: error.message });
    }
    throw error;
  }
  if (!row) return toolReply({ saved: false });
  if (row.outcome === 'merged') return toolReply({ saved: false, alreadyKnown: true });
  if (row.superseded_by) return toolReply({ saved: false, reason: OVERRULED_MEMORY_MESSAGE });
  context.changes.push({
    id: row.id,
    action: row.superseded_ids.length > 0 ? 'updated' : 'added',
    content: row.content,
  });
  const replaced = new Set(row.superseded_ids);
  const pending = context.removals.filter((removal) => !replaced.has(removal.id));
  context.removals.splice(0, context.removals.length, ...pending);
  return toolReply({ saved: true });
}

async function searchProjectMemory(
  args: Record<string, unknown>,
  context: ProjectMemoryEditToolContext,
): Promise<MemoryToolResult> {
  const parsed = QueryArgs.safeParse(args);
  if (!parsed.success) return invalid(SEARCH_MEMORY_TOOL_NAME);
  return searchMemoryIn(
    context,
    { projectId: context.projectId, usesGlobalMemory: false },
    parsed.data.query,
  );
}

async function forgetProjectMemory(
  args: Record<string, unknown>,
  context: ProjectMemoryEditToolContext,
): Promise<MemoryToolResult> {
  const parsed = SubjectArgs.safeParse(args);
  if (!parsed.success) return invalid(FORGET_MEMORY_TOOL_NAME);
  const matches = await context.db.query<ProjectMemoryRemoval>(
    `select id::text as id, content
       from user_memories
      where user_id = $1
        and ${activeMemoryPredicate()}
        and ${workspaceMemoryPredicate(3)}
        and project_id = $4::uuid
        and agent_id is null
        and content ilike $2 escape '\\'
        and id::text <> all($5::text[])
      order by pinned desc, updated_at desc
      limit ${MAX_PROJECT_FORGET_MATCHES}`,
    [
      context.userId,
      likePattern(parsed.data.subject),
      context.organizationId,
      context.projectId,
      context.changes.map((change) => change.id),
    ],
  );
  context.signal?.throwIfAborted();
  for (const match of matches) {
    if (!context.removals.some((removal) => removal.id === match.id)) {
      context.removals.push({ id: match.id, content: match.content });
    }
  }
  return toolReply({ awaitingConfirmation: matches.map((match) => match.content) });
}

/**
 * The memory tools confined to one project: every read, write and removal
 * names that project, and a removal is only collected, never applied, so the
 * person confirms each one before it is deleted.
 */
export async function executeProjectMemoryEditTool(
  name: string,
  args: Record<string, unknown>,
  context: ProjectMemoryEditToolContext,
): Promise<MemoryToolResult> {
  context.signal?.throwIfAborted();
  if (name === SAVE_MEMORY_TOOL_NAME) return saveProjectMemory(args, context);
  if (name === SEARCH_MEMORY_TOOL_NAME) return searchProjectMemory(args, context);
  if (name === FORGET_MEMORY_TOOL_NAME) return forgetProjectMemory(args, context);
  return { content: `Unknown tool: ${name}`, isError: true };
}
