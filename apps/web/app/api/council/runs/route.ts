import 'server-only';

import type { NextRequest } from 'next/server';
import { CouncilStartRequestSchema, type CouncilStartReply } from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import {
  councilCaller,
  councilJson,
  councilPreflight,
  councilRefusal,
  refuseUnconfirmedAccount,
} from '@/lib/council/route';
import { startCouncil } from '@/lib/council/start';
import { viewCouncil } from '@/lib/council/view';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { recordAuditEvent } from '@/lib/security-audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Starts a council in a chat. It works on after this request, whoever is watching. */
async function handlePost(request: NextRequest) {
  const limited = await withRateLimit(request, 'council-start');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const unconfirmed = await refuseUnconfirmedAccount(request, caller.userId);
  if (unconfirmed) return unconfirmed;
  const body = await readValidatedJsonBody(
    request,
    CouncilStartRequestSchema,
    'This council is not set up correctly.',
  );
  const access = await caller.access();
  if (!access.allowed) return councilRefusal(request, access);
  const state = await startCouncil({
    db: caller.db,
    userId: caller.userId,
    organizationId: caller.organizationId,
    planTier: access.planTier,
    request: body,
  });
  await recordAuditEvent({
    userId: caller.userId,
    organizationId: caller.organizationId,
    eventType: 'agent_run_lifecycle_changed',
    request,
    detail: { resourceId: state.runId, status: 'council_started' },
  });
  const key = {
    runId: state.runId,
    userId: caller.userId,
    organizationId: caller.organizationId,
  };
  const reply: CouncilStartReply = {
    run: await viewCouncil(caller.db, key, state),
    userMessageId: state.userMessageId ?? body.userMessageId,
    assistantMessageId: state.assistantMessageId ?? body.assistantMessageId,
  };
  return councilJson(request, reply, 201);
}

export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
