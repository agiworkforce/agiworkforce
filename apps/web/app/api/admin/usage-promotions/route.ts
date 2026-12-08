import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { creditsFromMicrousd } from '@agiworkforce/types';
import { z } from 'zod';

import { readUsagePromotionsSwitch } from '@/features/admin/services/usage-promotions-switch';
import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { setUsagePromotionsOn } from '@/lib/feature-flags/flag-admin-service';
import { recordAuditEvent } from '@/lib/security-audit';
import { auditViewerOf } from '@/lib/server/audit-last-change';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  UsageLimitPromotionInputSchema,
  diffUsageLimitPromotion,
  listUsageLimitPromotions,
  promotablePlanTiers,
  upsertUsageLimitPromotion,
  type UsageLimitPromotion,
} from '@/lib/services/usage-limit-promotion-service';

import { actorRoleOf, auditStaffChange, field, requireAdminStepUp } from '../staff-actor';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

/** The one proof target for the master switch: promotions act for everyone, or for nobody. */
const USAGE_PROMOTIONS_SWITCH_TARGET = 'usage_promotions_on';

const SwitchSchema = z.object({ on: z.boolean() }).strict();

const PutSchema = z
  .object({
    expectedVersion: z.number().int().min(1).nullable(),
    promotion: UsageLimitPromotionInputSchema,
  })
  .strict();

function present(promotion: UsageLimitPromotion) {
  const { costCeilingMicrousd, committedMicrousd, ...rest } = promotion;
  return {
    ...rest,
    costCeilingCredits: creditsFromMicrousd(costCeilingMicrousd),
    committedCredits: creditsFromMicrousd(committedMicrousd),
  };
}

async function handleList(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.read');

  const [promotions, master] = await Promise.all([
    listUsageLimitPromotions(getNeonDb()),
    readUsagePromotionsSwitch(auditViewerOf(auth.staff)),
  ]);
  return NextResponse.json(
    { promotions: promotions.map(present), plans: promotablePlanTiers(), switch: master },
    { headers: NO_STORE },
  );
}

async function handlePut(request: NextRequest): Promise<Response> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.manage');
  const { userId } = auth;

  const parsed = PutSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid usage promotion', parsed.error.flatten());
  }
  const { expectedVersion, promotion: input } = parsed.data;
  await requireAdminStepUp(auth, request, 'admin.plan_or_pricing_access', input.id);
  // The promotion and its audit record commit together: if the record cannot be
  // written the promotion is not saved.
  const saved = await getNeonDb().transaction(async (tx) => {
    const before =
      expectedVersion === null
        ? null
        : ((await listUsageLimitPromotions(tx)).find((promotion) => promotion.id === input.id) ??
          null);
    const written = await upsertUsageLimitPromotion(tx, input, expectedVersion, userId);
    if (!written) {
      throw createError.conflict(
        expectedVersion === null
          ? `A usage promotion named ${input.id} already exists`
          : 'The promotion changed since it was loaded, or its kind differs. Reload it and try again.',
      );
    }
    const changes = diffUsageLimitPromotion(before, written);
    await recordAuditEvent({
      userId,
      eventType: 'usage_promotion_changed',
      severity: 'warning',
      request,
      surface: 'operator',
      db: tx,
      required: true,
      detail: {
        resourceType: 'usage_promotion',
        resourceId: written.id,
        actorRole: actorRoleOf(auth),
        status: expectedVersion === null ? 'created' : 'updated',
        enabled: written.enabled,
        scope: written.kind,
        version: String(written.version),
        changedKeys: changes.changedKeys,
        changesBefore: changes.before,
        changesAfter: changes.after,
      },
    });
    return written;
  });
  return NextResponse.json(
    { promotion: present(saved) },
    { status: expectedVersion === null ? 201 : 200, headers: NO_STORE },
  );
}

/**
 * The master switch. Off, no banked reset can be used and no uplift raises a
 * limit, whatever the promotions and their grants say; on, every enabled
 * promotion acts. It hands out usage, so it is a plans.manage change with a
 * step-up and an audit record of the value before and after.
 */
async function handleSwitch(request: NextRequest): Promise<Response> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  const auth = await requireStaffCapability(request, 'plans.manage');

  const parsed = SwitchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Say whether usage promotions are on', parsed.error.flatten());
  }
  await requireAdminStepUp(
    auth,
    request,
    'admin.plan_or_pricing_access',
    USAGE_PROMOTIONS_SWITCH_TARGET,
  );
  const viewer = auditViewerOf(auth.staff);
  const stored = await readUsagePromotionsSwitch(viewer);
  await setUsagePromotionsOn({ userId: auth.userId, request }, parsed.data.on);
  const next = await readUsagePromotionsSwitch(viewer);
  if (stored.on !== next.on) {
    await auditStaffChange(auth, request, {
      action: next.on ? 'usage_promotions_on' : 'usage_promotions_off',
      resourceType: 'usage_promotion',
      resourceId: USAGE_PROMOTIONS_SWITCH_TARGET,
      before: [field('on', stored.on)],
      after: [field('on', next.on)],
      severity: 'critical',
    });
  }
  return NextResponse.json({ switch: next }, { headers: NO_STORE });
}

export const GET = withErrorHandler(handleList);
export const PUT = withErrorHandler(handlePut);
export const POST = withErrorHandler(handleSwitch);
