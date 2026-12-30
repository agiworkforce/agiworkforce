import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { getUserScopedDb } from '@/lib/server/rls-db';
import { resolveCheckoutReturnOrigin } from '@/lib/server/checkout-return-origin';
import type { ProfileRow, SubscriptionRow } from '@/lib/server/neon-types';
import { withErrorHandler } from '@/lib/error-handler';
import { IDEMPOTENCY_KEY_HEADER } from '@/lib/api-gateway-policy';
import { BILLING_API_ROUTE_DEADLINE_MS } from '@/lib/deadline-policy';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import {
  CheckoutRequestSchema,
  PlanTierSchema,
  resolveCheckoutSeatQuantities,
} from '@/lib/validations/checkout';
import { resolveCheckoutPlan } from '@/lib/services/plan-catalog-service';
import { handleCorsPreflightRequest, withCorsRoute } from '@/lib/cors';
import { requireCsrfToken } from '@/lib/csrf';
import { getStripeClient } from '@/lib/server/stripe-client';
import { buildCheckoutLocalizationParams, buildCheckoutTaxParams } from '@/lib/billing/tax-policy';
import { buildCheckoutTrialParams, resolveTrialDaysForCheckout } from '@/lib/billing/trial-policy';
import {
  withdrawalConsentMessage,
  withdrawalConsentMetadata,
} from '@/lib/billing/withdrawal-consent';
import {
  BILLING_PLAN_CATALOG_VERSION,
  TEAM_SEAT_TYPE_LABELS,
  getPlanTrialDays,
  teamSeatPlanTier,
  totalTeamSeats,
} from '@agiworkforce/types';
import { getCheckoutPriceSelection } from '@/lib/server/localized-pricing-service';
import {
  isStripeCustomerId,
  isStripeResourceMissing,
  stripeCustomerIsGone,
} from '@/lib/server/stripe-resource-ids';
import { recordAuditEvent } from '@/lib/security-audit';
import {
  getSubscriptionBillingOwnerPolicy,
  stripeBillingOwnershipMessage,
} from '@/lib/server/subscription-billing-owner';
import { getIdentityUser } from '@/lib/server/identity';
import {
  hasBillingWaitlistAccess,
  holdsLivePaidSubscription,
  waitlistAccessRequiredResponse,
} from '@/lib/server/billing-waitlist-access';
import { checkoutChargesEnabled } from '@/lib/billing/checkout-switch';
import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { absoluteUrl } from '@/lib/seo/site';
import { referralTrialDays } from '@/lib/services/referral-service';
import {
  adultEligibilityRefusalResponse,
  refuseWithoutAdultEligibility,
} from '@/lib/server/adult-eligibility-gate';
import {
  assertPlanChangeAllowed,
  assertWorkspacePurchaseAllowed,
} from '@/lib/services/billing-plan-change-gate';
import { TRIAL_REMINDER_DAYS, formatChargeAmount } from '@/lib/services/trial-reminder-service';
import { publicOrigin } from '@/lib/server/public-origin';

const CHECKOUT_SCOPE = { resolveOrganization: false } as const;

const TRIAL_CHECKOUT_TTL_SECONDS = 3600;
const DAY_MS = 86_400_000;
const OPEN_CHECKOUT_PAGE_SIZE = 100;
const CHECKOUT_ATTEMPT_METADATA_KEY = 'checkout_attempt';
const BILLING_UNVERIFIED_MESSAGE =
  'Billing details could not be verified. No checkout was created; please retry.';
const LIVE_SUBSCRIPTION_CONFLICT_MESSAGE =
  'This account already has an active subscription with our payment provider. Open Billing to manage it, or contact support if your plan is not showing yet.';

