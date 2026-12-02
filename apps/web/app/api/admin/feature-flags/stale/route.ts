import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type {
  OperatorStaleFlagsCleanUpResult,
  OperatorStaleFlagsList,
} from '@agiworkforce/cloud-contracts';

import { requirePlatformAdmin } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { flagConfigProblems } from '@/lib/feature-flags/config-schema';
import { cleanUpStaleFlags } from '@/lib/feature-flags/flag-admin-service';
import { readFeatureFlagConfig } from '@/lib/feature-flags/flag-config';
import { listFlagDefinitions } from '@/lib/feature-flags/flag-store';
import { findStaleFlags } from '@/lib/feature-flags/stale-flags';
import { withRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requirePlatformAdmin(request);

  const config = readFeatureFlagConfig();
  const definitions = await listFlagDefinitions();
  const misconfigured = definitions
    .map((definition) => ({ key: definition.key, problems: flagConfigProblems(definition) }))
    .filter((entry) => entry.problems.length > 0);
  const body: OperatorStaleFlagsList = {
    stale: findStaleFlags(definitions),
    misconfigured,
    staleAfterDays: config.staleAfterDays,
  };
  return NextResponse.json(body, { headers: NO_STORE });
}

// Archive the flags that have stopped deciding anything. A kill switch is never
// archived: archiving one would put back whatever it is holding off.
async function handleCleanUp(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const { userId } = await requirePlatformAdmin(request);

  const result: OperatorStaleFlagsCleanUpResult = await cleanUpStaleFlags(
    { userId, request },
    await listFlagDefinitions(),
  );
  return NextResponse.json(result, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleCleanUp);
