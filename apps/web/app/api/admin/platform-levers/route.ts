import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { OperatorPlatformLeverChangeSchema as ChangeSchema } from '@agiworkforce/cloud-contracts';

import type { Capability } from '@/features/admin/lib/staff-capabilities';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import {
  listPlatformLevers,
  rollBackPlatformLever,
  setPlatformLever,
} from '@/lib/feature-flags/platform-lever-admin';
import { withRateLimit } from '@/lib/rate-limit';
import { auditViewerOf } from '@/lib/server/audit-last-change';

import { actorHolds, auditStaffChange, field, requireAdminStepUp } from '../staff-actor';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'levers.manage');
  return NextResponse.json(
    {
      levers: await listPlatformLevers({
        viewer: auditViewerOf(auth.staff),
        holds: (capability) => actorHolds(auth, capability),
      }),
    },
    { headers: NO_STORE },
  );
}

async function handleChange(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'levers.manage');
  const { userId } = auth;

  const parsed = ChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid lever change', parsed.error.flatten());
  }
  await requireAdminStepUp(auth, request, 'admin.platform_lever', parsed.data.key);
  const actor = {
    userId,
    request,
    viewer: auditViewerOf(auth.staff),
    holds: (capability: Capability) => actorHolds(auth, capability),
  };
  const stored = (await listPlatformLevers(actor)).find((entry) => entry.key === parsed.data.key);
  const lever =
    parsed.data.action === 'set'
      ? await setPlatformLever(actor, parsed.data.key, parsed.data.setting, parsed.data.confirm)
      : await rollBackPlatformLever(actor, parsed.data.key, parsed.data.confirm);
  if (stored?.effective !== lever.effective) {
    await auditStaffChange(auth, request, {
      action: parsed.data.action === 'set' ? 'platform_lever_set' : 'platform_lever_rolled_back',
      resourceType: 'platform_lever',
      resourceId: parsed.data.key,
      before: [field('effective', stored?.effective ?? null)],
      after: [field('effective', lever.effective)],
      severity: 'critical',
    });
  }
  return NextResponse.json({ lever }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const POST = withErrorHandler(handleChange);
