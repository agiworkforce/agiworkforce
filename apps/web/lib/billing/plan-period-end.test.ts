import { describe, expect, it } from 'vitest';
import { planPeriodEndSeconds } from './plan-period-end';

describe('planPeriodEndSeconds', () => {
  it('sends a real period end in Unix seconds', () => {
    expect(planPeriodEndSeconds(new Date('2026-12-21T00:00:00.000Z'))).toBe(1_797_811_200);
    expect(planPeriodEndSeconds('2026-12-21T00:00:00.000Z')).toBe(1_797_811_200);
  });

  it('sends no period for a missing date, including one read as the Unix epoch', () => {
    expect(planPeriodEndSeconds(null)).toBeNull();
    expect(planPeriodEndSeconds(undefined)).toBeNull();
    expect(planPeriodEndSeconds('')).toBeNull();
    expect(planPeriodEndSeconds(new Date(0))).toBeNull();
    expect(planPeriodEndSeconds(new Date('not a date'))).toBeNull();
  });
});
