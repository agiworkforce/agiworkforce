import { getBillingPlanDisplay, formatCatalogPrice } from '@features/billing/lib/plan-display';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const queryMocks = vi.hoisted(() => ({ invalidateQueries: vi.fn(async () => {}) }));
const storeMocks = vi.hoisted(() => ({
  refreshUser: vi.fn(async () => {}),
  subscription: null as Record<string, unknown> | null,
  initialized: true,
  isLoading: false,
  error: null,
}));
const panelMocks = vi.hoisted(() => ({ onUpgraded: null as null | (() => void) }));

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<ImportedModule0>('@tanstack/react-query');
  return { ...actual, useQueryClient: () => queryMocks };
});
vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (s: unknown) => unknown) => selector(storeMocks),
}));
vi.mock('@features/billing/components/UpgradeOrderPanel', () => ({
  UpgradeOrderPanel: ({ plan, onUpgraded }: { plan: string; onUpgraded: () => void }) => {
    panelMocks.onUpgraded = onUpgraded;
    return <div data-testid="panel" data-plan={plan} />;
  },
}));

import { UpgradeOrderScreen } from './UpgradeOrderScreen';

describe('UpgradeOrderScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    panelMocks.onUpgraded = null;
    storeMocks.subscription = null;
    storeMocks.initialized = true;
    storeMocks.isLoading = false;
  });

  it.each(['premium', 'max'] as const)(
    'shows nothing to buy before it knows who pays for the plan: %s',
    (plan) => {
      storeMocks.initialized = false;
      storeMocks.isLoading = true;
      const { container } = render(<UpgradeOrderScreen plan={plan} />);

      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        getBillingPlanDisplay(plan).pricing.label,
      );
      expect(screen.queryByRole('button')).toBeNull();
      expect(container.textContent).not.toMatch(/\$|usage/);
      expect(screen.getByTestId('panel')).toBeInTheDocument();
    },
  );

  it('re-reads the plan everywhere once the upgrade lands', async () => {
    // Without this the screen would congratulate the user while the sidebar and
    // pricing cards still render the plan they just paid to leave.
    render(<UpgradeOrderScreen plan="max" />);
    panelMocks.onUpgraded?.();

    await waitFor(() => expect(queryMocks.invalidateQueries).toHaveBeenCalled());
    expect(storeMocks.refreshUser).toHaveBeenCalled();
    expect(await screen.findByText(/You.re on/i)).toBeVisible();
  });

  it('switches which capacity is being bought without leaving the screen', async () => {
    render(<UpgradeOrderScreen plan="max" />);
    expect(screen.getByTestId('panel')).toHaveAttribute('data-plan', 'max');

    const nextPrice = getBillingPlanDisplay('ultra').monthlyPriceUsd;
    expect(nextPrice).not.toBeNull();
    fireEvent.click(
      screen.getByRole('button', {
        name: (name) => name.includes(`${formatCatalogPrice(nextPrice!)}/month`),
      }),
    );

    // The panel re-previews against the newly selected capacity, so the price
    // shown belongs to the plan the button will actually buy.
    await waitFor(() => expect(screen.getByTestId('panel')).toHaveAttribute('data-plan', 'ultra'));
  });

  it('offers no capacity switch for a plan that has only one', () => {
    render(<UpgradeOrderScreen plan="premium" />);

    expect(screen.queryByRole('group', { name: 'Capacity' })).toBeNull();
  });

  it.each([
    [
      'a workspace seat',
      { tier: 'team', subscription_source: 'manual', billing_owner: 'organization' },
      /managed by your organization/,
      'Contact administrator',
      '/settings/team',
    ],
    [
      'the App Store',
      { tier: 'premium', subscription_source: 'apple', billing_owner: 'personal' },
      /subscription with Apple/,
      'Manage with Apple',
      '/settings/billing',
    ],
    [
      'Google Play',
      { tier: 'premium', subscription_source: 'google', billing_owner: 'personal' },
      /subscription with Google Play/,
      'Manage with Google Play',
      '/settings/billing',
    ],
    [
      'Google Play that waits for a payment',
      {
        tier: 'free',
        billing_tier: 'premium',
        status: 'past_due',
        subscription_source: 'google',
        billing_owner: 'personal',
      },
      /subscription with Google Play/,
      'Manage with Google Play',
      '/settings/billing',
    ],
    [
      'Google Play that is paused',
      {
        tier: 'free',
        billing_tier: 'premium',
        status: 'paused',
        subscription_source: 'google',
        billing_owner: 'personal',
      },
      /subscription with Google Play/,
      'Manage with Google Play',
      '/settings/billing',
    ],
    [
      'a plan we set up ourselves',
      { tier: 'premium', subscription_source: 'manual', billing_owner: 'personal' },
      /was set up for your account/,
      'Contact support',
      '/support',
    ],
  ])('names who changes the plan of %s and offers no order', (_, plan, who, label, href) => {
    storeMocks.subscription = { status: 'active', ...plan };
    render(<UpgradeOrderScreen plan="max" />);

    const paid = 'billing_tier' in plan ? plan.billing_tier : plan.tier;
    const held = getBillingPlanDisplay(paid as 'team' | 'premium').pricing.label;
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(`You’re on ${held}.`);
    expect(screen.getByText(who)).toBeVisible();
    expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
    expect(screen.queryByTestId('panel')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it.each([
    ['pays by card', { tier: 'premium', status: 'active', subscription_source: 'stripe' }],
    [
      'had a store plan that ended',
      { tier: 'premium', status: 'canceled', subscription_source: 'apple' },
    ],
    ['is on Free', { tier: 'free', status: 'active', subscription_source: 'none' }],
  ])('keeps the order for a person who %s', (_, plan) => {
    storeMocks.subscription = plan;
    render(<UpgradeOrderScreen plan="max" />);

    expect(screen.getByTestId('panel')).toHaveAttribute('data-plan', 'max');
  });
});

type ImportedModule0 = typeof import('@tanstack/react-query');
