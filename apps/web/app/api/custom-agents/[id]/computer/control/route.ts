import { NextRequest, NextResponse } from 'next/server';
import {
  AgentComputerControlRequestSchema,
  type AgentComputerContinuation,
  type AgentComputerViewResponse,
} from '@agiworkforce/cloud-contracts';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { touchAgentHome, wakeAgentHome } from '@/lib/e2b/agent-home';
import {
  claimOwedContinuation,
  markContinuationOwed,
  readAgentHomeControl,
  setAgentHomeControl,
  settleOwedContinuation,
} from '@/lib/e2b/agent-home-control';
import { startAgentContinuation } from '@/lib/agents/agent-continuation';
import { restartAgentHomeStream } from '@/lib/e2b/agent-home-view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';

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

/** What the server did about the run that waits for control to come back. */

/**
 * Starts the turn that carries on after the person hands control back, once per
 * take-over: the claim is atomic, so a return and a close that race start one
 * turn, and a return when nothing was taken over starts none. A turn that could
 * not be started leaves the continuation owed, and the next return retries it.
 */
async function continueAfterReturn(
  request: NextRequest,
  owner: { userId: string; agentId: string },
): Promise<AgentComputerContinuation> {
  const claim = await claimOwedContinuation(owner.userId, owner.agentId);
  if (claim === 'not-owed') return 'none';
  if (claim === 'in-progress') return 'resuming';
  if (claim === 'unavailable') return 'not-started';
  let started = false;
  try {
    started = (await startAgentContinuation({ request, agentId: owner.agentId })).started;
  } finally {
    await settleOwedContinuation(owner.userId, owner.agentId, started);
  }
  return started ? 'started' : 'not-started';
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
  const { owner } = opened;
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

  const continuation: AgentComputerContinuation =
    action === 'return' ? await continueAfterReturn(request, owner) : 'none';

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
