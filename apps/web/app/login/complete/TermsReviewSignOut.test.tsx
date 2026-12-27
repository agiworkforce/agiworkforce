import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import { TERMS_GATE_STORAGE_KEY } from '@/app/signup/TermsGate';

const mocks = vi.hoisted(() => ({ logout: vi.fn() }));

vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal()),
  useAuthStore: (select: (state: { logout: typeof mocks.logout }) => unknown) => select(mocks),
}));

import { TermsReviewSignOut } from './TermsReviewSignOut';

describe('leaving terms review', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    window.localStorage.setItem(TERMS_GATE_STORAGE_KEY, POLICY_LAST_UPDATED.terms);
    mocks.logout.mockImplementation(async (scope: { onEnded: () => void }) => scope.onEnded());
  });

  it('clears unfinished signup consent once the session is over, and goes to sign-in', async () => {
    render(<TermsReviewSignOut />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    await waitFor(() =>
      expect(mocks.logout).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ redirectUrl: '/login' }),
      ),
    );
    expect(window.localStorage.getItem(TERMS_GATE_STORAGE_KEY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Signing out…' })).toBeDisabled();
  });

  it('shows a retryable error if signing out fails', async () => {
    mocks.logout.mockRejectedValueOnce(new Error('Network unavailable'));
    render(<TermsReviewSignOut />);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
    expect(window.localStorage.getItem(TERMS_GATE_STORAGE_KEY)).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
