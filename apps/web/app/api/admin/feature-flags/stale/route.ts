import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type {
  OperatorStaleFlagsCleanUpResult,
  OperatorStaleFlagsList,
} from '@agiworkforce/cloud-contracts';

import { requireStaffCapability } from '@/lib/auth-guards';
import { isFlagOwnedByAnotherControl } from '@/lib/feature-flags/flag-ownership';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { flagConfigProblems } from '@/lib/feature-flags/config-schema';
import { cleanUpStaleFlags } from '@/lib/feature-flags/flag-admin-service';
import { readFeatureFlagConfig } from '@/lib/feature-flags/flag-config';
import { listFlagDefinitions } from '@/lib/feature-flags/flag-store';
import { findStaleFlags } from '@/lib/feature-flags/stale-flags';
import { withRateLimit } from '@/lib/rate-limit';

import { auditStaffChange, field, requireAdminStepUp } from '../../staff-actor';

export const runtime = 'nodejs';

/** The one proof target for the clean-up, which names no single flag. */
const STALE_FLAGS_TARGET = 'stale-flags';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requireStaffCapability(request, 'flags.read');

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
  const auth = await requireStaffCapability(request, 'flags.manage');
  await requireAdminStepUp(auth, request, 'admin.flag_change', STALE_FLAGS_TARGET);

  // A flag another control owns is cleaned up from that control, so a staff role's
  // sweep never sees it.
  const definitions = (await listFlagDefinitions()).filter(
    (definition) =>
      auth.staff.kind === 'platform_admin' || !isFlagOwnedByAnotherControl(definition.key),
  );
  const result: OperatorStaleFlagsCleanUpResult = await cleanUpStaleFlags(
    { userId: auth.userId, request },
    definitions,
  );
  if (result.archived.length > 0) {
    await auditStaffChange(auth, request, {
      action: 'stale_flags_archived',
      resourceType: 'feature_flag',
      resourceId: STALE_FLAGS_TARGET,
      before: result.archived.map((flag) => field(`archived:${flag.key}`, false)),
      after: result.archived.map((flag) => field(`archived:${flag.key}`, true)),
      severity: 'medium',
    });
  }
  return NextResponse.json(result, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleCleanUp);
