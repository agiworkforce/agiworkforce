import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { carriesUsageIntoUpgrade } from '../plan-upgrade';

const versions = {};

describe('carriesUsageIntoUpgrade, the one upgrade rule for web and store payments', () => {
  it('carries usage onto a higher-ranked paid plan with a larger allowance', () => {
    expect(carriesUsageIntoUpgrade('premium', 'max', versions)).toBe(true);
    expect(carriesUsageIntoUpgrade('max', 'ultra', versions)).toBe(true);
  });

  it('does not carry on a downgrade or a sideways change', () => {
    expect(carriesUsageIntoUpgrade('max', 'premium', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('premium', 'premium', versions)).toBe(false);
  });

  it('does not carry onto a higher-ranked plan with a smaller allowance', () => {
    expect(carriesUsageIntoUpgrade('ultra', 'enterprise', versions)).toBe(false);
  });

  it('does not carry from Free, a missing tier or a tier the order does not rank', () => {
    expect(carriesUsageIntoUpgrade('free', 'basic', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade(null, 'max', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('premium', 'mystery', versions)).toBe(false);
  });
});
