import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MeOwnSubscription } from '@agiworkforce/cloud-contracts';
import {
  COMPANY_SITE_NAME,
  getBillingPlanPricing,
  getPlanCreditAllowance,
} from '@agiworkforce/types';

const billingMocks = vi.hoisted(() => ({
  openBillingPortal: vi.fn(),
  startTopUpCheckout: vi.fn(),
}));

vi.mock('@/features/billing/services/stripe-payments', () => billingMocks);
vi.mock('@shared/components/ServiceNotices', () => ({
  ServiceNotices: ({ scope }: { scope: string }) => (
    <div data-testid="service-notices" data-scope={scope} />
  ),
}));

const upgradeWaitlist = vi.hoisted(() => ({
  status: null as null | {
    joinedPlans: string[];
    upgradeGateEnabled: boolean;
    accessGranted: boolean;
  },
  checking: false,
}));

vi.mock('@/features/billing/hooks/use-upgrade-waitlist', () => ({
  resolveUpgradeWaitlistStatus: vi.fn(),
  useUpgradeWaitlistStatus: () => ({
    status: upgradeWaitlist.status,
    checking: upgradeWaitlist.checking,
    recordJoined: vi.fn(),
    recordAccessGranted: vi.fn(),
  }),
}));

interface MockSubscription {
  tier: string;
  display_name: string;
  status: string;
  current_period_end: number | null;
  subscription_source?: string;
  billing_owner?: string;
  cancel_at_period_end?: boolean;
  own_subscription?: MeOwnSubscription;
}

const PLAN_LABEL = {
  max: getBillingPlanPricing('max').label,
  premium: getBillingPlanPricing('premium').label,
} as const;

let mockSubscription: MockSubscription = {
  tier: 'premium',
  display_name: `${PLAN_LABEL.premium}`,
  status: 'active',
  current_period_end: 1_800_000_000,
};
let mockBillingInitialized = true;
let mockBillingLoading = false;
let mockBillingError: string | null = null;
const mockRefreshUser = vi.fn();

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      subscription: mockSubscription,
      initialized: mockBillingInitialized,
      isLoading: mockBillingLoading,
      error: mockBillingError,
      refreshUser: mockRefreshUser,
      creditBalance_cents: 1_200,
      dailyUsage_cents: 300,
      dailyLimit_cents: 500,
    }),
}));

import { BillingSection } from '../BillingSection';
const originalFetch = global.fetch;

