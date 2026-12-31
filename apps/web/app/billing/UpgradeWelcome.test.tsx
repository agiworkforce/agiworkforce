import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type MockSubscription = {
  tier: string;
  status: string;
  current_period_end?: number | null;
  cancel_at_period_end?: boolean;
  subscription_source?: string;
} | null;

const billingState = vi.hoisted(() => ({
  subscription: { tier: 'premium', status: 'active' } as MockSubscription,
  initialized: true,
  refreshUser: vi.fn(async () => {}),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: typeof billingState) => unknown) => selector(billingState),
}));

const planChange = vi.hoisted(() => ({ fetchPlanChangeState: vi.fn(), resyncPaidPlan: vi.fn() }));
vi.mock('@features/billing/services/billing-account', () => planChange);

const payments = vi.hoisted(() => ({ fetchSavedPaymentMethods: vi.fn() }));
vi.mock('@features/billing/services/stripe-payments', () => payments);

const motion = vi.hoisted(() => ({ reduced: true as boolean | null }));
vi.mock('@shared/hooks/useReducedMotionFlag', () => ({
  useReducedMotionFlag: () => motion.reduced,
}));

import { UpgradeWelcome } from './UpgradeWelcome';
import {
  BILLING_PLAN_PRODUCT_LIMITS,
  CLOUD_CODE_PAGE_ROUTE,
  PRODUCT_NAMES,
  getBillingPlanPricing,
} from '@agiworkforce/types';

const PLAN_LABEL = {
  premium: getBillingPlanPricing('premium').label,
  ultra: getBillingPlanPricing('ultra').label,
} as const;

const PERIOD_END_UNIX = Math.floor(Date.UTC(2026, 8, 14) / 1000);
const SESSION = 'cs_test_welcome_1';
const CELEBRATED_SESSION_KEY = 'agi.billing.welcomeCelebrated';

function receiptValue(term: string): string | null {
  const dl = screen.getByLabelText('Your subscription');
  const dt = within(dl)
    .queryAllByRole('term')
    .find((node) => node.textContent === term);
  return dt?.nextElementSibling?.textContent ?? null;
}

function welcomeRoot(): HTMLElement {
  return document.getElementById('main-content') as HTMLElement;
}

