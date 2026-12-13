import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type MockSubscription = {
  tier: string;
  status: string;
  current_period_end?: number | null;
  cancel_at_period_end?: boolean;
  subscription_source?: string;
} | null;

const billingState = vi.hoisted(() => ({
  subscription: { tier: 'pro', status: 'active' } as MockSubscription,
  refreshUser: vi.fn(async () => {}),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: typeof billingState) => unknown) => selector(billingState),
}));

const planChange = vi.hoisted(() => ({ fetchPlanChangeState: vi.fn() }));
vi.mock('@features/billing/services/billing-account', () => planChange);

import { UpgradeWelcome } from './UpgradeWelcome';
import { getBillingPlanPricing } from '@agiworkforce/types';

const PLAN_LABEL = {
  max_15x: getBillingPlanPricing('max_15x').label,
} as const;

const PERIOD_END_UNIX = Math.floor(Date.UTC(2026, 8, 14) / 1000);

describe('UpgradeWelcome', () => {
  beforeEach(() => {
    billingState.subscription = { tier: 'pro', status: 'active' };
    billingState.refreshUser.mockClear();
    planChange.fetchPlanChangeState.mockReset();
    planChange.fetchPlanChangeState.mockRejectedValue(new Error('unavailable'));
  });

  it('does not mistake the previous paid tier for the checkout target', () => {
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="max_15x" />);

    expect(screen.getByRole('heading', { name: 'Payment received.' })).toBeInTheDocument();
    expect(screen.getByText(`Activating your ${PLAN_LABEL.max_15x} plan…`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /all set/i })).toBeNull();
    unmount();
  });

  it('requires the exact target to have an entitled status before claiming activation', () => {
    billingState.subscription = { tier: 'max_15x', status: 'canceled' };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="max_15x" />);

    expect(screen.getByText(`Activating your ${PLAN_LABEL.max_15x} plan…`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /all set/i })).toBeNull();
    unmount();
  });

  it('confirms only after the exact checkout target is active, and names the plan beside it', () => {
    billingState.subscription = { tier: 'max_15x', status: 'active' };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="max_15x" />);

    expect(screen.getByRole('heading', { name: /all set/i })).toBeInTheDocument();
    expect(screen.getByText(`${PLAN_LABEL.max_15x}`)).toBeInTheDocument();
    expect(screen.getByText('$200/month')).toBeInTheDocument();
    expect(screen.queryByText(/Activating your/i)).toBeNull();
    expect(billingState.refreshUser).not.toHaveBeenCalled();
    unmount();
  });

  it('says a period that will not renew "ends" rather than "renews"', () => {
    billingState.subscription = {
      tier: 'basic',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: true,
    };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="basic" />);

    expect(screen.getByText(/^ends /)).toBeInTheDocument();
    expect(screen.queryByText(/^renews /)).toBeNull();
    unmount();
  });

  it('omits the renewal line entirely when no period end is known', () => {
    billingState.subscription = { tier: 'basic', status: 'active', current_period_end: null };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="basic" />);

    expect(screen.getByRole('heading', { name: /all set/i })).toBeInTheDocument();
    expect(screen.queryByText(/renews|ends/i)).toBeNull();
    unmount();
  });

  it('says a card-billed plan renews on its period end', () => {
    billingState.subscription = {
      tier: 'basic',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
      subscription_source: 'stripe',
    };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="basic" />);

    expect(screen.getByText(/^renews /)).toBeInTheDocument();
    unmount();
  });

  it('prints no renewal wording and no date for a plan given without a purchase', () => {
    billingState.subscription = {
      tier: 'basic',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
      subscription_source: 'manual',
    };
    const { unmount } = render(<UpgradeWelcome checkoutState="confirmed" expectedPlan="basic" />);

    expect(screen.getByRole('heading', { name: /all set/i })).toBeInTheDocument();
    expect(screen.queryByText(/renews|ends|2026/i)).toBeNull();
    unmount();
  });

  it('shows the subscription total and cadence for a yearly multi-seat purchase, not the monthly catalog price', async () => {
    billingState.subscription = { tier: 'team', status: 'active' };
    planChange.fetchPlanChangeState.mockResolvedValue({
      plan: 'team',
      price: { amountCents: 72000, currency: 'usd', interval: 'yearly' },
    });
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="team" />);

    expect(await screen.findByText('$720/year')).toBeInTheDocument();
    expect(screen.queryByText(/\/month/)).toBeNull();
    unmount();
  });

  it('does not print a per-seat monthly catalog price before the subscription is read', async () => {
    billingState.subscription = { tier: 'team', status: 'active' };
    const { unmount } = render(<UpgradeWelcome checkoutState="paid" expectedPlan="team" />);

    await waitFor(() => expect(planChange.fetchPlanChangeState).toHaveBeenCalled());
    expect(screen.queryByText(/\/month|\/year/)).toBeNull();
    unmount();
  });
});
