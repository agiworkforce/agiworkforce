import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { getFlagDefinition } from '@/lib/feature-flags/flag-store';
import { routeOverrideFlagKey, routeOverrideLabel } from '@/lib/feature-flags/route-override-key';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import {
  ROUTE_PROPOSAL_ACTION,
  validateRouteOverrideTarget,
} from '@/lib/server/managed-cloud-routing/route-override-admin';
import { readRouteOverrideState } from '@/lib/server/managed-cloud-routing/route-overrides';
import { RouteOverrideProposalSchema } from '@agiworkforce/cloud-contracts/staff-console';

import { auditStaffChange, guardFirst } from '../../staff-actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/**
 * Engineering proposes a route change; only the CEO applies one (D-2026-12-08-09).
 * A proposal changes nothing that serves traffic, so it is an audit record the
 * routing control shows beside the override, not a write to the flag.
 */
async function handlePropose(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'model_routing.propose'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    RouteOverrideProposalSchema,
    'Invalid route proposal',
  );
  validateRouteOverrideTarget(body.modelKey, body.provider);
  const flagKey = routeOverrideFlagKey(body.modelKey);
  const current = readRouteOverrideState(await getFlagDefinition(flagKey));
  const proposed = routeOverrideLabel(body.provider, body.stage);
  await auditStaffChange(auth, request, {
    action: ROUTE_PROPOSAL_ACTION,
    resourceType: 'route_override',
    resourceId: flagKey,
    before: [routeOverrideLabel(current.provider, current.stage)],
    after: [proposed],
    severity: 'medium',
  });
  return NextResponse.json(
    { proposal: { modelKey: body.modelKey, label: proposed } },
    {
      status: 201,
      headers: NO_STORE,
    },
  );
}

export const POST = withErrorHandler(handlePropose);
