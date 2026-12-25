import { describe, expect, it } from 'vitest';
import { BILLING_PLAN_PRICING } from '../billing-catalog';
import {
  PLAN_LABEL,
  canSwitchProviderInThread,
  isFreePlan,
  normalizeUIPlanTier,
  tierAtLeast,
} from '../design-system/user-identity';

describe('UI plan identity', () => {
  it('preserves every current managed plan instead of falling back to BYOK', () => {
    expect(normalizeUIPlanTier('free', 'free')).toBe('free');
    expect(normalizeUIPlanTier('premium', 'free')).toBe('premium');
    expect(normalizeUIPlanTier('max', 'free')).toBe('max');
    expect(normalizeUIPlanTier('ultra', 'free')).toBe('ultra');
    expect(normalizeUIPlanTier('team', 'free')).toBe('team');
    expect(normalizeUIPlanTier('enterprise', 'free')).toBe('enterprise');
  });

  it('normalizes the host alias and reads no retired spelling as a plan', () => {
    expect(normalizeUIPlanTier('local-only')).toBe('local');
    expect(normalizeUIPlanTier('hobby', 'free')).toBe('free');
    // The removed Basic plan is Free whatever the caller falls back to.
    expect(normalizeUIPlanTier('basic', 'byok')).toBe('free');
    expect(normalizeUIPlanTier('basic', 'premium')).toBe('free');
    expect(normalizeUIPlanTier('pro_plus', 'byok')).toBe('byok');
    expect(normalizeUIPlanTier('unknown-managed-tier', 'free')).toBe('free');
    expect(normalizeUIPlanTier(undefined)).toBe('byok');
  });

  it('uses the canonical public plan labels', () => {
    expect(PLAN_LABEL.free).toBe(BILLING_PLAN_PRICING.free.label);
    expect(PLAN_LABEL.premium).toBe(BILLING_PLAN_PRICING.premium.label);
    expect(PLAN_LABEL.max).toBe(BILLING_PLAN_PRICING.max.label);
    expect(PLAN_LABEL.ultra).toBe(BILLING_PLAN_PRICING.ultra.label);
    expect(PLAN_LABEL.team).toBe(BILLING_PLAN_PRICING.team.label);
    expect(new Set([PLAN_LABEL.max, PLAN_LABEL.ultra]).size).toBe(2);
  });

  it('treats Managed Free as free-priced but not as BYOK', () => {
    expect(isFreePlan('free')).toBe(true);
    expect(isFreePlan('byok')).toBe(true);
    expect(isFreePlan('premium')).toBe(false);
  });

  it('retains Max cross-provider switching for both Max plans and Enterprise', () => {
    expect(canSwitchProviderInThread('premium')).toBe(false);
    expect(canSwitchProviderInThread('team')).toBe(false);
    expect(canSwitchProviderInThread('max')).toBe(true);
    expect(canSwitchProviderInThread('ultra')).toBe(true);
    expect(canSwitchProviderInThread('enterprise')).toBe(true);
  });

  it('treats Team as Premium-level and orders the two Max plans separately', () => {
    expect(tierAtLeast('team', 'premium')).toBe(true);
    expect(tierAtLeast('team', 'max')).toBe(false);
    expect(tierAtLeast('ultra', 'max')).toBe(true);
    expect(tierAtLeast('enterprise', 'ultra')).toBe(true);
  });
});
