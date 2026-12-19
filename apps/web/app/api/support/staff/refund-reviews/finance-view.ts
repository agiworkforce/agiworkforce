import 'server-only';

import type {
  SupportDeskCaseRow,
  SupportRefundReviewEntry,
  SupportRefundReviewView,
} from '@agiworkforce/cloud-contracts/support';

/**
 * A refund review as the refund views show it (D-2026-12-13-13: Finance sees the money,
 * never the customer's words). The case title is the customer's first message and the
 * handover carries their escalation text, so both are rebuilt from the refund request.
 * The details the customer wrote on the refund request itself stay: they were written
 * for this decision (D-2026-12-13-13, refined).
 */
export function refundReviewEntry(
  row: SupportDeskCaseRow,
  review: SupportRefundReviewView | null,
): SupportRefundReviewEntry {
  return {
    case: {
      ...row,
      title: review ? `Refund request: ${review.reasonLabel}` : 'Refund request',
      lastCustomerMessagePreview: null,
    },
    issue: review
      ? `Refund of a ${review.chargeKind === 'plan' ? 'plan payment' : 'top-up'} requested: ${review.reasonLabel}.`
      : 'No refund request is linked to this case yet.',
    review,
  };
}
