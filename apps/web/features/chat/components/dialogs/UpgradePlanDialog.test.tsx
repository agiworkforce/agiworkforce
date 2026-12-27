import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  BILLING_PLAN_PRICING,
  getPublishedPlanPriceCents,
  type SelfServePaidPlanTier,
  getBillingPlanPricing,
} from '@agiworkforce/types';
import { agiWorkLowestPlan, agiWorkUpgradeReason } from '@features/chat/lib/agiwork-access';
type ScanModule0 = typeof import('@agiworkforce/ui');
type ReactI18nextModule = typeof import('react-i18next');

const i18nState = vi.hoisted(() => ({
  t: null as null | ((key: string, values?: Record<string, unknown>) => string),
}));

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
  const fixed = instance.getFixedT('en', 'pricing');
  const t = (key: string, values?: Record<string, unknown>) => {
    if (!instance.exists(key, { ...values, ns: 'pricing' })) {
      throw new Error(`Missing translation: ${key}`);
    }
    return fixed(key, values);
  };
  i18nState.t = t;
  return {
    ...(await importOriginal<ReactI18nextModule>()),
    useTranslation: () => ({ t }),
  };
});

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const { translateUiPlural, Badge } = await importOriginal<ScanModule0>();
  const Passthrough = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return {
    translateUiPlural,
    Badge,
    Dialog: Passthrough,
    DialogContent: Passthrough,
    DialogDescription: Passthrough,
    DialogHeader: Passthrough,
    DialogTitle: Passthrough,
    Button: ({
      children,
      disabled,
      onClick,
      'aria-label': ariaLabel,
    }: {
      children?: React.ReactNode;
      disabled?: boolean;
      onClick?: () => void;
      'aria-label'?: string;
    }) => (
      <button type="button" disabled={disabled} onClick={onClick} aria-label={ariaLabel}>
        {children}
      </button>
    ),
  };
});

const waitlistState = vi.hoisted(() => ({
  status: null as null | {
    joinedPlans: string[];
    upgradeGateEnabled: boolean;
    accessGranted: boolean;
  },
  checking: false,
  enabled: [] as boolean[],
}));

vi.mock('@features/billing/hooks/use-upgrade-waitlist', () => ({
  resolveUpgradeWaitlistStatus: vi.fn(),
  useUpgradeWaitlistStatus: ({ enabled }: { enabled?: boolean } = {}) => {
    waitlistState.enabled.push(enabled ?? true);
    return {
      status: waitlistState.status,
      checking: waitlistState.checking,
      recordJoined: vi.fn(),
      recordAccessGranted: vi.fn(),
    };
  },
}));

vi.mock('@shared/components/ServiceNotices', () => ({
  ServiceNotices: ({ scope }: { scope: string }) => (
    <div data-testid="service-notices" data-scope={scope} />
  ),
}));

import { useAuthStore } from '@shared/stores/authentication-store';
import {
  CHECKOUT_AVAILABILITY_ERROR_NOTICE,
  LOCALIZED_PRICING_PATH,
} from '@features/billing/lib/localized-pricing';
import {
  enterprisePlanFeatures,
  individualPlanFeatures,
  planCtaLabel,
  planTierBody,
  teamPlanFeatures,
  teamSeatRows,
  type PricingT,
} from '@features/billing/lib/plan-card-copy';
import { UpgradePlanDialog } from './UpgradePlanDialog';
const PLAN_LABEL = {
  max: getBillingPlanPricing('max').label,
  ultra: getBillingPlanPricing('ultra').label,
  premium: getBillingPlanPricing('premium').label,
} as const;

