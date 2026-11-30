import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { withRateLimit } from '@/lib/rate-limit';
import { CreditService } from '@/lib/services/credit-service';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { getCorsHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';
import { toPublicUsagePercentage } from '@/lib/server/managed-usage-policy';
import { unrecognizedPlanGatewayResponse } from '@/lib/billing/unrecognized-plan';
import {
  creditsFromCents,
  isFreeBillingPlanTier,
  isUnrecognizedBillingPlanError,
  type ManagedUsageBalanceResponse,
  seatTypeField,
  wirePlanOf,
} from '@agiworkforce/types';
import { getFreeTrialPublicUsage } from '@/lib/services/free-trial-service';
import { creditWindow, resolvePlanCreditAllowance } from '@/lib/billing/usage-credits';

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

  const [entitlementResult, balanceResult] = await Promise.allSettled([
    resolveEntitlementBundle(db, userId),
    CreditService.getBalance(db, userId),
  ]);

  const entitlement = entitlementResult.status === 'fulfilled' ? entitlementResult.value : null;
  const subscription = entitlement?.subscription ?? null;
  const balance = balanceResult.status === 'fulfilled' ? balanceResult.value : null;

  if (
    entitlementResult.status === 'rejected' &&
    isUnrecognizedBillingPlanError(entitlementResult.reason)
  ) {
    const refusal = unrecognizedPlanGatewayResponse(entitlementResult.reason, { userId });
    for (const [name, value] of Object.entries(getCorsHeaders(request))) {
      refusal.headers.set(name, value);
    }
    return refusal;
  }
  if (entitlementResult.status === 'rejected') {
    logger.error(
      { error: entitlementResult.reason, userId: userId },
      'Failed to fetch subscription',
    );
  }
  if (balanceResult.status === 'rejected') {
    logger.error({ error: balanceResult.reason, userId: userId }, 'Failed to fetch balance');
  }

  if (!entitlement) {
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

  const now = new Date();

  const billingPeriodEnd =
    balance?.period_end ??
    subscription?.current_period_end?.toISOString?.() ??
    subscription?.current_period_end ??
    null;
  const nextMonthReset = billingPeriodEnd ? new Date(billingPeriodEnd) : null;
  const secondsUntilMonthlyReset =
    nextMonthReset != null
      ? Math.max(0, Math.floor((nextMonthReset.getTime() - now.getTime()) / 1000))
      : 0;

  const allocated = balance?.credits_allocated_cents ?? 0;
  const used = balance?.credits_used_cents ?? 0;
  const remaining = balance?.credits_remaining_cents ?? 0;
  const isFreePlan = isFreeBillingPlanTier(entitlement.plan);
  const freeUsage = isFreePlan ? await getFreeTrialPublicUsage(db, userId) : null;
  const resetAt = freeUsage?.resetAt ?? nextMonthReset?.toISOString() ?? null;
  const resetDate = resetAt ? new Date(resetAt) : null;
  const secondsUntilReset =
    resetDate && !Number.isNaN(resetDate.getTime())
      ? Math.max(0, Math.floor((resetDate.getTime() - now.getTime()) / 1000))
      : 0;

  // Never for Free: the allowance is an undisclosed company COGS ceiling, and
  // stating it together with the spend against it publishes the ceiling twice.
  // A Free caller gets the percentage, the reset and whether anything is left.
  const planAllowance = isFreePlan
    ? null
    : resolvePlanCreditAllowance(entitlement.plan, entitlement.catalogVersion);
  const monthlyCredits = planAllowance
    ? allocated > 0
      ? creditWindow(planAllowance.monthly, creditsFromCents(used), resetAt)
      : { ...creditWindow(planAllowance.monthly, 0, resetAt), remaining: 0 }
    : null;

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
      usage_percentage: isFreePlan ? null : toPublicUsagePercentage(used, allocated),
      usage_visible: !isFreePlan,
      reset_at: resetAt,
      seconds_until_reset: freeUsage ? secondsUntilReset : secondsUntilMonthlyReset,
      has_usage_remaining: freeUsage?.hasUsageRemaining ?? (allocated > 0 && remaining > 0),
      ...(isFreePlan ? {} : { usage_allocation: allocated > 0 ? 'provisioned' : 'pending' }),
      ...(monthlyCredits
        ? {
            allowance_credits: monthlyCredits.allowance,
            used_credits: monthlyCredits.used,
            remaining_credits: monthlyCredits.remaining,
          }
        : {}),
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
