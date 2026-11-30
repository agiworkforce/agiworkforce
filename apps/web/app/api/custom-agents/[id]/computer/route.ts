import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import {
  agentHomeStatus,
  recreateAgentHome,
  sleepAgentHome,
  wakeAgentHome,
} from '@/lib/e2b/agent-home';
import { clearAgentHomeControl } from '@/lib/e2b/agent-home-control';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';

export const runtime = 'nodejs';

// Recreate throws away the home: open tabs, sign-ins and every file in it. The
// page names that loss and the person confirms it before this is sent.
const ComputerActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('wake') }).strict(),
  z.object({ action: z.literal('sleep') }).strict(),
  z.object({ action: z.literal('recreate'), confirmLoss: z.literal(true) }).strict(),
]);

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'read');
  if ('limited' in opened) return opened.limited;
  const status = await agentHomeStatus(opened.owner);
  return NextResponse.json({ computer: status }, { headers: NO_STORE_HEADERS });
}

async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const { owner } = opened;
  const body = await readAgentBody(request, ComputerActionSchema);

  if (body.action === 'sleep') {
    if (!(await sleepAgentHome(owner))) {
      throw createError.serviceUnavailable('The cloud computer could not be paused. Try again.');
    }
  } else {
    const woken =
      body.action === 'wake' ? await wakeAgentHome(owner) : await recreateAgentHome(owner);
    if (!woken.ok) throw createError.serviceUnavailable(woken.message);
    if (body.action === 'recreate') await clearAgentHomeControl(owner.userId, owner.agentId);
  }
  return NextResponse.json(
    { computer: await agentHomeStatus(owner) },
    { headers: NO_STORE_HEADERS },
  );
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
