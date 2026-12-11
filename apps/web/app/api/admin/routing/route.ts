import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { auditViewerOf } from '@/lib/server/audit-last-change';
import { routeOverrideFlagKey } from '@/lib/feature-flags/route-override-key';
import {
  listRouteOverrides,
  previewRouteDecision,
  rollBackRouteOverride,
  setRouteOverride,
} from '@/lib/server/managed-cloud-routing/route-override-admin';
import {
  RouteOverrideRollbackSchema,
  RouteOverrideSetSchema,
  routeOverrideStepUpScope,
  routeRollbackStepUpScope,
} from '@agiworkforce/cloud-contracts/staff-console';

import {
  actorHolds,
  actorRoleOf,
  auditStaffChange,
  guardFirst,
  requireAdminStepUp,
} from '../staff-actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const PREVIEW_PARAM = 'preview';

/**
 * Which managed route serves each model with more than one, the stage of every
 * override, its health against the compiled route, the last change and any open
 * proposal. `?preview=<model>` adds the decision the caller's own next request for
 * that model would get, with its trace, without calling a provider.
 */
async function handleList(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'model_routing.read'),
  );
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;
  const previewModel = request.nextUrl.searchParams.get(PREVIEW_PARAM);
  const [overrides, preview] = await Promise.all([
    listRouteOverrides(undefined, auditViewerOf(auth.staff)),
    previewModel ? previewRouteDecision(request, auth.userId, previewModel) : null,
  ]);
  const viewer = {
    canApply: actorHolds(auth, 'model_routing.apply'),
    canPropose: actorHolds(auth, 'model_routing.propose'),
  };
  return NextResponse.json(
    { overrides, viewer, ...(preview ? { preview } : {}) },
    { headers: NO_STORE },
  );
}

async function handleSet(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'model_routing.apply'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(request, RouteOverrideSetSchema, 'Invalid route change');
  await requireAdminStepUp(
    auth,
    request,
    'admin.routing_change',
    routeOverrideStepUpScope(body.modelKey, body.provider, body.stage),
  );
  const result = await setRouteOverride(
    { userId: auth.userId, actorRole: actorRoleOf(auth), request },
    body,
  );
  if (result.changed) {
    await auditStaffChange(auth, request, {
      action: 'routing_route_set',
      resourceType: 'route_override',
      resourceId: routeOverrideFlagKey(body.modelKey),
      before: [result.before, ...(result.cohort?.before ?? [])],
      after: [result.after, ...(result.cohort?.after ?? [])],
      severity: 'critical',
    });
  }
  return NextResponse.json(
    { overrides: await listRouteOverrides(undefined, auditViewerOf(auth.staff)) },
    { headers: NO_STORE },
  );
}

async function handleRollback(request: NextRequest): Promise<NextResponse> {
  const auth = await guardFirst(request, () =>
    requireStaffCapability(request, 'model_routing.apply'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    RouteOverrideRollbackSchema,
    'Invalid route rollback',
  );
  await requireAdminStepUp(
    auth,
    request,
    'admin.routing_change',
    routeRollbackStepUpScope(body.modelKey),
  );
  const result = await rollBackRouteOverride(
    { userId: auth.userId, actorRole: actorRoleOf(auth), request },
    body.modelKey,
    body.confirm,
  );
  if (result.changed) {
    await auditStaffChange(auth, request, {
      action: 'routing_route_rolled_back',
      resourceType: 'route_override',
      resourceId: routeOverrideFlagKey(body.modelKey),
      before: [result.before, ...(result.cohort?.before ?? [])],
      after: [result.after, ...(result.cohort?.after ?? [])],
      severity: 'critical',
    });
  }
  return NextResponse.json(
    { overrides: await listRouteOverrides(undefined, auditViewerOf(auth.staff)) },
    { headers: NO_STORE },
  );
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleSet);
export const DELETE = withErrorHandler(handleRollback);
