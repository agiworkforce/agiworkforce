import { NextRequest, NextResponse } from 'next/server';

import { ManagedCloudAgentResponseSchema } from '@agiworkforce/cloud-contracts';

import { withErrorHandler } from '@/lib/error-handler';
import { openAgentWrite, presentAgent } from '@/lib/agents/agent-route';
import { readAgentPresence } from '@/lib/services/cloud-agent-run-service';
import { createAssistant } from '@/lib/services/custom-agent-service';

export const runtime = 'nodejs';

/**
 * Makes the person's personal assistant in the active workspace, or returns the
 * one they have: 201 when it was just made, 200 when it already existed.
 */
async function handlePost(request: NextRequest) {
  const opened = await openAgentWrite(request);
  if ('limited' in opened) return opened.limited;
  const { db, userId, organizationId } = opened.scope;
  const { agent: row, created } = await createAssistant(db, userId, organizationId);
  const agent = await presentAgent(userId, row);
  const presence = await readAgentPresence(db, userId, organizationId, row);
  return NextResponse.json(
    ManagedCloudAgentResponseSchema.parse({
      agent: { ...agent, presence },
    }),
    { status: created ? 201 : 200, headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export const POST = withErrorHandler(handlePost);
