import { getBillingPlanDisplay, formatCatalogPrice } from '@features/billing/lib/plan-display';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const queryMocks = vi.hoisted(() => ({ invalidateQueries: vi.fn(async () => {}) }));
const storeMocks = vi.hoisted(() => ({
  refreshUser: vi.fn(async () => {}),
  subscription: null as Record<string, unknown> | null,
  initialized: true,
  isLoading: false,
  error: null,
  publish: () => {},
}));
const panelMocks = vi.hoisted(() => ({ onUpgraded: null as null | (() => void) }));

vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<ImportedModule0>('@tanstack/react-query');
  return { ...actual, useQueryClient: () => queryMocks };
});
vi.mock('@shared/stores/web-auth-store', async () => {
  const { useSyncExternalStore } = await vi.importActual<ImportedModule1>('react');
  const listeners = new Set<() => void>();
  storeMocks.publish = () => listeners.forEach((listener) => listener());
  const useBillingStore = (selector: (s: unknown) => unknown) =>
    useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => selector(storeMocks),
    );
  return { useBillingStore: Object.assign(useBillingStore, { getState: () => storeMocks }) };
});
vi.mock('@features/billing/components/UpgradeOrderPanel', () => ({
  UpgradeOrderPanel: ({ plan, onUpgraded }: { plan: string; onUpgraded: () => void }) => {
    panelMocks.onUpgraded = onUpgraded;
    return <div data-testid="panel" data-plan={plan} />;
  },
}));

import { RECHECK_INTERVAL_MS } from '@features/billing/hooks/use-recheck-while';
import {
  PLAN_ACTIVATION_POLL_MS,
  PLAN_ACTIVATION_WINDOW_MS,
} from '@features/billing/lib/plan-activation';
import { UpgradeOrderScreen } from './UpgradeOrderScreen';

describe('UpgradeOrderScreen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeMocks.refreshUser.mockImplementation(async () => {});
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
    storeMocks.refreshUser.mockImplementation(async () => {
      storeMocks.subscription = { tier: 'max', status: 'active', subscription_source: 'stripe' };
      storeMocks.publish();
    });
    render(<UpgradeOrderScreen plan="max" />);
    act(() => panelMocks.onUpgraded?.());

    await waitFor(() => expect(queryMocks.invalidateQueries).toHaveBeenCalled());
    expect(storeMocks.refreshUser).toHaveBeenCalled();
    expect(await screen.findByText(/You.re on/i)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Your new capacity is active.');
  });

  it('claims the new plan only once the account reports it', async () => {
    vi.useFakeTimers();
    try {
      storeMocks.refreshUser.mockImplementation(async () => {});
      storeMocks.subscription = {
        tier: 'premium',
        status: 'active',
        subscription_source: 'stripe',
      };
      render(<UpgradeOrderScreen plan="max" />);
      await act(async () => panelMocks.onUpgraded?.());

      const label = getBillingPlanDisplay('max').pricing.label;
      const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
      expect(heading()).toBe(`Adding ${label} to your account`);
      expect(document.body.textContent).not.toMatch(/capacity is active|You.re on/);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(PLAN_ACTIVATION_WINDOW_MS + PLAN_ACTIVATION_POLL_MS);
      });
      expect(heading()).toBe(`Adding ${label} to your account`);
      expect(screen.getByRole('status')).toHaveTextContent('Do not pay again');
      expect(screen.getByRole('link', { name: 'Contact support' })).toHaveAttribute(
        'href',
        '/support',
      );

      storeMocks.refreshUser.mockImplementation(async () => {
        storeMocks.subscription = { tier: 'max', status: 'active', subscription_source: 'stripe' };
        storeMocks.publish();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(RECHECK_INTERVAL_MS);
      });
      expect(heading()).toBe(`You’re on ${label}.`);
      expect(screen.queryByRole('link', { name: 'Contact support' })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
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
type ImportedModule1 = typeof import('react');
