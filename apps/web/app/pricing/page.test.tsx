import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  BILLING_PLAN_CAPABILITY_LABELS,
  BILLING_PLAN_PRICING,
  MIN_PURCHASABLE_SEATS,
  canAccessModelForSubscriptionTier,
  canUseBillingPlanCapability,
  connectorsReleased,
  hasReleasedConnectors,
  formatPrivacyModeLabel,
  getAllowedModelsForTier,
  getMinimumRequiredTier,
  getModelMetadataById,
  getPlanContextWindowTokens,
  getPublishedMonthlyPriceCents,
  getPublishedMonthlyPriceUsd,
  type BillingPlanCapability,
  type BillingPlanTier,
  PRIVACY_MODE_DISPLAY,
} from '@agiworkforce/types';
import { capabilityService } from '@/lib/served-capabilities';
import { COMING_SOON_LABEL, SURFACE_NAMES, SURFACE_STATUS } from '@/lib/surface-status';
import {
  connectorFeatureNote,
  planCapabilityLabel,
  planCapabilityReleased,
} from '@/features/billing/lib/plan-capability-release';

type ServedCapabilitiesModule = typeof import('@/lib/served-capabilities');

const testState = vi.hoisted(() => ({
  auth: {
    user: null as null | { id: string; email: string },
    initialized: true,
    unconfirmedSession: null as null | 'checking' | 'unavailable',
    retrySession: vi.fn(async () => undefined),
  },
  billing: null as null | { plan: string; status: string },
  billingVersion: 0,
  account: {
    subscription: null as null | {
      tier: string;
      status: string;
      subscription_source?: 'none' | 'stripe' | 'apple' | 'google' | 'manual';
    },
    initialized: true,
    isLoading: false,
    error: null as string | null,
    refreshUser: vi.fn(async () => undefined),
  },
}));

const stripeMocks = vi.hoisted(() => ({
  upgradeToPremiumPlan: vi.fn(),
  upgradeToMaxPlan: vi.fn(),
  upgradeToUltraPlan: vi.fn(),
  upgradeToTeamPlan: vi.fn(),
  upgradePlanMidCycle: vi.fn(),
  previewUpgrade: vi.fn(),
  // Resolves rather than rejecting: in production this navigates away, so a
  // rejection would mean failure and the component would surface an error.
  openBillingPortal: vi.fn(async () => {}),
}));

const waitlistMocks = vi.hoisted(() => ({
  resolveStatus: vi.fn(),
  status: null as null | {
    joinedPlans: string[];
    upgradeGateEnabled: boolean;
    accessGranted: boolean;
  },
}));

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
}));

const billingMocks = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    refetch: vi.fn(),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit: () => listeners.forEach((listener) => listener()),
  };
});

type ReactI18nextModule = typeof import('react-i18next');

vi.mock('next/navigation', () => ({ useRouter: () => routerMocks }));
vi.mock('@/lib/served-capabilities', async (importOriginal) => {
  const actual = await importOriginal<ServedCapabilitiesModule>();
  return { ...actual, capabilityService: vi.fn(actual.capabilityService) };
});
vi.mock('react-i18next', async (importOriginal) => {
  const { createInstance } = await import('i18next');
  const { resources } = await import('@agiworkforce/i18n');
  const instance = createInstance();
  await instance.init({
    lng: 'en',
    fallbackLng: false,
    resources,
    ns: ['pricing', 'models'],
    defaultNS: 'pricing',
    interpolation: { escapeValue: false },
  });
  const translated = instance.getFixedT('en', 'pricing');
  return {
    ...(await importOriginal<ReactI18nextModule>()),
    useTranslation: () => ({
      t: (key: string, values?: Record<string, unknown>) => {
        if (
          key === 'byok' ||
          key === 'surfaceAvailableNow' ||
          key === 'models:selector.comingSoon' ||
          key === 'compareDeveloperSurfaceStatus' ||
          key === 'compareLocalByokNote' ||
          key === 'compareContextTokens' ||
          key === 'compareSandboxLimit' ||
          key === 'compareSandboxLimitHours' ||
          key === 'freeLocalByok' ||
          key === 'projectsNoSetLimitWithStorage'
        ) {
          if (!instance.exists(key))
            throw new Error(`Missing pricing availability translation: ${key}`);
          return translated(key, values);
        }
        if (key === 'seatTotal') {
          return `Seats: ${String(values?.['seats'])} · ${String(values?.['total'])}/mo`;
        }
        if (key === 'seatTotalAnnual') {
          return `Seats: ${String(values?.['seats'])} · ${String(values?.['total'])}/yr`;
        }
        if (key === 'usageMultiplierAll') {
          return `${String(values?.['factor'])}x more usage than ${String(values?.['baseline'])}`;
        }
        if (key === 'usageMultiplierSession') {
          return `${String(values?.['factor'])}x more usage per session than ${String(values?.['baseline'])}`;
        }
        if (key === 'usageMultiplierWeekly') {
          return `${String(values?.['factor'])}x more weekly usage than ${String(values?.['baseline'])}`;
        }
        if (key === 'usageSameAs') {
          return `Same usage as ${String(values?.['baseline'])}`;
        }
        if (key === 'seatPremiumDescription') {
          return `${String(values?.['factor'])}x the usage of a Standard seat`;
        }
        if (key === 'seatPriceMonthlyAlternate' || key === 'seatPriceYearlyAlternate') {
          return `${key} ${String(values?.['price'])}`;
        }
        if (key === 'usageSameAsPerSeat') {
          return `Same usage as ${String(values?.['baseline'])} for every seat`;
        }
        if (key === 'joinPlanWaitlistCta') return `Join the ${String(values?.['plan'])} waitlist`;
        if (key === 'onPlanWaitlistNote') return 'You’re on the waitlist';
        if (key === 'enterAccessCodeCta') return 'Enter access code';
        if (key === 'enterAccessCodeForPlan') {
          return `Enter access code for ${String(values?.['plan'])}`;
        }
        return key;
      },
    }),
  };
});
vi.mock('sonner', () => ({
  toast: { loading: vi.fn(), dismiss: vi.fn(), error: vi.fn(), success: vi.fn() },
}));
vi.mock('@shared/stores/authentication-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) => selector(testState.auth),
}));
vi.mock('@features/billing/services/stripe-payments', async (importOriginal) => ({
  ...(await importOriginal<StripePaymentsModule>()),
  ...stripeMocks,
}));
// The real hook re-renders on refetch; a plain object literal would not, and the
// stale-plan bug this file guards is only visible once a refetch can move the UI.
vi.mock('@features/billing/hooks/use-billing-queries', () => ({
  useBillingData: () => {
    React.useSyncExternalStore(
      billingMocks.subscribe,
      () => testState.billingVersion,
      () => testState.billingVersion,
    );
    return { data: testState.billing, isLoading: false, refetch: billingMocks.refetch };
  },
}));
vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) => selector(testState.account),
}));
vi.mock('@shared/components/ServiceNotices', () => ({
  ServiceNotices: ({ scope }: { scope: string }) => (
    <div data-testid="service-notices" data-scope={scope} />
  ),
}));
vi.mock('@/features/site/components/SitePage', () => ({
  SitePage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('@/features/marketing/components/WaitlistModal', () => ({
  WaitlistTrigger: ({ label }: { label: string }) => <button>{label}</button>,
}));
vi.mock('@features/billing/components/DowngradeReviewDialog', () => ({
  DowngradeReviewDialog: ({ open, initialPlan }: { open: boolean; initialPlan: string | null }) =>
    open ? <div>{`Downgrade review for ${initialPlan}`}</div> : null,
}));
vi.mock('@features/billing/hooks/use-upgrade-waitlist', () => ({
  resolveUpgradeWaitlistStatus: waitlistMocks.resolveStatus,
  useUpgradeWaitlistStatus: () => ({
    status: waitlistMocks.status,
    checking: false,
    recordJoined: () => undefined,
    recordAccessGranted: () => undefined,
  }),
}));
vi.mock('@features/billing/components/UpgradeWaitlistDialog', () => ({
  UpgradeWaitlistDialog: ({
    request,
    joinOnOpen,
    onAccessGranted,
  }: {
    request: { plan: string; billingInterval: string; seats?: number } | null;
    joinOnOpen?: boolean;
    onAccessGranted: (request: {
      plan: string;
      billingInterval: string;
      seats?: number;
    }) => Promise<void>;
  }) =>
    request ? (
      <div data-testid="waitlist-dialog" data-join-on-open={String(joinOnOpen ?? false)}>
        <span>{`Waitlist for ${request.plan}`}</span>
        <button onClick={() => void onAccessGranted(request)}>Continue with code</button>
      </div>
    ) : null,
  UpgradeWaitlistPanel: () => null,
}));

import { toast } from 'sonner';
import {
  AgeConfirmationRequiredError,
  UpgradeAccessRequiredError,
} from '@features/billing/services/stripe-payments';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import PricingPage from './page';
const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

type StripePaymentsModule = typeof import('@features/billing/services/stripe-payments');

function showBusinessPlans() {
  fireEvent.click(screen.getByRole('button', { name: 'businessAudience' }));
}

function showIndividualPlans() {
  fireEvent.click(screen.getByRole('button', { name: 'individualEyebrow' }));
}

function teamSeatRow(name: 'seatStandardName' | 'seatPremiumName') {
  const card = screen.getByRole('heading', { name: 'Team' }).closest('article')!;
  return within(within(card).getByRole('heading', { name }).closest('li')!);
}

function teamBillingLine(): string | null | undefined {
  return screen
    .getByRole('heading', { name: 'Team' })
    .closest('article')!
    .querySelector('[data-part="seat-billing"]')?.textContent;
}

const INCLUDED = 'Included';
const NOT_INCLUDED = 'Not included';
const CAPABILITY = Object.fromEntries(
  (Object.keys(BILLING_PLAN_CAPABILITY_LABELS) as BillingPlanCapability[]).map((capability) => [
    capability,
    planCapabilityLabel(capability),
  ]),
) as Record<BillingPlanCapability, string>;
const PLAN_ID_BY_LABEL = new Map<string, BillingPlanTier>(
  Object.values(BILLING_PLAN_PRICING).map((plan) => [plan.label, plan.id]),
);

interface ComparisonRowView {
  label: string;
  note: string;
  cells: Record<string, string>;
}

function comparisonValue(holder: Element | null | undefined): string {
  const value = holder?.querySelector<HTMLElement>('[data-value]');
  if (!value) return '';
  if (value.dataset['value'] === 'included') return INCLUDED;
  if (value.dataset['value'] === 'excluded') return NOT_INCLUDED;
  return [...value.children].map((line) => line.textContent ?? '').join(' · ');
}

function comparisonTable(): HTMLTableElement {
  const table = document
    .getElementById('pricing-compare-title')
    ?.closest('section')
    ?.querySelector('table');
  if (!table) throw new Error('the comparison section has no table');
  return table;
}

function comparisonPlanHeaders(): HTMLElement[] {
  return [...comparisonTable().querySelectorAll<HTMLElement>('thead th')];
}

function comparisonPlans(): string[] {
  return comparisonPlanHeaders().map(
    (header) => header.querySelector('[data-part="compare-plan-name"]')?.textContent ?? '',
  );
}

function comparisonPlanHeader(plan: string): HTMLElement {
  const header = comparisonPlanHeaders()[comparisonPlans().indexOf(plan)];
  if (!header) throw new Error(`the comparison has no ${plan} column`);
  return header;
}

function comparisonRows(): ComparisonRowView[] {
  const plans = comparisonPlans();
  return [...comparisonTable().querySelectorAll('tbody tr')].flatMap((row) => {
    const header = row.querySelector('th[scope="row"]');
    if (!header) return [];
    const cells = [...row.querySelectorAll('td')];
    expect(cells).toHaveLength(plans.length);
    return [
      {
        label: header.querySelector('[data-part="row-label"]')?.textContent ?? '',
        note: header.querySelector('[data-part="row-note"]')?.textContent ?? '',
        cells: Object.fromEntries(
          plans.map((plan, index) => [plan, comparisonValue(cells[index])]),
        ),
      },
    ];
  });
}

function comparisonRow(label: string): ComparisonRowView {
  const row = comparisonRows().find((candidate) => candidate.label === label);
  if (!row) throw new Error(`the comparison has no "${label}" row`);
  return row;
}

function comparisonColumn(plan: string): Record<string, string> {
  expect(comparisonPlans()).toContain(plan);
  return Object.fromEntries(comparisonRows().map((row) => [row.label, row.cells[plan] ?? '']));
}

function planCard(name: string): HTMLElement {
  const card = screen.getByRole('heading', { name }).closest('article');
  if (!card) throw new Error(`the ${name} heading is not inside a plan card`);
  return card;
}

const TEAM_BOTH_CADENCES = {
  monthly: { amountMinor: 2_500, currency: 'usd', localized: false, checkoutReady: true },
  yearly: { amountMinor: 24_000, currency: 'usd', localized: false, checkoutReady: true },
};

function mockPricingFetch(
  team: Record<string, unknown>,
  subscription?: { plan: string; interval: 'monthly' | 'yearly' },
) {
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/pricing/localized')) {
      return {
        ok: true,
        json: async () => ({
          country: 'US',
          requestedCurrency: 'usd',
          checkoutOpen: true,
          plans: { premium: {}, max: {}, ultra: {}, team },
        }),
      } as Response;
    }
    if (url.includes('/api/billing/downgrade-preview') && subscription) {
      return {
        ok: true,
        json: async () => ({
          plan: subscription.plan,
          status: 'active',
          price: { amountCents: 2_500, currency: 'usd', interval: subscription.interval },
          periodEnd: '2027-01-01T00:00:00.000Z',
          trialStart: null,
          trialEnd: null,
          cancelAt: null,
          scheduledChange: null,
          downgradeTargets: [],
          downgradeBlock: null,
          cadenceSwitch: null,
        }),
      } as Response;
    }
    return new Promise<Response>(() => undefined);
  });
}

