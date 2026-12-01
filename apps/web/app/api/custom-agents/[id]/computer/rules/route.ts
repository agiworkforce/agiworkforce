import { NextRequest, NextResponse } from 'next/server';

import { z } from 'zod';

import { CloudComputerRulesSchema } from '@agiworkforce/cloud-contracts';

import { readAgentBody, type AgentRouteContext } from '@/lib/agents/agent-route';
import { NO_STORE_HEADERS, openComputerAgent } from '@/lib/agents/computer-route';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  readAgentComputerRules,
  writeAgentComputerRules,
} from '@/lib/services/agent-computer-rules-service';

export const runtime = 'nodejs';

const RulesBodySchema = z.object({ rules: CloudComputerRulesSchema }).strict();

const NO_THREAD = 'Open this agent once before setting rules for its computer.';

async function handleGet(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'read');
  if ('limited' in opened) return opened.limited;
  const read = await readAgentComputerRules(
    opened.scope.db,
    opened.owner.userId,
    opened.owner.agentId,
  );
  if (!read.ok) {
    if (read.reason === 'no_thread')
      return NextResponse.json({ rules: {} }, { headers: NO_STORE_HEADERS });
    throw createError.serviceUnavailable('The rules for this computer could not be read.');
  }
  return NextResponse.json({ rules: read.rules }, { headers: NO_STORE_HEADERS });
}

/** Replaces the person's rules for this agent's computer. Rules only tighten. */
async function handlePut(request: NextRequest, context: AgentRouteContext) {
  const opened = await openComputerAgent(request, context, 'write');
  if ('limited' in opened) return opened.limited;
  const { rules } = await readAgentBody(request, RulesBodySchema);
  const saved = await writeAgentComputerRules(
    opened.scope.db,
    opened.owner.userId,
    opened.owner.agentId,
    rules,
  );
  if (!saved) throw createError.conflict(NO_THREAD);
  await recordAuditEvent({
    userId: opened.owner.userId,
    organizationId: opened.scope.organizationId,
    eventType: 'agent_computer_changed',
    request,
    detail: {
      resourceType: 'agent_computer',
      resourceId: opened.owner.agentId,
      status: 'rules_replaced',
      changedKeys: Object.keys(saved).sort(),
    },
  });
  return NextResponse.json({ rules: saved }, { headers: NO_STORE_HEADERS });
}

export const GET = withErrorHandler(handleGet);
export const PUT = withErrorHandler(handlePut);
