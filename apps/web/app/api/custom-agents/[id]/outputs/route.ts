import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { AgentFileListResponseSchema } from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { openAgentRead, readAgentId, type AgentRouteContext } from '@/lib/agents/agent-route';
import {
  AGENT_OUTPUTS_DEFAULT_LIMIT,
  AGENT_OUTPUTS_MAX_LIMIT,
  listAgentOutputs,
} from '@/lib/services/agent-outputs-service';
import { requireReadableAgent } from '@/lib/services/custom-agent-service';

export const runtime = 'nodejs';

const LimitSchema = z.coerce.number().int().min(1).max(AGENT_OUTPUTS_MAX_LIMIT);

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;

  const limit = LimitSchema.safeParse(
    request.nextUrl.searchParams.get('limit') ?? AGENT_OUTPUTS_DEFAULT_LIMIT,
  );
  if (!limit.success) throw createError.validation('Invalid outputs list parameters');

  await requireReadableAgent(db, agentId);
  return NextResponse.json(
    AgentFileListResponseSchema.parse({
      files: await listAgentOutputs(db, {
        userId,
        organizationId,
        agentId,
        limit: limit.data,
      }),
    }),
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export const GET = withErrorHandler(handleGet);