function trialDisclosure(input: {
  trialDays: number;
  startedAt: Date;
  amountMinor: number;
  currency: string;
  billingInterval: 'monthly' | 'yearly';
  referral: boolean;
}): string {
  const endsOn = new Date(input.startedAt.getTime() + input.trialDays * DAY_MS).toLocaleDateString(
    'en-US',
    { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' },
  );
  const period = input.billingInterval === 'yearly' ? 'year' : 'month';
  const price = formatChargeAmount(input.amountMinor, input.currency);
  return (
    `Your ${input.trialDays}-day free trial ends on ${endsOn}. On that date your card is ` +
    `charged ${price} plus any applicable tax, or its equivalent in the local currency you ` +
    `chose at that day's exchange rate, and again every ${period}, unless you cancel ` +
    `before then. ${TRIAL_REMINDER_DAYS} days before the trial ends we email you a reminder ` +
    'with a one-click cancel link, and you can also cancel any time in Settings > Billing.' +
    (input.referral
      ? ` The [referral program terms](${absoluteUrl(CANONICAL_POLICY_ROUTES.referralTerms)}) apply.`
      : '')
  );
}

async function findLiveStripeSubscription(
  stripe: Stripe,
  customerId: string,
): Promise<Stripe.Subscription | null> {
  const statuses: Stripe.SubscriptionListParams['status'][] = [
    'active',
    'trialing',
    'past_due',
    'unpaid',
    'incomplete',
    'paused',
  ];
  const pages = await Promise.all(
    statuses.map((status) => stripe.subscriptions.list({ customer: customerId, status, limit: 1 })),
  );
  for (const page of pages) {
    const subscription = page.data[0];
    if (subscription) {
      return subscription;
    }
  }
  return null;
}

async function listOpenSubscriptionCheckouts(
  stripe: Stripe,
  customerId: string,
  userId: string,
): Promise<Stripe.Checkout.Session[]> {
  const page = await stripe.checkout.sessions.list({
    customer: customerId,
    status: 'open',
    limit: OPEN_CHECKOUT_PAGE_SIZE,
  });
  return page.data.filter(
    (session) => session.mode === 'subscription' && session.metadata?.['user_id'] === userId,
  );
}

async function expireOpenCheckout(stripe: Stripe, sessionId: string): Promise<boolean> {
  try {
    await stripe.checkout.sessions.expire(sessionId);
    return true;
  } catch (error) {
    if (!(error instanceof Stripe.errors.StripeInvalidRequestError)) throw error;
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === 'expired') return true;
    if (session.status === 'complete') return false;
    throw error;
  }
}

async function expireCheckouts(
  stripe: Stripe,
  sessions: readonly Stripe.Checkout.Session[],
): Promise<boolean> {
  for (const session of sessions) {
    if (!(await expireOpenCheckout(stripe, session.id))) return false;
  }
  return true;
}

function checkoutPrecedes(
  earlier: Pick<Stripe.Checkout.Session, 'created' | 'id'>,
  later: Pick<Stripe.Checkout.Session, 'created' | 'id'>,
): boolean {
  return (
    earlier.created < later.created || (earlier.created === later.created && earlier.id < later.id)
  );
}

