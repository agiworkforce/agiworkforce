import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';

type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: async () => true,
}));

import { TermsReviewSignOut } from './TermsReviewSignOut';

let sdk: ReturnType<typeof signOutSdk>;

beforeEach(() => {
  sdk = signOutSdk();
  Reflect.set(window, 'Clerk', sdk.clerk);
});

afterEach(() => Reflect.deleteProperty(window, 'Clerk'));

it('says the sign-out failed, and stays, when the session is still alive', async () => {
  sdk.state.line = 'refused';
  render(<TermsReviewSignOut />);

  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Please try again');
  expect(sdk.move).not.toHaveBeenCalled();

  sdk.state.line = 'open';
  await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(sdk.move).toHaveBeenCalledExactlyOnceWith('/login'));
});
