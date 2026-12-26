import { beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';

const identity = vi.hoisted(() => ({ clerk: null as unknown }));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useClerk: () => identity.clerk,
}));
vi.mock('@/features/notifications/lib/web-push-client', () => ({
  disableWebPush: async () => true,
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: (select: (state: { logout: () => Promise<void> }) => unknown) =>
    select({ logout: async () => undefined }),
}));

import { TermsReviewSignOut } from './TermsReviewSignOut';

let sdk: ReturnType<typeof signOutSdk>;

beforeEach(() => {
  sdk = signOutSdk();
  identity.clerk = sdk.clerk;
});

it('says the sign-out failed, and stays, when its request never arrived', async () => {
  sdk.state.requestsArrive = false;
  render(<TermsReviewSignOut />);

  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
  expect(sdk.move).not.toHaveBeenCalled();

  sdk.state.requestsArrive = true;
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(sdk.move).toHaveBeenCalledExactlyOnceWith('/login'));
});
