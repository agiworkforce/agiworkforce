import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { OperatorUpgradeAccessChangeSchema } from '@agiworkforce/cloud-contracts/waitlist';

import { readUpgradeAccessState } from '@/features/admin/services/operator-upgrade-access';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { setBillingUpgradesOpen } from '@/lib/feature-flags/flag-admin-service';
import { withPrivateNoStore } from '@/lib/private-cache-policy';
import { withRateLimit } from '@/lib/rate-limit';
import { auditViewerOf } from '@/lib/server/audit-last-change';

import { auditStaffChange, field, requireAdminStepUp } from '../staff-actor';

/** The one proof target: paid upgrades are opened or closed as a whole. */
const UPGRADE_ACCESS_TARGET = 'billing_upgrades_open';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.read');

  return NextResponse.json(await readUpgradeAccessState(undefined, auditViewerOf(auth.staff)));
}

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.manage');
  const { userId } = auth;

  const parsed = OperatorUpgradeAccessChangeSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    throw createError.badRequest('Say whether paid upgrades are open', parsed.error.flatten());
  }
  await requireAdminStepUp(auth, request, 'admin.plan_or_pricing_access', UPGRADE_ACCESS_TARGET);
  const viewer = auditViewerOf(auth.staff);
  const stored = await readUpgradeAccessState(undefined, viewer);
  await setBillingUpgradesOpen({ userId, request }, parsed.data.open);
  const next = await readUpgradeAccessState(undefined, viewer);
  if (stored.open !== next.open) {
    await auditStaffChange(auth, request, {
      action: parsed.data.open ? 'upgrades_opened' : 'upgrades_closed',
      resourceType: 'upgrade_access',
      resourceId: UPGRADE_ACCESS_TARGET,
      before: [field('open', stored.open)],
      after: [field('open', next.open)],
      severity: 'critical',
    });
  }

  return NextResponse.json(next);
}

export const GET = withPrivateNoStore(withErrorHandler(handleGet));
export const POST = withPrivateNoStore(withErrorHandler(handlePost));
