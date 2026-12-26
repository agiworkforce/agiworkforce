'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';
import { formatBillingDate, formatBillingMoney } from '@features/billing/lib/billing-format';
import { RECEIPT_TABLE } from '@features/billing/lib/receipt-table-layout';
import { toUserMessage } from '@/lib/user-error-message';

interface Invoice {
  id: string;
  number: string;
  status: string;
  amount: number;
  currency: string;
  created_at: string;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
}

type ListState =
  | { status: 'loading' }
  | { status: 'ready'; invoices: Invoice[]; available: boolean; hasMore: boolean }
  | { status: 'error'; message: string };

function formatAmount(minorUnits: number, currency: string): string {
  return formatBillingMoney(minorUnits, currency);
}

function formatDate(iso: string): string {
  return formatBillingDate(iso) ?? iso;
}

export function InvoiceList() {
  const [state, setState] = useState<ListState>({ status: 'loading' });

  const load = useCallback(async (signal?: AbortSignal) => {
    setState({ status: 'loading' });
    try {
      const response = await fetch('/api/billing/invoices', { credentials: 'include', signal });
      if (!response.ok) {
        throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
      }
      const body = (await response.json()) as {
        invoices?: Invoice[];
        available?: boolean;
        hasMore?: boolean;
      };
      setState({
        status: 'ready',
        invoices: body.invoices ?? [],
        available: body.available !== false,
        hasMore: body.hasMore === true,
      });
    } catch (error) {
      if (signal?.aborted) return;
      setState({
        status: 'error',
        message: toUserMessage(error, 'Invoices could not be loaded.'),
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const loadError = state.status === 'error' ? state.message : null;

  if (state.status === 'loading') {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <Spinner />
        Loading your invoices
      </div>
    );
  }

  if (loadError) {
    return (
      <div role="alert" className="py-6 text-sm">
        <p className="text-destructive-text">
          {loadError} Your receipts are also available from the billing portal in Settings.
        </p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          Try again
        </button>
      </div>
    );
  }

  if (state.status !== 'ready') return null;

  if (!state.available) {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Invoices cannot be shown right now. Your receipts are also available from the billing portal
        in Settings.
      </p>
    );
  }

  if (state.invoices.length === 0) {
    return (
      <p className="py-6 text-sm text-muted-foreground">
        No invoices yet. A paid plan produces one each billing period, and it appears here.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto overscroll-x-contain max-md:rounded-lg max-md:border max-md:border-border">
      {state.hasMore ? (
        <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">
          Showing your {state.invoices.length} most recent invoices. Older invoices are available
          from the billing portal in Settings.
        </p>
      ) : null}
      <table role="table" className={`w-full border-collapse text-sm ${RECEIPT_TABLE.table}`}>
        <caption className="sr-only">Your invoices, newest first</caption>
        <thead role="rowgroup" className={RECEIPT_TABLE.head}>
          <tr
            role="row"
            className="border-b border-border text-start text-xs text-muted-foreground"
          >
            <th
              role="columnheader"
              scope="col"
              className="whitespace-nowrap px-4 py-3 font-semibold"
            >
              Date
            </th>
            <th
              role="columnheader"
              scope="col"
              className="whitespace-nowrap px-4 py-3 font-semibold"
            >
              Invoice
            </th>
            <th
              role="columnheader"
              scope="col"
              className="whitespace-nowrap px-4 py-3 font-semibold"
            >
              Total
            </th>
            <th
              role="columnheader"
              scope="col"
              className="whitespace-nowrap px-4 py-3 font-semibold"
            >
              Status
            </th>
            <th
              role="columnheader"
              scope="col"
              className="whitespace-nowrap px-4 py-3 text-end font-semibold"
            >
              Receipt
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup" className={RECEIPT_TABLE.body}>
          {state.invoices.map((invoice) => (
            <tr
              key={invoice.id}
              role="row"
              className={`border-b border-border last:border-b-0 ${RECEIPT_TABLE.row}`}
            >
              <td role="cell" className={`whitespace-nowrap px-4 py-3 ${RECEIPT_TABLE.date}`}>
                {formatDate(invoice.created_at)}
              </td>
              <td
                role="cell"
                className={`whitespace-nowrap px-4 py-3 font-mono text-muted-foreground ${RECEIPT_TABLE.detail}`}
              >
                {invoice.number || invoice.id}
              </td>
              <td
                role="cell"
                className={`whitespace-nowrap px-4 py-3 font-mono ${RECEIPT_TABLE.amount}`}
              >
                {formatAmount(invoice.amount, invoice.currency)}
              </td>
              <td
                role="cell"
                className={`px-4 py-3 capitalize text-muted-foreground ${RECEIPT_TABLE.status}`}
              >
                {invoice.status}
              </td>
              <td
                role="cell"
                className={`whitespace-nowrap px-4 py-3 text-end ${RECEIPT_TABLE.receipt}`}
              >
                {invoice.hosted_invoice_url ? (
                  <a
                    href={invoice.hosted_invoice_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2"
                  >
                    View
                  </a>
                ) : null}
                {invoice.invoice_pdf ? (
                  <a
                    href={invoice.invoice_pdf}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ms-3 underline underline-offset-2"
                  >
                    PDF
                  </a>
                ) : null}
                {!invoice.hosted_invoice_url && !invoice.invoice_pdf ? (
                  <span className="text-muted-foreground">Not issued yet</span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