function usd(cents: number | null): string {
  if (cents === null) throw new Error('catalog price missing');
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function priceEntry(cents: number | null, ready: boolean) {
  if (cents === null) return undefined;
  return { amountMinor: cents, currency: 'usd', localized: false, checkoutReady: ready };
}

function localizedCatalog(
  overrides: {
    notReady?: SelfServePaidPlanTier[];
    teamYearlyReady?: boolean;
    checkoutOpen?: boolean;
  } = {},
) {
  const entry = (plan: SelfServePaidPlanTier | 'team_premium', interval: 'monthly' | 'yearly') =>
    priceEntry(
      getPublishedPlanPriceCents(plan, interval),
      interval === 'yearly'
        ? overrides.teamYearlyReady === true
        : !overrides.notReady?.includes(plan as SelfServePaidPlanTier),
    );
  return {
    country: 'US',
    requestedCurrency: 'usd',
    checkoutOpen: overrides.checkoutOpen ?? true,
    plans: {
      premium: { monthly: entry('premium', 'monthly') },
      max: { monthly: entry('max', 'monthly') },
      ultra: { monthly: entry('ultra', 'monthly') },
      team: { monthly: entry('team', 'monthly'), yearly: entry('team', 'yearly') },
      team_premium: {
        monthly: entry('team_premium', 'monthly'),
        yearly: entry('team_premium', 'yearly'),
      },
    },
  };
}

const fetchState = vi.hoisted(() => ({
  pricing: null as unknown,
  pricingOk: true,
}));

function t(): PricingT {
  if (!i18nState.t) throw new Error('i18n not initialised');
  return i18nState.t as unknown as PricingT;
}

function card(name: string) {
  return within(screen.getByRole('heading', { name }).closest<HTMLElement>('.rounded-2xl')!);
}

function seatRow(name: string) {
  return within(screen.getByRole('heading', { level: 4, name }).closest('li')!);
}

function renderDialog(props: Partial<React.ComponentProps<typeof UpgradePlanDialog>> = {}) {
  const onUpgrade = vi.fn();
  const view = render(
    <UpgradePlanDialog
      open
      onOpenChange={vi.fn()}
      currentTier="free"
      onUpgrade={onUpgrade}
      {...props}
    />,
  );
  return { ...view, onUpgrade };
}

async function showAllPlans() {
  fireEvent.click(screen.getByRole('button', { name: 'See all plans' }));
  await waitFor(() => expect(screen.queryByText('Loading checkout availability…')).toBeNull());
}

async function pricingSettled() {
  await waitFor(() => expect(screen.queryByText('Loading checkout availability…')).toBeNull());
}

const STAGED_UPGRADES = /Paid upgrades are opening in stages/;

beforeEach(() => {
  waitlistState.status = { joinedPlans: [], upgradeGateEnabled: false, accessGranted: true };
  waitlistState.checking = false;
  waitlistState.enabled = [];
  useAuthStore.setState({
    user: null,
    isLoading: false,
    initialized: true,
    unconfirmedSession: null,
  });
  fetchState.pricing = localizedCatalog();
  fetchState.pricingOk = true;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === LOCALIZED_PRICING_PATH) {
        return new Response(JSON.stringify(fetchState.pricing), {
          status: fetchState.pricingOk ? 200 : 503,
        });
      }
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UpgradePlanDialog with the checkout state the server reports', () => {
  it.each(['free', 'premium'])(
    'blocks the paid buttons of a %s account while checkout is closed, and says so',
    async (tier) => {
      fetchState.pricing = localizedCatalog({ checkoutOpen: false });
      renderDialog({ currentTier: tier });

      expect(await screen.findByText(/Checkout is temporarily unavailable/)).toBeVisible();
      expect(screen.getByRole('button', { name: planCtaLabel('max', t()) })).toBeDisabled();
    },
  );

  it.each(['free', 'premium'])(
    'lets a %s account pay as soon as the server says checkout is open',
    async (tier) => {
      renderDialog({ currentTier: tier });
      await pricingSettled();

      expect(screen.queryByText(/Checkout is temporarily unavailable/)).toBeNull();
      expect(screen.getByRole('button', { name: planCtaLabel('max', t()) })).toBeEnabled();
    },
  );
});

