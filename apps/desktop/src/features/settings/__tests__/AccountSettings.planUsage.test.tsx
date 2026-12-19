import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type AuthStoresModule = typeof import('../../../stores/auth');
type CloudAccountAuthModule = typeof import('../../../services/cloudAccountAuth');
type StripeCheckoutModule = typeof import('../../../lib/stripeCheckout');

const mocks = vi.hoisted(() => ({
  account: {
    id: 'user-1',
    email: 'user@example.com',
    displayName: 'Example User',
    avatar: null,
    plan: 'premium',
    planDisplayName: 'Premium',
    subscriptionStatus: 'active',
    subscriptionFetchStatus: 'succeeded',
    currentPeriodEnd: Date.UTC(2026, 8, 1),
    subscriptionCancelAtPeriodEnd: false,
    subscriptionSource: 'stripe',
    stripeCustomerId: null,
    featureFlags: {},
    credits: {
      period_end: '2026-09-01T00:00:00.000Z',
      allocated_cents: 2000,
      used_cents: 500,
      remaining_cents: 1500,
      daily_limit_cents: 100,
      daily_used_cents: 40,
      daily_remaining_cents: 60,
      daily_reset_at: '2026-08-02T00:00:00.000Z',
    },
    accessToken: 'desktop-token',
    refreshToken: null,
    deviceLinkId: null,
    deviceLinkCode: null,
    createdAt: 0,
    lastSyncedAt: 0,
  },
}));

vi.mock('../../../stores/auth', async (importOriginal) => ({
  ...(await importOriginal<AuthStoresModule>()),
  useAccountStore: (selector: (state: { account: typeof mocks.account }) => unknown) =>
    selector({ account: mocks.account }),
  useAuthStore: { getState: () => ({ signOut: vi.fn() }) },
}));
vi.mock('../../../services/cloudAccountAuth', async (importOriginal) => ({
  ...(await importOriginal<CloudAccountAuthModule>()),
  cloudAccountAuth: { openAccountManagement: vi.fn(), refreshUserData: vi.fn() },
}));
vi.mock('../../../lib/stripeCheckout', async (importOriginal) => ({
  ...(await importOriginal<StripeCheckoutModule>()),
  openBillingPortal: vi.fn(),
}));

import { AccountSettings } from '../AccountSettings';

describe('AccountSettings plan usage', () => {
  it('states the daily and monthly windows as a share used with their reset, never in credits', () => {
    render(<AccountSettings />);

    expect(screen.getByText('Daily usage')).toBeInTheDocument();
    expect(screen.getByText('40% used')).toBeInTheDocument();
    expect(screen.getByText('Monthly usage')).toBeInTheDocument();
    expect(screen.getByText('25% used')).toBeInTheDocument();
    expect(screen.getAllByText(/^Resets /)).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/credit|\bleft\b/i);
  });
});
