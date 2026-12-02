import { NextRequest, NextResponse } from 'next/server';
import { AgentComputerActionRequestSchema } from '@agiworkforce/cloud-contracts';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import {
  agentHomeStatus,
  recreateAgentHome,
  sleepAgentHome,
  wakeAgentHome,
} from '@/lib/e2b/agent-home';
import { clearAgentHomeControl, renewControlLease } from '@/lib/e2b/agent-home-control';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';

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
  const body = await readAgentBody(request, AgentComputerActionRequestSchema);

  if (body.action === 'sleep') {
    if (!(await sleepAgentHome(owner))) {
      throw createError.serviceUnavailable('The cloud computer could not be paused. Try again.');
    }
  } else {
    const woken =
      body.action === 'wake' ? await wakeAgentHome(owner) : await recreateAgentHome(owner);
    if (!woken.ok) throw createError.serviceUnavailable(woken.message);
    if (body.action === 'recreate') await clearAgentHomeControl(owner.userId, owner.agentId);
    // The page wakes on a timer for as long as the person holds control, and each wake renews
    // the lease that returns control to the agent if the person goes away.
    if (body.action === 'wake') await renewControlLease(owner.userId, owner.agentId);
  }
  // A wake is the page's own keep-alive timer while the view is open, not a choice the person
  // made, so only pausing and rebuilding the computer go on the record.
  if (body.action !== 'wake') {
    await recordAuditEvent({
      userId: owner.userId,
      organizationId: opened.scope.organizationId,
      eventType: 'agent_computer_changed',
      request,
      detail: {
        resourceType: 'agent_computer',
        resourceId: owner.agentId,
        status: body.action === 'sleep' ? 'paused' : 'recreated',
      },
    });
  }
  return NextResponse.json(
    { computer: await agentHomeStatus(owner) },
    { headers: NO_STORE_HEADERS },
  );
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
