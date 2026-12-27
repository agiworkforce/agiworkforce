import 'server-only';

import type { NextRequest } from 'next/server';
import type { CouncilAgentReply } from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import {
  councilCaller,
  councilId,
  councilJson,
  councilPreflight,
  requireCouncil,
} from '@/lib/council/route';
import { agentById } from '@/lib/council/state';
import { viewCouncilAgent } from '@/lib/council/view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

type RouteContext = { params: Promise<{ id: string; agentId: string }> };

/** One agent’s own conversation in a council. */
async function handleGet(request: NextRequest, context: RouteContext) {
  const limited = await withRateLimit(request, 'agent-run-follow');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const params = await context.params;
  const { key, state } = await requireCouncil(caller, params.id);
  const agent = agentById(state, councilId(params.agentId, 'This agent is not in the council'));
  if (!agent) throw createError.notFound('This agent is not in the council');
  const reply: CouncilAgentReply = await viewCouncilAgent(caller.db, key, state, agent);
  return councilJson(request, reply);
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
