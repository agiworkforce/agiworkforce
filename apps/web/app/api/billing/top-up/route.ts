import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  BILLING_BASE_CURRENCY,
  BILLING_BASE_PRICE_TAX_BEHAVIOR,
  FIRST_TOP_UP_SETTLED_DAYS,
  MAX_TOP_UP_AMOUNT_USD,
  MIN_TOP_UP_AMOUNT_USD,
  TOP_UP_CONVERSION,
  formatCredits,
  isEntitledSubscriptionStatus,
  isFreeBillingPlanTier,
  quoteTopUp,
} from '@agiworkforce/types';
import { resolveCheckoutReturnOrigin } from '@/lib/server/checkout-return-origin';
import { buildCheckoutLocalizationParams, buildCheckoutTaxParams } from '@/lib/billing/tax-policy';
import {
  withdrawalConsentMessage,
  withdrawalConsentMetadata,
} from '@/lib/billing/withdrawal-consent';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { IDEMPOTENCY_KEY_HEADER } from '@/lib/api-gateway-policy';
import { BILLING_API_ROUTE_DEADLINE_MS } from '@/lib/deadline-policy';
import { createError } from '@/lib/errors';
import { checkoutChargesEnabled } from '@/lib/billing/checkout-switch';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { assertPlanChangeAllowed } from '@/lib/services/billing-plan-change-gate';
import { recordAuditEvent } from '@/lib/security-audit';
import { evaluateActiveWorkspacePolicy } from '@/lib/services/organization-policy-gate';
import { isPolicyUnavailable } from '@/lib/services/organization-policy-evaluator';
import { getNeonDb } from '@/lib/server/neon-db';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';
import { resolveBillingCustomerId, type BillingOwnerRow } from '@/lib/server/billing-owner-row';
import { isStripeCustomerId, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { getStripeClient } from '@/lib/server/stripe-client';
import {
  getSubscriptionBillingOwnerPolicy,
  resolveSubscriptionBillingSource,
} from '@/lib/server/subscription-billing-owner';
import {
  hasBillingWaitlistAccess,
  waitlistAccessRequiredResponse,
} from '@/lib/server/billing-waitlist-access';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import {
  claimCreditCheckout,
  clearCreditCheckout,
  isCreditPurchaseApplied,
  recordCreditCheckout,
} from '@/lib/services/credit-purchase-service';
import { payPerUseReleased } from '@/lib/services/prepaid-credit-service';

const TopUpRequestSchema = z
  .object({
    amountUsd: z.number().int().min(MIN_TOP_UP_AMOUNT_USD).max(MAX_TOP_UP_AMOUNT_USD),
  })
  .strict();

async function resolveTopUpCustomer(
  db: UserScopedDb['db'],
  userId: string,
  billing: BillingOwnerRow | undefined,
): Promise<string> {
  const existing = await resolveBillingCustomerId(db, userId, billing ?? null);
  if (existing) return existing;
  try {
    const [profile] = await db.query<{ email: string | null }>(
      'select email from public.profiles where id = $1 limit 1',
      [userId],
    );
    const customer = await getStripeClient().customers.create(
      { ...(profile?.email ? { email: profile.email } : {}), metadata: { user_id: userId } },
      { idempotencyKey: `topup-customer:${userId}` },
    );
    await db.execute(
      'update public.profiles set stripe_customer_id = $1 where id = $2 and stripe_customer_id is null',
      [customer.id, userId],
    );
    return customer.id;
  } catch (error) {
    logger.error({ error, userId }, 'Top-up refused: could not prepare a payment customer');
    throw createError
      .serviceUnavailable(
        'Your payment details could not be prepared. No charge was made; please retry.',
      )
      .asUserSafe();
  }
}

const NO_PLAN_MESSAGE =
  'Top-ups are available on active paid plans. Start or restore your plan first.';

/** On Free, or on a plan that has fully ended: credits are bought without a plan. */
function buysWithoutPlan(billing: BillingOwnerRow | undefined): boolean {
  if (!billing) return true;
  const owner = getSubscriptionBillingOwnerPolicy(billing);
  return owner.ownershipVerified && owner.terminal;
}

const CHECKOUT_BUSY_MESSAGES = {
  opening: 'Another credit checkout is being opened for your account. Try again in a moment.',
  settling:
    'Your last credit purchase is still being confirmed. Nothing new was charged. Try again once its credits are in your balance.',
  finished:
    'This purchase is complete and its credits are in your balance. Start a new one to buy more.',
} as const;

/**
 * A buyer whose payments are not settled yet pays with a card and nothing else,
 * because only a card can be counted across accounts. Leaving Link out needs its
 * own switch: a session that takes cards may offer it however the list reads.
 */
const CARD_ONLY_CHECKOUT = {
  payment_method_types: ['card' as const],
  payment_method_options: { card: { request_three_d_secure: 'any' as const } },
  wallet_options: { link: { display: 'never' as const } },
};

function topUpLimitMessage(roomUsd: number, hasSettledPayment: boolean): string {
  const room = Math.floor(roomUsd);
  if (hasSettledPayment) {
    return room >= MIN_TOP_UP_AMOUNT_USD
      ? `You can add up to $${room} more today. Choose a smaller amount or try again tomorrow.`
      : 'You have reached the most you can add in a day. Try again tomorrow.';
  }
  return room >= MIN_TOP_UP_AMOUNT_USD
    ? `Until your first payment is ${FIRST_TOP_UP_SETTLED_DAYS} days old, you can add up to $${room}. Choose a smaller amount.`
    : `You can add more once your first payment is ${FIRST_TOP_UP_SETTLED_DAYS} days old.`;
}

async function handleTopUp(request: NextRequest): Promise<NextResponse> {
  const { db, userId } = await getUserScopedDb(request);
  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) return csrfError as NextResponse;

  if (!(await checkoutChargesEnabled())) {
    throw createError
      .serviceUnavailable('Top-up checkout is not available right now.')
      .asUserSafe();
  }

  const rateLimitResponse = await withRateLimit(request, 'checkout');
  if (rateLimitResponse) return rateLimitResponse;

  await assertPlanChangeAllowed(db, userId, 'credits');

  const billingGate = await evaluateActiveWorkspacePolicy(
    getNeonDb(),
    userId,
    { resource: 'credit_topup' },
    request,
  );
  if (!billingGate.allowed) {
    throw isPolicyUnavailable(billingGate)
      ? createError.serviceUnavailable(billingGate.reason).asUserSafe()
      : createError.conflict(billingGate.reason);
  }

  const parsed = TopUpRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.validation(
      `Choose a whole-dollar top-up from $${MIN_TOP_UP_AMOUNT_USD} to $${MAX_TOP_UP_AMOUNT_USD}.`,
    );
  }

  const amountUsd = parsed.data.amountUsd;
  const quote = quoteTopUp(amountUsd);
  if (!quote) {
    throw createError.validation('Invalid top-up amount.');
  }
  const topUpUnits = quote.credits;

  const idempotencyKey = request.headers.get(IDEMPOTENCY_KEY_HEADER)?.trim() ?? '';

  const [billing] = await db.query<BillingOwnerRow>(
    `select plan_tier, status, stripe_customer_id, stripe_subscription_id,
            apple_original_transaction_id, google_purchase_token, current_period_end
     from subscriptions where user_id = $1 limit 1`,
    [userId],
  );

  const billingSource = resolveSubscriptionBillingSource(billing);
  const withoutPlan = buysWithoutPlan(billing);
  if (withoutPlan) {
    if (!(await payPerUseReleased())) throw createError.validation(NO_PLAN_MESSAGE);
    // A seat in someone else's plan is a plan: whoever manages it decides on credits.
    if (!isFreeBillingPlanTier(await resolveEntitledPlanTier(db, userId))) {
      throw createError.validation(NO_PLAN_MESSAGE);
    }
    // Credits open when plans do: the same staged access the plans ask for.
    if (!(await hasBillingWaitlistAccess(db, userId))) return waitlistAccessRequiredResponse();
  } else if (
    !billing ||
    isFreeBillingPlanTier(billing.plan_tier) ||
    !isEntitledSubscriptionStatus(billing.status) ||
    !['stripe', 'apple', 'google'].includes(billingSource)
  ) {
    throw createError.validation(NO_PLAN_MESSAGE);
  }

  let customerId: string;
  if (withoutPlan || billingSource === 'apple' || billingSource === 'google') {
    customerId = await resolveTopUpCustomer(db, userId, billing);
  } else {
    if (
      !billing ||
      !isStripeCustomerId(billing.stripe_customer_id) ||
      !isStripeSubscriptionId(billing.stripe_subscription_id)
    ) {
      throw createError.validation(NO_PLAN_MESSAGE);
    }
    customerId = billing.stripe_customer_id;
  }

  const stripe = getStripeClient();
  const claim = await claimCreditCheckout({
    db,
    stripe,
    userId,
    customerId,
    amountUsd,
    key: idempotencyKey,
  }).catch((error: unknown) => {
    logger.error({ error, userId }, 'Top-up refused: the credit checkout could not be opened');
    throw createError
      .serviceUnavailable('Your checkout could not be opened. Nothing was charged. Try again.')
      .asUserSafe();
  });
  if (claim.status === 'over_limit') {
    throw createError.validation(topUpLimitMessage(claim.roomUsd, claim.hasSettledPayment));
  }
  if (claim.status !== 'claimed') {
    throw createError.conflict(CHECKOUT_BUSY_MESSAGES[claim.status]).asUserSafe();
  }

  const metadata = {
    type: 'credit_topup',
    user_id: userId,
    conversion: TOP_UP_CONVERSION,
    amount_usd: String(quote.amountUsd),
    price_cents: String(quote.priceCents),
    discount_percent: String(quote.discountPercent),
    credit_amount_cents: String(quote.budgetCents),
    top_up_units: String(topUpUnits),
    auto_reload: 'false',
    attempt: idempotencyKey,
    ...(withoutPlan ? { turns_on_usage_credits: 'true' } : {}),
    ...withdrawalConsentMetadata(),
  };
  const appUrl = resolveCheckoutReturnOrigin(request);
  const session = await stripe.checkout.sessions.create(
    {
      mode: 'payment',
      locale: 'auto',
      customer: customerId,
      client_reference_id: userId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: BILLING_BASE_CURRENCY,
            unit_amount: quote.priceCents,
            tax_behavior: BILLING_BASE_PRICE_TAX_BEHAVIOR,
            product_data: {
              name: `AGI top-up, ${formatCredits(topUpUnits)}`,
              description:
                quote.discountPercent > 0
                  ? `${formatCredits(topUpUnits)}, ${quote.discountPercent}% off`
                  : formatCredits(topUpUnits),
            },
          },
        },
      ],
      success_url: `${appUrl}/settings/billing?topup=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/settings/billing?topup=cancelled`,
      metadata,
      payment_intent_data: { metadata },
      ...(claim.hasSettledPayment ? {} : CARD_ONLY_CHECKOUT),
      consent_collection: { terms_of_service: 'required' },
      custom_text: { terms_of_service_acceptance: { message: withdrawalConsentMessage() } },
      ...buildCheckoutTaxParams({ hasExistingCustomer: true }),
      ...buildCheckoutLocalizationParams(),
    },
    {
      idempotencyKey: `topup:${userId}:${amountUsd}:${idempotencyKey}`,
    },
  );

  const checkout = { key: idempotencyKey, amountUsd, sessionId: session.id };
  if (!(await recordCreditCheckout(db, userId, checkout))) {
    // Stripe answers a repeated request with the session as it was first made, so
    // whether that one is still open has to be asked.
    const current = await stripe.checkout.sessions.retrieve(session.id);
    if (current.status === 'open') await stripe.checkout.sessions.expire(session.id);
    if (await isCreditPurchaseApplied(db, userId, session.id)) {
      await clearCreditCheckout(db, userId, { key: idempotencyKey, amountUsd });
      throw createError.conflict(CHECKOUT_BUSY_MESSAGES.finished).asUserSafe();
    }
    throw createError.conflict(CHECKOUT_BUSY_MESSAGES.opening).asUserSafe();
  }

  if (!session.url) throw createError.internal('Failed to generate top-up checkout URL.');

  await recordAuditEvent({
    userId,
    eventType: 'checkout_started',
    request,
    detail: {
      resourceType: 'credit_topup',
      source: 'checkout',
      resourceName: `$${amountUsd}`,
      count: topUpUnits,
    },
  });

  return NextResponse.json({
    url: session.url,
    amountUsd,
    topUpUnits,
    priceCents: quote.priceCents,
    discountPercent: quote.discountPercent,
  });
}

export const POST = withCorsRoute(
  withErrorHandler(handleTopUp, {
    idempotencyKey: 'required',
    deadlineMs: BILLING_API_ROUTE_DEADLINE_MS,
    circuit: 'billing.top-up',
  }),
);

export async function OPTIONS(request: NextRequest) {
  return handleCorsPreflightRequest(request) || new NextResponse(null, { status: 204 });
}
