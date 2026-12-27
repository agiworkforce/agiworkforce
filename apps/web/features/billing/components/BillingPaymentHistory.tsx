'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@agiworkforce/ui';
import { formatCredits } from '@agiworkforce/types';
import { toUserMessage } from '@/lib/user-error-message';
import type {
  BillingRefund,
  RefundStatus,
  TopUpReceipt,
  TopUpReceiptStatus,
} from '../lib/billing-account-types';
import { formatBillingDate, formatBillingMoney } from '../lib/billing-format';
import { RECEIPT_TABLE } from '../lib/receipt-table-layout';
import { fetchRefunds, fetchTopUpReceipts } from '../services/billing-account';

type HistoryState =
  | { status: 'loading' }
  | { status: 'ready'; receipts: TopUpReceipt[]; refunds: BillingRefund[] }
  | { status: 'error'; message: string };

const RECEIPT_STATUS_LABEL: Readonly<Record<TopUpReceiptStatus, string>> = {
  paid: 'Paid',
  processing: 'Processing',
  refunded: 'Refunded',
  partially_refunded: 'Partly refunded',
};

const REFUND_STATUS_LABEL: Readonly<Record<RefundStatus, string>> = {
  processing: 'Processing',
  action_required: 'Action needed',
  refunded: 'Refunded',
  failed: 'Failed',
  canceled: 'Canceled',
};

const REFUND_STATUS_CLASS: Readonly<Record<RefundStatus, string>> = {
  processing: 'text-warning-text',
  action_required: 'text-warning-text',
  refunded: 'text-success-text',
  failed: 'text-destructive-text',
  canceled: 'text-muted-foreground',
};

const HEADER_CELL =
  'whitespace-nowrap px-3 py-2 text-start text-xs font-medium text-muted-foreground';
const CELL = 'whitespace-nowrap px-3 py-2.5';

function refundSubject(refund: BillingRefund): string {
  if (refund.kind === 'plan') return 'Plan payment';
  return refund.credits ? `Credit pack, ${formatCredits(refund.credits)}` : 'Credit pack';
}

