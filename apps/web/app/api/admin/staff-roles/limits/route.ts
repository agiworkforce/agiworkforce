import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { StaffLimitsChangeRequestSchema } from '@agiworkforce/cloud-contracts/staff-console';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { CEO_VIEWER } from '@/lib/server/audit-last-change';
import { requireStepUp } from '@/lib/server/step-up-auth';

import { guardFirst } from '../../staff-actor';
import {
  STAFF_LIMITS_RESOURCE_ID,
  readStaffLimitsView,
  rollBackStaffLimits,
  updateStaffLimits,
  type StaffLimitValues,
} from '@/lib/server/staff-limits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const ROUTE = '/api/admin/staff-roles/limits';

async function handleRead(request: NextRequest): Promise<NextResponse> {
  await guardFirst(request, () => requireStaffCapability(request, 'staff.grant_roles'));
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;
  return NextResponse.json(await readStaffLimitsView(undefined, CEO_VIEWER), { headers: NO_STORE });
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'staff.grant_roles'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    StaffLimitsChangeRequestSchema,
    'Invalid staff limit change',
  );
  await requireStepUp({
    userId,
    action: 'admin.limits_change',
    resourceId: STAFF_LIMITS_RESOURCE_ID,
    request,
    endpoint: ROUTE,
  });
  const actor = { userId, staff, request };
  const view =
    body.action === 'set'
      ? await updateStaffLimits(actor, body.limits as Partial<StaffLimitValues>)
      : await rollBackStaffLimits(actor);
  return NextResponse.json(view, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleRead);
export const POST = withErrorHandler(handleChange);
