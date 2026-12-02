import { NextRequest, NextResponse } from 'next/server';

import {
  AgentCreateRequestSchema,
  AgentKindSchema,
  ManagedCloudAgentListResponseSchema,
  ManagedCloudAgentResponseSchema,
  agentPresenceFor,
  type ManagedCloudAgent,
} from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  openAgentRead,
  openAgentWrite,
  presentAgent,
  presentAgents,
  readAgentBody,
} from '@/lib/agents/agent-route';
import {
  createAgent,
  listAgentRows,
  listAgentThreadConversationIds,
} from '@/lib/services/custom-agent-service';
import { readAgentPresences } from '@/lib/services/cloud-agent-run-service';
import { readCloudComputerAvailability } from '@/lib/agents/computer-availability';

export const runtime = 'nodejs';

// The assistant has its own route, so this one never makes it. `kind` is not
// part of an agent's definition; it is read here only to refuse it by name.
const CreateBodySchema = AgentCreateRequestSchema.extend({ kind: AgentKindSchema.optional() });

async function handleList(request: NextRequest) {
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  const rows = await listAgentRows(db, userId, organizationId);
  const [presences, threads, cloudComputerAvailable] = await Promise.all([
    readAgentPresences(db, userId, organizationId, rows),
    listAgentThreadConversationIds(
      db,
      userId,
      rows.map((row) => row.id),
    ),
    readCloudComputerAvailability(db, userId),
  ]);
  const agents: ManagedCloudAgent[] = (await presentAgents(userId, rows)).map((agent) => ({
    ...agent,
    presence: presences.get(agent.id) ?? agentPresenceFor([], agent.status),
    threadConversationId: threads.get(agent.id) ?? null,
  }));
  return NextResponse.json(
    ManagedCloudAgentListResponseSchema.parse({ agents, cloudComputerAvailable }),
    {
      headers: { 'Cache-Control': 'private, no-store' },
    },
  );
}

async function handleCreate(request: NextRequest) {
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  const { kind, ...input } = await readAgentBody(request, CreateBodySchema);
  if (kind === 'assistant') {
    throw createError.validation(
      'The personal assistant is created from POST /api/custom-agents/assistant.',
    );
  }
  if (input.environment === 'computer' && !(await readCloudComputerAvailability(db, userId))) {
    throw createError.forbidden('The cloud computer is not available on your account.');
  }
  const row = await createAgent(db, userId, organizationId, input);
  const agent = await presentAgent(userId, row);
  return NextResponse.json(
    ManagedCloudAgentResponseSchema.parse({
      agent: { ...agent, presence: agentPresenceFor([], agent.status), threadConversationId: null },
    }),
    { status: 201 },
  );
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleCreate);
