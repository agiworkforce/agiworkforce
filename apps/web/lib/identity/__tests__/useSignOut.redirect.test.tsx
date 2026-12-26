import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const listeners = vi.hoisted(() => new Set<(status: string) => void>());
const clerk = vi.hoisted(() => ({
  loaded: true,
  client: { sessions: [] as { id: string }[] } as { sessions: { id: string }[] } | undefined,
  signOut: vi.fn(async () => undefined),
  on: (_event: string, listener: (status: string) => void) => {
    listeners.add(listener);
  },
  off: (_event: string, listener: (status: string) => void) => {
    listeners.delete(listener);
  },
}));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useClerk: () => clerk,
}));
vi.mock('@/features/notifications/lib/web-push-client', () => ({
  disableWebPush: vi.fn(async () => true),
}));

import { useSignOut } from '../client';

const replace = vi.fn();

function settle(status: string) {
  for (const listener of [...listeners]) listener(status);
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  clerk.loaded = true;
  clerk.client = { sessions: [] };
  vi.stubGlobal('location', { ...window.location, replace });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('where a sign-out sends the page', () => {
  it.each([undefined, { sessions: [] }])(
    'goes to the redirect itself when asked to and there is no session to end',
    async (client) => {
      clerk.client = client;
      const { result } = renderHook(useSignOut);

      await result.current({ redirectUrl: '/login?authRetry=1', redirectWithoutSession: true });

      expect(replace).toHaveBeenCalledExactlyOnceWith('/login?authRetry=1');
      expect(clerk.signOut).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
        redirectUrl: '/login?authRetry=1',
      });
    },
  );

  it('goes there when the one session it was asked to end is already gone', async () => {
    clerk.client = { sessions: [{ id: 'session-2' }] };
    const { result } = renderHook(useSignOut);

    await result.current({
      redirectUrl: '/login',
      sessionId: 'session-1',
      redirectWithoutSession: true,
    });

    expect(replace).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('does not override where a log out that already ran is going', async () => {
    const { result } = renderHook(useSignOut);

    await result.current({ redirectUrl: '/login' });

    expect(replace).not.toHaveBeenCalled();
  });

  it('leaves the move to the sign-out that ends a session', async () => {
    clerk.client = { sessions: [{ id: 'session-1' }] };
    const { result } = renderHook(useSignOut);

    await result.current({ redirectUrl: '/login', redirectWithoutSession: true });

    expect(clerk.signOut).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
      redirectUrl: '/login',
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it('waits for the identity client, so a stale session is ended before the page moves', async () => {
    clerk.loaded = false;
    clerk.client = undefined;
    const { result } = renderHook(useSignOut);
    const signedOut = result.current({ redirectUrl: '/login', redirectWithoutSession: true });
    await vi.waitFor(() => expect(listeners.size).toBe(1));

    settle('loading');
    expect(clerk.signOut).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();

    clerk.loaded = true;
    clerk.client = { sessions: [{ id: 'stale' }] };
    settle('ready');
    await signedOut;
    expect(clerk.signOut).toHaveBeenCalledExactlyOnceWith(expect.any(Function), {
      redirectUrl: '/login',
    });
    expect(replace).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('fails, and goes nowhere, when the identity client cannot load', async () => {
    clerk.loaded = false;
    const { result } = renderHook(useSignOut);
    const signedOut = expect(result.current({ redirectUrl: '/login' })).rejects.toThrow();
    await vi.waitFor(() => expect(listeners.size).toBe(1));

    settle('error');

    await signedOut;
    expect(clerk.signOut).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