function usd(amount: number): string {
  return `$${amount}`;
}

describe('PricingPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    window.history.replaceState(null, '', '/pricing');
    testState.auth.user = null;
    testState.auth.initialized = true;
    testState.auth.unconfirmedSession = null;
    testState.billing = null;
    testState.billingVersion += 1;
    billingMocks.refetch.mockImplementation(async () => ({ data: testState.billing }));
    testState.account.subscription = null;
    testState.account.initialized = true;
    testState.account.isLoading = false;
    testState.account.error = null;
    vi.spyOn(global, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: [],
      upgradeGateEnabled: true,
      accessGranted: false,
    });
    waitlistMocks.status = null;
  });

  it('does not flash purchase controls before account identity is known', () => {
    testState.auth.initialized = false;

    render(<PricingPage />);

    expect(screen.getAllByRole('button', { name: 'accountChecking' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'premiumCta' })).toBeNull();
  });

  it('never takes a signed-in person for a visitor while the account check has no answer', () => {
    testState.auth.unconfirmedSession = 'checking';

    render(<PricingPage />);

    expect(screen.getAllByRole('button', { name: 'accountChecking' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'freeCta' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Cta$/ })).toBeNull();
    expect(screen.queryByText('accountCheckFailed')).toBeNull();
  });

  it('says the account check failed, sells nothing, and offers to try again', async () => {
    testState.auth.unconfirmedSession = 'unavailable';

    render(<PricingPage />);

    expect(screen.getByRole('alert')).toHaveTextContent('accountCheckFailed');
    const premium = within(planCard('Premium')).getByRole('button', { name: 'premiumCta' });
    expect(premium).toBeDisabled();
    fireEvent.click(premium);
    expect(routerMocks.push).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'freeCta' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'accountCheckRetry' }));
    expect(screen.getByRole('button', { name: 'accountChecking' })).toBeDisabled();
    expect(testState.auth.retrySession).toHaveBeenCalledTimes(1);
    expect(testState.account.refreshUser).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'accountCheckRetry' })).toBeEnabled();
  });

  it('does not sell a plan the account holds when the usage summary cannot be read', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = null;
    testState.account.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    expect(within(planCard('Premium')).getByRole('button')).toHaveTextContent('Current plan');
    expect(screen.queryByRole('button', { name: 'premiumCta' })).toBeNull();
  });

  it('holds every plan button back while the plan the account holds is unknown', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.account.error = '/api/me returned 503';

    render(<PricingPage />);

    expect(screen.getByText('accountCheckFailed')).toBeVisible();
    expect(screen.getByRole('button', { name: 'premiumCta' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'freeCta' })).toBeNull();
  });

  it('opens no waitlist when upgrade access cannot be read', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue(null);
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be verified');
    expect(screen.queryByTestId('waitlist-dialog')).toBeNull();
    expect(stripeMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
  });

  it('renders every public plan from the shared catalog, and no plan that was removed', async () => {
    render(<PricingPage />);

    await waitFor(() => expect(screen.getAllByText('Premium').length).toBeGreaterThan(0));
    expect(document.body.textContent).not.toMatch(/\bBasic\b/);
    expect(screen.getAllByText('Max').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ultra').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Team').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$20').length).toBeGreaterThan(0);
    expect(within(planCard('Max')).getByText('$100')).toBeVisible();
    expect(within(planCard('Ultra')).getByText('$200')).toBeVisible();
    expect(screen.queryByRole('group', { name: /capacity/i })).toBeNull();
    // Team is a real per-seat plan: its $25 unit price heads the Team column
    // of the comparison with the per-seat qualifier beside it.
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('$25 perSeatPricingSub');
  });

  it('switches between four individual plans and Team plus Enterprise without badges or highlighted plans', () => {
    render(<PricingPage />);

    const cards = [...document.querySelectorAll('#pricing-individual-plans > article')];
    expect(cards.map((card) => card.querySelector('[data-part="plan-name"]')?.textContent)).toEqual(
      ['Free', 'Premium', 'Max', 'Ultra'],
    );
    expect(screen.queryByRole('heading', { name: 'Team' })).toBeNull();
    expect(within(planCard('Free')).getByRole('link', { name: 'freeCta' })).toHaveAttribute(
      'data-kind',
      'line',
    );
    showBusinessPlans();
    expect(screen.getByRole('heading', { name: 'Enterprise' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Ultra' })).toBeNull();
    const grid = document.querySelector('#pricing-individual-plans');
    expect(grid?.contains(planCard('Team'))).toBe(false);
    expect(grid!.compareDocumentPosition(planCard('Team'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.queryByRole('group', { name: 'audienceLabel' })).toBeNull();
    expect(document.querySelector('[data-badge], [data-featured]')).toBeNull();
    expect(screen.queryByText(/^(popular|bestValue)$/)).toBeNull();

    const planButtons = cards.map((card) =>
      card.querySelector('[data-part="plan-action"] > .s-btn'),
    );
    expect(planButtons.every(Boolean)).toBe(true);
    const paidButtons = [...planButtons.slice(1), planCard('Team').querySelector('.s-btn')];
    for (const button of paidButtons) {
      expect(button).toHaveAttribute('data-kind', 'dark');
    }
    showIndividualPlans();
    expect(screen.getByRole('heading', { name: 'Ultra' })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Team' })).toBeNull();
  });

  it('names both Max plans in their buttons and never shows the internal tier id', () => {
    render(<PricingPage />);

    expect(within(planCard('Max')).getByRole('button', { name: 'maxCta' })).toBeVisible();
    expect(within(planCard('Ultra')).getByRole('button', { name: 'ultraCta' })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/max[_ ]15x/i);
  });

  it('offers Team as a real per-seat checkout instead of a sales hand-off', async () => {
    render(<PricingPage />);
    showBusinessPlans();

    const links = await screen.findAllByRole('link');
    expect(links.some((link) => link.getAttribute('href') === '/contact-sales?plan=team')).toBe(
      false,
    );
    expect(
      within(planCard('Team')).getByRole('link', { name: 'enterpriseContactLine' }),
    ).toHaveAttribute('href', '/contact-sales');
    expect(within(planCard('Team')).getByText('teamMinimumSeats')).toBeVisible();

    expect(screen.getByRole('button', { name: 'teamCta' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'seatCountLabel' })).toBeInTheDocument();
  });

  it('reveals the Team seat selector when a Team CTA links to its pricing anchor', async () => {
    window.history.replaceState(null, '', '/pricing#pricing-team-title');

    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');

    render(<PricingPage />);

    expect(await screen.findByRole('spinbutton', { name: 'seatCountLabel' })).toHaveValue(
      MIN_PURCHASABLE_SEATS,
    );
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' });
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('pricing-team-title'));
  });

  it('prices each seat type in its own row and totals the chosen seats beside the picker', async () => {
    render(<PricingPage />);

    showBusinessPlans();
    const teamCard = screen.getByRole('heading', { name: 'Team' }).closest('article');
    expect(teamCard).not.toBeNull();
    const card = within(teamCard!);
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('$25')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('perSeatPricingSub')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatPremiumName').getByText('$125')).toBeVisible();
    expect(teamBillingLine()).toBe('billedMonthly');
    expect(card.queryByText(/seatPriceYearlyAlternate/)).toBeNull();
    expect(card.getByText('Seats: 2 · $50/mo')).toBeVisible();

    fireEvent.change(card.getByRole('spinbutton', { name: 'seatCountLabel' }), {
      target: { value: '7' },
    });

    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('$25')).toBeVisible();
    expect(card.getByText('Seats: 7 · $175/mo')).toBeVisible();
    expect(card.queryByText('$175')).toBeNull();
  });

  it('lets a person empty the seat count and type another, and applies the minimum on leaving it', async () => {
    const person = userEvent.setup();
    render(<PricingPage />);
    showBusinessPlans();
    const seats = screen.getByRole('spinbutton', { name: 'seatCountLabel' });

    await person.clear(seats);
    expect(seats).toHaveValue(null);
    expect(screen.getByText('Seats: 2 · $50/mo')).toBeVisible();

    await person.type(seats, '12');
    expect(seats).toHaveValue(12);
    expect(screen.getByText('Seats: 12 · $300/mo')).toBeVisible();

    await person.clear(seats);
    await person.type(seats, '1');
    expect(seats).toHaveValue(1);
    await person.tab();
    expect(seats).toHaveValue(MIN_PURCHASABLE_SEATS);
  });

  it('prefills Team seat management from the licensed-seat link state', async () => {
    window.history.replaceState(null, '', '/pricing?seats=5#pricing-team-title');

    render(<PricingPage />);

    expect(await screen.findByRole('spinbutton', { name: 'seatCountLabel' })).toHaveValue(5);
    expect(screen.getByText('Seats: 5 · $125/mo')).toBeVisible();
  });

  it('preserves the chosen Team seat count after waitlist-code access', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'US',
        requestedCurrency: 'usd',
        checkoutOpen: true,
        plans: {
          premium: {},
          max: {},
          ultra: {},
          team: {
            monthly: {
              amountMinor: 2_000,
              currency: 'usd',
              localized: false,
              checkoutReady: true,
            },
          },
        },
      }),
    } as Response);

    render(<PricingPage />);

    showBusinessPlans();
    const seatInput = await screen.findByRole('spinbutton', { name: 'seatCountLabel' });
    fireEvent.change(seatInput, { target: { value: '14' } });

    expect(await screen.findByText('Seats: 14 · $280/mo')).toBeVisible();

    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);

    expect(await screen.findByText('Waitlist for team')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with code' }));

    await waitFor(() => expect(stripeMocks.upgradeToTeamPlan).toHaveBeenCalledWith({ seats: 14 }));
  });

  it('offers the waitlist and starts no checkout while paid upgrades are gated', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);

    expect(await screen.findByText('Waitlist for team')).toBeVisible();
    expect(waitlistMocks.resolveStatus).toHaveBeenCalledTimes(1);
    expect(stripeMocks.upgradeToTeamPlan).not.toHaveBeenCalled();
  });

  it('goes straight to checkout with no waitlist or access code once upgrades are open', async () => {
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: [],
      upgradeGateEnabled: false,
      accessGranted: false,
    });
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const seatInput = await screen.findByRole('spinbutton', { name: 'seatCountLabel' });
    fireEvent.change(seatInput, { target: { value: '6' } });
    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);

    await waitFor(() =>
      expect(stripeMocks.upgradeToTeamPlan).toHaveBeenCalledWith({
        seats: 6,
        billingPeriod: 'yearly',
      }),
    );
    expect(screen.queryByText('Waitlist for team')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Continue with code' })).toBeNull();
  });

  it('reports a checkout that fails to start instead of falling back to the waitlist', async () => {
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: [],
      upgradeGateEnabled: false,
      accessGranted: false,
    });
    stripeMocks.upgradeToTeamPlan.mockRejectedValueOnce(new Error('Checkout is unavailable.'));
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);

    expect(await screen.findByRole('alert')).toHaveTextContent('Checkout is unavailable.');
    expect(screen.queryByText('Waitlist for team')).toBeNull();
    await waitFor(() => expect(teamCta).toBeEnabled());
  });

  it('restores the button and says what happened when checkout answers with a server error', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: ['premium'],
      upgradeGateEnabled: true,
      accessGranted: true,
    });
    stripeMocks.upgradeToPremiumPlan.mockRejectedValueOnce(
      new Error('Premium checkout could not be started. Nothing was charged. Please try again.'),
    );
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Nothing was charged');
    await waitFor(() => expect(screen.getByRole('button', { name: 'premiumCta' })).toBeEnabled());
  });

  it('restores the buttons when the access check itself fails, instead of leaving them dimmed', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: [],
      upgradeGateEnabled: false,
      accessGranted: false,
    });
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    waitlistMocks.resolveStatus.mockRejectedValueOnce(new Error('Gateway Timeout'));
    fireEvent.click(premiumCta);

    expect(await screen.findByRole('alert')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('button', { name: 'premiumCta' })).toBeEnabled());
  });

  it('sends an account that has not confirmed its age to /login/complete before Stripe, and back to /pricing', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: ['premium'],
      upgradeGateEnabled: true,
      accessGranted: true,
    });
    stripeMocks.upgradeToPremiumPlan.mockRejectedValueOnce(
      new AgeConfirmationRequiredError('Confirm your age to continue.'),
    );
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    await waitFor(() =>
      expect(routerMocks.push).toHaveBeenCalledWith('/login/complete?redirectTo=%2Fpricing'),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a paying account a billing path on the Free card, not an enabled Start free link', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'premium', status: 'active' };
    testState.account.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    // The Free card and the comparison table both lead to billing, never to "Start free".
    expect(screen.queryByRole('link', { name: 'freeCta' })).toBeNull();
    expect(within(planCard('Free')).getByRole('link', { name: 'freeCtaPaid' })).toHaveAttribute(
      'href',
      '/settings/billing',
    );
    const billingLinks = screen.getAllByRole('link', { name: 'freeCtaPaid' });
    expect(billingLinks.length).toBeGreaterThan(1);
    for (const link of billingLinks) expect(link).toHaveAttribute('href', '/settings/billing');
  });

  describe('with the checkout state the server reports', () => {
    const CLOSED_NOTICE = /Checkout is temporarily unavailable/;
    const PLAN = {
      monthly: { amountMinor: 2_000, currency: 'usd', localized: false, checkoutReady: true },
    };

    function serveCheckout(state: { checkoutOpen?: boolean }) {
      vi.mocked(global.fetch).mockImplementation(async (input) => {
        if (!String(input).includes('/api/pricing/localized')) {
          return new Promise<Response>(() => undefined);
        }
        return {
          ok: true,
          json: async () => ({
            country: 'US',
            requestedCurrency: 'usd',
            ...state,
            plans: { premium: PLAN, max: PLAN, ultra: PLAN, team: PLAN },
          }),
        } as Response;
      });
    }

    function signIn(plan: 'free' | 'premium', accessGranted: boolean) {
      testState.auth.user = { id: 'user-1', email: 'user@example.com' };
      testState.billing = { plan, status: 'active' };
      const status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted };
      waitlistMocks.status = status;
      waitlistMocks.resolveStatus.mockResolvedValue(status);
      if (plan === 'premium') {
        testState.account.subscription = {
          plan_tier: 'premium',
          status: 'active',
          subscription_source: 'stripe',
        } as never;
      }
    }

    it.each([
      ['closed', { checkoutOpen: false }],
      ['open', { checkoutOpen: true }],
    ])('sends a signed-out visitor to sign-in while checkout is %s', async (_label, state) => {
      serveCheckout(state);
      render(<PricingPage />);
      if (state.checkoutOpen) await waitFor(() => expect(global.fetch).toHaveBeenCalled());
      else await screen.findByText(CLOSED_NOTICE);

      const premium = within(planCard('Premium')).getByRole('button', { name: 'premiumCta' });
      expect(premium).toBeEnabled();
      fireEvent.click(premium);
      expect(routerMocks.push).toHaveBeenCalledWith('/signup?redirectTo=%2Fpricing');
    });

    it.each([
      ['closed', { checkoutOpen: false }],
      ['open', { checkoutOpen: true }],
    ])('offers a waiting Free user the waitlist while checkout is %s', async (_label, state) => {
      signIn('free', false);
      serveCheckout(state);
      render(<PricingPage />);

      const join = await within(planCard('Premium')).findByRole('button', {
        name: 'Join the Premium waitlist',
      });
      await waitFor(() => expect(join).toBeEnabled());
    });

    it('stops a Free user who may upgrade while checkout is closed, and lets them pay once it opens', async () => {
      signIn('free', true);
      serveCheckout({ checkoutOpen: false });
      const closed = render(<PricingPage />);
      await screen.findByText(CLOSED_NOTICE);
      expect(
        within(planCard('Premium')).getByRole('button', { name: 'premiumCta' }),
      ).toBeDisabled();
      closed.unmount();

      serveCheckout({ checkoutOpen: true });
      render(<PricingPage />);
      const open = within(planCard('Premium')).getByRole('button', { name: 'premiumCta' });
      await waitFor(() => expect(open).toBeEnabled());
      expect(screen.queryByText(CLOSED_NOTICE)).toBeNull();
    });

    it('stops a paying user from changing plan while checkout is closed, and lets them once it opens', async () => {
      signIn('premium', true);
      serveCheckout({ checkoutOpen: false });
      const closed = render(<PricingPage />);
      await screen.findByText(CLOSED_NOTICE);
      expect(within(planCard('Max')).getByRole('button', { name: 'maxCta' })).toBeDisabled();
      closed.unmount();

      serveCheckout({ checkoutOpen: true });
      render(<PricingPage />);
      const open = within(planCard('Max')).getByRole('button', { name: 'maxCta' });
      await waitFor(() => expect(open).toBeEnabled());
    });

    it('takes an answer that does not say as closed', async () => {
      serveCheckout({});
      render(<PricingPage />);

      expect(await screen.findByText(CLOSED_NOTICE)).toBeVisible();
    });
  });

  it('keeps Start free for a signed-out visitor', () => {
    render(<PricingPage />);

    expect(within(planCard('Free')).getByRole('link', { name: 'freeCta' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'freeCta' }).length).toBeGreaterThan(1);
  });

  it('offers an account already on Free no Start free link in the card or the table', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'free', status: 'active' };

    render(<PricingPage />);

    expect(screen.queryByRole('link', { name: 'freeCta' })).toBeNull();
  });

  function servePremiumCheckoutPricing() {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      if (String(input).includes('/api/pricing/localized')) {
        return {
          ok: true,
          json: async () => ({
            country: 'US',
            requestedCurrency: 'usd',
            checkoutOpen: true,
            plans: {
              premium: {
                monthly: {
                  amountMinor: 2_000,
                  currency: 'usd',
                  localized: false,
                  checkoutReady: true,
                },
              },
              max: {},
              ultra: {},
              team: {},
            },
          }),
        } as Response;
      }
      return new Promise<Response>(() => undefined);
    });
  }

  it('sends an account that already holds upgrade access straight to checkout', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: ['premium'],
      upgradeGateEnabled: true,
      accessGranted: true,
    });
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    await waitFor(() => expect(stripeMocks.upgradeToPremiumPlan).toHaveBeenCalledWith());
    expect(screen.queryByText('Waitlist for premium')).toBeNull();
  });

  it('opens the waitlist without joining when checkout says upgrade access is required', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.resolveStatus.mockResolvedValue({
      joinedPlans: [],
      upgradeGateEnabled: true,
      accessGranted: true,
    });
    stripeMocks.upgradeToPremiumPlan.mockRejectedValueOnce(
      new UpgradeAccessRequiredError(
        'Paid upgrades are opening in stages. Join the waitlist or enter an access code to continue.',
      ),
    );
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    expect(await screen.findByText('Waitlist for premium')).toBeVisible();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('starts one checkout when the button is pressed twice while upgrade access is read', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    let answerStatus: (status: {
      joinedPlans: string[];
      upgradeGateEnabled: boolean;
      accessGranted: boolean;
    }) => void = () => undefined;
    waitlistMocks.resolveStatus.mockReturnValue(
      new Promise((resolve) => {
        answerStatus = resolve;
      }),
    );
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);
    fireEvent.click(premiumCta);
    expect(premiumCta).toBeDisabled();
    answerStatus({ joinedPlans: [], upgradeGateEnabled: true, accessGranted: true });

    await waitFor(() => expect(stripeMocks.upgradeToPremiumPlan).toHaveBeenCalled());
    expect(stripeMocks.upgradeToPremiumPlan).toHaveBeenCalledTimes(1);
    expect(waitlistMocks.resolveStatus).toHaveBeenCalledTimes(1);
  });

  it('hands the plan buttons back when the waitlist opens instead of checkout', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const premiumCta = await screen.findByRole('button', { name: 'premiumCta' });
    await waitFor(() => expect(premiumCta).toBeEnabled());
    fireEvent.click(premiumCta);

    expect(await screen.findByText('Waitlist for premium')).toBeVisible();
    expect(premiumCta).toBeEnabled();
    expect(stripeMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
  });

  it('labels each paid plan as a waitlist join for an account that can only join, and joins on press', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    const staged = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: false };
    waitlistMocks.status = staged;
    waitlistMocks.resolveStatus.mockResolvedValue(staged);
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    const join = await screen.findByRole('button', { name: 'Join the Premium waitlist' });
    expect(screen.getByRole('button', { name: 'Join the Max waitlist' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'premiumCta' })).toBeNull();
    await waitFor(() => expect(join).toBeEnabled());
    fireEvent.click(join);

    expect(await screen.findByTestId('waitlist-dialog')).toHaveAttribute(
      'data-join-on-open',
      'true',
    );
    expect(screen.getByText('Waitlist for premium')).toBeVisible();
    expect(stripeMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
  });

  it('shows a plan the account already joined as on the waitlist, with the access code reachable', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    const joined = { joinedPlans: ['premium'], upgradeGateEnabled: true, accessGranted: false };
    waitlistMocks.status = joined;
    waitlistMocks.resolveStatus.mockResolvedValue(joined);
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    expect(await screen.findByText('You’re on the waitlist')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Join the Premium waitlist' })).toBeNull();
    const enterCode = screen.getByRole('button', { name: 'Enter access code for Premium' });
    await waitFor(() => expect(enterCode).toBeEnabled());
    fireEvent.click(enterCode);

    expect(await screen.findByTestId('waitlist-dialog')).toHaveAttribute(
      'data-join-on-open',
      'false',
    );
  });

  it('lets an account that can only join the waitlist join it while checkout pricing cannot be verified', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    const staged = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: false };
    waitlistMocks.status = staged;
    waitlistMocks.resolveStatus.mockResolvedValue(staged);
    vi.mocked(global.fetch).mockRejectedValueOnce(new Error('network unavailable'));

    render(<PricingPage />);

    const join = screen.getByRole('button', { name: 'Join the Premium waitlist' });
    await waitFor(() => expect(join).toBeEnabled());
    fireEvent.click(join);

    expect(await screen.findByTestId('waitlist-dialog')).toHaveAttribute(
      'data-join-on-open',
      'true',
    );
    expect(screen.queryByText(/checkout availability/i)).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('lets an account that can only join the waitlist join a plan checkout cannot sell yet', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    const joined = { joinedPlans: ['premium'], upgradeGateEnabled: true, accessGranted: false };
    waitlistMocks.status = joined;
    waitlistMocks.resolveStatus.mockResolvedValue(joined);
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'IN',
        requestedCurrency: 'usd',
        checkoutOpen: true,
        plans: {
          premium: {
            monthly: {
              amountMinor: getPublishedMonthlyPriceCents('premium'),
              currency: 'usd',
              localized: false,
              checkoutReady: false,
            },
          },
          max: {
            monthly: {
              amountMinor: getPublishedMonthlyPriceCents('max'),
              currency: 'usd',
              localized: false,
              checkoutReady: false,
            },
          },
          ultra: {},
          team: {},
        },
      }),
    } as Response);

    render(<PricingPage />);

    await waitFor(() =>
      expect(screen.getAllByText(usd(getPublishedMonthlyPriceUsd('max'))).length).toBeGreaterThan(
        0,
      ),
    );
    const join = screen.getByRole('button', { name: 'Join the Max waitlist' });
    const enterCode = screen.getByRole('button', { name: 'Enter access code for Premium' });
    await waitFor(() => expect(join).toBeEnabled());
    expect(enterCode).toBeEnabled();
    expect(screen.queryByText(/checkout is not available yet/)).toBeNull();
    fireEvent.click(join);

    expect(await screen.findByTestId('waitlist-dialog')).toHaveAttribute(
      'data-join-on-open',
      'true',
    );
    expect(screen.getByText('Waitlist for max')).toBeVisible();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('carries billing notices for a subscriber whose plan buttons change billing', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'premium', status: 'active' };
    testState.account.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
  });

  it('carries billing notices for an account whose plan buttons open checkout', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: true };

    render(<PricingPage />);

    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
  });

  it('keeps billing notices off where the plan buttons only join the waitlist or sign in', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    waitlistMocks.status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: false };

    const view = render(<PricingPage />);

    expect(screen.queryByTestId('service-notices')).toBeNull();

    view.unmount();
    testState.auth.user = null;
    waitlistMocks.status = null;
    render(<PricingPage />);

    expect(screen.queryByTestId('service-notices')).toBeNull();
  });

  it('keeps the purchase label for an account that holds upgrade access', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    const granted = { joinedPlans: ['premium'], upgradeGateEnabled: true, accessGranted: true };
    waitlistMocks.status = granted;
    waitlistMocks.resolveStatus.mockResolvedValue(granted);
    servePremiumCheckoutPricing();

    render(<PricingPage />);

    expect(await screen.findByRole('button', { name: 'premiumCta' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /waitlist/ })).toBeNull();
    expect(screen.queryByText('You’re on the waitlist')).toBeNull();
  });

  it('preserves the chosen Team seats through signed-out authentication', async () => {
    render(<PricingPage />);

    showBusinessPlans();
    const seatInput = await screen.findByRole('spinbutton', { name: 'seatCountLabel' });
    fireEvent.change(seatInput, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'teamCta' }));

    expect(routerMocks.push).toHaveBeenCalledWith(
      '/signup?redirectTo=%2Fpricing%3Fseats%3D3%23pricing-team-title',
    );
  });

  it('opens Team on yearly billing, priced per seat per month, and keeps that cadence after waitlist-code access', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const teamCadence = await screen.findByRole('group', { name: 'Team billing cadence' });
    expect(within(teamCadence).getByRole('button', { name: /annual/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const card = within(screen.getByRole('heading', { name: 'Team' }).closest('article')!);
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('$20')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('perSeatPricingSub')).toBeVisible();
    expect(
      teamSeatRow('seatStandardName').getByText('seatPriceMonthlyAlternate $25'),
    ).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatPremiumName').getByText('$100')).toBeVisible();
    expect(
      teamSeatRow('seatPremiumName').getByText('seatPriceMonthlyAlternate $125'),
    ).toBeVisible();
    expect(teamBillingLine()).toBe('billedYearly, annualSave');
    expect(card.getByText('Seats: 2 · $480/yr')).toBeVisible();
    expect(card.queryByText('$240')).toBeNull();
    expect(card.queryByText('$480')).toBeNull();

    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);

    expect(await screen.findByText('Waitlist for team')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Continue with code' }));

    await waitFor(() =>
      expect(stripeMocks.upgradeToTeamPlan).toHaveBeenCalledWith({
        seats: MIN_PURCHASABLE_SEATS,
        billingPeriod: 'yearly',
      }),
    );
  });

  it('shows the monthly seat price billed monthly once Team is switched to monthly', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const teamCadence = await screen.findByRole('group', { name: 'Team billing cadence' });
    fireEvent.click(within(teamCadence).getByRole('button', { name: 'monthly' }));

    const card = within(screen.getByRole('heading', { name: 'Team' }).closest('article')!);
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('$25')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('seatPriceYearlyAlternate $20')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatPremiumName').getByText('$125')).toBeVisible();
    expect(teamBillingLine()).toBe('billedMonthly, annualSave');
    expect(card.getByText('Seats: 2 · $50/mo')).toBeVisible();

    showBusinessPlans();
    const teamCta = screen.getByRole('button', { name: 'teamCta' });
    await waitFor(() => expect(teamCta).toBeEnabled());
    fireEvent.click(teamCta);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with code' }));

    await waitFor(() =>
      expect(stripeMocks.upgradeToTeamPlan).toHaveBeenCalledWith({ seats: MIN_PURCHASABLE_SEATS }),
    );
  });

  it.each([
    ['premium', 'monthly', 'false'],
    ['team', 'yearly', 'true'],
  ] as const)(
    'opens Team on the %s subscriber’s own %s cadence, which a mid-cycle change must keep',
    async (plan, interval, annualPressed) => {
      testState.auth.user = { id: 'user-1', email: 'user@example.com' };
      testState.billing = { plan, status: 'active' };
      testState.account.subscription = {
        tier: plan,
        status: 'active',
        subscription_source: 'stripe',
      };
      mockPricingFetch(TEAM_BOTH_CADENCES, { plan, interval });

      render(<PricingPage />);

      showBusinessPlans();
      const teamCadence = await screen.findByRole('group', { name: 'Team billing cadence' });
      await waitFor(() =>
        expect(within(teamCadence).getByRole('button', { name: /annual/i })).toHaveAttribute(
          'aria-pressed',
          annualPressed,
        ),
      );
    },
  );

  it('prices the Team comparison column at the cadence the Team card has selected', async () => {
    mockPricingFetch(TEAM_BOTH_CADENCES);

    render(<PricingPage />);

    showBusinessPlans();
    const cadence = await screen.findByRole('group', { name: 'Team billing cadence' });
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('$20 perSeatPricingSub');
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('billedYearly');

    fireEvent.click(within(cadence).getByRole('button', { name: 'monthly' }));

    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('$25 perSeatPricingSub');
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('billedMonthly');
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).not.toHaveTextContent('billedYearly');
  });

  it('does not offer a Team yearly cadence when the yearly Price is not checkout-ready (fail-closed)', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'US',
        requestedCurrency: 'usd',
        checkoutOpen: true,
        plans: {
          premium: {},
          max: {},
          ultra: {},
          team: {
            monthly: { amountMinor: 2_500, currency: 'usd', localized: false, checkoutReady: true },
            // Present but not checkout-ready (no Stripe price carries agi_team_yearly yet).
            yearly: {
              amountMinor: 24_000,
              currency: 'usd',
              localized: false,
              checkoutReady: false,
            },
          },
        },
      }),
    } as Response);

    render(<PricingPage />);

    showBusinessPlans();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'teamCta' })).toBeInTheDocument(),
    );
    expect(screen.queryByRole('group', { name: 'Team billing cadence' })).toBeNull();
  });

  it('clamps a seat count below the minimum instead of sending it to checkout', async () => {
    render(<PricingPage />);

    showBusinessPlans();
    const seatInput = await screen.findByRole('spinbutton', { name: 'seatCountLabel' });
    // The floor is 2 since 2026-08-08; a one-person Team belongs on Premium.
    for (const tooFew of ['0', '-5', '1']) {
      fireEvent.change(seatInput, { target: { value: tooFew } });
      expect(screen.getByText('Seats: 2 · $50/mo')).toBeVisible();
      fireEvent.blur(seatInput);
      expect(seatInput).toHaveValue(MIN_PURCHASABLE_SEATS);
    }
  });

  it('shows the enforceable usage, project, storage, MCP, media, and developer-surface plan differences', async () => {
    render(<PricingPage />);

    const connectorsPending = connectorFeatureNote() !== undefined;
    const developerSurfacesPending = !planCapabilityReleased('developer_surfaces');

    const contextFormat = new Intl.NumberFormat('en', {
      notation: 'compact',
      maximumFractionDigits: 2,
    });
    const column = (
      plan: BillingPlanTier,
      facts: {
        usage: string;
        projects: string;
        storage: string;
        downloads: string;
        attachment: string;
        customMcp: string;
        chats: string;
        scheduledTasks: string;
        sandboxes: string;
        training?: string;
        premiumFeatures?: boolean;
        video?: boolean;
        teamAdmin?: boolean;
        enterpriseControls?: boolean;
      },
    ) => {
      const included = (yes: boolean | undefined) => (yes ? INCLUDED : NOT_INCLUDED);
      const all = comparisonColumn(BILLING_PLAN_PRICING[plan].label);
      const stated = Object.fromEntries(
        Object.entries(all).filter(([label]) => !label.startsWith('compareModels')),
      );
      expect(stated, plan).toEqual({
        compareRowManagedUsage: facts.usage,
        compareRowContextWindow: `Up to ${contextFormat.format(getPlanContextWindowTokens(plan) ?? 0)} tokens`,
        [CAPABILITY.managed_chat]: INCLUDED,
        [CAPABILITY.projects]: facts.projects,
        compareRowKnowledgeStorage: facts.storage,
        compareRowMonthlyDownloads: facts.downloads,
        compareRowAttachmentSize: facts.attachment,
        compareRowOfficeFiles: INCLUDED,
        [CAPABILITY.memory_personalization]: INCLUDED,
        compareRowVoice: plan === 'free' ? 'compareVoiceMinutes' : INCLUDED,
        compareRowCustomMcp:
          connectorsPending && facts.customMcp !== NOT_INCLUDED
            ? `${facts.customMcp} · ${COMING_SOON_LABEL}`
            : facts.customMcp,
        compareRowConcurrentChats: facts.chats,
        compareRowScheduledTasks: facts.scheduledTasks,
        compareRowSandboxes: facts.sandboxes,
        [CAPABILITY.skills]: INCLUDED,
        // D-2026-12-07-04: the same words on every plan, Free included.
        [CAPABILITY.connectors]: connectorsReleased()
          ? INCLUDED
          : hasReleasedConnectors()
            ? 'compareConnectorsSomeApps'
            : COMING_SOON_LABEL,
        // Remote Control ships as Coming soon (decision E31) on every plan that would include it.
        [CAPABILITY.remote_control]: plan === 'free' ? NOT_INCLUDED : COMING_SOON_LABEL,
        [CAPABILITY.agi_work]: included(facts.premiumFeatures),
        [CAPABILITY.deep_research]: included(facts.premiumFeatures),
        [CAPABILITY.council]: included(facts.premiumFeatures),
        [CAPABILITY.image_generation]: included(facts.premiumFeatures),
        [CAPABILITY.video_generation]: included(facts.video),
        [CAPABILITY.managed_api]: included(facts.premiumFeatures),
        [CAPABILITY.developer_surfaces]:
          facts.premiumFeatures && developerSurfacesPending
            ? COMING_SOON_LABEL
            : included(facts.premiumFeatures),
        [CAPABILITY.team_admin]: included(facts.teamAdmin),
        [CAPABILITY.enterprise_controls]: included(facts.enterpriseControls),
        compareRowTrainsOnContent: facts.training ?? 'compareNo',
      });
    };

    column('free', {
      usage: 'compareFreeUsage',
      projects: '5',
      storage: '500 MB',
      downloads: '775 MB',
      attachment: '25 MB',
      customMcp: '1',
      chats: '1',
      scheduledTasks: NOT_INCLUDED,
      sandboxes: '2 at once, 60 min each',
    });
    column('premium', {
      usage: INCLUDED,
      projects: 'noSetLimit',
      storage: '20 GB',
      downloads: '3 GB',
      attachment: '25 MB',
      customMcp: '25',
      chats: '4',
      scheduledTasks: '10',
      sandboxes: '10 at once, 24 h each',
      premiumFeatures: true,
    });
    column('max', {
      usage: '5x more usage than Premium',
      projects: 'noSetLimit',
      storage: '50 GB',
      downloads: '15 GB',
      attachment: '25 MB',
      customMcp: 'noSetLimit',
      chats: '20',
      scheduledTasks: '50',
      sandboxes: '20 at once, 24 h each',
      premiumFeatures: true,
    });
    column('ultra', {
      usage: 'noSessionLimit · 10x more weekly usage than Premium',
      projects: 'noSetLimit',
      storage: '100 GB',
      downloads: '30 GB',
      attachment: '25 MB',
      customMcp: 'noSetLimit',
      chats: '40',
      scheduledTasks: '50',
      sandboxes: '20 at once, 24 h each',
      premiumFeatures: true,
      video: true,
    });

    showBusinessPlans();
    column('team', {
      usage: 'Same usage as Premium for every seat',
      projects: 'noSetLimit',
      storage: '25 GB',
      downloads: '3.3 GB',
      attachment: '25 MB',
      customMcp: '25',
      chats: '4',
      scheduledTasks: '10',
      sandboxes: '10 at once, 24 h each',
      premiumFeatures: true,
      teamAdmin: true,
    });
    expect(comparisonPlans()).toEqual(['Team', 'Enterprise']);
  });

  it('qualifies the developer-surface row with each surface release status and never calls it included before release', () => {
    render(<PricingPage />);

    const status = `${SURFACE_NAMES.cli}: ${SURFACE_STATUS.cli}; ${SURFACE_NAMES.vscode}: ${SURFACE_STATUS.vscode}`;
    const row = comparisonRow(CAPABILITY.developer_surfaces);
    expect(row.note).toBe(status);
    const eligible = planCapabilityReleased('developer_surfaces') ? INCLUDED : COMING_SOON_LABEL;
    const plans = Object.entries(row.cells);
    expect(plans.length).toBeGreaterThan(0);
    for (const [plan, value] of plans) {
      const planId = PLAN_ID_BY_LABEL.get(plan);
      expect(planId, plan).toBeDefined();
      expect(value, plan).toBe(
        canUseBillingPlanCapability(planId, 'developer_surfaces') ? eligible : NOT_INCLUDED,
      );
    }
  });

  it('shows no unreleased capability as included anywhere in the comparison', () => {
    render(<PricingPage />);

    const pending = (Object.keys(BILLING_PLAN_CAPABILITY_LABELS) as BillingPlanCapability[])
      .filter((capability) => !planCapabilityReleased(capability))
      .map((capability) => planCapabilityLabel(capability));
    for (const row of comparisonRows().filter((candidate) => pending.includes(candidate.label))) {
      expect(Object.values(row.cells), row.label).not.toContain(INCLUDED);
    }
    if (connectorFeatureNote() !== undefined) {
      for (const [plan, value] of Object.entries(comparisonRow('compareRowCustomMcp').cells)) {
        if (value !== NOT_INCLUDED) expect(value, plan).toContain(COMING_SOON_LABEL);
      }
    }
  });

  it('labels the chat and connector rows with what has shipped', () => {
    render(<PricingPage />);

    // The label follows the release state (web, then each extension as it ships).
    expect(planCapabilityLabel('managed_chat')).toMatch(
      new RegExp(`^${CLOUD} chat on the web`, 'u'),
    );
    expect(comparisonRow(planCapabilityLabel('managed_chat')).label).toBe(
      planCapabilityLabel('managed_chat'),
    );
    expect(comparisonRows().map((row) => row.label)).not.toContain(
      BILLING_PLAN_CAPABILITY_LABELS.managed_chat,
    );
    const connectorNote = connectorFeatureNote() ?? '';
    expect(connectorNote).not.toBe('');
    expect(comparisonRow(CAPABILITY.skills).label).toBe(planCapabilityLabel('skills'));
    expect(comparisonRow(CAPABILITY.skills).label).not.toMatch(/connector/i);
    expect(comparisonRow(CAPABILITY.skills).note).toBe('');
    expect(comparisonRow(CAPABILITY.connectors).note).toBe(connectorNote);
    // Its cells say "Coming soon", so it must not repeat that some apps connect today.
    expect(comparisonRow('compareRowCustomMcp').note).toBe('');
  });

  it('keeps unreleased connectors, MCP servers and CLI access out of the plan cards', async () => {
    expect(connectorFeatureNote()).toBeDefined();
    render(<PricingPage />);

    const lockedKeys =
      /\b(premiumFeature2|maxFeature4|maxFeature5|ultraFeature4|ultraFeature5|teamFeature3)\b/;
    expect(document.body.textContent).not.toMatch(lockedKeys);
    expect(within(planCard('Premium')).getByText('cardMoreChats')).toBeVisible();
    expect(within(planCard('Max')).getByText('cardExtendedProjects')).toBeVisible();
    expect(within(planCard('Ultra')).getByText('cardLargestStorage')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/unlimited/i);
    expect(document.body.textContent).not.toMatch(lockedKeys);
  });

  it('lists Deep Research as a comparison row derived from the plan catalog', async () => {
    render(<PricingPage />);

    expect(comparisonRow('Deep Research').cells).toEqual({
      Free: NOT_INCLUDED,
      Premium: INCLUDED,
      Max: INCLUDED,
      Ultra: INCLUDED,
    });
  });

  it('puts plans across the top and capabilities grouped by task down the side, inside one labelled scroll box', async () => {
    render(<PricingPage />);

    const table = screen.getByRole('table', { name: 'compareHeading' });
    expect(table).toBe(comparisonTable());
    expect(document.querySelectorAll('table')).toHaveLength(1);
    expect(table.closest('section')?.querySelector('details')).toBeNull();
    const scrollBoxes = document.querySelectorAll('[role="region"]');
    expect(scrollBoxes).toHaveLength(1);
    expect(scrollBoxes[0]).toHaveAccessibleName('compareHeading');
    expect(scrollBoxes[0]).toHaveAttribute('tabindex', '0');
    expect(scrollBoxes[0]?.firstElementChild).toBe(table);
    expect(screen.queryByText(/compare(Show|Hide)FullTable|compareScrollCue/)).toBeNull();
    expect(table.querySelectorAll('button, select')).toHaveLength(0);
    expect([...table.querySelectorAll('tbody a')]).toHaveLength(0);
    expect(comparisonPlanHeader('Free').querySelector('a')).toHaveAttribute('href', WEB_ENTRY_HREF);
    for (const [plan, id] of [
      ['Premium', 'premium'],
      ['Max', 'max'],
      ['Ultra', 'ultra'],
    ] as const) {
      expect(comparisonPlanHeader(plan).querySelector('a')).toHaveAttribute(
        'href',
        `/upgrade/${id}`,
      );
    }

    expect(comparisonPlans()).toEqual(['Free', 'Premium', 'Max', 'Ultra']);
    for (const header of comparisonPlanHeaders()) {
      expect(header).toHaveAttribute('scope', 'col');
      expect(
        header.querySelector('[data-part="compare-plan-price"]')?.textContent?.trim(),
      ).not.toBe('');
    }
    expect(comparisonPlanHeader('Free')).toHaveTextContent('$0perMonth');
    expect(comparisonPlanHeader('Premium')).toHaveTextContent('$20perMonth');
    expect(comparisonPlanHeader('Max')).toHaveTextContent('$100perMonth');
    expect(comparisonPlanHeader('Ultra')).toHaveTextContent('$200perMonth');

    const groups = [...table.querySelectorAll('tbody')].map((body) => ({
      heading: body.querySelector('tr[data-part="compare-group"] th'),
      rows: [...body.querySelectorAll('th[scope="row"] [data-part="row-label"]')].map(
        (label) => label.textContent,
      ),
    }));
    expect(groups.map((group) => group.heading?.textContent)).toEqual([
      'compareGroupUsage',
      'compareGroupModels',
      'compareGroupResearch',
      'compareGroupProjects',
      'compareGroupTools',
      'compareGroupAdmin',
    ]);
    for (const group of groups) {
      expect(group.heading).toHaveAttribute('scope', 'rowgroup');
      expect(group.heading).toHaveAttribute('colspan', String(comparisonPlans().length + 1));
      expect(group.rows.length).toBeGreaterThan(0);
    }
    expect(groups[0]?.rows).toEqual([
      CAPABILITY.managed_chat,
      'compareRowManagedUsage',
      'compareRowContextWindow',
      'compareRowConcurrentChats',
    ]);
    expect(groups[2]?.rows).toEqual([
      CAPABILITY.deep_research,
      CAPABILITY.council,
      CAPABILITY.agi_work,
      CAPABILITY.image_generation,
      CAPABILITY.video_generation,
    ]);
    expect(groups[3]?.rows).toEqual([
      CAPABILITY.projects,
      'compareRowKnowledgeStorage',
      'compareRowMonthlyDownloads',
      'compareRowAttachmentSize',
      'compareRowOfficeFiles',
      CAPABILITY.memory_personalization,
      'compareRowVoice',
    ]);
    expect(groups[4]?.rows).toEqual([
      CAPABILITY.skills,
      CAPABILITY.connectors,
      'compareRowCustomMcp',
      'compareRowScheduledTasks',
      'compareRowSandboxes',
      CAPABILITY.remote_control,
      CAPABILITY.managed_api,
      CAPABILITY.developer_surfaces,
    ]);
    expect(groups[5]?.rows).toEqual([
      CAPABILITY.team_admin,
      CAPABILITY.enterprise_controls,
      'compareRowTrainsOnContent',
    ]);
    for (const row of table.querySelectorAll('tbody tr:not([data-part="compare-group"])')) {
      expect(row.querySelectorAll('th')).toHaveLength(1);
      expect(row.firstElementChild).toHaveAttribute('scope', 'row');
    }
    expect(table.textContent).not.toMatch(/BestFor|credit/i);
  });

  it('lists each model tier with its catalog models beneath it and a check for every plan that runs all of them', async () => {
    render(<PricingPage />);

    const roster = [
      ...new Set([
        ...getAllowedModelsForTier('economy'),
        ...getAllowedModelsForTier('premium_additions'),
        ...getAllowedModelsForTier('flagship_additions'),
      ]),
    ];
    const tiers = [
      ['free', 'compareModelsFree'],
      ['premium', 'compareModelsBalanced'],
      ['max', 'compareModelsFlagship'],
    ] as const;
    const matchesCatalog = () => {
      const listed = comparisonRows()
        .filter((row) => row.label.startsWith('compareModels'))
        .map((row) => row.label);
      const expected = tiers.filter(([floor]) =>
        roster.some((modelId) => getMinimumRequiredTier(modelId) === floor),
      );
      expect(listed).toEqual(expected.map(([, label]) => label));
      for (const [floor, label] of expected) {
        const modelIds = roster.filter((modelId) => getMinimumRequiredTier(modelId) === floor);
        const row = comparisonRow(label);
        expect(row.note).toBe(
          modelIds.map((modelId) => getModelMetadataById(modelId)?.name).join(', '),
        );
        for (const [plan, value] of Object.entries(row.cells)) {
          const planId = PLAN_ID_BY_LABEL.get(plan);
          expect(planId, plan).toBeDefined();
          expect(value, `${label} on ${plan}`).toBe(
            modelIds.every((modelId) => canAccessModelForSubscriptionTier(modelId, planId!))
              ? INCLUDED
              : NOT_INCLUDED,
          );
        }
      }
    };

    matchesCatalog();
    expect(comparisonRow('compareModelsBalanced').cells).toEqual({
      Free: NOT_INCLUDED,
      Premium: INCLUDED,
      Max: INCLUDED,
      Ultra: INCLUDED,
    });
    expect(comparisonRow('compareModelsFlagship').cells).toEqual({
      Free: NOT_INCLUDED,
      Premium: NOT_INCLUDED,
      Max: INCLUDED,
      Ultra: INCLUDED,
    });
  });

  it('explains Local and BYOK under the table instead of giving them columns', async () => {
    render(<PricingPage />);

    const local = formatPrivacyModeLabel('local');
    const byok = formatPrivacyModeLabel('byok');
    const note = document.querySelector('[data-part="local-note"]');
    expect(note).toHaveTextContent(
      `${local} and ${byok} are always free and are not plans in this table.`,
    );
    expect(note).toHaveTextContent(`neither draws on ${CLOUD} usage`);
    expect(note).toHaveTextContent(`${SURFACE_NAMES.cli}: ${SURFACE_STATUS.cli}.`);
    expect(note?.textContent).not.toMatch(/\{\{|every surface/);

    const localPlans = [BILLING_PLAN_PRICING['local-only'].label, BILLING_PLAN_PRICING.byok.label];
    for (const plan of localPlans) expect(comparisonPlans()).not.toContain(plan);
    expect(note).toBeVisible();
  });

  describe('image and video generation for plans without it', () => {
    function mediaCells(plan: string): string[] {
      const column = comparisonColumn(plan);
      return [CAPABILITY.image_generation, CAPABILITY.video_generation].map(
        (capability) => column[capability] ?? '',
      );
    }

    it('marks Free as not including either kind, Premium as including images, and offers no preview', () => {
      render(<PricingPage />);

      expect(mediaCells('Free')).toEqual([NOT_INCLUDED, NOT_INCLUDED]);
      expect(mediaCells('Premium')).toEqual([INCLUDED, NOT_INCLUDED]);
      expect(mediaCells('Ultra')).toEqual([INCLUDED, INCLUDED]);
      showBusinessPlans();
      expect(mediaCells('Team')).toEqual([INCLUDED, NOT_INCLUDED]);
      expect(screen.queryByText(/^freeMedia/)).toBeNull();
      expect(screen.queryByText(/preview/iu)).toBeNull();
    });

    it('says under the row that the person picks the video model while the catalog routes none', () => {
      render(<PricingPage />);

      const note = screen.queryAllByText('comparePickModelNote');
      expect(note.length > 0).toBe(capabilityService('video') === 'pick');
      expect(screen.queryByText('compareNotAvailable')).toBeNull();
    });

    it('says not available in the card and the table when no video model is left', () => {
      vi.mocked(capabilityService).mockImplementation((capability) =>
        capability === 'video' ? 'none' : 'automatic',
      );
      try {
        render(<PricingPage />);

        expect(mediaCells('Ultra')).toEqual([INCLUDED, 'compareNotAvailable']);
        expect(mediaCells('Free')).toEqual([NOT_INCLUDED, NOT_INCLUDED]);
        expect(screen.queryByText('comparePickModelNote')).toBeNull();
        const ultra = within(screen.getByRole('heading', { name: 'Ultra' }).closest('article')!);
        expect(ultra.getByText('featureNotAvailable')).toBeVisible();
        expect(ultra.queryByText('ultraFeature3')).toBeNull();
      } finally {
        vi.mocked(capabilityService).mockReset();
      }
    });

    it('never asks for a free media offer', () => {
      render(<PricingPage />);

      const requested = vi.mocked(global.fetch).mock.calls.map(([input]) => String(input));
      expect(requested.some((url) => url.includes('media-offer'))).toBe(false);
    });
  });

  it('keeps cards descriptive and exact usage comparisons in the table', async () => {
    render(<PricingPage />);

    const cardOf = (name: string) =>
      within(screen.getByRole('heading', { name }).closest('article')!);
    expect(cardOf('Premium').queryByText(/than Free/)).toBeNull();
    expect(comparisonRow('compareRowManagedUsage').cells['Premium']).toBe(INCLUDED);
    expect(screen.queryByText(/more usage per session than Free/)).toBeNull();
    expect(cardOf('Premium').queryByText('cardExpandedUsage')).toBeNull();
    expect(cardOf('Max').getByText('cardExtendedUsage')).toBeVisible();
    expect(cardOf('Ultra').getByText('cardHighestUsage')).toBeVisible();
    expect(screen.getAllByText('5x more usage than Premium').length).toBeGreaterThan(0);
    expect(screen.getAllByText('noSessionLimit').length).toBeGreaterThan(0);
    expect(screen.getAllByText('10x more weekly usage than Premium').length).toBeGreaterThan(0);
    expect(screen.getByText('usageWindowsExplainer flagshipShare')).toBeVisible();
    showBusinessPlans();
    expect(teamSeatRow('seatStandardName').getByText('Same usage as Premium')).toBeVisible();
    expect(teamSeatRow('seatPremiumName').getByText('cardPremiumSeatUsage')).toBeVisible();

    expect(screen.queryByText(/credits per 5 hours|planCreditWindows/)).toBeNull();
  });

  it('shows a buyer in any country the USD base price, never a converted or tax-inclusive one', async () => {
    const entry = (plan: 'premium' | 'max' | 'ultra') => ({
      monthly: {
        amountMinor: getPublishedMonthlyPriceCents(plan),
        currency: 'usd',
        localized: false,
        taxIncluded: false,
        checkoutReady: true,
      },
    });
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'IN',
        requestedCurrency: 'usd',
        checkoutOpen: true,
        plans: {
          premium: entry('premium'),
          max: entry('max'),
          ultra: entry('ultra'),
          team: {},
        },
      }),
    } as Response);

    render(<PricingPage />);

    await waitFor(() =>
      expect(
        screen.getAllByText(usd(getPublishedMonthlyPriceUsd('premium'))).length,
      ).toBeGreaterThan(0),
    );
    expect(screen.getAllByText(usd(getPublishedMonthlyPriceUsd('premium'))).length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/₹/)).toBeNull();
    expect(screen.queryByText(/taxIncluded/)).toBeNull();
    expect(screen.getAllByText(/pricingFootnote/).length).toBeGreaterThan(0);
  });

  it('sends an active paid subscriber to the order screen instead of charging from the card', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'premium', status: 'active' };
    testState.account.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);
    fireEvent.click(screen.getByRole('button', { name: 'maxCta' }));

    // A mid-cycle upgrade bills the saved card with no Stripe screen in the way,
    // so the pricing card must not be able to start one. /upgrade/max is where
    // the proration is priced, the payment method named and assent taken.
    await waitFor(() => expect(routerMocks.push).toHaveBeenCalledWith('/upgrade/max'));
    expect(stripeMocks.upgradePlanMidCycle).not.toHaveBeenCalled();
    expect(stripeMocks.upgradeToMaxPlan).not.toHaveBeenCalled();
  });

  it('sells individual plans monthly only, with no annual toggle beside them', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'premium', status: 'active' };
    testState.account.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);
    expect(screen.queryByRole('button', { name: /annual/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'maxCta' }));

    await waitFor(() => expect(routerMocks.push).toHaveBeenCalledWith('/upgrade/max'));
  });

  it('keeps refetching after a seat change is confirmed, because the webhook writes it later', async () => {
    // Team still confirms in-page, because its price depends on a seat count
    // chosen here. /api/upgrade answers `webhook_pending`: Stripe has charged,
    // but the seats are only written when customer.subscription.updated lands,
    // so a single refetch on confirm re-reads the old count.
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'team', status: 'active' };
    testState.account.subscription = {
      tier: 'team',
      status: 'active',
      subscription_source: 'stripe',
    };
    stripeMocks.previewUpgrade.mockResolvedValueOnce({
      amountDueNowCents: 4200,
      currency: 'usd',
      previewToken: 'signed-preview-token',
      recurring: { amountCents: 22_500, currency: 'usd', taxBehavior: 'exclusive' },
    });
    stripeMocks.upgradePlanMidCycle.mockResolvedValueOnce({ activation: 'webhook_pending' });

    render(<PricingPage />);
    showBusinessPlans();
    fireEvent.click(screen.getByRole('button', { name: 'changeSeatsCta' }));

    const confirmBtn = await screen.findByRole('button', { name: /confirm/i });
    await waitFor(() => expect(confirmBtn).toBeEnabled());
    fireEvent.click(confirmBtn);

    await waitFor(() => expect(stripeMocks.upgradePlanMidCycle).toHaveBeenCalled());
    await waitFor(() => expect(billingMocks.refetch.mock.calls.length).toBeGreaterThan(1), {
      timeout: 10_000,
    });
  }, 15_000);

  it.each([
    ['apple', 'Manage with Apple', '/settings/billing'],
    ['google', 'Manage with Google Play', '/settings/billing'],
    ['manual', 'Contact administrator', '/settings/team'],
    [undefined, 'Review billing', '/settings/billing'],
  ] as const)(
    'routes an active %s-owned plan to its billing owner instead of a Stripe preview',
    async (source, actionLabel, href) => {
      testState.auth.user = { id: 'user-1', email: 'user@example.com' };
      testState.billing = { plan: 'premium', status: 'active' };
      testState.account.subscription = {
        tier: 'premium',
        status: 'active',
        ...(source ? { subscription_source: source } : {}),
      };

      render(<PricingPage />);

      const ownerActions = screen.getAllByRole('link', { name: actionLabel });
      expect(ownerActions.length).toBeGreaterThan(0);
      for (const ownerAction of ownerActions) {
        expect(ownerAction).toHaveAttribute('href', href);
      }
      expect(screen.queryByRole('button', { name: 'maxCta' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'switchToPlanCta' })).toBeNull();
      expect(stripeMocks.previewUpgrade).not.toHaveBeenCalled();
    },
  );

  it('prevents active subscribers from purchasing their current or a lower plan', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'max', status: 'active' };
    testState.account.subscription = {
      tier: 'max',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    expect(screen.getByRole('button', { name: 'Current plan' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'switchToPlanCta' }));
    expect(await screen.findByText('Downgrade review for premium')).toBeVisible();
    expect(stripeMocks.upgradeToPremiumPlan).not.toHaveBeenCalled();
    expect(stripeMocks.previewUpgrade).not.toHaveBeenCalled();
    expect(stripeMocks.openBillingPortal).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'premiumCta' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'maxCta' })).toBeNull();
    expect(screen.getByRole('button', { name: 'ultraCta' })).toBeEnabled();
  });

  it.each(['premium', 'max', 'ultra'])(
    'tells a personal %s subscriber how to move to Team instead of opening an upgrade the server refuses',
    async (plan) => {
      testState.auth.user = { id: 'user-1', email: 'user@example.com' };
      testState.billing = { plan, status: 'active' };
      testState.account.subscription = {
        tier: plan,
        status: 'active',
        subscription_source: 'stripe',
      };

      render(<PricingPage />);
      showBusinessPlans();

      const team = within(planCard('Team'));
      expect(team.getByRole('link', { name: 'contactSalesCta' })).toHaveAttribute(
        'href',
        '/contact-sales',
      );
      expect(team.getByText('teamFromPersonalPlan')).toBeVisible();
      expect(team.queryByRole('button', { name: 'teamCta' })).toBeNull();
    },
  );

  it('routes a Team subscriber to seat changes, not to an individual upgrade', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'team', status: 'active' };
    testState.account.subscription = {
      tier: 'team',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    // Individual plans must NOT read as upgrades from an org plan, converting a
    // Team subscription into a personal one would strand the other seats. These
    // assertions belong on the individual tab, which is the default.
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Manage billing' }).length).toBeGreaterThan(0),
    );
    expect(screen.queryByRole('button', { name: 'maxCta' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'switchToPlanCta' })).toBeNull();

    // Opens the Stripe portal rather than linking to /billing. The old href
    // closed a loop with no exit, /billing redirects to /settings/billing,
    // whose "Adjust plan" button is what sends the user to /pricing, so a
    // subscriber could never reach a control that actually changes the plan.
    const [manageBilling] = screen.getAllByRole('button', { name: 'Manage billing' });
    expect(manageBilling).not.toHaveAttribute('href');
    fireEvent.click(manageBilling!);
    await waitFor(() => expect(stripeMocks.openBillingPortal).toHaveBeenCalledTimes(1));

    // Not "Current plan": a growing org's actionable change is more seats.
    showBusinessPlans();
    expect(screen.getByRole('button', { name: 'changeSeatsCta' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'teamCta' })).toBeNull();
  });

  it('keeps paid checkout disabled until trusted localized prices are ready', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    render(<PricingPage />);

    expect(screen.getByRole('button', { name: 'premiumCta' })).toBeDisabled();
    expect(screen.getByText('Loading checkout availability…')).toBeTruthy();
  });

  it('disables only plans whose trusted localized checkout price is unavailable', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'US',
        requestedCurrency: 'usd',
        checkoutOpen: true,
        plans: {
          premium: {
            monthly: {
              amountMinor: 2_000,
              currency: 'usd',
              localized: false,
              checkoutReady: false,
            },
          },
          max: {
            monthly: {
              amountMinor: 10_000,
              currency: 'usd',
              localized: false,
              checkoutReady: true,
            },
          },
          ultra: {
            monthly: {
              amountMinor: 20_000,
              currency: 'usd',
              localized: false,
              checkoutReady: true,
            },
          },
          team: {
            monthly: {
              amountMinor: 2_500,
              currency: 'usd',
              localized: false,
              checkoutReady: true,
            },
            yearly: {
              amountMinor: 24_000,
              currency: 'usd',
              localized: false,
              checkoutReady: true,
            },
          },
        },
      }),
    } as Response);

    render(<PricingPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'premiumCta' })).toBeDisabled());
    expect(screen.getByRole('button', { name: 'maxCta' })).toBeEnabled();
    const notice = screen.getByText('Premium checkout is not available yet.');
    expect(planCard('Premium')).toContainElement(notice);
    expect(notice.closest<HTMLElement>('[data-part="plan-action"]')).toContainElement(
      screen.getByRole('button', { name: 'premiumCta' }),
    );
  });

  it('keeps checkout disabled when regional pricing verification fails', async () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    vi.mocked(global.fetch).mockRejectedValueOnce(new Error('network unavailable'));

    render(<PricingPage />);

    expect(
      await screen.findByText(
        'Checkout availability could not be verified. Refresh this page to try again.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'premiumCta' })).toBeDisabled();
  });

  it('uses localized monthly Premium pricing while keeping Team per seat', async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        country: 'GB',
        requestedCurrency: 'gbp',
        plans: {
          premium: {
            monthly: {
              amountMinor: 1_700,
              currency: 'gbp',
              localized: true,
              checkoutReady: true,
            },
          },
          max: {},
          ultra: {},
          team: {
            monthly: {
              amountMinor: 1_800,
              currency: 'gbp',
              localized: true,
              checkoutReady: true,
            },
          },
        },
      }),
    } as Response);

    render(<PricingPage />);

    await waitFor(() => expect(screen.getAllByText('£17').length).toBeGreaterThan(0));
    expect(comparisonPlanHeader('Premium')).toHaveTextContent('£17perMonth');
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('£18 perSeatPricingSub');
    showBusinessPlans();
    expect(comparisonPlanHeader('Team')).toHaveTextContent('billedMonthly');
  });

  describe('Team seat types', () => {
    const TEAM_PRICES = {
      monthly: { amountMinor: 2_500, currency: 'usd', localized: false, checkoutReady: true },
    };
    const PREMIUM_PRICES = {
      monthly: { amountMinor: 12_500, currency: 'usd', localized: false, checkoutReady: true },
    };

    function mockSeatTypePrices(team: unknown, teamPremium?: unknown) {
      vi.mocked(global.fetch).mockImplementation(async (input) => {
        if (!String(input).includes('/api/pricing/localized')) {
          return new Promise<Response>(() => undefined);
        }
        return {
          ok: true,
          json: async () => ({
            country: 'US',
            requestedCurrency: 'usd',
            checkoutOpen: true,
            plans: {
              premium: {},
              max: {},
              ultra: {},
              team,
              ...(teamPremium ? { team_premium: teamPremium } : {}),
            },
          }),
        } as Response;
      });
    }

    function teamCard() {
      return within(screen.getByRole('heading', { name: 'Team' }).closest('article')!);
    }

    it('prices both seat types on the Team card from the catalog', async () => {
      render(<PricingPage />);

      showBusinessPlans();
      const card = teamCard();
      showBusinessPlans();
      expect(teamSeatRow('seatStandardName').getByText('$25')).toBeVisible();
      showBusinessPlans();
      expect(teamSeatRow('seatPremiumName').getByText('$125')).toBeVisible();
      expect(card.getByText('seatTypesNote')).toBeVisible();
      expect(card.queryByText('seatTypeStandardLine')).toBeNull();
      expect(card.queryByText('seatTypePremiumLine')).toBeNull();
    });

    it('prices the Premium seat in the Team band, with its usage against a Standard seat, and keeps one Team column', async () => {
      render(<PricingPage />);

      showBusinessPlans();
      expect(teamSeatRow('seatPremiumName').getByText('$125')).toBeVisible();
      showBusinessPlans();
      expect(teamSeatRow('seatPremiumName').getByText('perSeatPricingSub')).toBeVisible();
      expect(teamSeatRow('seatPremiumName').getByText('cardPremiumSeatUsage')).toBeVisible();
      expect(screen.getByText(/seatPremiumName: 5x the usage of a Standard seat/)).toBeVisible();
      showBusinessPlans();
      expect(comparisonPlanHeader('Team')).toHaveTextContent('$25');
      expect(comparisonPlans()).not.toContain('Team Premium');
      expect(comparisonPlans()).toContain('Enterprise');
    });

    it('totals a mixed team from both seat prices and keeps Premium seats inside the seat count', async () => {
      mockSeatTypePrices(TEAM_PRICES, PREMIUM_PRICES);
      render(<PricingPage />);

      showBusinessPlans();
      const card = teamCard();
      fireEvent.change(card.getByRole('spinbutton', { name: 'seatCountLabel' }), {
        target: { value: '5' },
      });
      fireEvent.change(await card.findByRole('spinbutton', { name: 'premiumSeatCountLabel' }), {
        target: { value: '9' },
      });

      expect(card.getByRole('spinbutton', { name: 'premiumSeatCountLabel' })).toHaveValue(5);

      fireEvent.change(card.getByRole('spinbutton', { name: 'premiumSeatCountLabel' }), {
        target: { value: '2' },
      });
      expect(card.getByText('seatTotalMixed')).toBeVisible();
    });

    it('carries the Premium seat count into checkout after waitlist-code access', async () => {
      testState.auth.user = { id: 'user-1', email: 'user@example.com' };
      mockSeatTypePrices(TEAM_PRICES, PREMIUM_PRICES);
      render(<PricingPage />);

      showBusinessPlans();
      const card = teamCard();
      fireEvent.change(await card.findByRole('spinbutton', { name: 'seatCountLabel' }), {
        target: { value: '6' },
      });
      fireEvent.change(await card.findByRole('spinbutton', { name: 'premiumSeatCountLabel' }), {
        target: { value: '2' },
      });

      showBusinessPlans();
      const teamCta = screen.getByRole('button', { name: 'teamCta' });
      await waitFor(() => expect(teamCta).toBeEnabled());
      fireEvent.click(teamCta);

      expect(await screen.findByText('Waitlist for team')).toBeVisible();
      expect(stripeMocks.upgradeToTeamPlan).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Continue with code' }));

      await waitFor(() =>
        expect(stripeMocks.upgradeToTeamPlan).toHaveBeenCalledWith({ seats: 6, premiumSeats: 2 }),
      );
    });

    it('offers no Premium seat count where the two seat prices disagree on currency', async () => {
      mockSeatTypePrices(
        {
          monthly: { amountMinor: 2_300, currency: 'eur', localized: true, checkoutReady: true },
        },
        PREMIUM_PRICES,
      );
      render(<PricingPage />);

      showBusinessPlans();
      const card = teamCard();
      expect(await card.findByText('premiumSeatsUnavailable')).toBeVisible();
      expect(card.queryByRole('spinbutton', { name: 'premiumSeatCountLabel' })).toBeNull();
    });
  });

  it('does not render the obsolete managed-cloud access waitlist before an upgrade choice', () => {
    render(<PricingPage />);

    expect(screen.queryByText('waitlistHeading')).toBeNull();
    expect(screen.queryByText('requestHostedAccessCta')).toBeNull();
  });

  it('gives a plan the account cannot upgrade to no button in the comparison header', () => {
    testState.auth.user = { id: 'user-1', email: 'user@example.com' };
    testState.billing = { plan: 'max', status: 'active' };
    testState.account.subscription = {
      tier: 'max',
      status: 'active',
      subscription_source: 'stripe',
    };

    render(<PricingPage />);

    expect(comparisonPlanHeader('Premium').querySelector('a')).toBeNull();
    expect(comparisonPlanHeader('Max').querySelector('a')).toBeNull();
    expect(comparisonPlanHeader('Ultra').querySelector('a')).toHaveAttribute(
      'href',
      '/upgrade/ultra',
    );
  });

  it('answers plan questions on the page and lists what Enterprise adds', () => {
    render(<PricingPage />);

    const questions = [...document.querySelectorAll('[data-part="question"]')].map(
      (question) => question.textContent,
    );
    expect(questions).toEqual([
      'faqFreeQuestion',
      'faqBillingQuestion',
      'faqChangeQuestion',
      'faqSeatsQuestion',
      'faqTrainingQuestion',
    ]);
    showBusinessPlans();
    expect(within(planCard('Enterprise')).getByText(/^featureComingSoon/)).toBeVisible();
  });

  it('links to the FAQ for billing and plan questions', () => {
    render(<PricingPage />);

    expect(screen.getByRole('link', { name: 'Read the FAQ' })).toHaveAttribute('href', '/faq');
  });
});
