import type { MeBillingOwner, MeSubscriptionSource } from '@agiworkforce/cloud-contracts';
import { COMPANY_SITE_NAME, isFreeOfChargePlanTier } from '@agiworkforce/types';
import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import { billedTierOf } from './held-plan';

export interface VisibleBillingOwnership {
  subscription_source?: MeSubscriptionSource;
  billing_owner?: MeBillingOwner;
}

export const PERSONAL_GRANT_PLAN_SENTENCE = `This plan was set up for your account by ${COMPANY_SITE_NAME}.`;

export const PERSONAL_GRANT_SUPPORT_PATH = '/support';

export function isPersonalGrantPlan(
  ownership: VisibleBillingOwnership | null | undefined,
): boolean {
  return ownership?.subscription_source === 'manual' && ownership.billing_owner === 'personal';
}

const TERMINAL_SUBSCRIPTION_STATUSES = new Set([
  'none',
  'canceled',
  'cancelled',
  'expired',
  'incomplete_expired',
]);

export function isTerminalSubscriptionStatus(status: string): boolean {
  return TERMINAL_SUBSCRIPTION_STATUSES.has(status.trim().toLowerCase());
}

/**
 * A paid plan that a workspace, an app store or we ourselves look after: nothing to order until it
 * has ended, also while its payment is late.
 */
export function isPlanManagedElsewhere(
  plan:
    | ({ tier: string; billing_tier?: string; status: string } & VisibleBillingOwnership)
    | null
    | undefined,
): boolean {
  return (
    plan != null &&
    !isFreeOfChargePlanTier(billedTierOf(plan)) &&
    !isTerminalSubscriptionStatus(plan.status) &&
    plan.subscription_source !== 'stripe'
  );
}

export type PlanPeriodEndKind = 'renews' | 'trial' | 'ends' | 'period' | 'lapsed';

export interface PlanPeriodEndSubject extends VisibleBillingOwnership {
  status?: string | null;
  cancel_at_period_end?: boolean;
  current_period_end?: number | null;
}

const RENEWING_BILLING_SOURCES: ReadonlySet<MeSubscriptionSource> = new Set([
  'stripe',
  'apple',
  'google',
]);

/**
 * A plan granted without a purchase carries a period end that nothing
 * enforces while it runs, so it gets no renewal or end date unless it is set to
 * end. Once that period has passed with no credit account behind it the server
 * refuses usage, so the date is shown as lapsed.
 */
export function planPeriodEndKind(
  subject: PlanPeriodEndSubject | null | undefined,
  options: { endingSoon?: boolean; now?: number } = {},
): PlanPeriodEndKind | null {
  if (!subject) return null;
  const status = (subject.status ?? '').trim().toLowerCase();
  const endingSoon = options.endingSoon ?? subject.cancel_at_period_end === true;
  const source = subject.subscription_source;
  if (source === 'manual') {
    if (endingSoon) return 'ends';
    if (status === 'trialing') return 'trial';
    const end = subject.current_period_end;
    const now = options.now ?? Date.now();
    return typeof end === 'number' && Number.isFinite(end) && end * 1000 <= now ? 'lapsed' : null;
  }
  if (endingSoon || status === 'canceled' || status === 'cancelled') return 'ends';
  if (status === 'trialing') return 'trial';
  if (status === 'active' && source !== undefined && RENEWING_BILLING_SOURCES.has(source)) {
    return 'renews';
  }
  return 'period';
}

export function billingOwnerPlanChangeMessage(
  ownership: VisibleBillingOwnership | null | undefined,
): string {
  switch (ownership?.subscription_source) {
    case 'apple':
      return 'Change or cancel this subscription with Apple before starting web billing.';
    case 'google':
      return 'Change or cancel this subscription with Google Play before starting web billing.';
    case 'manual':
      return isPersonalGrantPlan(ownership)
        ? `${PERSONAL_GRANT_PLAN_SENTENCE} Contact support to change it.`
        : 'This plan is managed by your organization. Contact an administrator to change it.';
    case 'stripe':
      return 'Resolve the current billing status in Manage billing before changing plans.';
    case 'none':
    default:
      return 'Billing ownership is not verified. Refresh your account before changing plans.';
  }
}

export function billingOwnerPlanActionLabel(
  ownership: VisibleBillingOwnership | null | undefined,
): string {
  switch (ownership?.subscription_source) {
    case 'apple':
      return 'Manage with Apple';
    case 'google':
      return 'Manage with Google Play';
    case 'manual':
      return isPersonalGrantPlan(ownership) ? 'Contact support' : 'Contact administrator';
    default:
      return 'Review billing';
  }
}

export function billingOwnerPlanActionHref(
  ownership: VisibleBillingOwnership | null | undefined,
): string {
  if (isPersonalGrantPlan(ownership)) return PERSONAL_GRANT_SUPPORT_PATH;
  // The workspace settings list its members with their roles, so this is where the administrators are.
  return settingsSectionPath(ownership?.subscription_source === 'manual' ? 'team' : 'billing');
}
