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

const PRO = BILLING_PLAN_PRICING.pro.label;
const ULTRA = BILLING_PLAN_PRICING.max_15x.label;

function labelsOf(capabilities: readonly (keyof typeof BILLING_PLAN_CAPABILITY_LABELS)[]): string {
  return capabilities.map((capability) => planCapabilityLabel(capability)).join(', ');
}

describe('plan comparison', () => {
  it('compares Free, every self-serve paid plan and Enterprise in catalog order', () => {
    expect(COMPARED_PLANS).toEqual([
      'free',
      'basic',
      'pro',
      'max',
      'max_15x',
      'team',
      'enterprise',
    ]);
    expect(planComparisonRows(null).map((row) => row.label)).toEqual(
      COMPARED_PLANS.map((plan) => BILLING_PLAN_PRICING[plan].label),
    );
    expect(planComparisonRows(null).find((row) => row.plan === 'max_15x')?.label).toBe(ULTRA);
  });

  it('states each plan relative to the plan below it, never in credits or dollars', () => {
    expect(planUsagePhrase('basic')).toBe('Included');
    expect(planUsagePhrase('pro')).toBe('Included');
    expect(planUsagePhrase('max')).toBe(`5x more usage than ${PRO}`);
    expect(planUsagePhrase('max_15x')).toBe(`10x more weekly usage than ${PRO}`);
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

    expect(rows.some((row) => row.current)).toBe(false);
    for (const row of rows) {
      expect(row.features).toBe(`Includes: ${labelsOf(billingPlanCapabilities(row.plan))}`);
    }
  });

  it('marks the current plan and states what every other plan adds over it', () => {
    const rows = planComparisonRows('pro');
    const byPlan = new Map(rows.map((row) => [row.plan, row]));

    expect(rows.filter((row) => row.current).map((row) => row.plan)).toEqual(['pro']);
    expect(byPlan.get('pro')?.features).toBe(
      `Includes: ${labelsOf(billingPlanCapabilities('pro'))}`,
    );
    expect(byPlan.get('max_15x')?.features).toBe(
      `Adds over ${PRO}: ${BILLING_PLAN_CAPABILITY_LABELS.video_generation}`,
    );
    expect(byPlan.get('team')?.features).toBe(
      `Adds over ${PRO}: ${BILLING_PLAN_CAPABILITY_LABELS.team_admin}`,
    );
    expect(byPlan.get('basic')?.features).toBe(`No features beyond ${PRO}`);
    expect(byPlan.get('free')?.features).toBe(`No features beyond ${PRO}`);
    expect(byPlan.get('enterprise')?.features).toBe(
      `Adds over ${PRO}: ${labelsOf(billingPlanCapabilitiesAddedOver('enterprise', 'pro'))}`,
    );
  });

  it('names the $200 plan by its catalog label when it is the one compared against', () => {
    const rows = planComparisonRows('max_15x');

    expect(rows.find((row) => row.plan === 'enterprise')?.features).toMatch(
      new RegExp(`^Adds over ${ULTRA}: `, 'u'),
    );
    expect(rows.find((row) => row.plan === 'max')?.features).toBe(`No features beyond ${ULTRA}`);
  });

  it('ignores a tier the comparison does not list rather than marking the wrong row', () => {
    const rows = planComparisonRows('byok');

    expect(rows.some((row) => row.current)).toBe(false);
    expect(rows.every((row) => row.features.startsWith('Includes: '))).toBe(true);
  });
});
