import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SubscriptionPlan } from '@shared/stores/web-auth-store';

const checkoutMocks = vi.hoisted(() => ({
  upgradeToPremiumPlan: vi.fn(async () => undefined),
  upgradeToMaxPlan: vi.fn(async () => undefined),
  upgradeToUltraPlan: vi.fn(async () => undefined),
}));

const waitlistMocks = vi.hoisted(() => ({
  resolveStatus: vi.fn(),
}));

const toastMocks = vi.hoisted(() => ({
  loading: vi.fn(() => 'toast'),
  dismiss: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: toastMocks }));
vi.mock('@features/billing/services/stripe-payments', async (importOriginal) => ({
  ...(await importOriginal<StripePaymentsModule>()),
  ...checkoutMocks,
}));
vi.mock('@features/billing/hooks/use-upgrade-waitlist', () => ({
  resolveUpgradeWaitlistStatus: waitlistMocks.resolveStatus,
  useUpgradeWaitlistStatus: vi.fn(),
}));
vi.mock('@/features/chat/components/dialogs/UpgradePlanDialog', () => ({
  UpgradePlanDialog: ({
    open,
    onOpenChange,
    reason,
    waitlistApplies,
    onUpgrade,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    reason?: string | null;
    waitlistApplies?: boolean;
    onUpgrade: (plan: 'premium', action: 'checkout' | 'join-waitlist' | 'open-waitlist') => void;
  }) =>
    open ? (
      <div data-testid="plan-dialog" data-waitlist-applies={String(waitlistApplies)}>
        {reason ? <p data-testid="plan-dialog-reason">{reason}</p> : null}
        <button type="button" onClick={() => onOpenChange(false)}>
          Close plans
        </button>
        <button type="button" onClick={() => onUpgrade('premium', 'checkout')}>
          Upgrade to Premium
        </button>
        <button type="button" onClick={() => onUpgrade('premium', 'join-waitlist')}>
          Join the Premium waitlist
        </button>
        <button type="button" onClick={() => onUpgrade('premium', 'open-waitlist')}>
          Enter access code for Premium
        </button>
      </div>
    ) : null,
}));
vi.mock('@features/billing/components/UpgradeConfirmDialog', () => ({
  UpgradeConfirmDialog: ({ request }: { request: { plan: string } | null }) =>
    request ? <div>{`Confirm ${request.plan}`}</div> : null,
}));
vi.mock('@features/billing/components/UpgradeWaitlistDialog', () => ({
  UpgradeWaitlistDialog: ({
    request,
    joinOnOpen,
  }: {
    request: { plan: string } | null;
    joinOnOpen?: boolean;
  }) =>
    request ? (
      <div>{`Waitlist for ${request.plan}${joinOnOpen ? ', joining on open' : ''}`}</div>
    ) : null,
  UpgradeWaitlistPanel: () => null,
}));

import {
  AgeConfirmationRequiredError,
  UpgradeAccessRequiredError,
} from '@features/billing/services/stripe-payments';
import { useUpgradePlanFlow } from './useUpgradePlanFlow';

type StripePaymentsModule = typeof import('@features/billing/services/stripe-payments');

const user = { id: 'user-1', email: 'ada@example.com' };

const openSettings = vi.fn();

function Harness({ subscription }: { subscription: SubscriptionPlan | null }) {
  const { openUpgradeDialog, upgradeDialogs } = useUpgradePlanFlow({
    user,
    subscription,
    currentTier: subscription?.tier ?? 'free',
    billingPolicyReady: true,
    openSettings,
  });
  return (
    <>
      <button type="button" onClick={() => openUpgradeDialog()}>
        Upgrade
      </button>
      <button
        type="button"
        onClick={() => openUpgradeDialog(null, { reason: 'Work is for multi-step tasks.' })}
      >
        Upgrade for Work
      </button>
      {upgradeDialogs}
    </>
  );
}

const FREE: SubscriptionPlan = {
  tier: 'free',
  display_name: 'Free',
  status: 'active',
  current_period_end: null,
  plan_name: 'Free',
};

function pickPremium(card = 'Upgrade to Premium', subscription: SubscriptionPlan | null = FREE) {
  render(<Harness subscription={subscription} />);
  fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));
  fireEvent.click(screen.getByRole('button', { name: card }));
}

