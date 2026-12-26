import 'server-only';

import type { NextRequest } from 'next/server';
import type { CouncilRunPollReply } from '@agiworkforce/cloud-contracts';
import { TERMINAL_AGENT_TASK_STATES } from '@agiworkforce/types';
import { z } from 'zod';

import { withCorsRoute } from '@/lib/cors';
import { reconcileCouncil } from '@/lib/council/advance';
import {
  councilCaller,
  councilId,
  councilJson,
  councilPreflight,
  requireCouncil,
} from '@/lib/council/route';
import { readCouncilRevision } from '@/lib/council/store';
import { viewCouncil } from '@/lib/council/view';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedSearchParams } from '@/lib/read-json-body';

export const runtime = 'nodejs';
export const maxDuration = 30;

type RouteContext = { params: Promise<{ id: string }> };
const QuerySchema = z.object({ since: z.coerce.number().int().min(0).optional() });

/** The council as it is now, or a short no when nothing changed since the reader last looked. */
async function handleGet(request: NextRequest, context: RouteContext) {
  const limited = await withRateLimit(request, 'agent-run-follow');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const { since } = readValidatedSearchParams(request, QuerySchema, 'Invalid council revision');
  const key = {
    runId: councilId((await context.params).id),
    userId: caller.userId,
    organizationId: caller.organizationId,
  };
  const current = await readCouncilRevision(caller.db, key);
  if (!current) throw createError.notFound('Council not found');
  // Its run ended without it: a stop while it was held, or a worker that went silent.
  if (!current.settled && TERMINAL_AGENT_TASK_STATES.has(current.runState)) {
    await reconcileCouncil(caller.db, key);
  } else if (since === current.revision) {
    const unchanged: CouncilRunPollReply = { changed: false, revision: current.revision };
    return councilJson(request, unchanged);
  }
  const { state } = await requireCouncil(caller, key.runId);
  const reply: CouncilRunPollReply = {
    changed: true,
    run: await viewCouncil(caller.db, key, state),
  };
  return councilJson(request, reply);
}

export const GET = withCorsRoute(withErrorHandler(handleGet));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
