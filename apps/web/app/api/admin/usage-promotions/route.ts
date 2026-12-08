import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { creditsFromMicrousd } from '@agiworkforce/types';
import { z } from 'zod';

import { requireStaffCapability } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  UsageLimitPromotionInputSchema,
  diffUsageLimitPromotion,
  listUsageLimitPromotions,
  promotablePlanTiers,
  upsertUsageLimitPromotion,
  type UsageLimitPromotion,
} from '@/lib/services/usage-limit-promotion-service';

import { actorRoleOf, requireAdminStepUp } from '../staff-actor';

export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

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
  await requireStaffCapability(request, 'plans.read');

  const promotions = await listUsageLimitPromotions(getNeonDb());
  return NextResponse.json(
    { promotions: promotions.map(present), plans: promotablePlanTiers() },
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

export const GET = withErrorHandler(handleList);
export const PUT = withErrorHandler(handlePut);