beforeEach(() => {
  vi.clearAllMocks();
  mockSubscription = {
    tier: 'premium',
    display_name: `${PLAN_LABEL.premium}`,
    status: 'active',
    current_period_end: 1_800_000_000,
    subscription_source: 'stripe',
  };
  mockBillingInitialized = true;
  mockBillingLoading = false;
  mockBillingError = null;
  upgradeWaitlist.status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: false };
  upgradeWaitlist.checking = false;
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe('BillingSection', () => {
  it('does not present an unhydrated account as Free', () => {
    mockBillingInitialized = false;
    mockBillingLoading = true;
    global.fetch = vi.fn();

    render(<BillingSection />);

    expect(screen.getByText('Loading your billing account…')).toBeTruthy();
    expect(screen.queryByText('Free plan')).toBeNull();
  });

  it('shows billing service notices on the billing page, where a billing outage is scoped', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
    expect(screen.getByRole('heading', { name: 'Billing' }).closest('[lang]')).toHaveAttribute(
      'lang',
      'en',
    );
  });

  it('keeps billing trouble off a Free account whose only upgrade is the waitlist', () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
    };
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Free plan')).toBeVisible();
    expect(screen.queryByTestId('service-notices')).toBeNull();
  });

  it('shows billing trouble to a Free account that can go to checkout', () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
    };
    upgradeWaitlist.status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: true };
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
  });

  it('shows billing trouble to a Free account whose upgrade access was never read, once the read is over', () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
    };
    upgradeWaitlist.status = null;
    upgradeWaitlist.checking = true;
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    const view = render(<BillingSection />);
    expect(screen.queryByTestId('service-notices')).toBeNull();

    upgradeWaitlist.checking = false;
    view.rerender(<BillingSection />);
    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
  });

  it('names what Premium gives over Free and no private ledger values', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    const multiple =
      getPlanCreditAllowance('premium').monthly / getPlanCreditAllowance('free').monthly;
    expect(multiple).toBeGreaterThan(1);
    expect(screen.getByText(new RegExp(`${multiple}x more usage than`))).toBeInTheDocument();
    expect(screen.queryByText('Credit balance')).toBeNull();
    expect(screen.queryByText("Today's usage")).toBeNull();
    expect(screen.queryByText('$12.00')).toBeNull();
    expect(screen.queryByText('$3.00')).toBeNull();
  });

  // BIZ-044: the billing owner is one of the diagnostics a customer must be
  // able to read for themselves. It also decides which management control is
  // real: /api/portal can only open a session for a Stripe-billed row.
  it('names the billing owner and keeps the Stripe portal for a Stripe-billed plan', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Billed through')).toBeTruthy();
    expect(screen.getByText('AGI Workforce (card on file)')).toBeTruthy();
    expect(screen.getByText('Manage billing')).toBeTruthy();
  });

  it('sends an App Store-billed plan to Apple instead of the Stripe portal', () => {
    mockSubscription.subscription_source = 'apple';
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    global.fetch = fetchMock;

    render(<BillingSection />);

    expect(screen.getByText('the Apple App Store')).toBeTruthy();

    const manage = screen.getByText('Manage in the App Store') as HTMLAnchorElement;
    expect(manage.getAttribute('href')).toBe('https://apps.apple.com/account/subscriptions');

    // The Stripe-only controls are gone: the portal button, and the card row
    // that would render "No card on file" for a card Apple holds.
    expect(screen.queryByText('Manage billing')).toBeNull();
    expect(screen.queryByText('No card on file')).toBeNull();
    expect(screen.queryByText('Add payment method')).toBeNull();
    expect(screen.queryByText('Adjust plan')).toBeNull();
    expect(
      screen.getByText(
        'Change or cancel this subscription with Apple before starting web billing.',
      ),
    ).toBeTruthy();

    // No Stripe round-trips for an account with no Stripe customer, but the
    // credit ledger still applies to it (usage debits happen regardless of
    // who bills the subscription), so credit-history is the one call an
    // Apple-billed account does make.
    expect(fetchMock).not.toHaveBeenCalledWith('/api/billing/payment-methods', expect.anything());
    expect(fetchMock).not.toHaveBeenCalledWith('/api/billing/invoices', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('/api/billing/credit-history', {
      credentials: 'include',
    });
  });

  it('sends a Play-billed plan to Google and says where receipts live', () => {
    mockSubscription.subscription_source = 'google';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Google Play')).toBeTruthy();
    const manage = screen.getByText('Manage on Google Play') as HTMLAnchorElement;
    expect(manage.getAttribute('href')).toBe('https://play.google.com/store/account/subscriptions');
    expect(screen.getByText('Google Play issues the receipts for this plan.')).toBeTruthy();
  });

  // BIZ-020: the Price row reads `subscription.tier` at runtime, so a negotiated
  // Enterprise entitlement lands here. The catalog holds no amount for it, and
  // the previous `monthlyPriceUsd > 0` guard silently dropped the row rather
  // than saying why, leaving a paying contract customer with no price state at
  // all. It must name the contract, and it must never print a dollar figure the
  // catalog does not have.
  it('states contract pricing for an Enterprise plan instead of an amount', () => {
    mockSubscription = {
      tier: 'enterprise',
      display_name: 'Enterprise',
      status: 'active',
      current_period_end: 1_800_000_000,
      subscription_source: 'manual',
    };
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Price')).toBeTruthy();
    expect(screen.getByText('Custom, set by your contract')).toBeTruthy();
    expect(screen.queryByText('$0/mo')).toBeNull();
    expect(screen.queryByText('Free')).toBeNull();
  });

  it('prints the published amount for a plan that has one, per seat when it is per seat', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    const { unmount } = render(<BillingSection />);
    expect(screen.getByText('$20/mo')).toBeTruthy();
    unmount();

    mockSubscription = {
      tier: 'team',
      display_name: 'Team',
      status: 'active',
      current_period_end: 1_800_000_000,
      subscription_source: 'stripe',
    };
    render(<BillingSection />);
    expect(screen.getByText('$25/mo per Standard seat, $125/mo per Premium seat')).toBeTruthy();
  });

  it('shows the owner of a team the Team plan and both seat prices, whichever seat the owner holds', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    mockSubscription = {
      tier: 'team_premium',
      display_name: 'Team Premium',
      status: 'active',
      current_period_end: 1_800_000_000,
      subscription_source: 'stripe',
    };

    render(<BillingSection />);

    expect(screen.getByText('$25/mo per Standard seat, $125/mo per Premium seat')).toBeTruthy();
    expect(screen.queryByText('$125/mo per seat')).toBeNull();
    expect(screen.queryByText('Team Premium')).toBeNull();
  });

  const YEARLY_PREMIUM_PRICE = { amountCents: 20_000, currency: 'usd', interval: 'yearly' };
  const MONTHLY_PREMIUM_PRICE = { amountCents: 2_000, currency: 'usd', interval: 'monthly' };
  const YEARLY_PREMIUM_STATE = {
    plan: 'premium',
    status: 'active',
    price: YEARLY_PREMIUM_PRICE,
    periodEnd: '2027-01-15T00:00:00.000Z',
    trialStart: null,
    trialEnd: null,
    cancelAt: null,
    scheduledChange: null,
    downgradeTargets: [],
    downgradeBlock: null,
    cadenceSwitch: { plan: 'premium', price: MONTHLY_PREMIUM_PRICE },
  };

  function planStateFetch(onPost: () => unknown = () => YEARLY_PREMIUM_STATE) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes('/api/billing/downgrade-preview')
        ? ({
            ok: true,
            json: async () => (init?.method === 'POST' ? onPost() : YEARLY_PREMIUM_STATE),
          } as Response)
        : ({ ok: true, json: async () => ({}) } as Response),
    );
  }

  it(`keeps a yearly ${PLAN_LABEL.premium} subscriber on what they bought and says nothing changes`, async () => {
    global.fetch = planStateFetch();

    render(<BillingSection />);

    expect(await screen.findByText('$200/year')).toBeTruthy();
    expect(screen.queryByText('$20/mo')).toBeNull();
    expect(
      screen.getByText(
        `If you already pay yearly for ${PLAN_LABEL.premium}, nothing changes. Your subscription keeps its price and renews yearly until you switch to monthly or cancel. Once you switch to monthly, yearly billing is no longer available for that plan.`,
      ),
    ).toBeTruthy();
  });

  it(`switches a yearly ${PLAN_LABEL.premium} subscriber to monthly billing at renewal after confirming`, async () => {
    const fetchMock = planStateFetch(() => ({
      ...YEARLY_PREMIUM_STATE,
      scheduledChange: {
        plan: 'premium',
        effectiveAt: '2027-01-15T00:00:00.000Z',
        price: MONTHLY_PREMIUM_PRICE,
      },
    }));
    global.fetch = fetchMock;

    render(<BillingSection />);

    fireEvent.click(await screen.findByRole('button', { name: 'Switch to monthly billing' }));
    const confirmation = await screen.findByRole('alertdialog');
    expect(confirmation).toHaveTextContent(
      new RegExp(`yearly billing isn['’]t available for ${PLAN_LABEL.premium}`),
    );
    fireEvent.click(within(confirmation).getByRole('button', { name: 'Switch to monthly' }));

    expect(
      await screen.findByText(
        new RegExp(`Your ${PLAN_LABEL.premium} plan switches to monthly billing on`),
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keep yearly billing' })).toBeTruthy();
    const post = fetchMock.mock.calls.find(
      ([url, init]) => String(url).includes('downgrade-preview') && init?.method === 'POST',
    );
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ plan: 'premium' });
  });

  it('keeps a successful resume when an older plan read settles afterwards', async () => {
    const premiumLabel = getBillingPlanPricing('premium').label;
    mockSubscription.cancel_at_period_end = true;
    let settleRead: (state: unknown) => void = () => undefined;
    const pendingRead = new Promise<unknown>((resolve) => {
      settleRead = resolve;
    });
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes('/api/billing')) {
        return { ok: true, json: async () => ({}) } as Response;
      }
      if (String(input).includes('resume-cancellation')) {
        return { ok: true, json: async () => YEARLY_PREMIUM_STATE } as Response;
      }
      if (String(input).includes('downgrade-preview') && init?.method !== 'POST') {
        return { ok: true, json: async () => pendingRead } as Response;
      }
      return { ok: true, json: async () => ({}) } as Response;
    });

    render(<BillingSection />);

    fireEvent.click(await screen.findByRole('button', { name: `Resume ${premiumLabel}` }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: `Resume ${premiumLabel}` })).toBeNull(),
    );

    settleRead({ ...YEARLY_PREMIUM_STATE, cancelAt: '2027-01-15T00:00:00.000Z' });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.queryByRole('button', { name: `Resume ${premiumLabel}` })).toBeNull();
    expect(screen.queryByText(new RegExp(`Your ${premiumLabel} plan ends on`))).toBeNull();
  });

  it('labels an operator-provisioned plan without inventing Stripe controls', () => {
    mockSubscription.subscription_source = 'manual';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('your organization')).toBeTruthy();
    expect(screen.queryByText('Manage billing')).toBeNull();
    expect(screen.queryByText('Payment')).toBeNull();
    expect(screen.queryByText('Adjust plan')).toBeNull();
    expect(
      screen.getByText(
        'This plan is managed by your organization. Contact an administrator to change it.',
      ),
    ).toBeTruthy();
    // Same distinction as the Apple-billed case above: no Stripe round-trips,
    // but the credit ledger is not Stripe-specific.
    expect(global.fetch).not.toHaveBeenCalledWith(
      '/api/billing/payment-methods',
      expect.anything(),
    );
    expect(global.fetch).not.toHaveBeenCalledWith('/api/billing/invoices', expect.anything());
    expect(global.fetch).toHaveBeenCalledWith('/api/billing/credit-history', {
      credentials: 'include',
    });
  });

  it('tells a personal account whose plan was granted by hand to contact support, not an administrator', () => {
    mockSubscription.subscription_source = 'manual';
    mockSubscription.billing_owner = 'personal';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    const blocked = screen.getByRole('status');
    expect(blocked.textContent).toBe(
      `This plan was set up for your account by ${COMPANY_SITE_NAME}. Contact support to change it.`,
    );
    expect(within(blocked).getByRole('link', { name: 'Contact support' })).toHaveAttribute(
      'href',
      '/support',
    );
    expect(screen.queryByText(/Contact an administrator/)).toBeNull();
    expect(screen.queryByText('your organization')).toBeNull();
    expect(screen.queryByText('Adjust plan')).toBeNull();
  });

  it('keeps the administrator copy for a plan an organization manages', () => {
    mockSubscription.subscription_source = 'manual';
    mockSubscription.billing_owner = 'organization';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(
      screen.getByText(
        'This plan is managed by your organization. Contact an administrator to change it.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('your organization')).toBeTruthy();
  });

  it('offers web plans again after a store-owned subscription is terminal', () => {
    mockSubscription.subscription_source = 'apple';
    mockSubscription.status = 'expired';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Adjust plan')).toBeTruthy();
  });

  it('sells each credit pack at its discounted price and sends the chosen pack to checkout', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    billingMocks.startTopUpCheckout.mockResolvedValue(undefined);

    render(<BillingSection />);

    const packs = within(screen.getByRole('group', { name: 'Credit pack' }));
    expect(packs.getByRole('radio', { name: '800 credits $10' })).toBeChecked();
    expect(packs.getByRole('radio', { name: '1,600 credits $20' })).toBeTruthy();
    expect(packs.getByRole('radio', { name: '4,000 credits Save 5% $47.50' })).toBeTruthy();
    expect(packs.getByRole('radio', { name: '8,000 credits Save 10% $90' })).toBeTruthy();
    expect(packs.getByRole('radio', { name: '20,000 credits Save 10% $225' })).toBeTruthy();

    expect(screen.getByRole('button', { name: 'Buy 800 credits' })).toBeEnabled();

    fireEvent.click(packs.getByRole('radio', { name: '20,000 credits Save 10% $225' }));
    fireEvent.click(screen.getByRole('button', { name: 'Buy 20,000 credits' }));
    await waitFor(() => expect(billingMocks.startTopUpCheckout).toHaveBeenCalledWith(250));
    expect(billingMocks.startTopUpCheckout).toHaveBeenCalledTimes(1);
  });

  it('renders the credit top-up block as a labelled section, not a bordered card', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    const block = screen.getByRole('region', { name: 'Buy credits' });
    expect(block.className).not.toMatch(/\bborder\b/);
    expect(block.getAttribute('style')).toBeNull();
  });

  it('prices an Other amount at its bracket and refuses one outside whole dollars from $10 to $1,000', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    billingMocks.startTopUpCheckout.mockResolvedValue(undefined);
    render(<BillingSection />);

    fireEvent.click(screen.getByRole('radio', { name: 'Other amount' }));
    const amount = screen.getByRole('spinbutton', { name: 'Amount in US dollars' });

    for (const refused of ['9', '1001', '20.5']) {
      fireEvent.change(amount, { target: { value: refused } });
      expect(screen.getByText('Whole dollars from $10 to $1,000')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Buy credits' })).toBeDisabled();
    }

    fireEvent.change(amount, { target: { value: '60' } });
    expect(screen.getByText('4,800 credits for $57, save 5%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Buy 4,800 credits' }));
    await waitFor(() => expect(billingMocks.startTopUpCheckout).toHaveBeenCalledWith(60));
  });

  it(`tells a ${PLAN_LABEL.premium} subscriber which plan gives more usage than a pack, with no plan credit figure`, () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    render(<BillingSection />);

    const block = within(screen.getByRole('region', { name: 'Buy credits' }));
    expect(
      block.getByText(`${PLAN_LABEL.max} gives you more usage for the money than this pack.`),
    ).toBeTruthy();
    expect(block.queryByText(/credits per dollar|\dx more/)).toBeNull();
    expect(block.getByRole('link', { name: `See ${PLAN_LABEL.max}` })).toHaveAttribute(
      'href',
      '/upgrade/max',
    );
  });

  it('keeps packs off sale for a Free account and points it at the plans instead', () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
    };
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    render(<BillingSection />);

    const block = within(screen.getByRole('region', { name: 'Buy credits' }));
    expect(block.getByText('Credit packs are available on paid plans.')).toBeTruthy();
    expect(block.queryByRole('radio')).toBeNull();
    // D-2026-12-03-01: Free is offered Premium, never the entry plan.
    expect(block.getByText(new RegExp(`^${PLAN_LABEL.premium} adds `))).toBeTruthy();
    expect(block.queryByText(/more usage/)).toBeNull();
    expect(block.getByRole('link', { name: 'Compare plans' })).toHaveAttribute('href', '/pricing');
  });

  it('sells packs on Free once credits without a plan are released, and says what buying does', async () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'active',
      current_period_end: null,
    };
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const body = String(input).includes('/api/billing/overage')
        ? { enabled: true, available_microusd: 1_000_000, self_serve: true, on_hold: true }
        : {};
      return { ok: true, json: async () => body } as Response;
    });
    render(<BillingSection />);

    expect(await screen.findByRole('radio', { name: '800 credits $10' })).toBeChecked();
    const block = within(screen.getByRole('region', { name: 'Buy credits' }));
    expect(
      block.getByText(/You stay on Free and nothing renews\. Buying turns credits on/),
    ).toBeTruthy();
    expect(screen.getByText('Use credits on Free')).toBeTruthy();
    expect(screen.getByText(/on hold while we check a purchase/)).toBeTruthy();
  });

  describe('what a person has paid for, whatever is on sale', () => {
    const RECEIPT = {
      id: 'pi_1',
      createdAt: '2026-12-20T10:00:00.000Z',
      credits: 800,
      amountCents: 1_000,
      refundedCents: 0,
      currency: 'usd',
      status: 'paid',
      receiptUrl: 'https://pay.example/receipt/1',
      autoReload: false,
    };

    function onFree() {
      mockSubscription = {
        tier: 'free',
        display_name: 'Free',
        status: 'active',
        current_period_end: null,
      };
    }

    function serve(answers: Record<string, unknown>) {
      global.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const path = Object.keys(answers).find((route) => String(input).includes(route));
        const body = path ? answers[path] : { receipts: [], refunds: [] };
        return {
          ok: body !== null,
          status: body === null ? 503 : 200,
          json: async () => body,
        } as Response;
      });
    }

    it('keeps a Free buyer’s balance and its switch once credits are off sale again', async () => {
      onFree();
      serve({
        '/api/billing/overage': { enabled: true, available_microusd: 1_000_000, self_serve: false },
      });
      render(<BillingSection />);

      expect(
        await screen.findByText(
          /Free can['’]t use credits right now\. They stay until they expire, or use them on a paid plan\./,
        ),
      ).toBeTruthy();
      expect(screen.getByRole('switch', { name: 'Use credits on Free' })).toBeChecked();
      expect(screen.getByText('Credit packs are available on paid plans.')).toBeTruthy();
    });

    it('shows a Free buyer the receipts of the credits they bought', async () => {
      onFree();
      serve({
        '/api/billing/receipts': { receipts: [RECEIPT] },
        '/api/billing/refunds': { refunds: [] },
      });
      render(<BillingSection />);

      const purchases = within(await screen.findByRole('region', { name: 'Credit purchases' }));
      expect(purchases.getByRole('link', { name: 'View receipt' })).toHaveAttribute(
        'href',
        RECEIPT.receiptUrl,
      );
    });

    it('keeps the credits of an account whose plan is paid through an app store', async () => {
      mockSubscription.subscription_source = 'apple';
      serve({
        '/api/billing/overage': { enabled: true, available_microusd: 1_000_000, self_serve: true },
        '/api/billing/receipts': { receipts: [RECEIPT] },
        '/api/billing/refunds': { refunds: [] },
      });
      render(<BillingSection />);

      expect(await screen.findByText(/Use credits when you reach a limit\./)).toBeTruthy();
      expect(await screen.findByRole('link', { name: 'View receipt' })).toBeTruthy();
    });

    it('says nothing of purchases or a balance to a Free account that never bought any', async () => {
      onFree();
      serve({
        '/api/billing/overage': { enabled: false, available_microusd: 0, self_serve: false },
      });
      render(<BillingSection />);

      await screen.findByText('No credit activity yet.');
      expect(screen.queryByRole('region', { name: 'Credit purchases' })).toBeNull();
      expect(screen.queryByRole('switch')).toBeNull();
    });

    it('admits a balance it could not read instead of leaving it out', async () => {
      onFree();
      serve({ '/api/billing/overage': null });
      render(<BillingSection />);

      const notice = await screen.findByText(/Your credit balance is not available right now\./);
      expect(notice).toHaveAttribute('role', 'status');
      expect(within(notice).getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(screen.queryByRole('switch')).toBeNull();
    });
  });

  it('keeps failed billing detail requests distinct from honest empty states', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      return {
        ok: false,
        status: url.includes('payment-methods') ? 503 : 401,
        json: async () => ({}),
      } as Response;
    });

    render(<BillingSection />);

    expect(
      await screen.findByText('Something went wrong on our side. Try again shortly.'),
    ).toBeTruthy();
    expect(
      (await screen.findAllByText('Your session has expired. Sign in again to continue.')).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('No card on file')).toBeNull();
    expect(screen.queryByText('No invoices yet.')).toBeNull();
  });

  it('keeps recovery billing controls available when a Stripe plan is past due', async () => {
    mockSubscription.status = 'past_due';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect(screen.getByText('Manage billing')).toBeTruthy();
    expect(screen.getByText('Payment')).toBeTruthy();
    expect(await screen.findByText('No card on file')).toBeTruthy();
  });

  it('humanizes the raw subscription status enum instead of leaking underscores', async () => {
    mockSubscription.status = 'past_due';
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    expect((await screen.findAllByText('Past due')).length).toBeGreaterThan(0);
    expect(screen.queryByText('past_due')).toBeNull();
    expect(screen.queryByText('Past_due')).toBeNull();
  });

  it('reports a portal that would not open and hands the controls back', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    billingMocks.openBillingPortal.mockRejectedValueOnce(
      new Error('Could not open billing portal.'),
    );

    render(<BillingSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel plan' }));

    const failure = await screen.findByText('Could not open billing portal.');
    expect(failure.closest('[role="alert"]')).not.toBeNull();
    expect(billingMocks.openBillingPortal).toHaveBeenCalledWith(undefined, 'cancel');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel plan' })).toBeEnabled());
    expect(screen.getByRole('button', { name: 'Manage billing' })).toBeEnabled();
  });

  it('hands the controls back when the desktop opens the portal in the browser', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    billingMocks.openBillingPortal.mockResolvedValueOnce('handed-off');

    render(<BillingSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Manage billing' }));

    await waitFor(() => expect(billingMocks.openBillingPortal).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Manage billing' })).toBeEnabled(),
    );
  });

  it('distinguishes renewal from a scheduled cancellation', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    const { unmount } = render(<BillingSection />);
    expect(screen.getByText('Renews on')).toBeTruthy();
    unmount();

    mockSubscription.cancel_at_period_end = true;
    render(<BillingSection />);
    expect(screen.getByText('Ends on')).toBeTruthy();
    expect(screen.queryByText('Renews on')).toBeNull();
  });

  it('prints no renewal or period-end row for a plan given without a purchase until it is set to end', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    mockSubscription.subscription_source = 'manual';
    mockSubscription.billing_owner = 'personal';

    const { unmount } = render(<BillingSection />);
    expect(screen.queryByText('Renews on')).toBeNull();
    expect(screen.queryByText('Current period ends')).toBeNull();
    expect(screen.queryByText('Ends on')).toBeNull();
    unmount();

    mockSubscription.cancel_at_period_end = true;
    render(<BillingSection />);
    expect(screen.getByText('Ends on')).toBeTruthy();
    expect(screen.queryByText('Renews on')).toBeNull();
  });

  it('says a plan given without a purchase has ended once its period has passed', () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);
    mockSubscription.subscription_source = 'manual';
    mockSubscription.billing_owner = 'personal';
    mockSubscription.current_period_end = Math.floor(Date.UTC(2026, 10, 19) / 1000);

    render(<BillingSection />);
    expect(screen.getByText('Period ended on')).toBeTruthy();
    expect(screen.queryByText('Renews on')).toBeNull();
  });
});

