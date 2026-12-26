import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { withRateLimit } from '@/lib/rate-limit';
import {
  resolveEntitlementBundle,
  type EntitlementBundle,
} from '@/lib/services/entitlement-resolution';
import {
  getManagedUsageSummary,
  type AccountUsageSummary,
} from '@/lib/services/managed-usage-summary-service';
import { getCorsHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';
import { unrecognizedPlanGatewayResponse } from '@/lib/billing/unrecognized-plan';
import {
  isFreeBillingPlanTier,
  isUnrecognizedBillingPlanError,
  type ManagedUsageBalanceResponse,
  seatTypeField,
  wirePlanOf,
} from '@agiworkforce/types';

async function handleGetBalance(request: NextRequest) {
  if (request.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: getCorsHeaders(request),
    });
  }

  const rateLimitResponse = await withRateLimit(request, 'credits-balance');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  const { db, userId } = await getUserScopedDb(request, { apiKeyScope: 'usage:read' });

  let entitlement: EntitlementBundle;
  let usage: AccountUsageSummary;
  try {
    entitlement = await resolveEntitlementBundle(db, userId);
    usage = await getManagedUsageSummary(db, userId);
  } catch (error) {
    if (isUnrecognizedBillingPlanError(error)) {
      const refusal = unrecognizedPlanGatewayResponse(error, { userId });
      for (const [name, value] of Object.entries(getCorsHeaders(request))) {
        refusal.headers.set(name, value);
      }
      return refusal;
    }
    logger.error({ error, userId }, 'Failed to read the plan or its usage');
    return NextResponse.json(
      {
        error: {
          message: 'Your plan could not be read right now. Please try again shortly.',
          type: 'server_error',
          code: 'entitlement_unavailable',
        },
      },
      { status: 503, headers: { ...getCorsHeaders(request), 'Retry-After': '5' } },
    );
  }

  const subscription = entitlement.subscription;
  const isFreePlan = isFreeBillingPlanTier(entitlement.plan);
  const resetAt = usage.usage_reset_at;
  const resetsInMs = resetAt ? Date.parse(resetAt) - Date.now() : 0;

  // No plan states its allowance in credits (owner decision 2026-12-02): every
  // caller gets the percentage, the reset and whether anything is left.

  const responseBody: ManagedUsageBalanceResponse = {
    object: 'credit_balance',
    subscription: subscription
      ? {
          plan_tier: wirePlanOf(subscription.plan_tier).tier,
          ...seatTypeField(wirePlanOf(subscription.plan_tier).seatType),
          status: subscription.status,
          current_period_end:
            subscription.current_period_end instanceof Date
              ? subscription.current_period_end.toISOString()
              : (subscription.current_period_end ?? null),
        }
      : {
          plan_tier: wirePlanOf(entitlement.plan).tier,
          ...seatTypeField(wirePlanOf(entitlement.plan).seatType),
          status: 'active',
          current_period_end: null,
        },
    credits: {
      usage_percentage: isFreePlan ? null : usage.usage_percentage,
      usage_visible: !isFreePlan,
      reset_at: resetAt,
      seconds_until_reset: Math.max(0, Math.floor(resetsInMs / 1000)),
      has_usage_remaining: usage.has_usage_remaining,
      ...(usage.usage_allocation ? { usage_allocation: usage.usage_allocation } : {}),
    },
  };

  return NextResponse.json(responseBody, {
    headers: getCorsHeaders(request),
  });
}

export const GET = withAdmittedRateLimitHeaders(withErrorHandler(handleGetBalance));
export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: getCorsHeaders(request) });
}
