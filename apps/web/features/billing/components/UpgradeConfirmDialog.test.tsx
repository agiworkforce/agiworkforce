import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@agiworkforce/ui');

const paymentMocks = vi.hoisted(() => ({
  previewUpgrade: vi.fn(),
  startPlanCheckout: vi.fn(),
  upgradePlanMidCycle: vi.fn(),
  previewSeatReduction: vi.fn(),
  reduceTeamSeats: vi.fn(),
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const { translateUiPlural, Spinner } = await importOriginal<ScanModule0>();
  const Passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    translateUiPlural,
    Spinner,
    Dialog: Passthrough,
    DialogContent: Passthrough,
    DialogDescription: Passthrough,
    DialogFooter: Passthrough,
    DialogHeader: Passthrough,
    DialogTitle: Passthrough,
    Button: ({
      children,
      disabled,
      onClick,
    }: {
      children?: React.ReactNode;
      disabled?: boolean;
      onClick?: () => void;
    }) => (
      <button type="button" disabled={disabled} onClick={onClick}>
        {children}
      </button>
    ),
  };
});

vi.mock('../services/stripe-payments', () => {
  class CheckoutRequiredError extends Error {
    amountDueNowCents: number;
    currency: string;

    constructor(message: string, amountDueNowCents = 0, currency = 'usd') {
      super(message);
      this.amountDueNowCents = amountDueNowCents;
      this.currency = currency;
    }
  }
  class UpgradeQuoteStaleError extends Error {}
  return {
    CheckoutRequiredError,
    UpgradeQuoteStaleError,
    previewUpgrade: paymentMocks.previewUpgrade,
    startPlanCheckout: paymentMocks.startPlanCheckout,
    upgradePlanMidCycle: paymentMocks.upgradePlanMidCycle,
    previewSeatReduction: paymentMocks.previewSeatReduction,
    reduceTeamSeats: paymentMocks.reduceTeamSeats,
  };
});

import { CheckoutRequiredError } from '../services/stripe-payments';
import { UpgradeConfirmDialog } from './UpgradeConfirmDialog';
import { getBillingPlanPricing } from '@agiworkforce/types';

const PLAN_LABEL = {
  ultra: getBillingPlanPricing('ultra').label,
} as const;

