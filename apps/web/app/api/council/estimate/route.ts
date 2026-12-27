import 'server-only';

import type { NextRequest } from 'next/server';
import {
  CouncilEstimateRequestSchema,
  type CouncilEstimateReply,
} from '@agiworkforce/cloud-contracts';

import { withCorsRoute } from '@/lib/cors';
import { readCouncilContext } from '@/lib/council/context';
import { prepareCouncil } from '@/lib/council/prepare';
import { sharedPromptTokens } from '@/lib/council/resources';
import { councilCaller, councilJson, councilPreflight, councilRefusal } from '@/lib/council/route';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';

export const runtime = 'nodejs';
export const maxDuration = 30;

const DENSE_CHARACTER = '中';

/** What a council would use. Calls no model and stores nothing. */
async function handlePost(request: NextRequest) {
  const limited = await withRateLimit(request, 'council-estimate');
  if (limited) return limited;
  const caller = await councilCaller(request);
  const csrfError = await requireCsrfToken(request, caller.userId);
  if (csrfError) return csrfError;
  const body = await readValidatedJsonBody(
    request,
    CouncilEstimateRequestSchema,
    'This council is not set up correctly.',
  );
  const access = await caller.access();
  if (!access.allowed) return councilRefusal(request, access);
  const context = await readCouncilContext(caller.db, {
    conversationId: body.conversationId ?? null,
    projectId: body.projectId ?? null,
    userId: caller.userId,
    organizationId: caller.organizationId,
    from: null,
    question: '',
  });
  // Stands for the question by its size: what it says is not sent before it is asked.
  const dense = Math.min(body.denseChars ?? 0, body.objectiveChars);
  const objective = `${DENSE_CHARACTER.repeat(dense)}${' '.repeat(body.objectiveChars - dense)}`;
  const prepared = await prepareCouncil({
    db: caller.db,
    userId: caller.userId,
    organizationId: caller.organizationId,
    planTier: access.planTier,
    config: body.config ?? null,
    conversationId: body.conversationId ?? null,
    sharedTokens: sharedPromptTokens({ objective, ...context }),
  });
  const reply: CouncilEstimateReply = {
    config: prepared.config,
    seats: prepared.seats,
    estimate: {
      ...prepared.estimate,
      shortfall: prepared.problem?.message ?? prepared.estimate.shortfall,
    },
    ready: prepared.problem === null,
  };
  return councilJson(request, reply);
}

export const POST = withCorsRoute(withErrorHandler(handlePost));

export function OPTIONS(request: NextRequest) {
  return councilPreflight(request);
}
