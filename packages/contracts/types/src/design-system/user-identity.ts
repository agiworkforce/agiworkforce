import {
  BILLING_PLAN_PRICING,
  parseBillingPlanTier,
  type BillingPlanTier,
} from '../billing-catalog';

export type UIPlanTier = 'local' | Exclude<BillingPlanTier, 'local-only'>;

export const PLAN_LABEL: Readonly<Record<UIPlanTier, string>> = Object.freeze({
  local: BILLING_PLAN_PRICING['local-only'].label,
  byok: BILLING_PLAN_PRICING.byok.label,
  free: BILLING_PLAN_PRICING.free.label,
  basic: BILLING_PLAN_PRICING.basic.label,
  premium: BILLING_PLAN_PRICING.premium.label,
  max: BILLING_PLAN_PRICING.max.label,
  ultra: BILLING_PLAN_PRICING.ultra.label,
  team: BILLING_PLAN_PRICING.team.label,
  team_premium: BILLING_PLAN_PRICING.team_premium.label,
  enterprise: BILLING_PLAN_PRICING.enterprise.label,
});

export const PLAN_DESCRIPTION: Readonly<Record<UIPlanTier, string>> = Object.freeze({
  local: 'Local LLMs, Ollama / LM Studio',
  byok: 'Local app with your own provider keys',
  free: 'Cloud chat with free usage',
  basic: 'Cloud, basic models',
  premium: `${BILLING_PLAN_PRICING.premium.label}, balanced models, higher usage`,
  max: `${BILLING_PLAN_PRICING.max.label}, flagship models and higher usage`,
  ultra: `${BILLING_PLAN_PRICING.ultra.label}, flagship models and the highest individual usage`,
  team: `${BILLING_PLAN_PRICING.premium.label} capabilities with shared team administration`,
  team_premium: `${BILLING_PLAN_PRICING.max.label} usage and models with shared team administration`,
  enterprise: 'Organization controls and negotiated enterprise capabilities',
});

export function normalizeUIPlanTier(
  value: string | null | undefined,
  fallback: UIPlanTier = 'byok',
): UIPlanTier {
  if (!value) return fallback;
  if (value.trim().toLowerCase() === 'local') return 'local';
  const parsed = parseBillingPlanTier(value);
  if (parsed.status !== 'plan') return fallback;
  return parsed.plan === 'local-only' ? 'local' : parsed.plan;
}

/**
 * The billing plan key behind a UI tier, for the catalog readers, which take
 * only billing keys. The UI names local-only `local`, which the catalog does
 * not, so passing a UI tier straight through refuses it as unrecognised.
 */
export function billingPlanTierOfUITier(tier: UIPlanTier): BillingPlanTier {
  return tier === 'local' ? 'local-only' : tier;
}

export function isFreePlan(tier: UIPlanTier): boolean {
  return tier === 'local' || tier === 'byok' || tier === 'free';
}

export function canSwitchProviderInThread(tier: UIPlanTier): boolean {
  return tier === 'max' || tier === 'ultra' || tier === 'team_premium' || tier === 'enterprise';
}

const TIER_ORDER: Readonly<Record<UIPlanTier, number>> = Object.freeze({
  local: 0,
  byok: 0,
  free: 0,
  basic: 1,
  premium: 2,
  team: 2,
  max: 3,
  team_premium: 3,
  ultra: 4,
  enterprise: 5,
});

export function tierAtLeast(actual: UIPlanTier, required: UIPlanTier): boolean {
  return TIER_ORDER[actual] >= TIER_ORDER[required];
}

export interface UsageMeter {
  remaining: number | null;
  resetsAt: string | null;
  usedTokens?: number;
  limitTokens?: number;
  source: 'managed-plan' | 'user-api-key' | 'unbounded';
}

export interface UserIdentity {
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  plan: UIPlanTier;
  usage: UsageMeter | null;
}
