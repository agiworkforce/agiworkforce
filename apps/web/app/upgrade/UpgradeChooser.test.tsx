import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES, managedUsageBucketLabel } from '@agiworkforce/types';
import { formatBillingDateFromSeconds } from '@features/billing/lib/billing-format';

const billingState = vi.hoisted(() => ({
  plan: 'free' as string,
  status: 'active' as string,
  subscription: { subscription_source: 'stripe' } as Record<string, unknown>,
  usagePeriodEnd: null as string | null,
  usage: null as { usedPercent: number } | null,
}));

vi.mock('@features/billing/hooks/use-billing-queries', () => ({
  useBillingData: () => ({
    data: {
      plan: billingState.plan,
      status: billingState.status,
      usage: billingState.usage,
      current_period_end: billingState.usagePeriodEnd,
    },
    isLoading: false,
  }),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (select: (state: unknown) => unknown) =>
    select({ subscription: billingState.subscription }),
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
    billingState.plan = 'basic';
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-percent').textContent).toBe('12%');
    expect(screen.getByText(managedUsageBucketLabel('period'))).toBeTruthy();
  });

  const DAY_MS = 24 * 60 * 60 * 1000;

  it('names the window and says when the billing period resets', () => {
    billingState.plan = 'basic';
    const resetAt = Math.floor((Date.now() + 5 * DAY_MS) / 1000);
    billingState.usagePeriodEnd = new Date(resetAt * 1000).toISOString();
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-reset').textContent).toBe(
      `Resets ${formatBillingDateFromSeconds(resetAt)}`,
    );
  });

  it('says no reset for a period that has already ended', () => {
    billingState.plan = 'basic';
    billingState.usagePeriodEnd = new Date(Date.now() - 8 * DAY_MS).toISOString();
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-usage-percent').textContent).toBe('12%');
    expect(screen.queryByTestId('upgrade-usage-reset')).toBeNull();
  });

  it('says no reset for a plan that ends with its period', () => {
    billingState.plan = 'basic';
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

  // D-2026-12-03-01: a Free or Basic account is offered Premium and Max.
  it.each(['free', 'basic'])('recommends Premium to %s and offers Max as the jump', (plan) => {
    billingState.plan = plan;
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-recommended-premium')).toBeTruthy();
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/upgrade/max');
    expect(hrefs).not.toContain('/upgrade/basic');
    expect(screen.queryByRole('link', { name: /^Basic/ })).toBeNull();
  });

  it('lists Code, image generation and AGI Work under what changes for a Free account', () => {
    render(<UpgradeChooser />);

    const section = screen.getByTestId('upgrade-recommended-premium');
    expect(within(section).getByText('What changes')).toBeTruthy();
    expect(within(section).getByText(PRODUCT_NAMES.code)).toBeTruthy();
    expect(within(section).getByText('Image generation')).toBeTruthy();
    expect(within(section).getByText(PRODUCT_NAMES.work)).toBeTruthy();
  });

  it('lists only what Premium adds over Basic for a Basic account', () => {
    billingState.plan = 'basic';
    render(<UpgradeChooser />);

    const section = screen.getByTestId('upgrade-recommended-premium');
    expect(within(section).getByText(PRODUCT_NAMES.work)).toBeTruthy();
    expect(within(section).queryByText(PRODUCT_NAMES.code)).toBeNull();
    expect(within(section).queryByText('Image generation')).toBeNull();
  });
});

describe('UpgradeChooser plan period end', () => {
  const PERIOD_END_UNIX = Math.floor(Date.UTC(2026, 11, 14, 12) / 1000);
  // These cases describe a plan whose period end is still ahead. A plan given
  // without a purchase reads as lapsed once that date passes, so the clock is held before it.
  const BEFORE_PERIOD_END = Date.UTC(2026, 11, 9, 12);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: BEFORE_PERIOD_END });
    billingState.plan = 'premium';
    billingState.status = 'active';
    billingState.usagePeriodEnd = new Date(Date.UTC(2026, 10, 14, 12)).toISOString();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('says a card-billed plan renews on its plan period end, not the usage window end', () => {
    billingState.subscription = {
      subscription_source: 'stripe',
      status: 'active',
      current_period_end: PERIOD_END_UNIX,
      cancel_at_period_end: false,
    };
    render(<UpgradeChooser />);

    expect(screen.getByTestId('upgrade-renewal').textContent).toBe(
      `Renews ${formatBillingDateFromSeconds(PERIOD_END_UNIX)}`,
    );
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
    expect(screen.queryByText(/Renews|Included until|2026/)).toBeNull();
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
      `Access ends ${formatBillingDateFromSeconds(PERIOD_END_UNIX)}`,
    );
    expect(screen.queryByText(/Renews/)).toBeNull();
  });
});
