/**
 * Step 15: items an independent recheck found outside the ledger's inputs.
 *
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';
import { approvalRequirement } from '../src/features/computer-use/approvalPolicy';

describe('B: a billing-agreement approval does not outrank the payment page', () => {
  const PAGE = 'https://www.paypal.com/agreements/approve?ba_token=BA-1AB23456C7890123D';
  const press = (label: string, extra: Record<string, unknown> = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 1, commits: 'none' },
      pageUrl: PAGE,
      targetSignature: `button||button||${label}|${label}`,
      activation: { url: null, kind: 'none', method: null, submitsForm: false, inDialog: false },
      ...extra,
    });

  it('asks once when no card is being entered, as before', () => {
    for (const label of ['Agree & Continue', 'Agree and Continue', 'Agree + Continue'])
      expect(press(label), label).toEqual({ alwaysAsk: true, reason: 'commitment' });
  });

  it('hands the step over when the page takes a card', () => {
    for (const label of ['Agree & Continue', 'Agree and Continue', 'Agree&Continue', 'Continue'])
      expect(press(label, { pagePaymentSignal: true }), label).toEqual({
        alwaysAsk: true,
        reason: 'purchase',
      });
  });

  it('hands the step over when the form it submits holds payment', () => {
    expect(
      press('Agree & Continue', {
        activation: {
          url: null,
          kind: 'none',
          method: 'post',
          submitsForm: true,
          inDialog: false,
          holdsPayment: true,
        },
      }),
    ).toEqual({ alwaysAsk: true, reason: 'purchase' });
  });
});
