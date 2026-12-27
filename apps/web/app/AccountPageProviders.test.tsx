import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  user: null as { id: string } | null,
  isAuthenticated: false,
  logout: vi.fn(),
}));

type NavigationModule = typeof import('next/navigation');
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: (select: (state: unknown) => unknown = (state) => state) => select(auth),
}));

import { ACCOUNT_COVERED_ATTRIBUTE } from '@shared/lib/account-cover';
import { noteInactivityLimitPassed, noteSignedInAccount } from '@shared/stores/session-note';
import DeviceApprovalLayout from './auth/device/layout';

const SESSION = `h.${btoa(JSON.stringify({ sub: 'u1', sid: 'session-1' }))}.s`;

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.cookie = `__session=${SESSION}; path=/`;
  auth.logout = vi.fn().mockRejectedValue(new Error('unreachable'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.cookie = '__session=; Max-Age=0; path=/';
  localStorage.clear();
});

const settle = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

it('covers the device approval page for an ended session, and goes on logging it out', async () => {
  noteSignedInAccount('u1');
  noteInactivityLimitPassed('u1');
  render(
    <DeviceApprovalLayout>
      <p>Approving as Ada Lovelace</p>
    </DeviceApprovalLayout>,
  );
  await settle(0);

  expect(document.documentElement).toHaveAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  const tries = auth.logout.mock.calls.length;
  expect(tries).toBeGreaterThan(0);
  await settle(31_000);
  expect(auth.logout.mock.calls.length).toBeGreaterThan(tries);
});

it('leaves the page of a session still in use alone', async () => {
  noteSignedInAccount('u1');
  render(
    <DeviceApprovalLayout>
      <p>Approving as Ada Lovelace</p>
    </DeviceApprovalLayout>,
  );
  await settle(0);

  expect(document.documentElement).not.toHaveAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  expect(auth.logout).not.toHaveBeenCalled();
});
