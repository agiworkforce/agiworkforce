import { NextRequest, NextResponse } from 'next/server';

import type { AgentComputerViewResponse } from '@agiworkforce/cloud-contracts';

import type { AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { touchAgentHome, wakeAgentHome } from '@/lib/e2b/agent-home';
import { readAgentHomeControl } from '@/lib/e2b/agent-home-control';
import { restartAgentHomeStream } from '@/lib/e2b/agent-home-view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';

/**
 * Opens the live view for the person: wakes the computer and returns fresh
 * credentials for whoever holds control (view-only unless the person took
 * over). POST so the credentials are never cached or prefetched.
 */
async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const { owner } = opened;
  const read = await readAgentHomeControl(owner.userId, owner.agentId);
  if (!read.ok) throw createError.serviceUnavailable('Control of the computer could not be read.');

  const woken = await wakeAgentHome(owner);
  if (!woken.ok) throw createError.serviceUnavailable(woken.message);
  const started = await restartAgentHomeStream(woken.sandbox, read.control.holder);
  if (!started.ok) throw createError.serviceUnavailable(started.message);
  await touchAgentHome(owner, woken.sandbox);
  // Opening the view mints fresh stream passwords, so who opened it, and when, is on the record.
  await recordAuditEvent({
    userId: owner.userId,
    organizationId: opened.scope.organizationId,
    eventType: 'agent_computer_changed',
    request,
    detail: {
      resourceType: 'agent_computer',
      resourceId: owner.agentId,
      status: 'view_opened',
      role: read.control.holder,
    },
  });

  return NextResponse.json(
    {
      control: { holder: read.control.holder, epoch: read.control.epoch },
      stream: started.stream,
    } satisfies AgentComputerViewResponse,
    { headers: NO_STORE_HEADERS },
  );
}

export const POST = withErrorHandler(handlePost);
