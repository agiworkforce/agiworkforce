import { beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  cookie: true,
  onChange: null as null | (() => void),
  requestMe: vi.fn(),
}));

type ClerkSessionModule = typeof import('@/lib/clerk-session');

vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  clerkSessionSubject: (await importOriginal<ClerkSessionModule>()).clerkSessionSubject,
  hasClerkSessionCookie: () => session.cookie,
  hasUsableClerkSessionToken: () => session.cookie,
  subscribeToClerkSessionChange: (callback: () => void) => {
    session.onChange = callback;
    return () => undefined;
  },
}));
vi.mock('@shared/services/me-request', () => ({
  requestMe: (...args: unknown[]) => session.requestMe(...args),
}));

const REFUSAL = {
  reason: 'suspended' as const,
  message: 'Your account has been suspended. You can appeal.',
  recoveryPath: '/appeal',
};

function sessionChanges(signedIn: boolean): void {
  session.cookie = signedIn;
  session.onChange?.();
}

describe('web auth store account standing across sessions', () => {
  beforeEach(() => {
    session.requestMe.mockReset();
    session.requestMe.mockResolvedValue(new Response('{}', { status: 500 }));
  });

  it('keeps the notice while a refused account signs out, so the product does not paint again', async () => {
    const { useBillingStore } = await import('../web-auth-store');
    useBillingStore.getState().reportAccountUnavailable(REFUSAL);

    sessionChanges(false);

    expect(useBillingStore.getState().accountUnavailable).toEqual(REFUSAL);
    expect(useBillingStore.getState().user).toBeNull();
  });

  it('drops the previous account refusal when a new session starts', async () => {
    const { useBillingStore } = await import('../web-auth-store');
    useBillingStore.getState().reportAccountUnavailable(REFUSAL);
    sessionChanges(false);

    sessionChanges(true);

    expect(useBillingStore.getState().accountUnavailable).toBeNull();
    expect(session.requestMe).toHaveBeenCalled();
  });
});
