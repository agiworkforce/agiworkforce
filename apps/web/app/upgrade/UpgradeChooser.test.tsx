import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES, managedUsageBucketLabel } from '@agiworkforce/types';
import { formatBillingDateFromSeconds } from '@features/billing/lib/billing-format';
import {
  planProgrammerFeatures,
  planUsageComparisonLabel,
} from '@features/billing/lib/plan-display';

const billingState = vi.hoisted(() => ({
  plan: 'free' as string,
  status: 'active' as string,
  subscription: { subscription_source: 'stripe' } as Record<string, unknown>,
  usagePeriodEnd: null as string | null,
  usage: null as { usedPercent: number } | null,
  known: true,
  error: null as string | null,
  reading: false,
  refreshUser: vi.fn(async () => undefined),
}));

const authState = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  initialized: true,
  unconfirmedSession: null as 'checking' | 'unavailable' | null,
  retrySession: vi.fn(async () => undefined),
}));

vi.mock('@shared/stores/authentication-store', () => ({
  applyCacheScope: vi.fn(),
  cleanupAllStores: vi.fn(),
  useAuthStore: (select: (state: unknown) => unknown) => select(authState),
}));

vi.mock('@features/billing/hooks/use-billing-queries', () => ({
  useBillingData: () => ({
    data: billingState.known
      ? {
          plan: billingState.plan,
          status: billingState.status,
          usage: billingState.usage,
          current_period_end: billingState.usagePeriodEnd,
        }
      : null,
    isLoading: false,
    refetch: vi.fn(),
  }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (select: (state: unknown) => unknown) =>
    select({
      subscription: billingState.subscription,
      error: billingState.error,
      isLoading: billingState.reading,
      refreshUser: billingState.refreshUser,
    }),
}));

vi.mock('@shared/stores/billing-policy', () => ({
  isBillingPolicyReady: () => true,
}));

import { UpgradeChooser } from './UpgradeChooser';

describe('UpgradeChooser recommended plan', () => {
  beforeEach(() => {
    billingState.plan = 'free';
    billingState.status = 'active';
    billingState.subscription = { subscription_source: 'stripe' };
    billingState.usagePeriodEnd = null;
    billingState.usage = null;
  });

  it('marks the next plan up the ladder with a Recommended pill beside its name', () => {
    render(<UpgradeChooser />);

    const section = screen.getByTestId('upgrade-recommended-premium');
    const heading = within(section).getByRole('heading', { level: 2 });
    expect(within(section).getByText('Recommended')).toBeTruthy();
    expect(heading.parentElement).toContainElement(within(section).getByText('Recommended'));
    expect(screen.getAllByText('Recommended')).toHaveLength(1);
  });

  it('shows the plan price under the name and keeps the continue link', () => {
    render(<UpgradeChooser />);

    const section = screen.getByTestId('upgrade-recommended-premium');
    expect(within(section).getByText(/\/month$/)).toBeTruthy();
    expect(
      within(section)
        .getByRole('link', { name: /^Continue with / })
        .getAttribute('href'),
    ).toBe('/upgrade/premium');
  });

  it('shows no Recommended pill when there is no plan above the current one', () => {
    billingState.plan = 'team';
    render(<UpgradeChooser />);

    expect(screen.queryByText('Recommended')).toBeNull();
  });
});

describe('UpgradeChooser usage meter', () => {
  beforeEach(() => {
    billingState.status = 'active';
    billingState.subscription = { subscription_source: 'stripe' };
    billingState.usagePeriodEnd = null;
    billingState.usage = { usedPercent: 12 };
  });

  it('shows no usage meter to a Free account', () => {
    billingState.plan = 'free';
    render(<UpgradeChooser />);

    expect(screen.queryByText(managedUsageBucketLabel('period'))).toBeNull();
    expect(screen.queryByTestId('upgrade-usage-percent')).toBeNull();
  });

  it('keeps the usage meter for a paid plan', () => {
    billingState.plan = 'premium';
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-percent').textContent).toBe('12%');
    expect(screen.getByText(managedUsageBucketLabel('period'))).toBeTruthy();
  });

  const DAY_MS = 24 * 60 * 60 * 1000;

  it('names the window and says when the billing period resets', () => {
    billingState.plan = 'premium';
    const resetAt = Math.floor((Date.now() + 5 * DAY_MS) / 1000);
    billingState.usagePeriodEnd = new Date(resetAt * 1000).toISOString();
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-reset').textContent).toBe(
      `Resets ${formatBillingDateFromSeconds(resetAt)}`,
    );
  });

  it('says no reset for a period that has already ended', () => {
    billingState.plan = 'premium';
    billingState.usagePeriodEnd = new Date(Date.now() - 8 * DAY_MS).toISOString();
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-percent').textContent).toBe('12%');
    expect(screen.queryByTestId('upgrade-usage-reset')).toBeNull();
  });

  it('says no reset for a plan that ends with its period', () => {
    billingState.plan = 'premium';
    const endsAt = Math.floor((Date.now() + 5 * DAY_MS) / 1000);
    billingState.usagePeriodEnd = new Date(endsAt * 1000).toISOString();
    billingState.subscription = {
      subscription_source: 'stripe',
      status: 'active',
      current_period_end: endsAt,
      cancel_at_period_end: true,
    };
    render(<UpgradeChooser />);

    expect(screen.queryByTestId('upgrade-usage-reset')).toBeNull();
    expect(screen.getByTestId('upgrade-renewal').textContent).toContain('Access ends');
  });
});

