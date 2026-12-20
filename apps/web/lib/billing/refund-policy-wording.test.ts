import { describe, expect, it } from 'vitest';

import {
  REFUND_POLICY_DEFAULTS,
  describeRefundCeiling,
  describeUnusedRefundRule,
} from './refund-requests';

describe('refund policy wording follows the governed policy', () => {
  it('states the published wording for the default policy', () => {
    expect(describeUnusedRefundRule(REFUND_POLICY_DEFAULTS, 'plan')).toBe(
      'A plan payment you have not used is refunded if you ask within 7 days of the charge, once per account, and the plan ends when it is refunded.',
    );
    expect(describeUnusedRefundRule(REFUND_POLICY_DEFAULTS, 'top_up')).toBe(
      'Credits you have not spent are refunded if you ask within 7 days of the purchase, once per account.',
    );
    expect(describeRefundCeiling(REFUND_POLICY_DEFAULTS)).toBeNull();
  });

  it('states a changed window, count and ceiling', () => {
    const policy = {
      unusedWindowDays: 1,
      discretionaryPerAccount: 3,
      autoCeilingMicrousd: 50_000_000,
    };
    expect(describeUnusedRefundRule(policy, 'top_up')).toBe(
      'Credits you have not spent are refunded if you ask within 1 day of the purchase, up to three times per account.',
    );
    expect(describeRefundCeiling(policy)).toBe(
      'A refund of more than $50.00, or one in a currency other than US dollars, is checked by a person before it is paid.',
    );
  });

  it('promises no discretionary refund when the window or the count is zero', () => {
    expect(
      describeUnusedRefundRule({ ...REFUND_POLICY_DEFAULTS, unusedWindowDays: 0 }, 'plan'),
    ).toBeNull();
    expect(
      describeUnusedRefundRule({ ...REFUND_POLICY_DEFAULTS, discretionaryPerAccount: 0 }, 'plan'),
    ).toBeNull();
  });
});
