import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signOutSdk } from './sign-out-sdk-fixture';

const mocks = vi.hoisted(() => ({
  clerk: null as unknown,
  disableWebPush: vi.fn(),
  holdsWebPushSubscription: vi.fn(),
  resumeWebPush: vi.fn(),
}));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useClerk: () => mocks.clerk,
}));
vi.mock('@/features/notifications/lib/web-push-client', () => ({
  disableWebPush: mocks.disableWebPush,
  holdsWebPushSubscription: mocks.holdsWebPushSubscription,
  resumeWebPush: mocks.resumeWebPush,
}));

import { useSignOut } from '../client';

let sdk: ReturnType<typeof signOutSdk>;
const signOut = (options: Parameters<ReturnType<typeof useSignOut>>[0]) =>
  renderHook(useSignOut).result.current(options);

beforeEach(() => {
  sdk = signOutSdk();
  mocks.clerk = sdk.clerk;
  let held = true;
  mocks.holdsWebPushSubscription.mockImplementation(async () => held);
  mocks.disableWebPush.mockImplementation(async () => {
    held = false;
    return true;
  });
});

describe('useSignOut', () => {
  it('takes this browser off the notifications before it ends the session', async () => {
    const aliveAtRelease: string[][] = [];
    const disable = mocks.disableWebPush.getMockImplementation()!;
    mocks.disableWebPush.mockImplementation(() => {
      aliveAtRelease.push([...sdk.state.alive]);
      return disable();
    });
    await signOut({ byPerson: true, redirectUrl: '/login' });
    expect(aliveAtRelease).toEqual([['session-1']]);
    expect(sdk.state.alive).toEqual([]);
    expect(mocks.resumeWebPush).not.toHaveBeenCalled();
  });

  it.each(['throws', 'never answers'])('still signs out when that %s', async (how) => {
    vi.useFakeTimers();
    mocks.disableWebPush.mockImplementation(() =>
      how === 'throws' ? Promise.reject(new Error('offline')) : new Promise(() => undefined),
    );
    const signedOut = signOut({ byPerson: true, redirectUrl: '/login' });
    await vi.advanceTimersByTimeAsync(10_000);
    await signedOut;
    vi.useRealTimers();
    expect(sdk.state.alive).toEqual([]);
  });

  it('puts the notifications back when the session is still alive', async () => {
    sdk.state.line = 'refused';
    await expect(signOut({ byPerson: true, redirectUrl: '/login' })).rejects.toThrow();
    await vi.waitFor(() => expect(mocks.resumeWebPush).toHaveBeenCalledOnce());
  });

  it('leaves the registration alone when ending one named session', async () => {
    await signOut({ byPerson: true, sessionId: 'session-1', redirectUrl: '/login' });
    expect(mocks.disableWebPush).not.toHaveBeenCalled();
    expect(sdk.state.alive).toEqual([]);
  });
});
