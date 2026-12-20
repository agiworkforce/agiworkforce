import { describe, expect, it } from 'vitest';

import {
  REFUND_ASSESSMENT_LABELS,
  providerRefundFailureLabel,
  providerRefundStatusLabel,
} from '@/lib/billing/refund-requests';

describe('refund labels staff read on the desk', () => {
  it('names every assessment in words', () => {
    for (const label of Object.values(REFUND_ASSESSMENT_LABELS)) {
      expect(label).not.toMatch(/_/);
    }
    expect(REFUND_ASSESSMENT_LABELS.needs_review).toBe("Needs a person's decision");
  });

  it('names known provider states and failures, and words any new code instead of showing it raw', () => {
    expect(providerRefundStatusLabel('failed')).toBe('Failed');
    expect(providerRefundFailureLabel('expired_or_canceled_card')).toBe(
      'The card has expired or been canceled',
    );
    expect(providerRefundFailureLabel('some_new_reason')).toBe('Some new reason');
    expect(providerRefundStatusLabel('requires_action')).toBe("Waiting on the customer's bank");
  });
});
