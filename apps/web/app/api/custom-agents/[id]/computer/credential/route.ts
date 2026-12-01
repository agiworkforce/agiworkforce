import { NextRequest, NextResponse } from 'next/server';

import { CloudComputerCredentialRequestSchema } from '@agiworkforce/cloud-contracts';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { touchAgentHome, wakeAgentHome, type AgentHomeOwner } from '@/lib/e2b/agent-home';
import { readAgentHomeControl } from '@/lib/e2b/agent-home-control';
import { readCredentialTarget, typeCredentialIntoAgentHome } from '@/lib/e2b/agent-home-credential';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';

/**
 * The private credential form for the agent's cloud computer. It works only
 * while the person holds control, so the agent takes no step around it, and
 * only into a focused password, code or sign-in name field on the origin the
 * person was shown. The value is in the request body and nowhere else.
 */
async function personHoldingControl(owner: AgentHomeOwner) {
  const read = await readAgentHomeControl(owner.userId, owner.agentId);
  if (!read.ok) throw createError.serviceUnavailable('Control of the computer could not be read.');
  if (read.control.holder !== 'person') {
    throw createError.conflict('Take over the computer before typing a password into it.');
  }
  const woken = await wakeAgentHome(owner);
  if (!woken.ok) throw createError.serviceUnavailable(woken.message);
  return woken.sandbox;
}

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'read');
  if ('limited' in opened) return opened.limited;
  const sandbox = await personHoldingControl(opened.owner);
  const target = await readCredentialTarget(sandbox);
  await touchAgentHome(opened.owner, sandbox);
  return NextResponse.json({ target }, { headers: NO_STORE_HEADERS });
}

async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const body = await readAgentBody(request, CloudComputerCredentialRequestSchema);
  const sandbox = await personHoldingControl(opened.owner);
  const typed = await typeCredentialIntoAgentHome(sandbox, body);
  await touchAgentHome(opened.owner, sandbox);
  // The trail says a credential was typed and where; the value itself is never recorded.
  await recordAuditEvent({
    userId: opened.owner.userId,
    organizationId: opened.scope.organizationId,
    eventType: 'agent_computer_changed',
    outcome: typed.ok ? 'success' : 'failure',
    request,
    detail: {
      resourceType: 'agent_computer',
      resourceId: opened.owner.agentId,
      status: 'credential_typed',
      source: new URL(body.origin).origin,
    },
  });
  if (!typed.ok) throw createError.conflict(typed.message);
  return NextResponse.json({ typed: true }, { headers: NO_STORE_HEADERS });
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
