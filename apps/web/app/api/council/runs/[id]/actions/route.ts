import 'server-only';

import type { NextRequest } from 'next/server';
import {
  CouncilActionSchema,
  type CouncilAction,
  type CouncilRunReply,
} from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import { applyCouncilAction } from '@/lib/council/actions';
import {
  councilCaller,
  councilJson,
  councilPreflight,
  councilRefusal,
  refuseUnconfirmedAccount,
  requireCouncil,
} from '@/lib/council/route';
import { viewCouncil } from '@/lib/council/view';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

/** Actions that let a council spend again, so they need what starting one needs. */
const SPENDS: ReadonlySet<CouncilAction['action']> = new Set([
  'resume',
  'finish',
  'approve_plan',
  'set_limit',
  'resume_agent',
  'continue',
]);

async function handlePost(request: NextRequest, context: RouteContext) {
  const limited = await withRateLimit(request, 'council-action');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const action = await readValidatedJsonBody(
    request,
    CouncilActionSchema,
    'This cannot be done to a council.',
  );
  // Going on from an ended council starts one, so it counts as a start.
  if (action.action === 'continue') {
    const starts = await withRateLimit(request, 'council-start');
    if (starts) return starts;
  }
  const { key } = await requireCouncil(caller, (await context.params).id);
  const access = await caller.access();
  if (SPENDS.has(action.action)) {
    const unconfirmed = await refuseUnconfirmedAccount(request, caller.userId);
    if (unconfirmed) return unconfirmed;
    if (!access.allowed) return councilRefusal(request, access);
  }
  const runId = await applyCouncilAction(caller.db, key, action, access.planTier);
  await recordAuditEvent({
    userId: caller.userId,
    organizationId: caller.organizationId,
    eventType: 'agent_run_lifecycle_changed',
    request,
    detail: { resourceId: runId, status: `council_${action.action}` },
  });
  const after = await requireCouncil(caller, runId);
  const reply: CouncilRunReply = { run: await viewCouncil(caller.db, after.key, after.state) };
  return councilJson(request, reply);
}

export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