export function BillingPaymentHistory({
  refreshKey,
  onlyWithPurchases = false,
}: {
  refreshKey: number;
  /** For an account with no card plan here: nothing shows until a purchase or a refund does. */
  onlyWithPurchases?: boolean;
}) {
  const [state, setState] = useState<HistoryState>({ status: 'loading' });

  const load = useCallback(async (isCancelled: () => boolean) => {
    setState({ status: 'loading' });
    try {
      const [receipts, refunds] = await Promise.all([fetchTopUpReceipts(), fetchRefunds()]);
      if (!isCancelled()) setState({ status: 'ready', receipts, refunds });
    } catch (cause) {
      if (!isCancelled()) {
        setState({
          status: 'error',
          message: toUserMessage(cause, 'Your credit purchases could not be loaded.'),
        });
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load, refreshKey]);

  const nothingToShow =
    state.status === 'loading' ||
    (state.status === 'ready' && state.receipts.length === 0 && state.refunds.length === 0);
  if (onlyWithPurchases && nothingToShow) return null;

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="credit-purchases-title" className="flex flex-col gap-2">
        <h2
          id="credit-purchases-title"
          className="text-[13px] font-semibold text-[color:var(--text-2)] max-md:text-sm"
        >
          Credit purchases
        </h2>
        {state.status === 'loading' ? (
          <p role="status" className="text-[13px] text-muted-foreground">
            Loading credit purchases…
          </p>
        ) : state.status === 'error' ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-[13px]">
            <span className="text-destructive-text">{state.message}</span>
            <Button
              size="sm"
              variant="outline"
              className="pointer-coarse:h-11"
              onClick={() => void load(() => false)}
            >
              Try again
            </Button>
          </div>
        ) : state.receipts.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">
            No credit purchases yet. Each one you make gets a receipt here.
          </p>
        ) : (
          <div className="relative overflow-x-auto overscroll-x-contain max-md:rounded-lg max-md:border max-md:border-border">
            <table
              role="table"
              className={`w-full border-collapse text-[13px] max-md:text-sm ${RECEIPT_TABLE.table}`}
            >
              <caption className="sr-only">Credit purchases, newest first</caption>
              <thead role="rowgroup" className={RECEIPT_TABLE.head}>
                <tr role="row" className="border-b border-border">
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Date
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Credits
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Paid
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Status
                  </th>
                  <th role="columnheader" scope="col" className={`${HEADER_CELL} text-end`}>
                    Receipt
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className={RECEIPT_TABLE.body}>
                {state.receipts.map((receipt) => (
                  <tr
                    key={receipt.id}
                    role="row"
                    className={`border-b border-border last:border-b-0 ${RECEIPT_TABLE.row}`}
                  >
                    <td role="cell" className={`${CELL} ${RECEIPT_TABLE.date}`}>
                      {formatBillingDate(receipt.createdAt)}
                    </td>
                    <td role="cell" className={`${CELL} ${RECEIPT_TABLE.detail}`}>
                      {receipt.credits ? formatCredits(receipt.credits) : 'Credit pack'}
                      {receipt.autoReload ? (
                        <span className="ms-2 text-xs text-muted-foreground">Auto-reload</span>
                      ) : null}
                    </td>
                    <td role="cell" className={`${CELL} tabular-nums ${RECEIPT_TABLE.amount}`}>
                      {formatBillingMoney(receipt.amountCents, receipt.currency)}
                    </td>
                    <td
                      role="cell"
                      className={`${CELL} text-muted-foreground ${RECEIPT_TABLE.status}`}
                    >
                      {RECEIPT_STATUS_LABEL[receipt.status]}
                    </td>
                    <td role="cell" className={`${CELL} text-end ${RECEIPT_TABLE.receipt}`}>
                      {receipt.receiptUrl ? (
                        <a
                          href={receipt.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          View receipt
                        </a>
                      ) : (
                        <span className="text-muted-foreground">Not issued yet</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {state.status === 'ready' && state.refunds.length > 0 ? (
        <section aria-labelledby="refunds-title" className="flex flex-col gap-2">
          <h2
            id="refunds-title"
            className="text-[13px] font-semibold text-[color:var(--text-2)] max-md:text-sm"
          >
            Refunds
          </h2>
          <div className="relative overflow-x-auto overscroll-x-contain max-md:rounded-lg max-md:border max-md:border-border">
            <table
              role="table"
              className={`w-full border-collapse text-[13px] max-md:text-sm ${RECEIPT_TABLE.table}`}
            >
              <caption className="sr-only">Refunds, newest first</caption>
              <thead role="rowgroup" className={RECEIPT_TABLE.head}>
                <tr role="row" className="border-b border-border">
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Requested
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    For
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Amount
                  </th>
                  <th role="columnheader" scope="col" className={HEADER_CELL}>
                    Status
                  </th>
                  <th role="columnheader" scope="col" className={`${HEADER_CELL} text-end`}>
                    Receipt
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup" className={RECEIPT_TABLE.body}>
                {state.refunds.map((refund) => (
                  <tr
                    key={refund.id}
                    role="row"
                    className={`border-b border-border last:border-b-0 ${RECEIPT_TABLE.row}`}
                  >
                    <td role="cell" className={`${CELL} ${RECEIPT_TABLE.date}`}>
                      {formatBillingDate(refund.createdAt)}
                    </td>
                    <td role="cell" className={`${CELL} ${RECEIPT_TABLE.detail}`}>
                      {refundSubject(refund)}
                      <span className="block text-xs text-muted-foreground">
                        Paid {formatBillingDate(refund.paymentCreatedAt)}
                      </span>
                    </td>
                    <td role="cell" className={`${CELL} tabular-nums ${RECEIPT_TABLE.amount}`}>
                      {formatBillingMoney(refund.amountCents, refund.currency)}
                    </td>
                    <td
                      role="cell"
                      className={`${CELL} ${REFUND_STATUS_CLASS[refund.status]} ${RECEIPT_TABLE.status}`}
                    >
                      {REFUND_STATUS_LABEL[refund.status]}
                    </td>
                    <td role="cell" className={`${CELL} text-end ${RECEIPT_TABLE.receipt}`}>
                      {refund.receiptUrl ? (
                        <a
                          href={refund.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          View
                        </a>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
