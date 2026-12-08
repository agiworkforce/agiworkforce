import { describe, expect, it } from 'vitest';
import { officeFormatsNeedPaidPlan } from './chat-output-format';

describe('officeFormatsNeedPaidPlan', () => {
  it('is true for the free plan however it is spelled', () => {
    expect(officeFormatsNeedPaidPlan('free')).toBe(true);
    expect(officeFormatsNeedPaidPlan('FREE')).toBe(true);
  });

  it('is false for a paid plan', () => {
    for (const tier of ['basic', 'pro', 'max', 'team', 'enterprise']) {
      expect(officeFormatsNeedPaidPlan(tier)).toBe(false);
    }
  });

  it('is false for an unknown or missing plan, as the server rule always read it', () => {
    expect(officeFormatsNeedPaidPlan(null)).toBe(false);
    expect(officeFormatsNeedPaidPlan(undefined)).toBe(false);
    expect(officeFormatsNeedPaidPlan('')).toBe(false);
  });
});
