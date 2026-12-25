import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  cookie: true,
  onChange: null as null | (() => void),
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

type BillingStore = typeof import('../web-auth-store').useBillingStore;

interface PendingMe {
  resolve: (response: Response) => void;
}

const pendingMe: PendingMe[] = [];
const fetchMock = vi.fn<typeof fetch>();

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInAs(subject: string): void {
  const token = `${base64Url({ alg: 'none' })}.${base64Url({ sub: subject })}.fixture`;
  document.cookie = `__session=${token}; path=/`;
}

function meBody(id: string, tier: string, name: string) {
  return {
    id,
    email: `${id}@example.com`,
    name,
    avatar_url: null,
    created_at: null,
    updated_at: 0,
    plan: { tier, display_name: name, status: 'active', current_period_end: null },
    feature_flags: { advanced_model_access: tier !== 'free' },
    routing_preferences: {},
  };
}

function answer(index: number, body: unknown, status = 200): void {
  const pending = pendingMe[index];
  if (!pending) throw new Error(`no /api/me request #${index}`);
  pending.resolve(new Response(JSON.stringify(body), { status }));
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function loadSignedInAs(subject: string, body: unknown): Promise<BillingStore> {
  signInAs(subject);
  const { useBillingStore } = await import('../web-auth-store');
  await vi.waitFor(() => expect(pendingMe).toHaveLength(1));
  answer(0, body);
  await vi.waitFor(() => expect(useBillingStore.getState().user?.id).toBe(subject));
  return useBillingStore;
}

function recordStates(store: BillingStore) {
  const seen: Array<ReturnType<BillingStore['getState']>> = [];
  const unsubscribe = store.subscribe((state) => seen.push(state));
  return { seen, unsubscribe };
}

beforeEach(() => {
  vi.resetModules();
  pendingMe.length = 0;
  session.cookie = true;
  session.onChange = null;
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    () =>
      new Promise<Response>((resolve) => {
        pendingMe.push({ resolve });
      }),
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  document.cookie = '__session=; Max-Age=0; path=/';
  vi.unstubAllGlobals();
});

describe('billing store across a direct account switch', () => {
  it('drops the previous account at once and never shows its late answer', async () => {
    const store = await loadSignedInAs('user_a', meBody('user_a', 'max', 'Account A'));
    expect(store.getState().subscription?.tier).toBe('max');

    // A refresh for account A is still waiting on the server when B takes over.
    void store.getState().refreshUser();
    await vi.waitFor(() => expect(pendingMe).toHaveLength(2));

    signInAs('user_b');
    const { seen, unsubscribe } = recordStates(store);
    session.onChange?.();

    const cleared = store.getState();
    expect(cleared.user).toBeNull();
    expect(cleared.subscription).toBeNull();
    expect(cleared.featureFlags).toBeNull();
    expect(cleared.capabilityDocument).toBeNull();
    expect(cleared.attachmentLimits).toBeNull();
    expect(cleared.accountUnavailable).toBeNull();
    expect(cleared.isLoading).toBe(true);
    expect(cleared.initialized).toBe(false);

    // B asks for its own account at once, without waiting on A's request.
    await vi.waitFor(() => expect(pendingMe).toHaveLength(3));
    answer(1, meBody('user_a', 'max', 'Account A'));
    await settle();
    expect(store.getState().user).toBeNull();
    expect(store.getState().subscription).toBeNull();

    answer(2, meBody('user_b', 'free', 'Account B'));
    await vi.waitFor(() => expect(store.getState().user?.id).toBe('user_b'));
    unsubscribe();

    expect(store.getState().subscription?.tier).toBe('free');
    expect(store.getState().user?.name).toBe('Account B');
    expect(seen.some((state) => state.user?.id === 'user_a')).toBe(false);
    expect(seen.some((state) => state.subscription?.tier === 'max')).toBe(false);
    expect(seen.some((state) => state.initialized && state.subscription === null)).toBe(false);
  });

  it('keeps a refusal of the previous account away from the next one', async () => {
    const store = await loadSignedInAs('user_a', meBody('user_a', 'premium', 'Account A'));
    store.getState().reportAccountUnavailable({
      reason: 'suspended',
      message: 'Account A is suspended.',
      recoveryPath: '/appeal',
    });

    signInAs('user_b');
    session.onChange?.();

    expect(store.getState().accountUnavailable).toBeNull();
    await vi.waitFor(() => expect(pendingMe).toHaveLength(2));
    answer(1, meBody('user_b', 'premium', 'Account B'));
    await vi.waitFor(() => expect(store.getState().subscription?.tier).toBe('premium'));
    await settle();
    expect(pendingMe).toHaveLength(2);
  });

  it('does not let a read in flight at sign-out restore the signed-out account', async () => {
    const store = await loadSignedInAs('user_a', meBody('user_a', 'ultra', 'Account A'));
    void store.getState().refreshUser();
    await vi.waitFor(() => expect(pendingMe).toHaveLength(2));

    session.cookie = false;
    document.cookie = '__session=; Max-Age=0; path=/';
    session.onChange?.();
    expect(store.getState().user).toBeNull();

    answer(1, meBody('user_a', 'ultra', 'Account A'));
    await settle();
    expect(store.getState().user).toBeNull();
    expect(store.getState().subscription).toBeNull();
  });

  it('keeps the account when the session token is reissued for the same user', async () => {
    const store = await loadSignedInAs('user_a', meBody('user_a', 'team', 'Account A'));

    signInAs('user_a');
    session.onChange?.();

    expect(store.getState().user?.id).toBe('user_a');
    expect(store.getState().subscription?.tier).toBe('team');
    await settle();
    expect(pendingMe).toHaveLength(1);
  });
});
