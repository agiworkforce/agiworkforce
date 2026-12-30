import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountSecurityRecoveryHold } from '@agiworkforce/cloud-contracts/account-security';

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(async () => undefined),
  status: vi.fn(),
}));

type ClientOriginalModule = typeof import('@/lib/identity/client');
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<ClientOriginalModule>()),
  useSignOut: () => mocks.signOut,
}));
type HostOriginalModule = typeof import('@/features/desktop-host/lib/host');
vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<HostOriginalModule>()),
  useElectronHost: () => null,
}));
type AccountSecurityClientOriginalModule = typeof import('../lib/account-security-client');
vi.mock('../lib/account-security-client', async (importOriginal) => ({
  ...(await importOriginal<AccountSecurityClientOriginalModule>()),
  canUseWebAuthn: () => true,
  completeDesktopHandoff: vi.fn(),
  completeRecovery: vi.fn(),
  fetchAccountSecurityStatus: () => mocks.status(),
  readPendingDesktopHandoffReturn: vi.fn(),
  startDesktopHandoff: vi.fn(),
  startRecovery: vi.fn(),
  verifyWithPasskey: vi.fn(),
}));

import { AccountSecurityVerify } from './AccountSecurityVerify';

const LOG_OUT = { byPerson: true, redirectUrl: '/login', redirectWithoutSession: true };

function hold(startedOnThisSession: boolean): AccountSecurityRecoveryHold {
  const now = Date.now();
  return {
    startedAt: new Date(now - 60_000).toISOString(),
    unlocksAt: new Date(now + 3_600_000).toISOString(),
    startedOnThisSession,
  };
}

async function openHoldScreen(startedOnThisSession: boolean) {
  mocks.status.mockResolvedValue({
    state: 'verification_required',
    recovery: hold(startedOnThisSession),
  });
  render(<AccountSecurityVerify redirectTo="/chat" />);
  await screen.findByText(/\. Come back to this page on this device to finish\./);
  return screen.getByRole('button', { name: 'Sign out' });
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('Sign out on the recovery hold screen', () => {
  it('says what it ends before it signs out the session that started recovery', async () => {
    fireEvent.click(await openHoldScreen(true));

    expect(mocks.signOut).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toMatch(
      /Only this session can finish recovery\. If you sign out, you can['’]t finish it, and your recovery key stays used\./,
    );
    expect(dialog.textContent).toMatch(
      /Only this session can finish recovery\. If you sign out, you can['’]t finish it, and your recovery key stays used\./,
    );

    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith(LOG_OUT));
  });

  it('keeps the session when the person backs out of the confirmation', async () => {
    fireEvent.click(await openHoldScreen(true));

    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /cancel/i }));

    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('signs out at once from a session that did not start recovery, which loses nothing', async () => {
    fireEvent.click(await openHoldScreen(false));

    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith(LOG_OUT));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('says so when the session could not be ended', async () => {
    mocks.signOut.mockRejectedValueOnce(new Error('still active'));
    fireEvent.click(await openHoldScreen(false));

    expect(await screen.findByRole('alert')).toHaveTextContent('could not log you out');
  });
});