describe('UpgradeConfirmDialog', () => {
  it('discloses the full price when there is no paid Stripe charge to prorate', async () => {
    paymentMocks.previewUpgrade.mockRejectedValueOnce(
      new CheckoutRequiredError('Continue through secure checkout.', 20_000, 'usd'),
    );
    paymentMocks.startPlanCheckout.mockResolvedValueOnce(undefined);

    render(
      <UpgradeConfirmDialog
        request={{ plan: 'ultra', billingInterval: 'monthly' }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    const continueButton = await screen.findByRole('button', {
      name: `Start ${PLAN_LABEL.ultra}, pay $200.00`,
    });
    expect(
      screen.getByText(
        /today\. Your current plan has no payment to credit\. Your usage carries over\./i,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/\$200\.00 for Ultra today\./i)).toBeTruthy();
    expect(screen.queryByText(/prorated for the rest/i)).toBeNull();

    fireEvent.click(continueButton);

    await waitFor(() => {
      expect(paymentMocks.startPlanCheckout).toHaveBeenCalledWith({
        plan: 'ultra',
        billingInterval: 'monthly',
      });
    });
    expect(paymentMocks.upgradePlanMidCycle).not.toHaveBeenCalled();
  });

  it('renews a per-seat plan at unit price x seats', async () => {
    paymentMocks.previewUpgrade.mockResolvedValueOnce({
      amountDueNowCents: 1_234,
      currency: 'usd',
      previewToken: 'tok_seat',
      recurring: { amountCents: 7_500, currency: 'usd', taxBehavior: 'exclusive' },
    });

    render(
      <UpgradeConfirmDialog
        request={{ plan: 'team', billingInterval: 'monthly', seats: 3 }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(/After that, Team renews at \$75\/month plus tax/i),
    ).toBeTruthy();
  });

  it('quotes the renewal the preview returned for the requested interval', async () => {
    paymentMocks.previewUpgrade.mockResolvedValueOnce({
      amountDueNowCents: 500,
      currency: 'usd',
      previewToken: 'tok_team_yearly',
      recurring: { amountCents: 72_000, currency: 'usd', taxBehavior: 'exclusive' },
    });

    render(
      <UpgradeConfirmDialog
        request={{ plan: 'team', billingInterval: 'yearly', seats: 3 }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    expect(
      await screen.findByText(/After that, Team renews at \$720\/year plus tax/i),
    ).toBeTruthy();
  });

  it('renews an earlier tax-inclusive rupee subscription in its own currency, not the USD catalog', async () => {
    paymentMocks.previewUpgrade.mockResolvedValueOnce({
      amountDueNowCents: 12_345,
      currency: 'inr',
      previewToken: 'tok_team_inr',
      recurring: { amountCents: 2_399_700, currency: 'inr', taxBehavior: 'inclusive' },
    });

    render(
      <UpgradeConfirmDialog
        request={{ plan: 'team', billingInterval: 'monthly', seats: 3 }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    const description = await screen.findByText(/After that, Team renews at/i);
    expect(description).toHaveTextContent(/23,997\/month including tax/);
    expect(description).not.toHaveTextContent('$');
    expect(description).not.toHaveTextContent('plus tax');
  });

  it('titles a seat increase as a seat change and never prices Premium seats at the Standard rate', async () => {
    paymentMocks.previewUpgrade.mockResolvedValueOnce({
      amountDueNowCents: 4_998,
      currency: 'usd',
      previewToken: 'token',
      charge: null,
      recurring: { amountCents: 32_500, currency: 'usd', taxBehavior: 'exclusive' },
      grandfatheredNotice: null,
    });

    render(
      <UpgradeConfirmDialog
        request={{ plan: 'team', billingInterval: 'monthly', seats: 6, seatChange: true }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    expect(screen.getByText('Change seats')).toBeInTheDocument();
    expect(screen.queryByText(/Upgrade to/)).toBeNull();
    await waitFor(() => expect(screen.getAllByText(/325/).length).toBeGreaterThan(0));
    expect(screen.queryByText(/\$150/)).toBeNull();
  });

  it('previews a seat reduction as a credit, then lowers the seats with the quoted proration date', async () => {
    paymentMocks.previewSeatReduction.mockResolvedValueOnce({
      seats: { standard: 4, premium: 0 },
      currentSeats: { standard: 6, premium: 0 },
      currency: 'usd',
      interval: 'monthly',
      creditCents: 1_500,
      recurringCents: 10_000,
      renewsAt: '2026-12-30T00:00:00.000Z',
      prorationDate: 1_700_000_000,
      seatsInUse: 4,
      pendingInvitations: 1,
      minimumSeats: 4,
    });
    paymentMocks.reduceTeamSeats.mockResolvedValueOnce(undefined);
    const onConfirmed = vi.fn();

    render(
      <UpgradeConfirmDialog
        request={{
          plan: 'team',
          billingInterval: 'monthly',
          seats: 4,
          seatReduction: { organizationId: 'org-1' },
        }}
        onCancel={vi.fn()}
        onConfirmed={onConfirmed}
      />,
    );

    expect(screen.getByText('Change seats')).toBeInTheDocument();
    expect(paymentMocks.previewUpgrade).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: /Confirm, 4 seats/ }));

    await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
    expect(paymentMocks.reduceTeamSeats).toHaveBeenCalledWith({
      organizationId: 'org-1',
      seats: 4,
      prorationDate: 1_700_000_000,
    });
    expect(screen.getByText('Credit toward next invoice')).toBeInTheDocument();
  });

  it('says why a reduction below the seats in use was refused', async () => {
    paymentMocks.previewSeatReduction.mockRejectedValueOnce(
      new Error('4 seats are in use, counting members and pending invitations.'),
    );

    render(
      <UpgradeConfirmDialog
        request={{
          plan: 'team',
          billingInterval: 'monthly',
          seats: 3,
          seatReduction: { organizationId: 'org-1' },
        }}
        onCancel={vi.fn()}
        onConfirmed={vi.fn()}
      />,
    );

    expect(await screen.findByText(/seats are in use/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled();
  });
});
