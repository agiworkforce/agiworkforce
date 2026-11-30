import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { touchAgentHome, wakeAgentHome } from '@/lib/e2b/agent-home';
import { readAgentHomeControl, setAgentHomeControl } from '@/lib/e2b/agent-home-control';
import { restartAgentHomeStream } from '@/lib/e2b/agent-home-view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';

export const runtime = 'nodejs';

const ControlActionSchema = z.object({ action: z.enum(['take', 'return']) }).strict();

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
 */
async function handlePost(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const { owner } = opened;
  const { action } = await readAgentBody(request, ControlActionSchema);
  const holder = action === 'take' ? 'person' : 'agent';

  const control = await setAgentHomeControl(owner.userId, owner.agentId, holder);
  if (!control)
    throw createError.serviceUnavailable('Control of the computer could not be changed.');

  const woken = await wakeAgentHome(owner);
  if (!woken.ok) throw createError.serviceUnavailable(woken.message);
  const started = await restartAgentHomeStream(woken.sandbox, holder);
  if (!started.ok) throw createError.serviceUnavailable(started.message);
  await touchAgentHome(owner, woken.sandbox);

  return NextResponse.json(
    { control: { holder: control.holder, epoch: control.epoch }, stream: started.stream },
    { headers: NO_STORE_HEADERS },
  );
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