describe('UpgradePlanDialog default offer', () => {
  // D-2026-12-03-01: a Free account is offered Premium and Max.
  it.each(['free'])(
    'shows %s Premium and Max, in words, and not the current plan',
    async (tier) => {
      renderDialog({ currentTier: tier });
      await pricingSettled();

      const offer = ['premium', 'max'] as const;
      expect(
        screen.getAllByTestId(/^plan-card-/).map((element) => element.getAttribute('data-testid')),
      ).toEqual(offer.map((plan) => `plan-card-${plan}`));
      for (const plan of offer) {
        const features = within(screen.getByTestId(`plan-card-${plan}`)).getAllByRole('listitem');
        for (const feature of features) expect(feature.textContent).not.toMatch(/\d/);
      }
    },
  );

  it('pins one line of links and keeps the fine print in the scrolling body', async () => {
    renderDialog();
    await pricingSettled();

    const footer = screen.getByTestId('upgrade-dialog-footer');
    expect(
      within(footer)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/refund-policy', '/pricing']);
    expect(footer.textContent).toBe(`${t()('refundPolicyLink')}${t()('compareHeading')}`);
    expect(
      within(screen.getByTestId('upgrade-dialog-body')).getByTestId('upgrade-dialog-fine-print'),
    ).toHaveTextContent(t()('pricingFootnote'));
  });
});

describe('UpgradePlanDialog reason line', () => {
  it('prints the reason a caller gives once, under the title', async () => {
    renderDialog({ reason: 'Work handles multi-step tasks.' });
    await pricingSettled();

    expect(screen.getAllByText('Work handles multi-step tasks.')).toHaveLength(1);
  });

  it('prints nothing extra when no reason is given', async () => {
    const { container } = renderDialog();
    await pricingSettled();
    const withoutReason = container.textContent;

    expect(screen.queryByText('Work handles multi-step tasks.')).toBeNull();
    expect(withoutReason).not.toContain('Work handles');
  });
});

describe('UpgradePlanDialog opened for a capability', () => {
  const target = agiWorkLowestPlan()!;
  const targetLabel = getBillingPlanPricing(target).label;

  it('recommends only the plan that has the capability', async () => {
    const { container } = renderDialog({
      currentTier: 'free',
      targetTier: target,
      reason: agiWorkUpgradeReason(),
    });
    await pricingSettled();

    const recommended = container.querySelectorAll('[data-recommended]');
    expect(recommended).toHaveLength(1);
    expect(recommended[0]).toHaveTextContent(targetLabel);
    expect(screen.getAllByText(`Upgrade to ${targetLabel}`).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(agiWorkUpgradeReason())).toBeVisible();
    expect(await screen.findByRole('button', { name: planCtaLabel(target, t()) })).toBeEnabled();
  });

  it('still joins the waitlist for that plan while paid upgrades are staged', async () => {
    waitlistState.status = { joinedPlans: [], upgradeGateEnabled: true, accessGranted: false };
    const { onUpgrade } = renderDialog({
      currentTier: 'free',
      targetTier: target,
      waitlistApplies: true,
    });
    await pricingSettled();

    fireEvent.click(
      screen.getByRole('button', { name: t()('joinPlanWaitlistCta', { plan: targetLabel }) }),
    );

    expect(onUpgrade).toHaveBeenCalledWith(target, 'join-waitlist');
  });
});

describe('UpgradePlanDialog tells the pricing page story', () => {
  it('shows the pricing page individual plans, prices, bodies and features', async () => {
    renderDialog();
    await showAllPlans();

    const individual = ['free', 'premium', 'max', 'ultra'] as const;
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(
      individual.map((plan) => BILLING_PLAN_PRICING[plan].label),
    );
    for (const plan of individual) {
      const view = card(BILLING_PLAN_PRICING[plan].label);
      const price = plan === 'free' ? usd(0) : usd(getPublishedPlanPriceCents(plan, 'monthly'));
      expect(view.getByText(price)).toBeTruthy();
      expect(view.getByText('/month')).toBeTruthy();
      expect(view.getByText(planTierBody(plan, t()))).toBeTruthy();
      for (const feature of individualPlanFeatures(plan, t(), 'summary')) {
        expect(view.getByText(feature)).toBeTruthy();
      }
    }
  });

  it('never prints a billing cadence line on a plan without a yearly price', async () => {
    renderDialog();
    await showAllPlans();

    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Billed yearly, or/);
    for (const plan of [
      'Free',
      `${PLAN_LABEL.premium}`,
      `${PLAN_LABEL.max}`,
      `${PLAN_LABEL.ultra}`,
    ]) {
      expect(card(plan).queryByText(/billed (yearly|monthly)/i)).toBeNull();
    }
  });

  it('drops the contradictory managed-cloud and CLI subtitle', async () => {
    renderDialog();
    await showAllPlans();

    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/open by default/i);
    expect(text).not.toMatch(/sign in and start now/i);
    expect(text).not.toMatch(/always free in the CLI\./);
    expect(text).not.toMatch(/Popular/);
  });

  it('labels paid upgrades with the pricing page CTAs and hands the plan to the waitlist flow', async () => {
    const { onUpgrade } = renderDialog();
    await showAllPlans();

    expect(screen.queryByRole('button', { name: /^Upgrade to / })).toBeNull();
    for (const plan of ['max', 'premium', 'ultra'] as const) {
      fireEvent.click(screen.getByRole('button', { name: planCtaLabel(plan, t()) }));
    }
    expect(onUpgrade.mock.calls).toEqual([
      ['max', 'checkout'],
      ['premium', 'checkout'],
      ['ultra', 'checkout'],
    ]);
  });

  it('shows Team and Enterprise the way the business tab does', async () => {
    renderDialog();
    await showAllPlans();
    fireEvent.click(screen.getByRole('button', { name: t()('audienceBusiness') }));

    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      BILLING_PLAN_PRICING.team.label,
      BILLING_PLAN_PRICING.enterprise.label,
    ]);

    const team = card('Team');
    expect(
      seatRow('Standard seat').getByText(usd(getPublishedPlanPriceCents('team', 'monthly'))),
    ).toBeTruthy();
    expect(
      seatRow('Premium seat').getByText(usd(getPublishedPlanPriceCents('team_premium', 'monthly'))),
    ).toBeTruthy();
    expect(team.getAllByText('per seat / month')).toHaveLength(2);
    expect(team.getByText('billed monthly')).toBeTruthy();
    expect(team.queryByText(/when billed yearly/)).toBeNull();
    for (const row of teamSeatRows(t(), localizedCatalog().plans, 'monthly', undefined)) {
      expect(seatRow(row.name).getByText(row.description)).toBeTruthy();
    }
    for (const feature of teamPlanFeatures(t(), 'summary')) {
      expect(team.getByText(feature)).toBeTruthy();
    }
    expect(team.getByRole('link', { name: planCtaLabel('team', t()) })).toHaveAttribute(
      'href',
      '/pricing#pricing-team-title',
    );

    const enterprise = card('Enterprise');
    expect(enterprise.getByText('Custom')).toBeTruthy();
    for (const feature of enterprisePlanFeatures(t())) {
      expect(enterprise.getByText(feature)).toBeTruthy();
    }
    expect(enterprise.getByRole('link', { name: 'Contact sales' })).toHaveAttribute(
      'href',
      '/contact-sales',
    );
  });

  it('prices Team yearly only when the yearly price is checkout ready', async () => {
    fetchState.pricing = localizedCatalog({ teamYearlyReady: true });
    renderDialog({ currentTier: 'premium', targetTier: 'team' });

    for (const plan of ['team', 'team_premium'] as const) {
      const yearlyCents = getPublishedPlanPriceCents(plan, 'yearly');
      if (yearlyCents === null) throw new Error(`${plan} has no yearly price`);
      const name = plan === 'team' ? 'Standard seat' : 'Premium seat';
      expect(await seatRow(name).findByText(usd(Math.round(yearlyCents / 12)))).toBeTruthy();
      expect(
        seatRow(name).getByText(
          t()('seatPriceMonthlyAlternate', {
            price: usd(getPublishedPlanPriceCents(plan, 'monthly')),
          }),
        ),
      ).toBeTruthy();
    }
    expect(card('Team').getByText('billed yearly')).toBeTruthy();
  });

  it('lists no free image or video on the Free card', async () => {
    renderDialog();
    await showAllPlans();
    expect(card('Free').getByText(individualPlanFeatures('free', t(), 'summary')[0]!)).toBeTruthy();
    expect(card('Free').queryByText(/image|video/iu)).toBeNull();
  });

  it('blocks a paid CTA the pricing page would block for the region', async () => {
    fetchState.pricing = localizedCatalog({ notReady: ['premium'] });
    renderDialog();
    await showAllPlans();

    expect(screen.getByText(`${PLAN_LABEL.premium} checkout is not available yet.`)).toBeTruthy();
    expect(screen.getByRole('button', { name: planCtaLabel('premium', t()) })).toBeDisabled();
    expect(screen.getByRole('button', { name: planCtaLabel('max', t()) })).toBeEnabled();
  });

  it('blocks paid CTAs when checkout availability cannot be verified', async () => {
    fetchState.pricingOk = false;
    renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'See all plans' }));

    expect(
      await screen.findByText(
        'Checkout availability could not be verified. Refresh this page to try again.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: planCtaLabel('premium', t()) })).toBeDisabled();
  });

  it('focuses the exact required tier carried by a transcript refusal', async () => {
    renderDialog({ currentTier: 'premium', targetTier: 'ultra' });

    expect(screen.getAllByText(`Upgrade to ${PLAN_LABEL.ultra}`).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByRole('button', { name: planCtaLabel('ultra', t()) })).toBeEnabled();
    expect(screen.queryByRole('button', { name: planCtaLabel('max', t()) })).toBeNull();
  });

  it('never offers a Team member an individual upgrade', async () => {
    renderDialog({ currentTier: 'team' });
    await showAllPlans();
    fireEvent.click(screen.getByRole('button', { name: t()('audienceIndividual') }));

    for (const plan of ['premium', 'max', 'ultra'] as const) {
      expect(screen.queryByRole('button', { name: planCtaLabel(plan, t()) })).toBeNull();
    }
  });

  it('shows a Premium seat holder exactly what a Standard seat holder sees, never Free as their plan', async () => {
    const standard = renderDialog({ currentTier: 'team' });
    await showAllPlans();
    const standardMarkup = standard.container.innerHTML;
    expect(within(standard.container).getByRole('link', { name: 'Update seats' })).toBeTruthy();
    standard.unmount();

    const premium = renderDialog({ currentTier: 'team_premium' });
    await showAllPlans();

    expect(premium.container.innerHTML).toBe(standardMarkup);
    fireEvent.click(screen.getByRole('button', { name: t()('audienceIndividual') }));
    expect(card('Free').queryByText('Your current plan')).toBeNull();
  });

  it('marks nothing current and offers the full ladder while the plan is unknown', async () => {
    renderDialog({ currentTier: undefined });

    await waitFor(() => expect(screen.queryByText('Loading checkout availability…')).toBeNull());
    expect(screen.queryByText('Your current plan')).toBeNull();
    expect(screen.queryByRole('button', { name: 'See all plans' })).toBeNull();
    expect(card('Free').queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: planCtaLabel('premium', t()) })).toBeEnabled();
  });
});

