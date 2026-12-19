import { describe, expect, it } from 'vitest';

import { storedCancelAtPeriodEnd } from './stored-cancel-at-period-end';

describe('storedCancelAtPeriodEnd', () => {
  it('is true for the boolean Stripe and Checkout set', () => {
    expect(storedCancelAtPeriodEnd({ cancel_at_period_end: true, cancel_at: null }, 100)).toBe(
      true,
    );
  });

  it('is true for a Customer Portal cancellation: cancel_at set, boolean false', () => {
    expect(storedCancelAtPeriodEnd({ cancel_at_period_end: false, cancel_at: 100 }, 100)).toBe(
      true,
    );
  });

  it('is false for a cancel_at beyond the paid period or when nothing is scheduled', () => {
    expect(storedCancelAtPeriodEnd({ cancel_at_period_end: false, cancel_at: 101 }, 100)).toBe(
      false,
    );
    expect(storedCancelAtPeriodEnd({ cancel_at_period_end: false, cancel_at: null }, 100)).toBe(
      false,
    );
    expect(storedCancelAtPeriodEnd({ cancel_at_period_end: false, cancel_at: 50 }, null)).toBe(
      false,
    );
  });
});
