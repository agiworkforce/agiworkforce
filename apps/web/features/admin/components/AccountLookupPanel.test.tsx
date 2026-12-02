import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
  getCsrfToken: async () => 'csrf',
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<ClientModule>()),
  useSession: () => ({ getToken: async () => 'session-token' }),
}));

import AccountLookupPanel from './AccountLookupPanel';

type CsrfModule = typeof import('@/lib/client/csrf');
type ClientModule = typeof import('@/lib/identity/client');

const ACCOUNT = {
  id: 'user_1',
  email: 'ada@example.com',
  displayName: 'Ada',
  accountStatus: 'active',
  createdAt: '2026-11-01T00:00:00.000Z',
  planTier: 'plus',
  subscriptionStatus: 'active',
  creditsAllocated: 1000,
  creditsUsed: 400,
  periodEnd: '2026-12-01T00:00:00.000Z',
  bankedResets: 1,
  resets: [],
  activity: [],
  feedbackCount: 2,
  openTickets: 1,
  workspaces: [],
  upgradeAccessOverride: false,
};

type Call = [string, RequestInit | undefined];

function calls(): Call[] {
  return (fetch as unknown as { mock: { calls: Call[] } }).mock.calls;
}

function writes(): Array<{ url: string; method: string; body: Record<string, unknown> }> {
  return calls()
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([url, init]) => ({
      url,
      method: String(init?.method),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
    }));
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const body = url.startsWith('/api/operator?')
        ? {
            account: ACCOUNT,
            resetPromotions: [
              {
                id: 'goodwill',
                description: 'Goodwill resets',
                plans: ['plus'],
                resetValidDays: 30,
              },
            ],
          }
        : url.startsWith('/api/admin/security')
          ? { message: 'User account suspended', account_status: 'suspended' }
          : { reset: true, clearedCredits: 400, granted: 2, expiresAt: '2026-12-30T00:00:00.000Z' };
      return { ok: true, status: 200, json: async () => body } as unknown as Response;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function openAccount() {
  render(<AccountLookupPanel />);
  fireEvent.change(screen.getByLabelText('Account email or id'), {
    target: { value: 'ada@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
  return screen.findByTestId('account-card');
}

describe('account actions in the founder console', () => {
  it('opens the account a link names without typing', async () => {
    window.history.replaceState(null, '', '/admin?account=user_1#accounts');
    render(<AccountLookupPanel />);
    expect(await screen.findByTestId('account-card')).toBeTruthy();
    expect(calls()[0]?.[0]).toBe('/api/operator?view=account&q=user_1');
  });

  it('names the consequence before a usage reset and writes nothing until confirmed', async () => {
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Reset usage' }));

    expect(await screen.findByText(/cannot be undone/)).toBeTruthy();
    expect(writes()).toHaveLength(0);
    fireEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reset usage' }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/operator',
        method: 'POST',
        body: { action: 'reset-usage', userId: 'user_1' },
      }),
    );
    expect(
      await screen.findByText('Cleared 400 credits of usage for ada@example.com.'),
    ).toBeTruthy();
  });

  it('banks resets from the chosen promotion with the reason', async () => {
    const card = await openAccount();
    const resetRow = within(card).getByRole('button', { name: 'Bank resets' })
      .parentElement as HTMLElement;
    fireEvent.change(within(resetRow).getByLabelText('Resets'), { target: { value: '2' } });
    fireEvent.change(within(resetRow).getByLabelText('Reason'), {
      target: { value: 'Outage on 29 November' },
    });
    fireEvent.click(within(resetRow).getByRole('button', { name: 'Bank resets' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Bank resets' }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/operator',
        method: 'POST',
        body: {
          action: 'grant-banked-reset',
          userId: 'user_1',
          promotionId: 'goodwill',
          count: 2,
          reason: 'Outage on 29 November',
        },
      }),
    );
  });

  it('gives upgrade access to this account alone through the flag override', async () => {
    const card = await openAccount();
    fireEvent.click(within(card).getByRole('button', { name: 'Give upgrade access' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Give upgrade access',
      }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/admin/feature-flags/billing.upgrades_open/overrides',
        method: 'PUT',
        body: { subject: 'user', subjectId: 'user_1', variant: 'on' },
      }),
    );
  });

  it('suspends through the audited security route with the reason', async () => {
    const card = await openAccount();
    fireEvent.change(within(card).getByLabelText('Reason, recorded with the change'), {
      target: { value: 'Card testing' },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Suspend' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Suspend account',
      }),
    );

    await waitFor(() =>
      expect(writes()).toContainEqual({
        url: '/api/admin/security?action=suspend-user',
        method: 'POST',
        body: { userId: 'user_1', reason: 'Card testing' },
      }),
    );
  });

  it('gives exactly the credits typed, odd and half credits included, never rounded to a cent', async () => {
    const card = await openAccount();
    const creditsRow = within(card).getByRole('button', { name: 'Give credits' })
      .parentElement as HTMLElement;
    for (const [typed, microusd] of [
      ['5', 25_000],
      ['0.5', 2_500],
    ] as const) {
      fireEvent.change(within(creditsRow).getByLabelText('Credits'), { target: { value: typed } });
      fireEvent.change(within(creditsRow).getByLabelText('Reason'), {
        target: { value: 'Goodwill' },
      });
      fireEvent.click(within(creditsRow).getByRole('button', { name: 'Give credits' }));
      fireEvent.click(
        within(await screen.findByRole('alertdialog')).getByRole('button', {
          name: 'Give credits',
        }),
      );
      await waitFor(() =>
        expect(writes()).toContainEqual({
          url: '/api/operator',
          method: 'POST',
          body: {
            action: 'grant-credits',
            userId: 'user_1',
            amountMicrousd: microusd,
            reason: 'Goodwill',
          },
        }),
      );
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    }
  });

  it('links the refund to the refunds page for this account', async () => {
    const card = await openAccount();
    expect(within(card).getByRole('link', { name: 'Refund a payment' }).getAttribute('href')).toBe(
      '/admin/refunds?account=user_1',
    );
  });
});