describe('UpgradePlanDialog recommended plan', () => {
  const recommendedCards = () =>
    screen
      .getAllByTestId(/^plan-card-/)
      .filter((element) => element.getAttribute('data-recommended') === 'true');

  it('marks only the first plan of the upgrade offer with a Recommended pill', async () => {
    renderDialog({ currentTier: 'free' });
    await showAllPlans();

    const marked = recommendedCards();
    expect(marked).toHaveLength(1);
    expect(marked[0]?.getAttribute('data-testid')).toBe('plan-card-premium');
    expect(within(marked[0]!).getByText('Recommended')).toBeTruthy();
    expect(screen.getAllByText('Recommended')).toHaveLength(1);
  });

  it('moves the pill up with the current plan and never marks the current plan', async () => {
    renderDialog({ currentTier: 'premium' });
    await showAllPlans();

    const marked = recommendedCards();
    expect(marked).toHaveLength(1);
    expect(marked[0]?.getAttribute('data-testid')).toBe('plan-card-max');
    expect(card(`${PLAN_LABEL.premium}`).queryByText('Recommended')).toBeNull();
  });

  it('marks the exact tier a transcript refusal asked for', async () => {
    renderDialog({ currentTier: 'premium', targetTier: 'ultra' });
    await pricingSettled();

    const marked = recommendedCards();
    expect(marked).toHaveLength(1);
    expect(marked[0]?.getAttribute('data-testid')).toBe('plan-card-ultra');
  });

  it('recommends nothing while the plan is unknown', async () => {
    renderDialog({ currentTier: undefined });
    await pricingSettled();

    expect(screen.queryByText('Recommended')).toBeNull();
  });

  it('recommends no individual plan to a Team member', async () => {
    renderDialog({ currentTier: 'team' });
    await showAllPlans();

    expect(screen.queryByText('Recommended')).toBeNull();
  });
});

