import {
  BILLING_PLAN_PRICING,
  PLAN_LABEL,
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  canUseBillingPlanCapability,
  parseBillingPlanTier,
} from '@agiworkforce/types';

export function planDisplayLabel(tier: string | null | undefined): string | undefined {
  const normalized = tier?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === 'local') return PLAN_LABEL.local;
  const parsed = parseBillingPlanTier(normalized);
  return parsed.status === 'plan' ? BILLING_PLAN_PRICING[parsed.plan].label : undefined;
}

export function developerAccessPlanLabel(): string | undefined {
  const tier = SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((candidate) =>
    canUseBillingPlanCapability(candidate, 'developer_surfaces'),
  );
  return tier === undefined ? undefined : BILLING_PLAN_PRICING[tier].label;
}
