import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  BILLING_PLAN_PRICING,
  billingPlanCapabilities,
  billingPlanCapabilitiesAddedOver,
  REMOTE_CONTROL_COMING_SOON_LABEL,
  REMOTE_CONTROL_RELEASE_STATE,
} from '@agiworkforce/types';
import {
  COMPARED_PLANS,
  planCapabilityLabel,
  planComparisonRows,
  planUsagePhrase,
} from '../features/account-auth/planComparison';

const PRO = BILLING_PLAN_PRICING.premium.label;
const ULTRA = BILLING_PLAN_PRICING.ultra.label;

function labelsOf(capabilities: readonly (keyof typeof BILLING_PLAN_CAPABILITY_LABELS)[]): string {
  return capabilities.map((capability) => planCapabilityLabel(capability)).join(', ');
}

describe('plan comparison', () => {
  it('compares Free, every self-serve paid plan and Enterprise in catalog order', () => {
    expect(COMPARED_PLANS).toEqual([
      'free',
      'basic',
      'premium',
      'max',
      'ultra',
      'team',
      'enterprise',
    ]);
    expect(planComparisonRows(null).map((row) => row.label)).toEqual(
      COMPARED_PLANS.map((plan) => BILLING_PLAN_PRICING[plan].label),
    );
    expect(planComparisonRows(null).find((row) => row.plan === 'ultra')?.label).toBe(ULTRA);
  });

  it('states each plan relative to the plan below it, never in credits or dollars', () => {
    expect(planUsagePhrase('basic')).toBe('');
    expect(planUsagePhrase('premium')).toBe('');
    expect(planUsagePhrase('max')).toBe(`5x more usage than ${PRO}`);
    expect(planUsagePhrase('ultra')).toBe(`10x more weekly usage than ${PRO}`);
    expect(planUsagePhrase('team')).toBe(`Same usage as ${PRO} for every seat`);
    expect(planUsagePhrase('free')).toBe('A usage allowance on everyday models');
    expect(planUsagePhrase('enterprise')).toBe('Usage set by your contract');
    for (const plan of COMPARED_PLANS) expect(planUsagePhrase(plan)).not.toMatch(/\$|credits/);
  });

  it('marks Remote Control as coming soon in every plan that lists it', () => {
    expect(REMOTE_CONTROL_RELEASE_STATE).toBe('coming_soon');
    const label = BILLING_PLAN_CAPABILITY_LABELS.remote_control;
    expect(planCapabilityLabel('remote_control', 'coming_soon')).toBe(
      `${label} (${REMOTE_CONTROL_COMING_SOON_LABEL})`,
    );
    expect(planCapabilityLabel('remote_control', 'released')).toBe(label);
    expect(planCapabilityLabel('video_generation', 'coming_soon')).toBe(
      BILLING_PLAN_CAPABILITY_LABELS.video_generation,
    );
    const listing = planComparisonRows(null).filter((row) => row.features.includes(label));
    expect(listing.length).toBeGreaterThan(0);
    for (const row of listing) {
      expect(row.features).toContain(`${label} (${REMOTE_CONTROL_COMING_SOON_LABEL})`);
    }
  });

  it('lists what each plan includes when the current plan is unknown', () => {
    const rows = planComparisonRows(undefined);

    expect(rows.map((row) => row.plan)).toEqual([...COMPARED_PLANS]);
    for (const row of rows) {
      expect(row.features).toBe(labelsOf(billingPlanCapabilities(row.plan)));
    }
  });

  it('lists only plans above the current one, each with just what it adds', () => {
    const rows = planComparisonRows('premium');
    const byPlan = new Map(rows.map((row) => [row.plan, row]));

    expect(rows.map((row) => row.plan)).toEqual(['max', 'ultra', 'team', 'enterprise']);
    expect(byPlan.get('ultra')?.features).toBe(BILLING_PLAN_CAPABILITY_LABELS.video_generation);
    expect(byPlan.get('team')?.features).toBe(BILLING_PLAN_CAPABILITY_LABELS.team_admin);
    expect(byPlan.get('enterprise')?.features).toBe(
      labelsOf(billingPlanCapabilitiesAddedOver('enterprise', 'premium')),
    );
    for (const row of rows) {
      expect(row.features).not.toMatch(/Included|No features beyond|Adds over/);
      expect(row.usage).not.toBe('Included');
    }
  });

  it('never offers a plan the account already has or has passed', () => {
    expect(planComparisonRows('free').map((row) => row.plan)).not.toContain('free');
    expect(planComparisonRows('ultra').map((row) => row.plan)).not.toContain('max');
    expect(planComparisonRows('enterprise')).toEqual([]);
  });

  it('ignores a tier the comparison does not list rather than marking the wrong row', () => {
    const rows = planComparisonRows('byok');

    expect(rows.map((row) => row.plan)).toEqual([...COMPARED_PLANS]);
  });
});
