import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { carriesUsageIntoUpgrade } from '../plan-upgrade';

const versions = {};

describe('carriesUsageIntoUpgrade, the one upgrade rule for web and store payments', () => {
  it('carries usage onto a higher-ranked paid plan with a larger allowance', () => {
    expect(carriesUsageIntoUpgrade('pro', 'max', versions)).toBe(true);
    expect(carriesUsageIntoUpgrade('max', 'max_15x', versions)).toBe(true);
  });

  it('does not carry on a downgrade or a sideways change', () => {
    expect(carriesUsageIntoUpgrade('max', 'pro', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('pro', 'pro', versions)).toBe(false);
  });

  it('does not carry onto a higher-ranked plan with a smaller allowance', () => {
    expect(carriesUsageIntoUpgrade('max_15x', 'enterprise', versions)).toBe(false);
  });

  it('does not carry from Free, a missing tier or a tier the order does not rank', () => {
    expect(carriesUsageIntoUpgrade('free', 'basic', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade(null, 'max', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('pro', 'mystery', versions)).toBe(false);
  });
});