async function handleCheckout(request: NextRequest): Promise<NextResponse> {
  const returnOrigin = resolveCheckoutReturnOrigin(request);
  const { db, userId } = await getUserScopedDb(request, CHECKOUT_SCOPE);

  const csrfError = await requireCsrfToken(request, userId);
  if (csrfError) {
    return csrfError as NextResponse;
  }

  if (!(await checkoutChargesEnabled())) {
    throw createError.validation(
      'Paid-plan checkout is not available yet. AGI charges nothing for local models or your own key.',
    );
  }

  const rateLimitResponse = await withRateLimit(request, 'checkout');
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  // Age is confirmed before money moves: a paid plan is Cloud access, and Cloud refuses an
  // account with no current 18 and over decision. The pricing page sends the buyer to confirm first.
  const ageRefusal = await refuseWithoutAdultEligibility({
    userId,
    origin: publicOrigin(request),
    returnTo: '/pricing',
    gate: 'checkout',
  });
  if (ageRefusal) return adultEligibilityRefusalResponse(ageRefusal);

  await assertPlanChangeAllowed(db, userId);

  let userEmail = '';
  try {
    const identityUser = await getIdentityUser(userId);
    userEmail = identityUser?.primaryEmail ?? '';
  } catch (err) {
    logger.warn(
      { error: err, userId },
      'Could not fetch email from the identity provider; proceeding without it',
    );
  }

  const user = { id: userId, email: userEmail };

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    throw createError.validation('Invalid request body');
  }

  const validationResult = CheckoutRequestSchema.safeParse(rawBody);
  if (!validationResult.success) {
    const errorMessages = validationResult.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw createError.validation(`Invalid request: ${errorMessages}`);
  }

  const { plan: requestedPlan, billingInterval } = validationResult.data;
  const purchasable = PlanTierSchema.safeParse(resolveCheckoutPlan(requestedPlan));
  if (!purchasable.success) {
    throw createError.validation(
      `${requestedPlan} is no longer sold self-serve. Contact sales to buy it.`,
    );
  }
  const plan = purchasable.data;
  await assertWorkspacePurchaseAllowed(db, user.id, plan);
  const seatQuantities = resolveCheckoutSeatQuantities({ ...validationResult.data, plan });
  const quantity = totalTeamSeats(seatQuantities);
  const requestIdempotencyKey = request.headers.get(IDEMPOTENCY_KEY_HEADER)?.trim() || null;
  const priceSelection = await getCheckoutPriceSelection(plan, billingInterval);
  if (!priceSelection) {
    throw createError.validation(
      `Checkout pricing is not configured for ${plan} ${billingInterval}.`,
    );
  }
  const { priceId, currency } = priceSelection;

  const premiumSelection =
    seatQuantities.premium > 0
      ? await getCheckoutPriceSelection(teamSeatPlanTier('premium'), billingInterval)
      : null;
  if (seatQuantities.premium > 0 && !premiumSelection) {
    throw createError.validation(
      `${TEAM_SEAT_TYPE_LABELS.premium} seats are not available for ${plan} ${billingInterval} checkout yet. Choose ${TEAM_SEAT_TYPE_LABELS.standard} seats.`,
    );
  }
  const lineItems = [
    ...(seatQuantities.standard > 0 ? [{ price: priceId, quantity: seatQuantities.standard }] : []),
    ...(premiumSelection
      ? [{ price: premiumSelection.priceId, quantity: seatQuantities.premium }]
      : []),
  ];
  const seatKey =
    seatQuantities.premium > 0 ? `${quantity}p${seatQuantities.premium}` : String(quantity);
  const recurringAmountMinor =
    priceSelection.amountMinor * seatQuantities.standard +
    (premiumSelection?.amountMinor ?? 0) * seatQuantities.premium;

  let stripeCustomerId: string;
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
      'select status, plan_tier, stripe_customer_id, stripe_subscription_id, ' +
        'apple_original_transaction_id, google_purchase_token, current_period_end ' +
        'from subscriptions where user_id = $1 limit 1',
      [user.id],
    );
  } catch (error) {
    logger.error({ error, userId: user.id }, 'Failed to verify existing subscription');
    throw createError
      .serviceUnavailable(
        'Billing details could not be verified. No checkout was created; please retry.',
      )
      .asUserSafe();
  }
  const existingSubscription = subRows[0] ?? null;
  const ownerPolicy = getSubscriptionBillingOwnerPolicy(existingSubscription);

  if (!holdsLivePaidSubscription(existingSubscription)) {
    let accessGranted = false;
    try {
      accessGranted = await hasBillingWaitlistAccess(db, user.id);
    } catch (error) {
      logger.error({ error, userId: user.id }, 'Failed to verify paid upgrade access');
      throw createError
        .serviceUnavailable('Upgrade access could not be verified. No checkout was created.')
        .asUserSafe();
    }
    if (!accessGranted) {
      return waitlistAccessRequiredResponse();
    }
  }

  if (!ownerPolicy.canStartStripeCheckout) {
    throw createError.conflict(stripeBillingOwnershipMessage(ownerPolicy, 'checkout'));
  }

  let profileRows: Array<Pick<ProfileRow, 'stripe_customer_id'>>;
  try {
    profileRows = await db.query<Pick<ProfileRow, 'stripe_customer_id'>>(
      'select stripe_customer_id from profiles where id = $1 limit 1',
      [user.id],
    );
  } catch (error) {
    logger.error({ error, userId: user.id }, 'Failed to verify Stripe customer');
    throw createError
      .serviceUnavailable(
        'Billing customer details could not be verified. No checkout was created; please retry.',
      )
      .asUserSafe();
  }
  const profile = profileRows[0] ?? null;

  let hadStoredStripeCustomer = false;

  async function createStripeCustomerForUser(replacing?: string): Promise<string> {
    let customer: Stripe.Customer;
    try {
      customer = await stripe.customers.create(
        {
          email: user.email,
          metadata: {
            user_id: user.id,
          },
        },
        // Stripe replays a key's first answer for 24 hours, so a replacement needs its own key:
        // reusing the first one could hand back the very customer that was deleted.
        {
          idempotencyKey: replacing
            ? `checkout-customer:${user.id}:replaces:${replacing}`
            : `checkout-customer:${user.id}`,
        },
      );
    } catch (error) {
      logger.error(
        { error, userId: user.id },
        'Failed to create Stripe customer; refusing checkout',
      );
      throw createError.serviceUnavailable(BILLING_UNVERIFIED_MESSAGE).asUserSafe();
    }

    try {
      await db.execute('update profiles set stripe_customer_id = $1 where id = $2', [
        customer.id,
        user.id,
      ]);
    } catch (error) {
      logger.error(
        { error, userId: user.id, stripeCustomerId: customer.id },
        'Created Stripe customer but could not persist the profile link',
      );
    }

    logger.info(
      { userId: user.id, customerId: customer.id },
      'Created new Stripe customer and stored in profile',
    );
    return customer.id;
  }

  if (isStripeCustomerId(profile?.stripe_customer_id)) {
    stripeCustomerId = profile.stripe_customer_id;
    hadStoredStripeCustomer = true;
    logger.info(
      { userId: user.id, customerId: stripeCustomerId },
      'Using existing Stripe customer from profile',
    );
  } else if (isStripeCustomerId(existingSubscription?.stripe_customer_id)) {
    stripeCustomerId = existingSubscription.stripe_customer_id;
    hadStoredStripeCustomer = true;
    logger.info(
      { userId: user.id, customerId: stripeCustomerId },
      'Using existing Stripe customer from subscription',
    );
  } else {
    stripeCustomerId = await createStripeCustomerForUser();
  }

  if (hadStoredStripeCustomer) {
    let storedCustomerGone: boolean;
    try {
      storedCustomerGone = await stripeCustomerIsGone(stripe.customers, stripeCustomerId);
    } catch (error) {
      logger.error(
        { error, userId: user.id, customerId: stripeCustomerId },
        'Failed to read the stored Stripe customer before checkout',
      );
      throw createError.serviceUnavailable(BILLING_UNVERIFIED_MESSAGE).asUserSafe();
    }

    let liveSubscription: Stripe.Subscription | null = null;
    if (!storedCustomerGone) {
      try {
        liveSubscription = await findLiveStripeSubscription(stripe, stripeCustomerId);
      } catch (error) {
        if (!isStripeResourceMissing(error)) {
          logger.error(
            { error, userId: user.id, customerId: stripeCustomerId },
            'Failed to verify existing Stripe subscriptions before checkout',
          );
          throw createError.serviceUnavailable(BILLING_UNVERIFIED_MESSAGE).asUserSafe();
        }
        storedCustomerGone = true;
      }
    }

    if (storedCustomerGone) {
      // A stored customer Stripe does not have, or has deleted, cannot be billing
      // a subscription, so the guard below has nothing to protect. Refusing would
      // leave the account unable to subscribe; drop the dead link and start a
      // fresh customer.
      logger.warn(
        { userId: user.id, customerId: stripeCustomerId },
        'Stored Stripe customer is missing or deleted in this account; replacing it',
      );
      const deadCustomerId = stripeCustomerId;
      hadStoredStripeCustomer = false;
      stripeCustomerId = await createStripeCustomerForUser(deadCustomerId);
    }

    if (liveSubscription) {
      logger.error(
        {
          userId: user.id,
          customerId: stripeCustomerId,
          stripeSubscriptionId: liveSubscription.id,
          stripeStatus: liveSubscription.status,
          storedStatus: existingSubscription?.status ?? null,
          storedPlanTier: existingSubscription?.plan_tier ?? null,
        },
        'Refusing checkout: Stripe is already billing a subscription for this customer',
      );
      throw createError.conflict(LIVE_SUBSCRIPTION_CONFLICT_MESSAGE);
    }
  }

  const trialDays = await resolveTrialDaysForCheckout({
    stripe,
    plan,
    userId: user.id,
    stripeCustomerId: hadStoredStripeCustomer ? stripeCustomerId : null,
    referralTrialDays: await referralTrialDays(db, user.id, plan),
    existingSubscription,
  });
  const trialParams = buildCheckoutTrialParams(trialDays);
  const checkoutStartedAt = new Date();
  const trialTerms =
    trialDays === null
      ? {}
      : {
          expires_at: Math.floor(checkoutStartedAt.getTime() / 1000) + TRIAL_CHECKOUT_TTL_SECONDS,
          custom_text: {
            submit: {
              message: trialDisclosure({
                trialDays,
                startedAt: checkoutStartedAt,
                amountMinor: recurringAmountMinor,
                currency,
                billingInterval,
                referral: getPlanTrialDays(plan) === null,
              }),
            },
          },
        };

  const checkoutMetadata = {
    user_id: user.id,
    plan_tier: plan,
    plan_catalog_version: String(BILLING_PLAN_CATALOG_VERSION),
    requested_seats: String(quantity),
    requested_premium_seats: String(seatQuantities.premium),
  };

  let earlierCheckoutsSettled: boolean;
  try {
    const openCheckouts = await listOpenSubscriptionCheckouts(stripe, stripeCustomerId, user.id);
    earlierCheckoutsSettled = await expireCheckouts(
      stripe,
      openCheckouts.filter(
        (session) =>
          !requestIdempotencyKey ||
          session.metadata?.[CHECKOUT_ATTEMPT_METADATA_KEY] !== requestIdempotencyKey,
      ),
    );
  } catch (error) {
    logger.error(
      { error, userId: user.id, customerId: stripeCustomerId },
      'Failed to close open subscription checkouts before creating a new one',
    );
    throw createError.serviceUnavailable(BILLING_UNVERIFIED_MESSAGE).asUserSafe();
  }
  if (!earlierCheckoutsSettled) {
    logger.warn(
      { userId: user.id, customerId: stripeCustomerId },
      'Refusing checkout: another subscription checkout for this account just completed',
    );
    throw createError.conflict(LIVE_SUBSCRIPTION_CONFLICT_MESSAGE);
  }

  try {
    const checkoutSessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: 'subscription',
      locale: 'auto', // Auto-detect browser locale to prevent i18n module errors
      customer: stripeCustomerId,
      line_items: lineItems,
      success_url: `${returnOrigin}/billing?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnOrigin}/pricing`,
      client_reference_id: user.id, // Primary identifier for webhook
      metadata: {
        ...checkoutMetadata,
        ...withdrawalConsentMetadata(),
        ...(requestIdempotencyKey
          ? { [CHECKOUT_ATTEMPT_METADATA_KEY]: requestIdempotencyKey }
          : {}),
      },
      subscription_data: {
        metadata: { ...checkoutMetadata, ...withdrawalConsentMetadata() },
        ...trialParams.subscriptionData,
      },
      ...trialParams.session,
      ...trialTerms,
      consent_collection: { terms_of_service: 'required' },
      custom_text: {
        ...('custom_text' in trialTerms ? trialTerms.custom_text : {}),
        terms_of_service_acceptance: { message: withdrawalConsentMessage() },
      },
      allow_promotion_codes: true,
      ...buildCheckoutTaxParams({ hasExistingCustomer: true }),
      ...buildCheckoutLocalizationParams(),
    };
    const checkoutSession = requestIdempotencyKey
      ? await stripe.checkout.sessions.create(checkoutSessionParams, {
          idempotencyKey: `checkout:${user.id}:${plan}:${billingInterval}:${seatKey}:${requestIdempotencyKey}`,
        })
      : await stripe.checkout.sessions.create(checkoutSessionParams);

    if (!checkoutSession.url) {
      throw createError.internal('Failed to generate checkout URL');
    }

    let siblingCompleted = false;
    try {
      const openCheckouts = await listOpenSubscriptionCheckouts(stripe, stripeCustomerId, user.id);
      siblingCompleted = !(await expireCheckouts(
        stripe,
        openCheckouts.filter(
          (session) =>
            session.id !== checkoutSession.id && checkoutPrecedes(session, checkoutSession),
        ),
      ));
    } catch (error) {
      logger.warn(
        { error, userId: user.id, sessionId: checkoutSession.id },
        'Could not close earlier subscription checkouts after creating a new one',
      );
    }
    if (siblingCompleted) {
      await expireOpenCheckout(stripe, checkoutSession.id).catch((error: unknown) => {
        logger.error(
          { error, userId: user.id, sessionId: checkoutSession.id },
          'Could not expire a checkout created while another one completed',
        );
      });
      throw createError.conflict(LIVE_SUBSCRIPTION_CONFLICT_MESSAGE);
    }

    await recordAuditEvent({
      userId: user.id,
      eventType: 'checkout_started',
      request,
      detail: {
        resourceType: 'subscription',
        planTier: plan,
        billingInterval,
        source: 'checkout',
      },
    });

    return NextResponse.json({ url: checkoutSession.url, sessionId: checkoutSession.id });
  } catch (error) {
    if (error instanceof Stripe.errors.StripeError) {
      logger.error(
        {
          userId: user.id,
          priceId,
          plan,
          stripeErrorType: error.type,
          stripeErrorCode: error.code,
          stripeErrorParam: error.param,
          stripeErrorMessage: error.message,
        },
        'Stripe rejected checkout session creation',
      );
    }

    if (error instanceof Stripe.errors.StripeCardError) {
      throw createError.validation(error.message);
    } else if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      throw createError.validation('Invalid checkout configuration. Please contact support.');
    } else if (error instanceof Stripe.errors.StripeAuthenticationError) {
      throw createError
        .serviceUnavailable('Payment service temporarily unavailable. Please try again later.')
        .asUserSafe();
    } else if (error instanceof Stripe.errors.StripeRateLimitError) {
      throw createError.rateLimit('Too many requests. Please wait a moment and try again.');
    } else if (error instanceof Stripe.errors.StripeConnectionError) {
      throw createError
        .serviceUnavailable('Unable to connect to payment service. Please try again.')
        .asUserSafe();
    }

    throw error;
  }
}

export const POST = withCorsRoute(
  withErrorHandler(handleCheckout, {
    idempotencyKey: 'optional',
    deadlineMs: BILLING_API_ROUTE_DEADLINE_MS,
    circuit: 'billing.checkout',
  }),
);

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
