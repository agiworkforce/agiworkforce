import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';

import { agentHomeAvailable, type AgentHomeOwner } from '@/lib/e2b/agent-home';
import { createError } from '@/lib/errors';
import type { UserScopedDb } from '@/lib/server/rls-db';
import { readCloudComputerAllowed } from '@/lib/feature-flags/cloud-computer-gate';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

import { openAgentRead, openAgentWrite, readAgentId, type AgentRouteContext } from './agent-route';

export const NO_STORE_HEADERS = { 'Cache-Control': 'no-store, private' } as const;

/**
 * Opens a request about one agent's cloud computer: the person must be able to
 * read the agent, the agent must be active with environment `computer`, and
 * the flag and plan must admit the account. The computer belongs to the person
 * and the agent together, so two people using one shared agent never reach
 * each other's.
 */
export async function openComputerAgent(
  request: NextRequest,
  context: AgentRouteContext,
  mode: 'read' | 'write',
): Promise<{ limited: NextResponse } | { owner: AgentHomeOwner; scope: UserScopedDb }> {
  const agentId = await readAgentId(context);
  const opened = mode === 'write' ? await openAgentWrite(request) : await openAgentRead(request);
  if ('limited' in opened) return opened;
  const { db, userId } = opened.scope;

  const [agent] = await db.query<{ environment: string; status: string }>(
    `select a.environment, a.status
       from public.user_agents a
      where a.id = $1
      limit 1`,
    [agentId],
  );
  if (!agent) throw createError.notFound('Agent not found');
  if (agent.environment !== 'computer') {
    throw createError.conflict('This agent does not have a cloud computer.');
  }
  if (agent.status !== 'active') {
    throw createError.conflict('Resume the agent to use its cloud computer.');
  }
  if (!agentHomeAvailable()) {
    throw createError.serviceUnavailable('The cloud computer is not available right now.');
  }
  const planTier = await resolveEntitledPlanTier(db, userId, { throwOnSeatLookupError: true });
  if (!(await readCloudComputerAllowed(userId, planTier))) {
    throw createError.forbidden('The cloud computer is not available on your account.');
  }
  return { owner: { userId, agentId, planTier }, scope: opened.scope };
}