describe('BillingSection saved cards and plan comparison', () => {
  const twoCards = {
    payment_methods: [
      {
        id: 'pm_old',
        type: 'card',
        is_default: false,
        card: { brand: 'mastercard', last4: '4444', exp_month: 3, exp_year: 2027 },
      },
      {
        id: 'pm_main',
        type: 'card',
        is_default: true,
        card: { brand: 'visa', last4: '4242', exp_month: 11, exp_year: 2028 },
      },
    ],
  };

  function mockPaymentMethods(body: unknown) {
    global.fetch = vi.fn(async (url: RequestInfo | URL) => ({
      ok: true,
      json: async () => (String(url).includes('payment-methods') ? body : {}),
    })) as unknown as typeof fetch;
  }

  it('lists every saved card with its full brand name, default first, and one Default pill', async () => {
    mockPaymentMethods(twoCards);

    render(<BillingSection />);

    const visa = await screen.findByText('Visa');
    const mastercard = screen.getByText('Mastercard');
    expect(
      visa.compareDocumentPosition(mastercard) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText('•••• 4242')).toBeTruthy();
    expect(screen.getByText('•••• 4444')).toBeTruthy();
    expect(screen.getByText('Expires 11/2028')).toBeTruthy();
    expect(screen.getByText('Expires 03/2027')).toBeTruthy();
    const pills = screen.getAllByText('Default');
    expect(pills).toHaveLength(1);
    expect(visa.parentElement).toContainElement(pills[0] as HTMLElement);
    expect(screen.getByRole('button', { name: 'Manage cards' })).toBeTruthy();
  });

  it('keeps the empty state and Add payment method when no card is saved', async () => {
    mockPaymentMethods({ payment_methods: [] });

    render(<BillingSection />);

    expect(await screen.findByText('No card on file')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add payment method' })).toBeTruthy();
    expect(screen.queryByText('Default')).toBeNull();
  });

  it('opens the billing portal from Manage cards', async () => {
    mockPaymentMethods(twoCards);
    billingMocks.openBillingPortal.mockResolvedValue(undefined);

    render(<BillingSection />);

    fireEvent.click(await screen.findByRole('button', { name: 'Manage cards' }));

    await waitFor(() => expect(billingMocks.openBillingPortal).toHaveBeenCalledTimes(1));
  });

  it('offers Compare plans beside Adjust plan on a paid plan', async () => {
    mockPaymentMethods({ payment_methods: [] });

    render(<BillingSection />);

    const compare = await screen.findByRole('link', { name: 'Compare plans' });
    expect(compare.getAttribute('href')).toBe('/pricing');
    expect(screen.getByRole('link', { name: 'Adjust plan' }).getAttribute('href')).toBe('/upgrade');
  });

  it('keeps a Free account on Upgrade only, without a Compare plans link in the plan row', async () => {
    mockSubscription = {
      tier: 'free',
      display_name: 'Free',
      status: 'none',
      current_period_end: null,
    };
    mockPaymentMethods({ payment_methods: [] });

    render(<BillingSection />);

    const upgrade = await screen.findByRole('link', { name: 'Upgrade plan' });
    const planActions = upgrade.parentElement as HTMLElement;
    expect(within(planActions).getAllByRole('link')).toHaveLength(1);
  });

  it('shows no Compare plans link when another store owns the subscription', async () => {
    mockSubscription = { ...mockSubscription, subscription_source: 'apple' };
    mockPaymentMethods({ payment_methods: [] });

    render(<BillingSection />);

    await screen.findByText('Billed through');
    expect(screen.queryByRole('link', { name: 'Compare plans' })).toBeNull();
  });
});

describe('BillingSection credit history', () => {
  it('shows a released reservation as credit given back, not as a second debit', async () => {
    const history = {
      transactions: [
        {
          id: 'tx-release',
          transaction_type: 'deduction',
          amount_cents: -10,
          balance_effect_cents: 10,
          label: 'Usage credits returned',
          created_at: '2026-11-10T00:00:01.000Z',
        },
        {
          id: 'tx-reserve',
          transaction_type: 'deduction',
          amount_cents: 10,
          balance_effect_cents: -10,
          label: 'Usage: A model',
          created_at: '2026-11-10T00:00:00.000Z',
        },
      ],
    };
    global.fetch = vi.fn(async (url: RequestInfo | URL) => ({
      ok: true,
      json: async () => (String(url).includes('credit-history') ? history : {}),
    })) as unknown as typeof fetch;

    render(<BillingSection />);

    const release = (await screen.findByText('Usage credits returned')).closest('tr');
    const reserve = screen.getByText('Usage: A model').closest('tr');
    expect(release).toHaveTextContent('+20 credits');
    expect(reserve).toHaveTextContent('-20 credits');
  });

  it('shows a charge of less than a cent at its exact credits', async () => {
    const history = {
      transactions: [
        {
          id: 'tx-usage',
          transaction_type: 'deduction',
          amount_cents: 0,
          balance_effect_cents: 0,
          credits: -0.2006,
          label: 'Usage: A model',
          created_at: '2026-11-26T04:28:33.961Z',
        },
      ],
    };
    global.fetch = vi.fn(async (url: RequestInfo | URL) => ({
      ok: true,
      json: async () => (String(url).includes('credit-history') ? history : {}),
    })) as unknown as typeof fetch;

    render(<BillingSection />);

    const usage = (await screen.findByText('Usage: A model')).closest('tr');
    expect(usage).toHaveTextContent('-0.20 credits');
  });
});

describe('past-due payment notice', () => {
  // invoice.payment_failed sets the subscription to past_due server-side, but
  // this panel rendered nothing about it, so a user whose card was declined
  // had no way to learn that from the product - and /payment-failure, the page
  // written to explain it, had no inbound link from anywhere.
  it('says the renewal failed, states the no-grace rule and offers both fixes', async () => {
    mockSubscription = { ...mockSubscription, status: 'past_due' };
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const body = String(input).includes('/api/billing/invoices')
        ? {
            invoices: [
              {
                id: 'in_open',
                number: 'AGI-0001',
                status: 'open',
                amount: 2_000,
                currency: 'usd',
                created_at: '2026-09-01T00:00:00.000Z',
                hosted_invoice_url: 'https://invoice.stripe.com/i/in_open',
              },
            ],
          }
        : String(input).includes('/api/billing/dispute')
          ? { dispute: null }
          : {};
      return { ok: true, json: async () => body } as Response;
    });
    render(<BillingSection />);

    const alert = (await screen.findByText(/payment failed, so the plan is/)).closest(
      '[role="alert"]',
    );
    expect(alert).not.toBeNull();
    const notice = within(alert as HTMLElement);
    expect(alert?.textContent).toContain('so the plan is past due');
    expect(alert?.textContent).toContain('no grace period');
    expect(await notice.findByRole('link', { name: 'Pay $20.00 now' })).toHaveAttribute(
      'href',
      'https://invoice.stripe.com/i/in_open',
    );
    fireEvent.click(notice.getByRole('button', { name: 'Update payment method' }));
    await waitFor(() => expect(billingMocks.openBillingPortal).toHaveBeenCalled());
  });

  it('stays silent on a healthy subscription', async () => {
    mockSubscription = { ...mockSubscription, status: 'active' };
    render(<BillingSection />);
    await waitFor(() => expect(screen.getByText(new RegExp(PLAN_LABEL.premium))).toBeTruthy());
    expect(screen.queryByText(/did not go through/)).toBeNull();
  });
});