describe('UpgradeChooser offer', () => {
  beforeEach(() => {
    billingState.plan = 'free';
    billingState.status = 'active';
    billingState.subscription = { subscription_source: 'stripe' };
    billingState.usage = null;
  });

  // D-2026-12-03-01: a Free account is offered Premium and Max.
  it.each(['free'])('recommends Premium to %s and offers Max as the jump', (plan) => {
    billingState.plan = plan;
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-recommended-premium')).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/upgrade/max');
    expect(hrefs).not.toContain('/upgrade/basic');
    expect(hrefs).not.toContain('/upgrade/ultra');
    expect(screen.queryByRole('link', { name: /^Basic/ })).toBeNull();
  });

  it('offers both plans above Premium, each with what it gives in usage', () => {
    billingState.plan = 'premium';
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-recommended-max')).toHaveTextContent(
      planUsageComparisonLabel('max')!,
    );
    const ultra = screen.getByRole('link', { name: /^Ultra/ });
    expect(ultra).toHaveAttribute('href', '/upgrade/ultra');
    expect(ultra.parentElement).toHaveTextContent(planUsageComparisonLabel('ultra')!);
  });

  it('says what the more expensive plan gives beside its price', () => {
    render(<UpgradeChooser />);

    expect(screen.getByRole('link', { name: /^Max/ }).parentElement).toHaveTextContent(
      planUsageComparisonLabel('max')!,
    );
  });

  it('puts what only programmers use last, under its own title', () => {
    render(<UpgradeChooser />);

    const rows = within(screen.getByTestId('upgrade-recommended-premium'))
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(rows.slice(rows.indexOf('Tools for programmers'))).toEqual([
      'Tools for programmers',
      ...planProgrammerFeatures('premium'),
    ]);
  });

  it('lists Code, image generation and multi-step tasks under what changes for a Free account', () => {
    render(<UpgradeChooser />);

    const section = screen.getByTestId('upgrade-recommended-premium');
    expect(within(section).getByText('What changes')).toBeTruthy();
    expect(within(section).getByText(PRODUCT_NAMES.code)).toBeTruthy();
    expect(within(section).getByText('Image generation')).toBeTruthy();
    expect(within(section).getByText('Multi-step tasks')).toBeTruthy();
  });

  it('lists what Premium adds for a Free account, and for one left on the removed Basic plan', () => {
    for (const plan of ['free', 'basic']) {
      billingState.plan = plan;
      const chooser = render(<UpgradeChooser />);
      const section = screen.getByTestId('upgrade-recommended-premium');
      expect(within(section).getByText('Multi-step tasks')).toBeTruthy();
      expect(within(section).getByText('Image generation')).toBeTruthy();
      chooser.unmount();
    }
  });
});

