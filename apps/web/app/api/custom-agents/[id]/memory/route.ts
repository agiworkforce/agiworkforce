import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  openAgentRead,
  openAgentWrite,
  readAgentId,
  type AgentRouteContext,
} from '@/lib/agents/agent-route';
import {
  AGENT_MEMORY_MAX_PAGE_SIZE,
  deleteAgentMemory,
  deleteAllAgentMemories,
  listAgentMemories,
  type AgentMemoryDeleteResult,
  type AgentMemoryListResponse,
} from '@/lib/services/agent-memory-service';
import { requireReadableAgent } from '@/lib/services/custom-agent-service';
import { readAgentMemoryChoice } from '@/lib/services/managed-memory-context-service';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const ListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(AGENT_MEMORY_MAX_PAGE_SIZE).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

const DeleteQuerySchema = z
  .object({
    id: z.string().uuid().optional(),
    all: z.literal('true').optional(),
  })
  .refine((query) => (query.id === undefined) !== (query.all === undefined), {
    message: 'Name one memory with id, or every memory with all=true.',
  });

function queryOf(request: NextRequest): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams);
}

async function handleList(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  await requireReadableAgent(db, agentId);
  const query = ListQuerySchema.safeParse(queryOf(request));
  if (!query.success) throw createError.validation('Invalid memory list request');
  const [list, choice] = await Promise.all([
    listAgentMemories(db, {
      userId,
      agentId,
      organizationId: organizationId ?? null,
      limit: query.data.limit,
      offset: query.data.offset,
    }),
    readAgentMemoryChoice(db, { userId, agentId }),
  ]);
  return NextResponse.json(
    {
      ...list,
      memoryEnabled: choice.memoryEnabled,
      usesAccountMemory: choice.usesAccountMemory,
    } satisfies AgentMemoryListResponse,
    { headers: NO_STORE },
  );
}

async function handleDelete(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  await requireReadableAgent(db, agentId);
  const query = DeleteQuerySchema.safeParse(queryOf(request));
  if (!query.success) {
    throw createError.validation('Name one memory with id, or every memory with all=true.');
  }
  const scope = { userId, agentId, organizationId: organizationId ?? null };
  const deleted = query.data.id
    ? await deleteAgentMemory(db, { ...scope, memoryId: query.data.id })
    : await deleteAllAgentMemories(db, scope);
  if (query.data.id && deleted === 0) throw createError.notFound('Memory not found');
  return NextResponse.json({ deleted } satisfies AgentMemoryDeleteResult, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const DELETE = withErrorHandler(handleDelete);
