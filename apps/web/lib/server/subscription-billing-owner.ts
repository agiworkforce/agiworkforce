import 'server-only';

import type { MeBillingOwner, MeSubscriptionSource } from '@agiworkforce/cloud-contracts';
import {
  COMPANY_SITE_NAME,
  isFreeBillingPlanTier,
  isEnterprisePlanTier,
  isTeamPlanTier,
  requireBillingPlanTier,
} from '@agiworkforce/types';
import {
  PERSONAL_GRANT_PLAN_SENTENCE,
  isTerminalSubscriptionStatus,
} from '@/features/billing/lib/subscription-owner-presentation';
import { isStripeCustomerId, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';

export { isTerminalSubscriptionStatus };

export type SubscriptionBillingSource = MeSubscriptionSource | 'unverified';

interface SubscriptionBillingOwnerRow {
  plan_tier: string;
  status: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  apple_original_transaction_id?: string | null;
  google_purchase_token?: string | null;
  current_period_end?: string | Date | null;
}

const STORE_RENEWAL_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export interface SubscriptionBillingOwnerPolicy {
  source: SubscriptionBillingSource;
  /** Who a plan without a purchase came from: the person's organization, or us. */
  owner: MeBillingOwner;
  status: string;
  terminal: boolean;
  ownershipVerified: boolean;
  canOpenStripePortal: boolean;
  canApplyStripeUpgrade: boolean;
  canStartStripeCheckout: boolean;
}

function hasIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function resolveSubscriptionBillingSource(
  subscription: SubscriptionBillingOwnerRow | null | undefined,
): SubscriptionBillingSource {
  if (!subscription) return 'none';

  const hasRawStripeId = hasIdentifier(subscription.stripe_subscription_id);
  const hasStripeId = isStripeSubscriptionId(subscription.stripe_subscription_id);
  const hasAppleId = hasIdentifier(subscription.apple_original_transaction_id);
  const hasGoogleId = hasIdentifier(subscription.google_purchase_token);
  const ownerCount = Number(hasStripeId) + Number(hasAppleId) + Number(hasGoogleId);

  if ((hasRawStripeId && !hasStripeId) || ownerCount > 1) return 'unverified';
  if (hasStripeId) return 'stripe';
  if (hasAppleId) return 'apple';
  if (hasGoogleId) return 'google';
  if (isFreeBillingPlanTier((subscription.plan_tier || '').trim().toLowerCase())) return 'none';

  if (isStripeCustomerId(subscription.stripe_customer_id)) return 'stripe';

  return 'manual';
}

function isOrganizationPlanTier(tier: string): boolean {
  return isTeamPlanTier(tier) || isEnterprisePlanTier(tier);
}

export function resolveBillingOwner(input: {
  holdsOrganizationSeat: boolean;
  planTier: string | null | undefined;
}): MeBillingOwner {
  const tier = requireBillingPlanTier(input.planTier);
  return input.holdsOrganizationSeat || isOrganizationPlanTier(tier) ? 'organization' : 'personal';
}

export function resolveEffectiveSubscriptionBillingStatus(
  subscription: SubscriptionBillingOwnerRow | null | undefined,
  now = Date.now(),
): string {
  const status = subscription?.status?.trim().toLowerCase() || 'none';
  if (!subscription || isTerminalSubscriptionStatus(status)) return status;

  const source = resolveSubscriptionBillingSource(subscription);
  const hasValidStripeOwner = isStripeSubscriptionId(subscription.stripe_subscription_id);
  const hasStoreIdentifier =
    hasIdentifier(subscription.apple_original_transaction_id) ||
    hasIdentifier(subscription.google_purchase_token);
  const legacyStoreCandidate =
    source === 'apple' ||
    source === 'google' ||
    (source === 'unverified' && !hasValidStripeOwner && hasStoreIdentifier);
  if (!legacyStoreCandidate) return status;

  const rawPeriodEnd = subscription.current_period_end;
  if (!rawPeriodEnd) return status;
  const periodEnd = rawPeriodEnd instanceof Date ? rawPeriodEnd : new Date(rawPeriodEnd);
  return Number.isFinite(periodEnd.getTime()) && periodEnd.getTime() + STORE_RENEWAL_GRACE_MS < now
    ? 'expired'
    : status;
}

export function getSubscriptionBillingOwnerPolicy(
  subscription: SubscriptionBillingOwnerRow | null | undefined,
  now = Date.now(),
): SubscriptionBillingOwnerPolicy {
  const source = resolveSubscriptionBillingSource(subscription);
  const status = resolveEffectiveSubscriptionBillingStatus(subscription, now);
  const terminal = source === 'none' || isTerminalSubscriptionStatus(status);
  const ownershipVerified = source !== 'unverified';

  return {
    source,
    owner: isOrganizationPlanTier((subscription?.plan_tier || '').trim().toLowerCase())
      ? 'organization'
      : 'personal',
    status,
    terminal,
    ownershipVerified,
    canOpenStripePortal: !subscription || source === 'stripe',
    canApplyStripeUpgrade: source === 'stripe' && (status === 'active' || status === 'trialing'),
    canStartStripeCheckout: ownershipVerified && (!subscription || terminal),
  };
}

export function stripeBillingOwnershipMessage(
  policy: SubscriptionBillingOwnerPolicy,
  action: 'checkout' | 'portal' | 'upgrade',
): string {
  if (!policy.ownershipVerified) {
    return 'Billing ownership could not be verified. No billing change was started; refresh your account or contact support.';
  }

  if (policy.source === 'apple') {
    return policy.terminal && action === 'portal'
      ? 'This ended subscription was billed by Apple, so it has no Stripe billing portal. Start a new web subscription from Pricing.'
      : 'This subscription is billed by Apple. Manage or cancel it with Apple before starting web billing.';
  }
  if (policy.source === 'google') {
    return policy.terminal && action === 'portal'
      ? 'This ended subscription was billed by Google Play, so it has no Stripe billing portal. Start a new web subscription from Pricing.'
      : 'This subscription is billed by Google Play. Manage or cancel it there before starting web billing.';
  }
  if (policy.source === 'manual' && policy.owner === 'personal') {
    return policy.terminal && action === 'portal'
      ? `This plan has ended. ${COMPANY_SITE_NAME} set it up for your account, so it has no Stripe billing portal. Start a new web subscription from Pricing.`
      : `${PERSONAL_GRANT_PLAN_SENTENCE} Contact support to change it.`;
  }
  if (policy.source === 'manual') {
    return policy.terminal && action === 'portal'
      ? 'This ended subscription was managed by your organization and has no Stripe billing portal. Start a new web subscription from Pricing.'
      : 'This subscription is managed by your organization. Contact an administrator before starting web billing.';
  }
  if (policy.source === 'stripe') {
    if (action === 'checkout') {
      return 'Use the in-app upgrade flow so payment proration and existing usage are carried safely.';
    }
    if (action === 'upgrade' && policy.status !== 'active' && policy.status !== 'trialing') {
      return 'Resolve the current billing status in the Stripe billing portal before changing plans.';
    }
    return 'This Stripe subscription is not eligible for that billing action.';
  }

  return 'No Stripe billing account is linked to this subscription.';
}
