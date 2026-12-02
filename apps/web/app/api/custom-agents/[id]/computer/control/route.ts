import { NextRequest, NextResponse } from 'next/server';
import {
  AgentComputerControlRequestSchema,
  type AgentComputerViewResponse,
} from '@agiworkforce/cloud-contracts';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { touchAgentHome, wakeAgentHome } from '@/lib/e2b/agent-home';
import {
  markContinuationOwed,
  readAgentHomeControl,
  setAgentHomeControl,
  settleOwedContinuation,
} from '@/lib/e2b/agent-home-control';
import { startAgentContinuation } from '@/lib/agents/agent-continuation';
import { resumeWaitingRun } from '@/lib/agents/agent-computer-resume';
import { restartAgentHomeStream } from '@/lib/e2b/agent-home-view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'read');
  if ('limited' in opened) return opened.limited;
  const read = await readAgentHomeControl(opened.owner.userId, opened.owner.agentId);
  if (!read.ok) throw createError.serviceUnavailable('Control of the computer could not be read.');
  return NextResponse.json(
    { control: { holder: read.control.holder, epoch: read.control.epoch } },
    { headers: NO_STORE_HEADERS },
  );
}

/**
 * Take over hands the person the mouse and keyboard; Return hands them back.
 * Either way the lock moves first, so the agent takes no step from that moment,
 * and the stream restarts with new passwords, which drops the old connection:
 * after Return the person's page holds only a view-only password.
 *
 * Return also owes the agent a continuation, started here and not by the page,
 * so it happens whether the person returns control, closes the view or closes
 * the tab. The response says what happened, so the page stays truthful.
 */
async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const { owner, scope } = opened;
  const { action } = await readAgentBody(request, AgentComputerControlRequestSchema);
  const holder = action === 'take' ? 'person' : 'agent';

  const before = await readAgentHomeControl(owner.userId, owner.agentId);
  if (!before.ok)
    throw createError.serviceUnavailable('Control of the computer could not be read.');
  const takingOver = action === 'take' && before.control.holder === 'agent';
  if (takingOver && !(await markContinuationOwed(owner.userId, owner.agentId))) {
    throw createError.serviceUnavailable('Control of the computer could not be changed.');
  }

  const control = await setAgentHomeControl(owner.userId, owner.agentId, holder);
  if (!control) {
    // Nothing was taken, so nothing is owed.
    if (takingOver) await settleOwedContinuation(owner.userId, owner.agentId, true);
    throw createError.serviceUnavailable('Control of the computer could not be changed.');
  }

  const continuation: AgentComputerViewResponse['continuation'] =
    action === 'return'
      ? await resumeWaitingRun({
          userId: owner.userId,
          agentId: owner.agentId,
          start: () => startAgentContinuation({ request, agentId: owner.agentId, scope }),
        })
      : 'none';
  // The lock has moved and any continuation has started, so the record is written now, before a
  // wake or stream restart that can still fail.
  await recordAuditEvent({
    userId: owner.userId,
    organizationId: scope.organizationId,
    eventType: 'agent_computer_changed',
    request,
    detail: {
      resourceType: 'agent_computer',
      resourceId: owner.agentId,
      status: action === 'take' ? 'control_taken' : 'control_returned',
      ...(action === 'return' ? { reason: `continuation_${continuation}` } : {}),
    },
  });

  const woken = await wakeAgentHome(owner);
  if (!woken.ok) throw createError.serviceUnavailable(woken.message);
  const started = await restartAgentHomeStream(woken.sandbox, holder);
  if (!started.ok) throw createError.serviceUnavailable(started.message);
  await touchAgentHome(owner, woken.sandbox);

  return NextResponse.json(
    {
      control: { holder: control.holder, epoch: control.epoch },
      stream: started.stream,
      continuation,
    } satisfies AgentComputerViewResponse,
    { headers: NO_STORE_HEADERS },
  );
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
