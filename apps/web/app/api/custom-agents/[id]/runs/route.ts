import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { AgentTaskStateSchema, CloudAgentRunListPageSchema } from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { openAgentRead, readAgentId, type AgentRouteContext } from '@/lib/agents/agent-route';
import {
  decodeCloudAgentRunCursor,
  encodeCloudAgentRunCursor,
} from '@/lib/services/cloud-agent-run-cursor';
import { listCloudAgentRunsForAgent } from '@/lib/services/cloud-agent-run-service';
import { requireReadableAgent } from '@/lib/services/custom-agent-service';

export const runtime = 'nodejs';

const LimitSchema = z.coerce.number().int().min(1).max(100);

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const agentId = await readAgentId(context);
  const opened = await openAgentRead(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId } = opened.scope;

  const params = request.nextUrl.searchParams;
  const rawStates = params.getAll('state');
  const states = z
    .array(AgentTaskStateSchema)
    .min(1)
    .max(AgentTaskStateSchema.options.length)
    .safeParse([...new Set(rawStates)]);
  const limit = LimitSchema.safeParse(params.get('limit') ?? '25');
  if (!limit.success || (rawStates.length > 0 && !states.success)) {
    throw createError.validation('Invalid agent run list parameters');
  }
  const before = decodeCloudAgentRunCursor(params.get('cursor'));

  await requireReadableAgent(db, agentId);
  const page = await listCloudAgentRunsForAgent(db, {
    userId,
    agentId,
    ...(rawStates.length > 0 && states.success ? { states: states.data } : {}),
    ...(before ? { before } : {}),
    limit: limit.data,
  });
  return NextResponse.json(
    CloudAgentRunListPageSchema.parse({
      runs: page.runs,
      nextCursor: encodeCloudAgentRunCursor(page.next),
    }),
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export const GET = withErrorHandler(handleGet);