describe('UpgradeWelcome', () => {
  beforeEach(() => {
    billingState.subscription = { tier: 'premium', status: 'active' };
    billingState.initialized = true;
    billingState.refreshUser.mockClear();
    planChange.fetchPlanChangeState.mockReset();
    planChange.fetchPlanChangeState.mockRejectedValue(new Error('unavailable'));
    planChange.resyncPaidPlan.mockReset();
    payments.fetchSavedPaymentMethods.mockReset();
    payments.fetchSavedPaymentMethods.mockRejectedValue(new Error('unavailable'));
    motion.reduced = true;
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('does not mistake the previous paid tier for the checkout target', () => {
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="ultra" sessionId={SESSION} />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
    expect(screen.getByText(`Activating your ${PLAN_LABEL.ultra} plan…`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /welcome to/i })).toBeNull();
    unmount();
  });

  it('requires the exact target to have an entitled status before claiming activation', () => {
    billingState.subscription = { tier: 'ultra', status: 'canceled' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="ultra" sessionId={SESSION} />,
    );

    expect(screen.getByText(`Activating your ${PLAN_LABEL.ultra} plan…`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /welcome to/i })).toBeNull();
    unmount();
  });

  it('shows one heading, a loading status and no price or dates while activating', () => {
    billingState.subscription = { tier: 'free', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="confirmed" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Checkout confirmed' })).toBeVisible();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.queryByText(/confirming/i)).toBeNull();
    expect(receiptValue('Plan')).toBe(PLAN_LABEL.premium);
    expect(screen.queryByText(/\/month/)).toBeNull();
    expect(screen.getByRole('link', { name: 'Start chatting' })).toHaveAttribute('href', '/chat');
    expect(screen.getByRole('link', { name: `Try ${PRODUCT_NAMES.code}` })).toHaveAttribute(
      'tabindex',
      '-1',
    );
    unmount();
  });

  it('points to billing, not chat, once activation takes longer than it should', () => {
    vi.useFakeTimers();
    billingState.subscription = { tier: 'free', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    act(() => {
      vi.advanceTimersByTime(32_000);
    });

    expect(
      screen.getByText(
        `Your ${PLAN_LABEL.premium} plan has not activated yet. Check its status in billing before you buy again.`,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/charged/i)).toBeNull();
    expect(welcomeRoot()).toHaveAttribute('data-phase', 'timedOut');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole('status')).toBeNull();
    const billing = screen.getAllByRole('link', { name: 'View billing' });
    expect(billing).toHaveLength(1);
    expect(billing[0]).toHaveAttribute('href', '/settings/billing');
    expect(screen.queryByRole('link', { name: 'Start chatting' })).toBeNull();
    expect(billingState.refreshUser).toHaveBeenCalled();
    unmount();
  });

  describe('once activation takes longer than it should', () => {
    function renderTimedOut() {
      vi.useFakeTimers();
      billingState.subscription = { tier: 'free', status: 'active' };
      const page = (
        <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />
      );
      const view = render(page);
      act(() => {
        vi.advanceTimersByTime(32_000);
      });
      vi.useRealTimers();
      billingState.refreshUser.mockClear();
      return { ...view, update: () => view.rerender(page) };
    }

    it('offers to check again and a way to a person, beside the billing link', () => {
      const { unmount } = renderTimedOut();
      expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
      expect(screen.getByRole('link', { name: 'Message support' })).toHaveAttribute(
        'href',
        '/support',
      );
      unmount();
    });

    it('moves to the welcome when the check finds the payment', async () => {
      const { unmount, update } = renderTimedOut();
      planChange.resyncPaidPlan.mockResolvedValue({
        kind: 'applied',
        code: null,
        message: 'Your plan is active.',
      });
      billingState.refreshUser.mockImplementationOnce(async () => {
        billingState.subscription = { tier: 'premium', status: 'active' };
      });

      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      await waitFor(() => expect(billingState.refreshUser).toHaveBeenCalledOnce());
      update();
      expect(
        screen.getByRole('heading', { level: 1, name: `Welcome to ${PLAN_LABEL.premium}` }),
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Check again' })).toBeNull();
      unmount();
    });

    it('checks once at a time and shows why the plan is not on yet', async () => {
      const { unmount } = renderTimedOut();
      let answer: (value: unknown) => void = () => undefined;
      planChange.resyncPaidPlan.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      const busy = screen.getByRole('button', { name: 'Checking…' });
      expect(busy).toBeDisabled();
      fireEvent.click(busy);
      expect(planChange.resyncPaidPlan).toHaveBeenCalledOnce();

      await act(async () => {
        answer({
          kind: 'refused',
          code: 'payment_processing',
          message: 'Your bank is still processing the payment.',
        });
      });
      expect(screen.getByText('Your bank is still processing the payment.')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
      unmount();
    });

    it('says so when the check itself fails, and can be tried again', async () => {
      const { unmount } = renderTimedOut();
      planChange.resyncPaidPlan.mockRejectedValue(new Error('fetch failed: ECONNREFUSED'));
      fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
      await screen.findByText(
        /Couldn['’]t check your payment\. Nothing changed\. Try again in a minute\./,
      );
      expect(screen.queryByText(/ECONNREFUSED/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
      unmount();
    });
  });

  it('hides everything until the account has been read, so a reload never flashes "activating"', () => {
    billingState.subscription = null;
    billingState.initialized = false;
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(welcomeRoot()).toHaveAttribute('data-phase', 'loading');
    expect(screen.getByRole('status')).toBeInTheDocument();
    unmount();
  });

  it('keeps the activating heading, lede and spinner until the welcome plays, then swaps them', async () => {
    motion.reduced = false;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    planChange.fetchPlanChangeState.mockReturnValue(new Promise(() => {}));
    payments.fetchSavedPaymentMethods.mockReturnValue(new Promise(() => {}));
    billingState.subscription = { tier: 'free', status: 'active' };
    const view = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );
    expect(welcomeRoot()).toHaveAttribute('data-entry', 'promote');

    billingState.subscription = { tier: 'premium', status: 'active' };
    view.rerender(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(welcomeRoot()).toHaveAttribute('data-phase', 'active');
    expect(welcomeRoot()).toHaveAttribute('data-reveal', 'pre');
    expect(screen.getByRole('heading', { level: 1, name: 'Payment received' })).toBeInTheDocument();
    expect(screen.getByText(`Activating your ${PLAN_LABEL.premium} plan…`)).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(receiptValue('Plan')).toBe(PLAN_LABEL.premium);

    await waitFor(
      () =>
        expect(
          screen.getByRole('heading', { level: 1, name: `Welcome to ${PLAN_LABEL.premium}` }),
        ).toBeInTheDocument(),
      { timeout: 3_000 },
    );
    await waitFor(() => expect(welcomeRoot()).toHaveAttribute('data-reveal', 'play'));
    expect(screen.queryByRole('status')).toBeNull();
    await waitFor(() => expect(welcomeRoot()).not.toHaveAttribute('data-reveal'), {
      timeout: 4_000,
    });
    expect(document.querySelector('.uw-mark-spinner')).toBeNull();
    expect(screen.queryByText(/Activating your/)).toBeNull();
    expect(receiptValue('Plan')).toMatch(new RegExp(`^${PLAN_LABEL.premium}, \\$\\d+/month$`));
    view.unmount();
  });

  it('confirms only after the exact checkout target is active, and names the plan beside it', () => {
    billingState.subscription = { tier: 'ultra', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="ultra" sessionId={SESSION} />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: `Welcome to ${PLAN_LABEL.ultra}` }),
    ).toBeInTheDocument();
    expect(receiptValue('Plan')).toBe(`${PLAN_LABEL.ultra}, $200/month`);
    expect(screen.queryByText(/Activating your/i)).toBeNull();
    expect(billingState.refreshUser).not.toHaveBeenCalled();
    unmount();
  });

  it('says a period that will not renew "ends" rather than "renews"', () => {
    billingState.subscription = {
      tier: 'premium',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: true,
    };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(receiptValue('Ends')).toMatch(/2026/);
    expect(receiptValue('Renews')).toBeNull();
    unmount();
  });

  it('omits the renewal line entirely when no period end is known', () => {
    billingState.subscription = { tier: 'premium', status: 'active', current_period_end: null };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(screen.getByRole('heading', { level: 1, name: /welcome to/i })).toBeInTheDocument();
    expect(screen.queryByText(/renews|ends/i)).toBeNull();
    unmount();
  });

  it('says a card-billed plan renews on its period end', () => {
    billingState.subscription = {
      tier: 'premium',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
      subscription_source: 'stripe',
    };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(receiptValue('Renews')).toMatch(/2026/);
    unmount();
  });

  it('prints no renewal wording and no date for a plan given without a purchase', () => {
    billingState.subscription = {
      tier: 'premium',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
      subscription_source: 'manual',
    };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="confirmed" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(screen.getByRole('heading', { level: 1, name: /welcome to/i })).toBeInTheDocument();
    expect(screen.queryByText(/renews|ends|2026/i)).toBeNull();
    unmount();
  });

  it('shows the subscription total and cadence for a yearly multi-seat purchase, not the monthly catalog price', async () => {
    billingState.subscription = { tier: 'team', status: 'active' };
    planChange.fetchPlanChangeState.mockResolvedValue({
      plan: 'team',
      price: { amountCents: 72000, currency: 'usd', interval: 'yearly' },
    });
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="team" sessionId={SESSION} />,
    );

    await waitFor(() => expect(receiptValue('Plan')).toMatch(/\$720\/year$/));
    expect(screen.queryByText(/\/month/)).toBeNull();
    unmount();
  });

  it('does not print a per-seat monthly catalog price before the subscription is read', async () => {
    billingState.subscription = { tier: 'team', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="team" sessionId={SESSION} />,
    );

    await waitFor(() => expect(planChange.fetchPlanChangeState).toHaveBeenCalled());
    expect(screen.queryByText(/\/month|\/year/)).toBeNull();
    unmount();
  });

  it('names the card Stripe charges, and leaves the line out when it cannot be read', async () => {
    billingState.subscription = { tier: 'premium', status: 'active' };
    payments.fetchSavedPaymentMethods.mockResolvedValue([
      { id: 'pm_1', type: 'card', isDefault: false, card: { brand: 'mastercard', last4: '4444' } },
      { id: 'pm_2', type: 'card', isDefault: true, card: { brand: 'visa', last4: '4242' } },
    ]);
    const first = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );
    await waitFor(() => expect(receiptValue('Paid with')).toBe('Visa ending in 4242'));
    first.unmount();

    payments.fetchSavedPaymentMethods.mockRejectedValue(new Error('unavailable'));
    const second = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );
    await waitFor(() => expect(payments.fetchSavedPaymentMethods).toHaveBeenCalledTimes(2));
    expect(receiptValue('Paid with')).toBeNull();
    second.unmount();
  });

  it('lists what the plan adds from the catalog, with "Try it" only where a page opens it', () => {
    billingState.subscription = { tier: 'premium', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    const panel = screen.getByRole('region', { name: 'What your plan adds' });
    expect(
      within(panel).getByText(
        `Up to ${BILLING_PLAN_PRODUCT_LIMITS.premium.monthlyDeepResearch} reports a month.`,
      ),
    ).toBeInTheDocument();
    expect(within(panel).queryByText(/Connectors|Remote Control/)).toBeNull();
    const tryLinks = within(panel).getAllByRole('link', { name: /^Try / });
    expect(tryLinks.map((link) => link.getAttribute('href'))).toEqual([
      CLOUD_CODE_PAGE_ROUTE,
      '/chat/schedules',
    ]);
    expect(within(panel).getByRole('link', { name: 'View billing' })).toHaveAttribute(
      'href',
      '/settings/billing',
    );
    expect(screen.getAllByRole('link', { name: 'Start chatting' })).toHaveLength(1);
    unmount();
  });

  it('says what else each plan includes after the tiles', () => {
    for (const tier of ['premium', 'ultra'] as const) {
      billingState.subscription = { tier, status: 'active' };
      const welcome = render(
        <UpgradeWelcome checkoutState="paid" expectedPlan={tier} sessionId={SESSION} />,
      );
      expect(screen.getByText(/Also included/)).toBeInTheDocument();
      welcome.unmount();
    }
  });

  it('shows the final state at once under reduced motion', () => {
    billingState.subscription = { tier: 'premium', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(welcomeRoot()).not.toHaveAttribute('data-reveal');
    unmount();
  });

  it('plays the welcome once per checkout session and never again on reload', async () => {
    motion.reduced = false;
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    billingState.subscription = { tier: 'premium', status: 'active' };
    const first = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    await waitFor(() => expect(welcomeRoot()).toHaveAttribute('data-reveal', 'play'));
    expect(window.localStorage.getItem(CELEBRATED_SESSION_KEY)).toBe(SESSION);
    await waitFor(() => expect(getContext).toHaveBeenCalledWith('2d'), { timeout: 2_000 });
    await waitFor(() => expect(welcomeRoot()).not.toHaveAttribute('data-reveal'), {
      timeout: 4_000,
    });
    first.unmount();

    const reload = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );
    await waitFor(() => expect(welcomeRoot()).not.toHaveAttribute('data-reveal'));
    reload.unmount();
  });

  it('keeps the welcome hidden until it knows whether to play it', () => {
    motion.reduced = null;
    billingState.subscription = { tier: 'premium', status: 'active' };
    const { unmount } = render(
      <UpgradeWelcome checkoutState="paid" expectedPlan="premium" sessionId={SESSION} />,
    );

    expect(welcomeRoot()).toHaveAttribute('data-reveal', 'pre');
    unmount();
  });
});