describe('UpgradeChooser plan period end', () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  const PERIOD_END_UNIX = Math.floor((Date.now() + 10 * DAY_MS) / 1000);

  function periodEndLabel(): string {
    const label = formatBillingDateFromSeconds(PERIOD_END_UNIX);
    if (label === null) throw new Error('the plan period end did not format as a date');
    return label;
  }

  beforeEach(() => {
    billingState.plan = 'premium';
    billingState.status = 'active';
    billingState.usagePeriodEnd = new Date(Date.now() - 20 * DAY_MS).toISOString();
  });

  it('says a card-billed plan renews on its plan period end, not the usage window end', () => {
    billingState.subscription = {
      subscription_source: 'stripe',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
    };
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-renewal').textContent).toBe(`Renews ${periodEndLabel()}`);
  });

  it('prints no renewal wording and no date for a plan given without a purchase', () => {
    billingState.subscription = {
      subscription_source: 'manual',
      billing_owner: 'personal',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
    };
    render(<UpgradeChooser />);

    expect(screen.queryByTestId('upgrade-renewal')).toBeNull();
    expect(screen.queryByText(/Renews|Included until/)).toBeNull();
    expect(screen.queryByText(periodEndLabel(), { exact: false })).toBeNull();
  });

  it('says when a plan given without a purchase is set to end', () => {
    billingState.subscription = {
      subscription_source: 'manual',
      billing_owner: 'personal',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: true,
    };
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-renewal').textContent).toBe(
      `Access ends ${periodEndLabel()}`,
    );
    expect(screen.queryByText(/Renews/)).toBeNull();
  });
});

describe('UpgradeChooser when the account cannot be read', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    billingState.known = false;
    billingState.subscription = null as unknown as Record<string, unknown>;
  });

  afterEach(() => {
    billingState.known = true;
    billingState.error = null;
    billingState.reading = false;
    authState.user = { id: 'user-1' };
    authState.unconfirmedSession = null;
  });

  it('says it is checking and names no plan while the session has no answer', () => {
    authState.user = null;
    authState.unconfirmedSession = 'checking';
    render(<UpgradeChooser />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking your plan…');
    expect(screen.queryByTestId('upgrade-current-plan')).toBeNull();
    expect(screen.queryByText('Recommended')).toBeNull();
  });

  it('says it could not load the account, and asks again when pressed', () => {
    authState.user = null;
    authState.unconfirmedSession = 'unavailable';
    render(<UpgradeChooser />);

    expect(screen.getByRole('alert')).toHaveTextContent('Nothing has been charged.');
    expect(screen.queryByTestId('upgrade-current-plan')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(authState.retrySession).toHaveBeenCalledTimes(1);
    expect(billingState.refreshUser).toHaveBeenCalledTimes(1);
  });

  it('shows that it is asking again, and does not ask twice', () => {
    billingState.error = '/api/me returned 503';
    const { rerender } = render(<UpgradeChooser />);
    const button = screen.getByRole('button', { name: 'Try again' });
    expect(button).not.toHaveAttribute('aria-busy');
    fireEvent.click(button);
    expect(billingState.refreshUser).toHaveBeenCalledTimes(1);

    billingState.reading = true;
    rerender(<UpgradeChooser />);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(billingState.refreshUser).toHaveBeenCalledTimes(1);
  });

  it('takes the plan from the account when the usage summary cannot be read', () => {
    billingState.subscription = {
      tier: 'premium',
      status: 'active',
      subscription_source: 'stripe',
    };
    render(<UpgradeChooser />);

    expect(screen.queryByTestId('upgrade-recommended-premium')).toBeNull();
    expect(screen.getByTestId('upgrade-recommended-max')).toBeVisible();
  });
});
