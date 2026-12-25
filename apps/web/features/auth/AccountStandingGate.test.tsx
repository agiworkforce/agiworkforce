import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const APPEAL = 'Your account has been suspended. You can appeal.';

const mocks = vi.hoisted(() => {
  const network = vi.fn();
  window.fetch = network as unknown as typeof fetch;
  return { network, signOut: vi.fn(), logout: vi.fn(), readAppeal: vi.fn() };
});

vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal()),
  useSignOut: () => mocks.signOut,
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuthStore: (select: (state: { logout: typeof mocks.logout }) => unknown) => select(mocks),
}));
vi.mock('@/features/support/lib/ticket-client', () => ({
  readSuspensionAppeal: () => mocks.readAppeal(),
  submitSuspensionAppeal: vi.fn(),
}));

import { useBillingStore } from '@shared/stores/web-auth-store';
import { AccountStandingGate } from './AccountStandingGate';

function refusalResponse(): Response {
  return new Response(
    JSON.stringify({
      error: {
        code: 'ACCOUNT_UNAVAILABLE',
        message: APPEAL,
        details: { reason: 'suspended', recoveryPath: '/appeal' },
      },
    }),
    { status: 403, headers: { 'content-type': 'application/json' } },
  );
}

function renderProduct() {
  return render(
    <AccountStandingGate>
      <textarea aria-label="Message AGI" />
    </AccountStandingGate>,
  );
}

describe('account standing gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.readAppeal.mockResolvedValue(null);
    mocks.logout.mockResolvedValue(undefined);
    mocks.signOut.mockResolvedValue(undefined);
    useBillingStore.getState()._reset();
  });

  it('shows the product while the account is in good standing', () => {
    renderProduct();

    expect(screen.getByRole('textbox', { name: 'Message AGI' })).toBeInTheDocument();
    expect(screen.queryByTestId('account-access-notice')).toBeNull();
  });

  it('replaces the product with the notice the first API refusal carries', async () => {
    mocks.network.mockResolvedValue(refusalResponse());
    renderProduct();

    await act(async () => {
      await window.fetch('/api/conversations');
    });

    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'This account is suspended' })).toBeVisible(),
    );
    expect(screen.getByTestId('account-access-notice')).toHaveTextContent(APPEAL);
    expect(await screen.findByLabelText('Why should the suspension be lifted?')).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Message AGI' })).toBeNull();
  });

  it('keeps sign-out on the notice', async () => {
    useBillingStore
      .getState()
      .reportAccountUnavailable({ reason: 'suspended', message: APPEAL, recoveryPath: '/appeal' });
    renderProduct();

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() => expect(mocks.logout).toHaveBeenCalled());
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ redirectUrl: '/login' }));
  });

  it('sends a locked account to its recovery page instead of an appeal', () => {
    useBillingStore.getState().reportAccountUnavailable({
      reason: 'locked',
      message: 'Your account is locked.',
      recoveryPath: '/auth/reset-password',
    });
    renderProduct();

    expect(screen.getByRole('link', { name: 'Reset your password' })).toHaveAttribute(
      'href',
      '/auth/reset-password',
    );
    expect(screen.queryByLabelText('Why should the suspension be lifted?')).toBeNull();
  });

  it('still explains a refusal whose reason this build does not know', () => {
    useBillingStore
      .getState()
      .reportAccountUnavailable({ reason: null, message: 'Not now.', recoveryPath: null });
    renderProduct();

    expect(
      screen.getByRole('heading', { name: 'This account can’t be used right now' }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Get help' })).toHaveAttribute('href', '/help');
  });
});
