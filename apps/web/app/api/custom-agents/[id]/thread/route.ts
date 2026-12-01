import { NextRequest, NextResponse } from 'next/server';

import {
  AgentThreadResponseSchema,
  AgentThreadSettingsUpdateSchema,
} from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  openAgentRead,
  openAgentWrite,
  readAgentBody,
  readAgentId,
  type AgentRouteContext,
} from '@/lib/agents/agent-route';
import {
  getOrCreateAgentThread,
  readAgentThread,
  requireReadableAgent,
  updateAgentThreadSettings,
} from '@/lib/services/custom-agent-service';

export const runtime = 'nodejs';

const PRIVATE = { 'Cache-Control': 'private, no-store' };

/** The person's thread with the agent. Read only: 404 until the person has opened it. */
async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;
  await requireReadableAgent(db, agentId);
  const thread = await readAgentThread(db, agentId, userId);
  if (!thread) throw createError.notFound('Thread not found');
  return NextResponse.json(AgentThreadResponseSchema.parse(thread), { headers: PRIVATE });
}

/** Opens the person's thread with the agent, creating it on the first call. */
async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;
  const thread = await getOrCreateAgentThread(db, agentId, userId);
  return NextResponse.json(AgentThreadResponseSchema.parse(thread), { headers: PRIVATE });
}

/** Sets the caller's own notify level and memory choices; nobody else's. */
async function handlePatch(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;
  const patch = await readAgentBody(request, AgentThreadSettingsUpdateSchema);
  const thread = await updateAgentThreadSettings(db, agentId, userId, patch);
  return NextResponse.json(AgentThreadResponseSchema.parse(thread), { headers: PRIVATE });
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
export const PATCH = withErrorHandler(handlePatch);