describe('BillingSection row density', () => {
  it('shows a skeleton, not visible loading text, while the account loads', () => {
    mockBillingInitialized = false;
    mockBillingLoading = true;
    global.fetch = vi.fn();

    render(<BillingSection />);

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading your billing account…');
    expect(status.className).toContain('sr-only');
    expect(document.querySelector('.animate-pulse')).not.toBeNull();
  });

  it('renders the plan, payment and invoices rows without a bordered card', async () => {
    global.fetch = vi.fn(async () => ({ ok: true, json: async () => ({}) }) as Response);

    render(<BillingSection />);

    const adjustPlan = await screen.findByText('Adjust plan');
    expect(adjustPlan.closest('section')).toBeNull();
    const payment = screen.getByText('Payment');
    expect(payment.closest('section')).toBeNull();
    const invoices = screen.getByText('Invoices');
    expect(invoices.closest('section')).toBeNull();
  });
});

describe('BillingSection section order and invoice table', () => {
  it('orders Payment, Invoices, then Credit history, with headings and a labelled Actions column', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const body = String(input).includes('/api/billing/invoices')
        ? {
            invoices: [
              {
                id: 'in_paid',
                number: 'AGI-0002',
                status: 'paid',
                amount: 2_000,
                currency: 'usd',
                created_at: '2026-09-01T00:00:00.000Z',
                hosted_invoice_url: 'https://invoice.stripe.com/i/in_paid',
              },
            ],
          }
        : {};
      return { ok: true, json: async () => body } as Response;
    }) as typeof fetch;

    render(<BillingSection />);

    expect(await screen.findByRole('link', { name: 'View' })).toBeTruthy();
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    const payment = headings.indexOf('Payment');
    const invoices = headings.indexOf('Invoices');
    const credit = headings.indexOf('Credit history');
    expect(payment).toBeGreaterThanOrEqual(0);
    expect(invoices).toBeGreaterThan(payment);
    expect(credit).toBeGreaterThan(invoices);

    const columns = screen
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent)
      .filter((label) => ['Date', 'Total', 'Status', 'Actions'].includes(label ?? ''));
    expect(columns.slice(0, 4)).toEqual(['Date', 'Total', 'Status', 'Actions']);

    for (const name of ['Payment', 'Invoices', 'Credit history']) {
      const heading = screen.getByRole('heading', { level: 2, name });
      expect(heading.style.fontSize).toBe('16px');
      expect(heading.style.color).toBe('var(--text-1)');
    }
  });

  it('stacks each invoice and credit row on a phone, so its link and amount need no sideways scrolling', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes('/api/billing/invoices')
        ? {
            invoices: [
              {
                id: 'in_paid',
                number: 'AGI-0002',
                status: 'paid',
                amount: 2_000,
                currency: 'usd',
                created_at: '2026-09-01T00:00:00.000Z',
                hosted_invoice_url: 'https://invoice.stripe.com/i/in_paid',
              },
            ],
          }
        : url.includes('/api/billing/credit-history')
          ? {
              transactions: [
                {
                  id: 'credit-1',
                  transaction_type: 'purchase',
                  amount_cents: 500,
                  balance_effect_cents: 500,
                  label: 'Credits bought',
                  created_at: '2026-09-02T00:00:00.000Z',
                },
              ],
            }
          : {};
      return { ok: true, json: async () => body } as Response;
    }) as typeof fetch;

    render(<BillingSection />);

    const action = (await screen.findByRole('link', { name: 'View' })).closest('td')!;
    const description = (await screen.findByText('Credits bought')).closest('td')!;
    for (const cell of [action, description]) {
      const row = cell.closest('tr')!;
      expect(row).toHaveClass('max-md:grid');
      expect(row.closest('table')).toHaveClass('max-md:block');
      expect(row.closest('table')!.querySelector('thead')).toHaveClass('max-md:sr-only');
      expect(cell).toHaveClass('max-md:col-start-1', 'max-md:row-start-2', 'max-md:p-0');
      for (const each of Array.from(row.cells)) {
        expect(each).toHaveClass('max-md:p-0');
        expect(each.style.padding).toBe('');
        expect(each.style.textAlign).toBe('');
      }
    }
    expect(action).toHaveClass('text-right', 'max-md:text-start');
  });

  describe('a seat holder who still pays for a plan of their own', () => {
    const seatWith = (own: Partial<MeOwnSubscription>): MockSubscription => ({
      tier: 'team',
      display_name: 'Team',
      status: 'active',
      current_period_end: 1_800_000_000,
      subscription_source: 'manual',
      billing_owner: 'organization',
      own_subscription: {
        tier: 'premium',
        display_name: PLAN_LABEL.premium,
        status: 'past_due',
        current_period_end: 1_800_000_000,
        cancel_at_period_end: false,
        subscription_source: 'stripe',
        ...own,
      },
    });
    const ownPlan = () =>
      screen.getByRole('region', { name: `Your own ${PLAN_LABEL.premium} plan` });

    beforeEach(() => {
      global.fetch = vi.fn(
        async () => ({ ok: true, json: async () => ({ dispute: null }) }) as Response,
      );
    });

    it('says the payment failed and lets them fix the card or cancel', async () => {
      mockSubscription = seatWith({});
      billingMocks.openBillingPortal.mockResolvedValue('handed-off');

      render(<BillingSection />);

      expect(screen.getByText('Team plan')).toBeVisible();
      const panel = within(ownPlan());
      expect(panel.getByText('Past due')).toBeVisible();
      expect(await panel.findByRole('button', { name: 'Update payment method' })).toBeVisible();

      fireEvent.click(panel.getByRole('button', { name: 'Cancel plan' }));
      await waitFor(() =>
        expect(billingMocks.openBillingPortal).toHaveBeenCalledWith(undefined, 'cancel'),
      );
      await waitFor(() =>
        expect(panel.getByRole('button', { name: 'Manage billing' })).toBeEnabled(),
      );
      fireEvent.click(panel.getByRole('button', { name: 'Manage billing' }));
      await waitFor(() =>
        expect(billingMocks.openBillingPortal).toHaveBeenLastCalledWith(undefined, undefined),
      );
    });

    it('sends a store plan to the store and offers no web billing', () => {
      mockSubscription = seatWith({ subscription_source: 'apple' });

      render(<BillingSection />);

      const panel = within(ownPlan());
      expect(panel.getByRole('link', { name: 'Manage in the App Store' })).toHaveAttribute(
        'href',
        'https://apps.apple.com/account/subscriptions',
      );
      expect(panel.queryByRole('button')).toBeNull();
      expect(screen.queryByText('Add payment method')).toBeNull();
    });

    it('offers no second cancel once the plan is set to end', () => {
      mockSubscription = seatWith({ cancel_at_period_end: true });

      render(<BillingSection />);

      const panel = within(ownPlan());
      expect(panel.getByText(/This plan ends on/)).toBeVisible();
      expect(panel.queryByRole('button', { name: 'Cancel plan' })).toBeNull();
    });
  });
});
