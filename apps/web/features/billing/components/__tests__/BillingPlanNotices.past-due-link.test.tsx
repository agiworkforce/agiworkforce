import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { BillingPlanNotices, type BillingPlanNoticesProps } from '../BillingPlanNotices';

const EXPLANATION_PATH = '/payment-failure';
const EXPLANATION_LINK = { name: 'why a payment fails and what to do' };
const APP_DIR = join(__dirname, '..', '..', '..', '..', 'app');

function notices(overrides: Partial<BillingPlanNoticesProps>) {
  return render(
    <BillingPlanNotices
      planLabel="Premium"
      status="active"
      billingSource="stripe"
      isEnterprise={false}
      periodEndSeconds={null}
      cancelAtPeriodEnd={false}
      planState={null}
      catalogPriceLabel={null}
      paymentMethodLabel={null}
      openInvoice={null}
      actionPending={false}
      actionError={null}
      portalPending={false}
      onResume={vi.fn()}
      onOpenPortal={vi.fn()}
      {...overrides}
    />,
  );
}

describe('the failed-payment notice in Settings, Billing', () => {
  it.each(['past_due', 'unpaid'])(
    'links the page that explains a failed payment when the plan is %s',
    (status) => {
      notices({ status });

      const notice = within(screen.getByRole('alert'));
      const link = notice.getByRole('link', EXPLANATION_LINK);
      expect(link).toHaveAttribute('href', EXPLANATION_PATH);
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    },
  );

  it('keeps that link when the plan is not billed through Stripe and no fix can be offered here', () => {
    notices({ status: 'past_due', billingSource: 'manual' });

    const notice = within(screen.getByRole('alert'));
    expect(notice.getByRole('link', EXPLANATION_LINK)).toHaveAttribute('href', EXPLANATION_PATH);
    expect(notice.queryByRole('button', { name: 'Update payment method' })).toBeNull();
  });

  it('points at a page the site serves', () => {
    expect(existsSync(join(APP_DIR, EXPLANATION_PATH, 'page.tsx'))).toBe(true);
  });

  it('shows no failed-payment link on a healthy plan or an Enterprise contract', () => {
    const healthy = notices({ status: 'active' });
    expect(screen.queryByRole('link', EXPLANATION_LINK)).toBeNull();
    healthy.unmount();

    notices({ status: 'past_due', isEnterprise: true });
    expect(screen.queryByRole('link', EXPLANATION_LINK)).toBeNull();
  });
});

describe('the dispute notice in Settings, Billing', () => {
  const dispute = {
    amountCents: 800,
    currency: 'usd',
    reason: 'fraudulent',
    openedAt: '2026-12-12T10:00:00.000Z',
  };

  it('says a dispute is open instead of a failed payment, and offers no resume or pay actions', () => {
    notices({
      status: 'past_due',
      cancelAtPeriodEnd: true,
      periodEndSeconds: 1_800_000_000,
      dispute,
      openInvoice: { amountCents: 800, currency: 'usd', url: 'https://example.test/i' },
    });

    const notice = within(screen.getByRole('alert'));
    expect(notice.getByText(/is disputed with your bank/)).toBeInTheDocument();
    expect(screen.queryByText(/didn.t go through/)).toBeNull();
    expect(
      screen.queryByText(
        /until then\. After that you['’]re on Free\. Your chats, projects and files stay\./i,
      ),
    ).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link', { name: /Pay / })).toBeNull();
  });

  it('tells a past-due customer that updating the card does not retry the open invoice', () => {
    notices({
      status: 'past_due',
      openInvoice: { amountCents: 800, currency: 'usd', url: 'https://example.test/i' },
    });

    expect(screen.getByText(/does not retry the payment by itself/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay $8.00 now' })).toBeInTheDocument();
  });

  it('names the disputed payment without claiming it was a plan charge', () => {
    notices({ status: 'past_due', dispute });
    expect(screen.getByText(/A \$8\.00 payment is disputed with your bank/)).toBeInTheDocument();
    expect(screen.queryByText(/for your Premium plan/)).toBeNull();
  });

  it('hides Pay and Update payment method when the dispute lookup failed', () => {
    notices({
      status: 'past_due',
      disputeUnknown: true,
      openInvoice: { amountCents: 800, currency: 'usd', url: 'https://example.test/i' },
    });
    expect(
      screen.getByText(
        /We couldn['’]t check for a card dispute, so payment actions are hidden\. Reload this page or contact support\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Update payment method' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Pay / })).toBeNull();
  });
});
