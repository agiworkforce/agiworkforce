import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { buildMetadata } from '@/lib/seo/metadata';
import { BillingPaymentHistory } from '@features/billing/components/BillingPaymentHistory';
import { InvoiceList } from './InvoiceList';
import { PageTitle } from '@shared/components/PaneTitle';

export const metadata = {
  ...buildMetadata({
    title: 'Invoices and receipts',
    description: 'Your recent invoices and credit purchases, with the receipt for each one.',
    path: '/billing/invoices',
  }),
  ...appPageMetadata('Invoices and receipts'),
};

export default function BillingInvoicesPage() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl px-4 pb-10">
      <div className="-ms-3 flex h-12 items-center">
        <Link
          href="/settings/billing"
          className="inline-flex min-h-11 items-center gap-1 rounded-md px-3 text-sm font-medium text-foreground"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          Back to billing
        </Link>
      </div>
      <PageTitle className="mt-2">Invoices and receipts</PageTitle>
      <p className="mt-2 text-xs text-muted-foreground">
        Your most recent card-billed invoices, newest first, with each receipt and PDF. Store and
        organization invoices are not listed here. Credit purchases are paid once and each has its
        own receipt below. Payment methods and the plan itself are in the{' '}
        <Link href="/settings/billing" className="underline underline-offset-2">
          billing settings
        </Link>
        .
      </p>
      <div className="mt-6">
        <InvoiceList />
      </div>
      <div className="mt-10">
        <BillingPaymentHistory refreshKey={0} />
      </div>
    </main>
  );
}
