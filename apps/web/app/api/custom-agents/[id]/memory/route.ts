import { NextRequest, NextResponse } from 'next/server';
import {
  AGENT_MEMORY_DELETE_MESSAGE,
  AgentMemoryDeleteQuerySchema,
  AgentMemoryDeleteResultSchema,
  AgentMemoryListQuerySchema,
  AgentMemoryListResponseSchema,
} from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  openAgentRead,
  openAgentWrite,
  readAgentId,
  type AgentRouteContext,
} from '@/lib/agents/agent-route';
import {
  deleteAgentMemory,
  deleteAllAgentMemories,
  listAgentMemories,
} from '@/lib/services/agent-memory-service';
import { requireReadableAgent } from '@/lib/services/custom-agent-service';
import { readAgentMemoryChoice } from '@/lib/services/managed-memory-context-service';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

function queryOf(request: NextRequest): Record<string, string> {
  return Object.fromEntries(new URL(request.url).searchParams);
}

async function handleList(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  await requireReadableAgent(db, agentId);
  const query = AgentMemoryListQuerySchema.safeParse(queryOf(request));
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
    AgentMemoryListResponseSchema.parse({
      ...list,
      memoryEnabled: choice.memoryEnabled,
      usesAccountMemory: choice.usesAccountMemory,
    }),
    { headers: NO_STORE },
  );
}

async function handleDelete(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  await requireReadableAgent(db, agentId);
  const query = AgentMemoryDeleteQuerySchema.safeParse(queryOf(request));
  if (!query.success) {
    throw createError.validation(AGENT_MEMORY_DELETE_MESSAGE);
  }
  const scope = { userId, agentId, organizationId: organizationId ?? null };
  const deleted = query.data.id
    ? await deleteAgentMemory(db, { ...scope, memoryId: query.data.id })
    : await deleteAllAgentMemories(db, scope);
  if (query.data.id && deleted === 0) throw createError.notFound('Memory not found');
  return NextResponse.json(AgentMemoryDeleteResultSchema.parse({ deleted }), {
    headers: NO_STORE,
  });
}

export const GET = withErrorHandler(handleList);
export const DELETE = withErrorHandler(handleDelete);
