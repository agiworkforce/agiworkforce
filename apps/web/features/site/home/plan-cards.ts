import { BILLING_PLAN_PRICING, isFreeBillingPlanTier } from '@agiworkforce/types';
import { englishResources } from '@agiworkforce/i18n/en';
import {
  INDIVIDUAL_PLAN_CARDS,
  individualPlanFeatures,
  planCtaLabel,
  planFeatureLead,
  planTierBody,
  type PricingT,
} from '@/features/billing/lib/plan-card-copy';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';

export interface HomePlan {
  id: string;
  name: string;
  price: string;
  body: string;
  action: { href: string; label: string };
  lead: string | null;
  features: readonly string[];
}

const FEATURES_SHOWN = 4;
const PLACEHOLDER = /\{\{(\w+)\}\}/g;

/** The pricing page's own sentences, in English, for a page that is rendered without translations. */
const english = ((key: string, values: Record<string, unknown> = {}) =>
  ((englishResources.pricing as Record<string, unknown>)[key] as string).replace(
    PLACEHOLDER,
    (_, name) => String(values[name]),
  )) as unknown as PricingT;

/** What each plan says here is what it says on the pricing page, so the two cannot disagree. */
export const HOME_PLANS: readonly HomePlan[] = INDIVIDUAL_PLAN_CARDS.map((plan) => ({
  id: plan,
  name: BILLING_PLAN_PRICING[plan].label,
  price: `$${BILLING_PLAN_PRICING[plan].monthlyPriceUsd}`,
  body: planTierBody(plan, english),
  action: isFreeBillingPlanTier(plan)
    ? { href: WEB_ENTRY_HREF, label: english('freeCta') }
    : { href: '/pricing', label: planCtaLabel(plan, english) },
  lead: planFeatureLead(plan, english),
  features: individualPlanFeatures(plan, english, 'summary').slice(0, FEATURES_SHOWN),
}));
