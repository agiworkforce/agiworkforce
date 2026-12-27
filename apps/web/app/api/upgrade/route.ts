import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getUserScopedDb } from '@/lib/server/rls-db';
import type { SubscriptionRow } from '@/lib/server/neon-types';
import { requireEnv } from '@shared/utils/env';
import { withErrorHandler } from '@/lib/error-handler';
import { createError, isAppError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import {
  assertPlanChangeAllowed,
  assertWorkspacePurchaseAllowed,
} from '@/lib/services/billing-plan-change-gate';
import { logger } from '@/lib/logger';
import { resolvePlanTier } from '@/lib/price-tier-mapping';
import { UpgradeApplyRequestSchema, resolveCheckoutQuantity } from '@/lib/validations/checkout';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { getStripeClient } from '@/lib/server/stripe-client';
import { getPriceSelectionForCurrency } from '@/lib/server/localized-pricing-service';
import { isStripeCustomerId } from '@/lib/server/stripe-resource-ids';
import {
  resolveStripeSubscriptionForUpgrade,
  resolveUpgradePromotion,
  upgradeDiscounts,
  type UpgradePromotion,
} from '@/lib/server/stripe-upgrade-subscription';
import {
  UpgradePreviewExpiredError,
  verifyUpgradePreviewToken,
} from '@/lib/server/stripe-upgrade-preview-token';
import { upgradeQuoteOf, upgradeQuoteStands } from '@/lib/server/stripe-upgrade-charge';
import {
  PLAN_ENDING_CODE,
  SCHEDULED_CHANGE_PENDING_CODE,
  SCHEDULED_CHANGE_PENDING_MESSAGE,
  UPGRADE_QUOTE_STALE_CODE,
} from '@/lib/validations/checkout';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  assertUpgradeBillingInterval,
  classifyPlanChange,
  immediateProrationBreakdown,
  isSetToEnd,
  planChangeAnchor,
  planChangeApplied,
  planChangeItems,
  planChangeProration,
  seatChangeBasis,
  upgradeQuoteDriftCents,
  upgradeRefusal,
  type SeatChangeBasis,
} from '@/lib/server/stripe-plan-change';
import { releaseFinishedSchedule } from '@/lib/server/stripe-subscription-schedule';
import { currentPlanKey } from '@agiworkforce/types';
import {
  getSubscriptionBillingOwnerPolicy,
  stripeBillingOwnershipMessage,
} from '@/lib/server/subscription-billing-owner';

function staleQuoteResponse(message: string): NextResponse {
  return NextResponse.json(
    { error: { message, type: 'invalid_request_error', code: UPGRADE_QUOTE_STALE_CODE } },
    { status: 409 },
  );
}

