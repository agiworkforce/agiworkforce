import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  StaffRoleGrantRequestSchema,
  StaffRoleRevokeRequestSchema,
} from '@agiworkforce/cloud-contracts/staff-console';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { readValidatedJsonBody } from '@/lib/read-json-body';
import { grantStaffRole, listStaffRoles, revokeStaffRole } from '@/lib/server/staff-roles-admin';
import { requireStepUp } from '@/lib/server/step-up-auth';

import { guardFirst } from '../staff-actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const ROUTE = '/api/admin/staff-roles';

async function handleList(request: NextRequest): Promise<NextResponse> {
  await guardFirst(request, () => requireStaffCapability(request, 'staff.grant_roles'));
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;
  return NextResponse.json(await listStaffRoles(), { headers: NO_STORE });
}

async function handleGrant(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'staff.grant_roles'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    StaffRoleGrantRequestSchema,
    'Invalid staff role grant',
  );
  await requireStepUp({
    userId,
    action: 'admin.staff_access_change',
    resourceId: body.userId,
    request,
    endpoint: ROUTE,
  });
  const view = await grantStaffRole(
    { userId, staff, request },
    { targetUserId: body.userId, role: body.role },
  );
  return NextResponse.json(view, { headers: NO_STORE });
}

async function handleRevoke(request: NextRequest): Promise<NextResponse> {
  const { userId, staff } = await guardFirst(request, () =>
    requireStaffCapability(request, 'staff.grant_roles'),
  );
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimited = await withRateLimit(request, 'admin-operator');
  if (rateLimited) return rateLimited;

  const body = await readValidatedJsonBody(
    request,
    StaffRoleRevokeRequestSchema,
    'Invalid staff role revocation',
  );
  await requireStepUp({
    userId,
    action: 'admin.staff_access_change',
    resourceId: body.userId,
    request,
    endpoint: ROUTE,
  });
  const view = await revokeStaffRole({ userId, staff, request }, { targetUserId: body.userId });
  return NextResponse.json(view, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleGrant);
export const DELETE = withErrorHandler(handleRevoke);