describe('useUpgradePlanFlow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['manual', 'apple', 'google'] as const)(
    'opens Billing, which names the owner, in place of plan cards for a %s plan',
    (source) => {
      render(<Harness subscription={{ ...FREE, tier: 'premium', subscription_source: source }} />);
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

      expect(openSettings).toHaveBeenCalledWith('billing');
      expect(screen.queryByTestId('plan-dialog')).toBeNull();
    },
  );

  it.each(['past_due', 'paused'])(
    'opens Billing for a store plan that may not be used while it is %s',
    (status) => {
      const plan = { ...FREE, billing_tier: 'premium' as const, status };
      render(<Harness subscription={{ ...plan, subscription_source: 'google' }} />);
      fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

      expect(openSettings).toHaveBeenCalledWith('billing');
      expect(screen.queryByTestId('plan-dialog')).toBeNull();
    },
  );

  it('sends an account that redeemed an access code straight to checkout', async () => {
    pickPremium('Upgrade to Premium');

    await waitFor(() => expect(checkoutMocks.upgradeToPremiumPlan).toHaveBeenCalledWith());
    expect(screen.queryByText(/Waitlist for premium/)).toBeNull();
  });

  it('joins the waitlist the plan card names, in the shared waitlist dialog', async () => {
    pickPremium('Join the Premium waitlist');

    expect(await screen.findByText('Waitlist for premium, joining on open')).toBeVisible();
    expect(checkoutMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
  });

  it('opens a plan the account already joined without joining it again', async () => {
    pickPremium('Enter access code for Premium');

    expect(await screen.findByText('Waitlist for premium')).toBeVisible();
    expect(checkoutMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
  });

  it('does what the card said without reading upgrade access a second time', async () => {
    waitlistMocks.resolveStatus.mockResolvedValue(null);

    pickPremium('Upgrade to Premium');
    await waitFor(() => expect(checkoutMocks.upgradeToPremiumPlan).toHaveBeenCalledTimes(1));
    cleanup();
    pickPremium('Join the Premium waitlist');
    expect(await screen.findByText('Waitlist for premium, joining on open')).toBeVisible();

    expect(waitlistMocks.resolveStatus).not.toHaveBeenCalled();
    expect(checkoutMocks.upgradeToPremiumPlan).toHaveBeenCalledTimes(1);
  });

  it('opens the waitlist without joining when checkout says upgrade access is required', async () => {
    checkoutMocks.upgradeToPremiumPlan.mockRejectedValueOnce(
      new UpgradeAccessRequiredError(
        'Paid upgrades are opening in stages. Join the waitlist or enter an access code to continue.',
      ),
    );

    pickPremium('Upgrade to Premium');

    expect(await screen.findByText('Waitlist for premium')).toBeVisible();
    expect(screen.queryByText('Waitlist for premium, joining on open')).toBeNull();
    expect(toastMocks.error).not.toHaveBeenCalled();
  });

  it('sends an account without an age decision to confirm it, not to a toast with a URL', async () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { pathname: '/chat', search: '?x=1', assign },
    });
    try {
      checkoutMocks.upgradeToPremiumPlan.mockRejectedValueOnce(
        new AgeConfirmationRequiredError('Confirm your age: https://example.test/login/complete'),
      );

      pickPremium('Upgrade to Premium');

      await waitFor(() =>
        expect(assign).toHaveBeenCalledWith('/login/complete?redirectTo=%2Fchat%3Fx%3D1'),
      );
      expect(toastMocks.error).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });

  it('reports any other checkout failure and opens no waitlist', async () => {
    checkoutMocks.upgradeToPremiumPlan.mockRejectedValueOnce(new Error('Checkout is unavailable.'));

    pickPremium('Upgrade to Premium');

    await waitFor(() => expect(toastMocks.error).toHaveBeenCalledWith('Checkout is unavailable.'));
    expect(screen.queryByText(/Waitlist for premium/)).toBeNull();
  });

  it('lets the plan dialog weigh the waitlist for an account without a paid plan', () => {
    render(<Harness subscription={FREE} />);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

    expect(screen.getByTestId('plan-dialog')).toHaveAttribute('data-waitlist-applies', 'true');
  });

  it('never puts a paying subscriber through the waitlist', async () => {
    pickPremium('Upgrade to Premium', {
      ...FREE,
      tier: 'premium',
      display_name: 'Premium',
      plan_name: 'Premium',
      subscription_source: 'stripe',
    });

    expect(await screen.findByText('Confirm premium')).toBeVisible();
    expect(waitlistMocks.resolveStatus).not.toHaveBeenCalled();
  });

  it('tells the plan dialog the waitlist never applies to a paying subscriber', () => {
    render(
      <Harness
        subscription={{
          ...FREE,
          tier: 'premium',
          display_name: 'Premium',
          plan_name: 'Premium',
          subscription_source: 'stripe',
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

    expect(screen.getByTestId('plan-dialog')).toHaveAttribute('data-waitlist-applies', 'false');
  });

  it('hands the reason a caller gives to the plan dialog, and none on a plain open', () => {
    render(<Harness subscription={FREE} />);

    fireEvent.click(screen.getByRole('button', { name: 'Upgrade for Work' }));
    expect(screen.getByTestId('plan-dialog-reason')).toHaveTextContent(
      'Work is for multi-step tasks.',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close plans' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade' }));

    expect(screen.getByTestId('plan-dialog')).toBeVisible();
    expect(screen.queryByTestId('plan-dialog-reason')).toBeNull();
  });
});