async function handleUpgrade(request: NextRequest): Promise<NextResponse> {
  const { db, userId } = await getUserScopedDb(request, { resolveOrganization: false });

  const csrfError = await requireCsrfToken(request);
  if (csrfError) return csrfError as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'upgrade');
  if (rateLimitResponse) return rateLimitResponse;

  await assertPlanChangeAllowed(db, userId);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid request body');
  }

  const parsed = UpgradeApplyRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw createError.validation(`Invalid request: ${msg}`);
  }
  const { plan: targetPlan, billingInterval, previewToken, promotionCode } = parsed.data;
  const requestedSeats = resolveCheckoutQuantity(parsed.data);
  await assertWorkspacePurchaseAllowed(db, userId, targetPlan);

  const stripe = getStripeClient();

  type SubRow = Pick<
    SubscriptionRow,
    | 'status'
    | 'plan_tier'
    | 'stripe_customer_id'
    | 'stripe_subscription_id'
    | 'apple_original_transaction_id'
    | 'google_purchase_token'
    | 'current_period_end'
  >;
  let subRows: SubRow[];
  try {
    subRows = await db.query<SubRow>(
      `select status, plan_tier, stripe_customer_id, stripe_subscription_id,
              apple_original_transaction_id, google_purchase_token, current_period_end
       from subscriptions where user_id = $1 limit 1`,
      [userId],
    );
  } catch (error) {
    logger.error({ error, userId }, 'Failed to load subscription for upgrade');
    throw createError
      .serviceUnavailable(
        'Billing details could not be verified. Your current plan is unchanged; please retry.',
      )
      .asUserSafe();
  }
  const sub = subRows[0] ?? null;
  const ownerPolicy = getSubscriptionBillingOwnerPolicy(sub);

  if (sub && !ownerPolicy.ownershipVerified) {
    throw createError.conflict(stripeBillingOwnershipMessage(ownerPolicy, 'upgrade'));
  }

  if (sub && !ownerPolicy.terminal && !ownerPolicy.canApplyStripeUpgrade) {
    throw createError.conflict(stripeBillingOwnershipMessage(ownerPolicy, 'upgrade'));
  }

  if (!sub || ownerPolicy.terminal) {
    throw createError.validation(
      'No active subscription found. Use checkout to start a new subscription.',
    );
  }

  const currentTier = currentPlanKey(sub.plan_tier ?? 'free');
  const refusal = upgradeRefusal(currentTier, targetPlan);
  if (refusal) throw createError.validation(refusal);

  let stripeCustomerId = sub.stripe_customer_id;
  if (!isStripeCustomerId(stripeCustomerId)) {
    let profileRows: Array<Pick<SubscriptionRow, 'stripe_customer_id'>>;
    try {
      profileRows = await db.query<Pick<SubscriptionRow, 'stripe_customer_id'>>(
        'select stripe_customer_id from profiles where id = $1 limit 1',
        [userId],
      );
    } catch (error) {
      logger.error({ error, userId }, 'Failed to load billing customer for upgrade');
      throw createError
        .serviceUnavailable(
          'Billing customer details could not be verified. Your current plan is unchanged; please retry.',
        )
        .asUserSafe();
    }
    stripeCustomerId = profileRows[0]?.stripe_customer_id ?? null;
  }

  let stripeSubId = sub.stripe_subscription_id;
  let stripeItem: Stripe.SubscriptionItem | null = null;
  let seatBasis: SeatChangeBasis | null = null;
  let subscriptionCurrency = 'usd';
  let planEnding = false;
  let subscriptionEndsAt: number | null = null;
  let liveSubscription: Stripe.Subscription | null = null;
  try {
    const resolved = await resolveStripeSubscriptionForUpgrade(
      stripe,
      {
        planTier: currentTier,
        stripeCustomerId,
        stripeSubscriptionId: stripeSubId,
      },
      userId,
    );
    if (!resolved) {
      return NextResponse.json(
        {
          error: {
            message:
              'Your current plan has no paid Stripe subscription to credit. Starting a paid plan requires full-price checkout.',
            type: 'invalid_request_error',
            code: 'checkout_required',
          },
        },
        { status: 409 },
      );
    }
    const stripeSub = resolved.subscription;
    stripeSubId = stripeSub.id;
    if (resolved.recovered) {
      const recoveredCustomerId =
        typeof stripeSub.customer === 'string' ? stripeSub.customer : stripeSub.customer.id;
      const recoveredPriceId = seatChangeBasis(stripeSub)?.item.price.id ?? null;
      await db.execute(
        `update subscriptions
         set stripe_subscription_id = $1, stripe_customer_id = $2, stripe_price_id = $3
         where user_id = $4`,
        [stripeSub.id, recoveredCustomerId, recoveredPriceId, userId],
      );
    }
    seatBasis = seatChangeBasis(stripeSub);
    stripeItem = seatBasis?.item ?? null;
    subscriptionCurrency = stripeSub.currency;
    planEnding = isSetToEnd(stripeSub);
    subscriptionEndsAt = stripeSub.cancel_at ?? stripeItem?.current_period_end ?? null;
    liveSubscription = stripeSub;
  } catch (err) {
    logger.error({ err, stripeSubId }, 'Failed to resolve Stripe subscription for item ID');
    throw createError.internal('Failed to retrieve subscription details from Stripe');
  }
  if (!stripeItem || !seatBasis || !liveSubscription) {
    throw createError.internal('Subscription has no items');
  }

  if (planEnding) {
    return NextResponse.json(
      {
        error: {
          message:
            'This plan is scheduled to end and cannot be changed while a cancellation is pending. ' +
            'No charge was made. Resume the subscription from billing, then change plans.',
          type: 'invalid_request_error',
          code: PLAN_ENDING_CODE,
          ...(subscriptionEndsAt ? { ends_at: subscriptionEndsAt } : {}),
        },
      },
      { status: 409 },
    );
  }

  try {
    assertUpgradeBillingInterval(stripeItem.price.recurring, billingInterval, targetPlan);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Billing cadence could not be verified';
    if (message.startsWith('Mid-cycle upgrades')) throw createError.validation(message);
    throw createError.internal(message);
  }

  // Re-checked against the LIVE Stripe price, not just the DB row.
  //
  // The eligibility test above reads subscriptions.plan_tier, which this route
  // deliberately does not write, the webhook does, and until it lands the
  // column is behind Stripe. In that window the DB can still say `premium` while
  // Stripe is already on `ultra`, and isUpgrade(pro -> pro) would wave through
  // a change that is really a DOWNGRADE. always_invoice then issues the unused
  // difference as customer BALANCE rather than a refund, so someone who had just
  // paid the full jump to Ultra would be left on Premium with the difference stuck
  // as credit. A webhook that never arrives makes the window permanent.
  const livePlanTier = resolvePlanTier(null, stripeItem.price.id);
  const effectiveCurrentTier = livePlanTier ?? currentTier;
  const liveRefusal = upgradeRefusal(effectiveCurrentTier, targetPlan);
  if (liveRefusal) {
    logger.warn(
      { userId, stripeSubId, dbTier: currentTier, livePlanTier, targetPlan },
      'Refused a plan change that is not an upgrade against the live Stripe price',
    );
    throw createError.validation(liveRefusal);
  }

  const planChange = classifyPlanChange({
    currentTier: effectiveCurrentTier,
    targetPlan,
    requestedSeats,
    currentSeats: seatBasis.currentSeats,
  });
  if (!planChange.allowed) {
    throw createError.validation(planChange.reason);
  }

  let promotion: UpgradePromotion | null = null;
  if (promotionCode) {
    const customerId =
      typeof liveSubscription.customer === 'string'
        ? liveSubscription.customer
        : liveSubscription.customer.id;
    try {
      promotion = await resolveUpgradePromotion(stripe, promotionCode, customerId);
    } catch (err) {
      if (isAppError(err)) throw err;
      logger.error({ err, userId }, 'Promotion code lookup failed');
      throw createError
        .serviceUnavailable(
          'The promotion code could not be checked. Your current plan is unchanged; please retry.',
        )
        .asUserSafe();
    }
  }

  let preview: ReturnType<typeof verifyUpgradePreviewToken>;
  try {
    preview = verifyUpgradePreviewToken(
      previewToken,
      {
        userId,
        plan: targetPlan,
        billingInterval,
        stripeSubscriptionId: stripeSubId,
        seats: requestedSeats,
        promotionCodeId: promotion?.id ?? null,
      },
      requireEnv('STRIPE_SECRET_KEY'),
    );
  } catch (error) {
    if (error instanceof UpgradePreviewExpiredError) {
      return staleQuoteResponse(
        'This price was shown more than 10 minutes ago. Nothing was charged. Check the price again, then agree to it.',
      );
    }
    throw createError.validation(
      'Your upgrade preview expired or no longer matches this subscription. Preview the price again.',
    );
  }

  const priceSelection = await getPriceSelectionForCurrency(
    targetPlan,
    billingInterval,
    subscriptionCurrency,
  );
  if (!priceSelection) {
    throw createError.validation(
      `Upgrade pricing is not configured for ${targetPlan} ${billingInterval} in your billing currency.`,
    );
  }
  const newPriceId = priceSelection.priceId;
  const { prorationDate } = preview;
  const anchor = planChangeAnchor(planChange.kind);

  let currentQuote: ReturnType<typeof upgradeQuoteOf>;
  try {
    const invoice = await stripe.invoices.createPreview({
      customer:
        typeof liveSubscription.customer === 'string'
          ? liveSubscription.customer
          : liveSubscription.customer.id,
      subscription: stripeSubId,
      subscription_details: {
        items: planChangeItems(seatBasis, newPriceId, requestedSeats),
        ...planChangeProration(anchor, prorationDate),
      },
      ...(promotion
        ? {
            discounts: upgradeDiscounts(liveSubscription, promotion),
            expand: ['lines.data.discount_amounts.discount'],
          }
        : {}),
    });
    currentQuote = upgradeQuoteOf({
      charge: immediateProrationBreakdown(invoice, anchor),
      currency: invoice.currency,
      price: priceSelection,
      requestedSeats,
      seatBasis,
    });
  } catch (err) {
    logger.error({ err, userId, stripeSubId, targetPlan }, 'Upgrade price could not be confirmed');
    throw createError
      .serviceUnavailable(
        'The price of this upgrade could not be confirmed. Nothing was charged; please retry.',
      )
      .asUserSafe();
  }
  const driftCents = upgradeQuoteDriftCents({
    anchor,
    item: stripeItem,
    quotedAtSeconds: prorationDate,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!upgradeQuoteStands(preview.quote, currentQuote, driftCents)) {
    logger.warn(
      { userId, stripeSubId, targetPlan, agreed: preview.quote, current: currentQuote },
      'Refused an upgrade whose price is no longer the one agreed to',
    );
    return staleQuoteResponse(
      'The price of this upgrade changed after you agreed to it. Nothing was charged. Check the new price, then agree to it.',
    );
  }

  // A change still to come is refused, not dropped: the payment below can fail, and the person
  // would then renew at the price they had arranged to leave.
  let scheduleClear: boolean;
  try {
    scheduleClear = await releaseFinishedSchedule(
      stripe,
      liveSubscription,
      `upgrade-release:${stripeSubId}:${prorationDate}`,
    );
  } catch (err) {
    logger.error({ err, userId, stripeSubId }, 'The plan change schedule could not be checked');
    throw createError
      .serviceUnavailable(
        'Your scheduled plan change could not be checked. No charge was made; please retry.',
      )
      .asUserSafe();
  }
  if (!scheduleClear) {
    return NextResponse.json(
      {
        error: {
          message: SCHEDULED_CHANGE_PENDING_MESSAGE,
          type: 'invalid_request_error',
          code: SCHEDULED_CHANGE_PENDING_CODE,
        },
      },
      { status: 409 },
    );
  }

  let updatedSubscription: Stripe.Subscription;
  try {
    updatedSubscription = await stripe.subscriptions.update(
      stripeSubId,
      {
        items: planChangeItems(seatBasis, newPriceId, requestedSeats),
        ...planChangeProration(anchor, prorationDate),
        ...(promotion ? { discounts: upgradeDiscounts(liveSubscription, promotion) } : {}),
        payment_behavior: 'pending_if_incomplete',
        expand: ['latest_invoice.confirmation_secret'],
        metadata: {
          plan_tier: targetPlan,
          user_id: userId,
          upgrade_from: currentTier,
          requested_seats: String(requestedSeats),
        },
      },
      {
        idempotencyKey: `upgrade:${stripeSubId}:${stripeItem.price.id}:${newPriceId}:${requestedSeats}:${prorationDate}:${promotion?.id ?? 'none'}`,
      },
    );
  } catch (err) {
    logger.error({ err, userId, stripeSubId, targetPlan }, 'Stripe upgrade payment failed');
    throw createError.internal('Failed to update subscription on Stripe');
  }

  if (updatedSubscription.pending_update) {
    const invoice =
      typeof updatedSubscription.latest_invoice === 'object'
        ? updatedSubscription.latest_invoice
        : null;
    return NextResponse.json(
      {
        success: false,
        paymentActionRequired: true,
        message: 'Complete the upgrade payment before the new plan is activated.',
        ...(invoice?.hosted_invoice_url ? { paymentUrl: invoice.hosted_invoice_url } : {}),
        ...(invoice?.confirmation_secret?.client_secret
          ? { clientSecret: invoice.confirmation_secret.client_secret }
          : {}),
      },
      { status: 402 },
    );
  }

  if (!planChangeApplied(updatedSubscription, newPriceId, requestedSeats)) {
    logger.error(
      {
        userId,
        stripeSubId,
        targetPlan,
        expectedPriceId: newPriceId,
        expectedSeats: requestedSeats,
        appliedSeats: seatChangeBasis(updatedSubscription)?.currentSeats ?? null,
      },
      'Stripe returned an upgrade without the target price and seat count applied',
    );
    throw createError.internal('Upgrade payment status could not be verified');
  }

  logger.info(
    { userId, stripeSubId, newPriceId, targetPlan },
    'Stripe upgrade paid; awaiting canonical webhook activation',
  );

  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    request,
    detail: {
      resourceType: 'subscription',
      previousPlanTier: currentTier,
      planTier: targetPlan,
      billingInterval,
      source: 'upgrade',
      status: 'webhook_pending',
    },
  });

  return NextResponse.json({
    success: true,
    newPlan: targetPlan,
    billingInterval,
    seats: requestedSeats,
    activation: 'webhook_pending',
  });
}

export const POST = withCorsRoute(withErrorHandler(handleUpgrade));

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
