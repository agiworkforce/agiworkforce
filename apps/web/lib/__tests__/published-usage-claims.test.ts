import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_PRICING,
  MANAGED_USAGE_BASELINES,
  MANAGED_USAGE_LIMITS,
  compareManagedUsage,
  managedUsageComparisonLabel,
  managedUsageMultiplier,
  managedUsageMultipliers,
} from '@agiworkforce/types';

const webRoot = resolve(import.meta.dirname, '../..');

function read(relativePath: string): string {
  return readFileSync(resolve(webRoot, relativePath), 'utf8');
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*\/\/.*$/gmu, '');
}

const MULTIPLIER_CLAIM =
  /(\d+)x\s+(?:more\s+usage\s+than|Pro\s+usage|Premium\s+usage|Free\s+usage|Basic\s+usage)/giu;

describe('published usage multipliers are derived, not asserted', () => {
  it('computes the multipliers from the governing usage table', () => {
    expect(managedUsageMultiplier('premium', 'free')).toBe(5);
    expect(managedUsageMultiplier('max', 'premium')).toBe(5);
    expect(managedUsageMultiplier('ultra', 'premium')).toBeNull();
    expect(MANAGED_USAGE_LIMITS.ultra.fiveHourCredits).toBeNull();
    expect(managedUsageMultipliers('ultra', 'premium')).toBeNull();
    expect(managedUsageMultiplier('team', 'premium')).toBe(1);
  });

  // 1287befb0f gave Enterprise a finite allowance (the Team Premium seat's), so
  // a ratio against Premium now exists. It is a placeholder the contract ceiling
  // overrides, so Enterprise has no published baseline and no surface compares it.
  it('publishes no usage comparison for Enterprise', () => {
    expect(MANAGED_USAGE_BASELINES.enterprise).toBeUndefined();
    expect(compareManagedUsage('enterprise')).toBeNull();
  });

  it('names no plan for a multiple, since the multiple is derived from the table', () => {
    for (const tier of ['max', 'ultra'] as const) {
      expect(BILLING_PLAN_PRICING[tier].label).not.toMatch(/\d+x/iu);
    }
  });

  it('renders the settings badge from that table rather than a typed string', () => {
    const section = stripComments(read('features/settings/sections/BillingSection.tsx'));
    const display = stripComments(read('features/billing/lib/plan-display.ts'));
    expect(section).toContain('planUsageComparisonLabel');
    expect(display).toContain('managedUsageComparisonLabel');
    for (const source of [section, display]) {
      for (const [, multiplier] of source.matchAll(MULTIPLIER_CLAIM)) {
        throw new Error(`the billing settings publish a hand-typed "${multiplier}x" usage claim`);
      }
    }
  });

  it('keeps every multiplier the pricing surface publishes equal to the table', () => {
    const sources = [
      read('app/pricing/page.tsx'),
      read('features/settings/sections/BillingSection.tsx'),
      read('features/chat/components/InlinePaywallCard.tsx'),
    ].map(stripComments);

    const published = new Set<number>();
    for (const source of sources) {
      for (const match of source.matchAll(MULTIPLIER_CLAIM)) {
        published.add(Number(match[1]));
      }
    }

    const derived = new Set(
      [
        managedUsageMultipliers('premium', 'free'),
        managedUsageMultipliers('max', 'premium'),
        managedUsageMultipliers('ultra', 'premium'),
      ].flatMap((windows) => (windows ? Object.values(windows) : [])),
    );

    for (const claim of published) {
      expect(derived.has(claim), `no plan pair in the usage table yields "${claim}x"`).toBe(true);
    }
  });

  it('refuses to publish a comparison the table cannot support', () => {
    expect(managedUsageComparisonLabel('free', 'premium', 'Premium')).toBeNull();
    expect(managedUsageComparisonLabel('premium', 'free', 'Free')).toBe('5x more usage than Free');
    const weeklyMultiple =
      MANAGED_USAGE_LIMITS.ultra.weeklyCredits / MANAGED_USAGE_LIMITS.premium.weeklyCredits;
    expect(managedUsageComparisonLabel('ultra', 'premium', 'Premium')).toBe(
      `${weeklyMultiple}x more weekly usage than Premium`,
    );
    expect(managedUsageComparisonLabel('team', 'premium', 'Premium')).toBe('Same usage as Premium');
  });
});