describe('UpgradePlanDialog while paid upgrades open in stages', () => {
  function stageUpgrades(joinedPlans: string[] = []) {
    waitlistState.status = { joinedPlans, upgradeGateEnabled: true, accessGranted: false };
  }

  it('carries billing service notices, where a billing outage is scoped', async () => {
    renderDialog({ waitlistApplies: true });
    await pricingSettled();

    expect(screen.getByTestId('service-notices')).toHaveAttribute('data-scope', 'billing');
  });

  it('keeps billing trouble off a dialog that only offers the waitlist, which never reaches billing', async () => {
    stageUpgrades();
    renderDialog({ waitlistApplies: true });
    await pricingSettled();

    expect(
      screen.getByRole('button', {
        name: t()('joinPlanWaitlistCta', { plan: PLAN_LABEL.premium }),
      }),
    ).toBeVisible();
    expect(screen.queryByTestId('service-notices')).toBeNull();
  });

  it('keeps the current plan card at full contrast and marks it by its label', async () => {
    renderDialog({ waitlistApplies: true });
    await showAllPlans();

    const free = screen
      .getByRole('heading', { name: 'Free' })
      .closest<HTMLElement>('.rounded-2xl')!;
    expect(free.className).not.toMatch(/(^|\s)opacity-/);
    expect(within(free).getByRole('button', { name: 'Your current plan' })).toBeDisabled();
  });

  it('offers no action on the Free card before the plan is known', async () => {
    stageUpgrades();
    const { onUpgrade } = renderDialog({ currentTier: undefined, waitlistApplies: true });
    await pricingSettled();

    expect(card('Free').queryByRole('button')).toBeNull();
    expect(
      screen.getByRole('button', { name: t()('joinPlanWaitlistCta', { plan: 'Premium' }) }),
    ).toBeEnabled();
    expect(onUpgrade).not.toHaveBeenCalled();
  });

  it.each(['local-only', 'byok'])(
    'shows the Free card as the current plan of a %s account',
    async (tier) => {
      stageUpgrades();
      const { onUpgrade } = renderDialog({ currentTier: tier, waitlistApplies: true });
      await showAllPlans();

      expect(card('Free').getByRole('button', { name: 'Your current plan' })).toBeDisabled();
      fireEvent.click(
        screen.getByRole('button', { name: t()('joinPlanWaitlistCta', { plan: 'Premium' }) }),
      );

      expect(onUpgrade.mock.calls).toEqual([['premium', 'join-waitlist']]);
    },
  );

  it('joins the waitlist instead of offering checkout while paid upgrades are staged', async () => {
    stageUpgrades();
    const { onUpgrade } = renderDialog({ waitlistApplies: true });
    await pricingSettled();

    expect(screen.getByText(STAGED_UPGRADES)).toBeVisible();
    expect(screen.queryByRole('button', { name: planCtaLabel('premium', t()) })).toBeNull();
    fireEvent.click(
      screen.getByRole('button', {
        name: t()('joinPlanWaitlistCta', { plan: PLAN_LABEL.premium }),
      }),
    );

    expect(onUpgrade).toHaveBeenCalledWith('premium', 'join-waitlist');
  });

  it('shows a plan the account already joined as on the waitlist, with the access code still reachable', async () => {
    stageUpgrades(['premium']);
    const { onUpgrade } = renderDialog({ waitlistApplies: true });
    await pricingSettled();

    const premium = card(PLAN_LABEL.premium);
    expect(premium.getByText(t()('onPlanWaitlistNote'))).toBeVisible();
    expect(
      premium.queryByRole('button', {
        name: t()('joinPlanWaitlistCta', { plan: PLAN_LABEL.premium }),
      }),
    ).toBeNull();
    fireEvent.click(
      premium.getByRole('button', {
        name: t()('enterAccessCodeForPlan', { plan: PLAN_LABEL.premium }),
      }),
    );

    expect(onUpgrade).toHaveBeenCalledWith('premium', 'open-waitlist');
  });

  it('offers checkout to an account that holds access', async () => {
    waitlistState.status = {
      joinedPlans: ['premium'],
      upgradeGateEnabled: true,
      accessGranted: true,
    };
    const { onUpgrade } = renderDialog({ waitlistApplies: true });

    const checkout = await screen.findByRole('button', { name: planCtaLabel('premium', t()) });
    await waitFor(() => expect(checkout).toBeEnabled());
    expect(screen.queryByText(STAGED_UPGRADES)).toBeNull();
    fireEvent.click(checkout);

    expect(onUpgrade).toHaveBeenCalledWith('premium', 'checkout');
  });

  it('holds the paid plan buttons while upgrade access is being read', async () => {
    waitlistState.status = null;
    waitlistState.checking = true;
    const { onUpgrade } = renderDialog({ waitlistApplies: true });
    await pricingSettled();

    const pending = screen.getByRole('button', {
      name: `Checking upgrade access for ${PLAN_LABEL.premium}`,
    });
    expect(pending).toBeDisabled();
    fireEvent.click(pending);
    expect(onUpgrade).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('button', {
        name: t()('joinPlanWaitlistCta', { plan: PLAN_LABEL.premium }),
      }),
    ).toBeNull();
    expect(screen.queryByRole('button', { name: planCtaLabel('premium', t()) })).toBeNull();
    expect(screen.queryByTestId('service-notices')).toBeNull();
    expect(waitlistState.enabled).toContain(true);
  });

  it('greys the paid plans and says why when upgrade access cannot be read', async () => {
    waitlistState.status = null;
    const { onUpgrade } = renderDialog({ waitlistApplies: true });
    await pricingSettled();

    const upgrade = screen.getByRole('button', { name: planCtaLabel('premium', t()) });
    expect(upgrade).toBeDisabled();
    fireEvent.click(upgrade);
    expect(onUpgrade).not.toHaveBeenCalled();
    expect(screen.getByText(CHECKOUT_AVAILABILITY_ERROR_NOTICE)).toBeVisible();
    expect(screen.queryByText(STAGED_UPGRADES)).toBeNull();
    expect(screen.queryByRole('button', { name: /waitlist/i })).toBeNull();
  });

  it('keeps checking while the account itself is still being read, however long that takes', async () => {
    waitlistState.status = null;
    useAuthStore.setState({ user: null, isLoading: true, initialized: false });
    renderDialog({ waitlistApplies: true });
    await pricingSettled();

    expect(
      screen.getByRole('button', {
        name: `Checking upgrade access for ${PLAN_LABEL.premium}`,
      }),
    ).toBeDisabled();
    expect(screen.queryByText(CHECKOUT_AVAILABILITY_ERROR_NOTICE)).toBeNull();
    expect(screen.queryByText(STAGED_UPGRADES)).toBeNull();

    act(() =>
      useAuthStore.setState({
        isLoading: false,
        initialized: true,
        unconfirmedSession: 'checking',
      }),
    );
    expect(screen.queryByText(CHECKOUT_AVAILABILITY_ERROR_NOTICE)).toBeNull();

    act(() => useAuthStore.setState({ unconfirmedSession: 'unavailable' }));
    expect(screen.getByText(CHECKOUT_AVAILABILITY_ERROR_NOTICE)).toBeVisible();
  });

  it('never asks a paying subscriber about the waitlist', async () => {
    stageUpgrades();
    renderDialog({ currentTier: 'premium', waitlistApplies: false });

    expect(await screen.findByRole('button', { name: planCtaLabel('max', t()) })).toBeVisible();
    expect(screen.queryByText(STAGED_UPGRADES)).toBeNull();
    expect(waitlistState.enabled).not.toContain(true);
  });
});
