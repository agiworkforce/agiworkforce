import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import {
  OPERATOR_UPGRADE_ACCESS_CODES_PATH,
  OperatorUpgradeAccessCodeCreateSchema,
  OperatorUpgradeAccessCodeDisableSchema,
} from '@agiworkforce/cloud-contracts/waitlist';

import {
  createUpgradeAccessCode,
  disableUpgradeAccessCode,
  listUpgradeAccessCodes,
} from '@/features/admin/services/operator-upgrade-access';
import { upgradeCodeIssueResource } from '@/features/admin/lib/step-up-resources';
import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { runReservedWrite } from '@/features/admin/services/operator-counted-write';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';

import { actorRoleOf, limitedActorOf, requireAdminStepUp } from '../../staff-actor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function auditCodeChange(
  request: NextRequest,
  auth: StaffAuthResult,
  details: Record<string, unknown>,
): Promise<void> {
  await logSecurityEvent(
    {
      userId: auth.userId,
      eventType: 'admin_action',
      severity: 'medium',
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent') ?? undefined,
      endpoint: OPERATOR_UPGRADE_ACCESS_CODES_PATH,
      details: { ...details, actorRole: actorRoleOf(auth) },
    },
    { required: true },
  );
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requireStaffCapability(request, 'upgrade_codes.manage');

  return NextResponse.json(await listUpgradeAccessCodes());
}

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'upgrade_codes.manage');

  const parsed = OperatorUpgradeAccessCodeCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    throw createError.badRequest('Invalid access code request', parsed.error.flatten());
  }
  await requireAdminStepUp(
    auth,
    request,
    'admin.plan_or_pricing_access',
    upgradeCodeIssueResource(parsed.data),
  );
  const { value: code } = await runReservedWrite(
    { actor: limitedActorOf(auth), action: 'plan_change' },
    () => createUpgradeAccessCode(auth.userId, parsed.data),
  );
  await auditCodeChange(request, auth, {
    action: 'upgrade_access_code_created',
    statusBefore: null,
    statusAfter: 'active',
    inviteId: code.id,
    maxRedemptions: code.maxRedemptions,
    expiresAt: code.expiresAt,
  });

  return NextResponse.json({ code }, { status: 201 });
}

async function handleDelete(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'upgrade_codes.manage');

  const parsed = OperatorUpgradeAccessCodeDisableSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    throw createError.badRequest('Name the access code to disable', parsed.error.flatten());
  }
  await requireAdminStepUp(auth, request, 'admin.plan_or_pricing_access', parsed.data.id);
  const { value: code } = await runReservedWrite(
    { actor: limitedActorOf(auth), action: 'plan_change' },
    () => disableUpgradeAccessCode(parsed.data.id),
  );
  await auditCodeChange(request, auth, {
    action: 'upgrade_access_code_disabled',
    statusBefore: 'active',
    statusAfter: 'disabled',
    inviteId: code.id,
    redemptions: code.redemptions,
  });

  return NextResponse.json({ code });
}

export const GET = withPrivateNoStore(withErrorHandler(handleGet));
export const POST = withPrivateNoStore(withErrorHandler(handlePost));
export const DELETE = withPrivateNoStore(withErrorHandler(handleDelete));
