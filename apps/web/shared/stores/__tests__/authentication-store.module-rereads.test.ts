import { act, renderHook, waitFor } from '@testing-library/react';
import { eventually } from './eventually';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FREE_MODEL_PROMOTION_PATH } from '@agiworkforce/cloud-contracts';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: mocks.getCurrentUser,
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
// A session watcher left polling from an earlier test would take this test's lookups.
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

const USAGE_PATH = '/api/usage';
const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();

interface PendingRead {
  url: string;
  resolve: (response: Response) => void;
}

const pendingReads: PendingRead[] = [];
const pendingLookups: Array<(response: AuthResponse) => void> = [];

const fetchMock = vi.fn((input: unknown) => {
  const url = String(input);
  if (url !== USAGE_PATH && url !== FREE_MODEL_PROMOTION_PATH) {
    return Promise.resolve(new Response('{}', { status: 503 }));
  }
  return new Promise<Response>((resolve) => pendingReads.push({ url, resolve }));
});

function readsOf(url: string): PendingRead[] {
  return pendingReads.filter((read) => read.url === url);
}

function answerRead(url: string, index: number, body: unknown, status = 200): void {
  const read = readsOf(url)[index];
  if (!read) throw new Error(`no read #${index} of ${url}`);
  read.resolve(new Response(JSON.stringify(body), { status }));
}

/** What the route answers with no user behind the request. */
function refuseRead(url: string, index: number): void {
  answerRead(url, index, { error: 'Unauthorized' }, 401);
}

function usageOf(sessionPercentage: number) {
  return {
    plan_tier: 'free',
    usage_percentage: 10,
    usage_reset_at: FUTURE,
    has_usage_remaining: true,
    period_start: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
    period_end: FUTURE,
    subscription_status: 'active',
    session_usage_percentage: sessionPercentage,
    session_reset_at: FUTURE,
    weekly_usage_percentage: 10,
    weekly_reset_at: FUTURE,
    flagship_weekly_usage_percentage: 10,
    flagship_weekly_reset_at: FUTURE,
  };
}

const OFFER = { promotion: { modelId: 'promoted-model', endsAt: FUTURE } };

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInAs(subject: string, updatedAt: number): void {
  const token = `${base64Url({ alg: 'none' })}.${base64Url({ sub: subject })}.fixture`;
  document.cookie = `__client_uat=${updatedAt}; path=/`;
  document.cookie = `__session=${token}; path=/`;
}

function signOutCookies(): void {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
  document.cookie = '__session=; Max-Age=0; path=/';
}

function account(id: string): AuthUser {
  return { id, email: `${id}@example.com`, name: `Account ${id}`, plan: 'free' };
}

async function loadSignedInAs(subject: string) {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

async function resolveNextAs(
  store: Awaited<ReturnType<typeof loadSignedInAs>>,
  subject: string,
  updatedAt: number,
): Promise<void> {
  const lookupsBefore = pendingLookups.length;
  signInAs(subject, updatedAt);
  void store.getState().resyncSession();
  await eventually(() => expect(pendingLookups.length).toBeGreaterThan(lookupsBefore));
  await act(async () => pendingLookups.at(-1)?.({ user: account(subject), error: null }));
  await eventually(() => expect(store.getState().user?.id).toBe(subject));
}

async function settle(): Promise<void> {
  await act(async () => {
    await vi.dynamicImportSettled();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

// The account cleanup loads every account store; the first load must not eat a test's wait budget.
beforeAll(async () => {
  const { cleanupAllStores } = await import('../authentication-store');
  await cleanupAllStores();
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockClear();
  pendingReads.length = 0;
  pendingLookups.length = 0;
  localStorage.clear();
  sessionStorage.clear();
  mocks.getCurrentUser.mockReset();
  mocks.getCurrentUser.mockImplementation(
    () => new Promise<AuthResponse>((resolve) => pendingLookups.push(resolve)),
  );
});

afterEach(() => {
  signOutCookies();
  vi.unstubAllGlobals();
});

describe('the free model promotion across a session end', () => {
  it('does not keep a refused read as the offer', async () => {
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(1));
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 0));
    await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));

    // A later reader shares the refusal instead of asking again.
    const { result: laterReader } = renderHook(() => useFreeModelPromotion(true));
    await settle();
    expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(1);

    // The refusal is not the offer: the account that signs in reads it.
    const { useAuthStore } = await import('../authentication-store');
    signInAs('user_a', 100);
    void useAuthStore.getState().resyncSession();
    await eventually(() => expect(pendingLookups.length).toBeGreaterThan(0));
    await act(async () => pendingLookups.at(-1)?.({ user: account('user_a'), error: null }));
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(2));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
    await waitFor(() => expect(laterReader.current.promotion?.modelId).toBe('promoted-model'));
  });

  it('reads the offer again for the account that signs in after the session ended', async () => {
    const store = await loadSignedInAs('user_a');
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(1));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, OFFER));
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));

    signOutCookies();
    await act(async () => store.getState().resyncSession());
    await settle();
    // The mounted reader asks again with no session and is refused.
    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(2));
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 1));
    await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));

    await resolveNextAs(store, 'user_a', 300);

    await waitFor(() => expect(readsOf(FREE_MODEL_PROMOTION_PATH)).toHaveLength(3));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 2, OFFER));
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));
  });
});

describe('the managed usage summary across an account change', () => {
  it('reads the next account usage for a mounted meter once it has resolved after a switch', async () => {
    const store = await loadSignedInAs('user_a');
    const { useManagedUsageSummary } = await import('@/lib/hooks/useManagedUsageSummary');
    const { result } = renderHook(() => useManagedUsageSummary());
    await waitFor(() => expect(readsOf(USAGE_PATH)).toHaveLength(1));
    await act(async () => answerRead(USAGE_PATH, 0, usageOf(42)));
    await waitFor(() => expect(result.current.usage?.session_usage_percentage).toBe(42));

    await resolveNextAs(store, 'user_b', 200);
    await settle();

    expect(readsOf(USAGE_PATH)).toHaveLength(2);
    await act(async () => answerRead(USAGE_PATH, 1, usageOf(5)));
    await waitFor(() => expect(result.current.usage?.session_usage_percentage).toBe(5));
  });

  it('asks for no usage once the session ends and reads it when the next account resolves', async () => {
    const store = await loadSignedInAs('user_a');
    const { useManagedUsageSummary } = await import('@/lib/hooks/useManagedUsageSummary');
    const { result } = renderHook(() => useManagedUsageSummary());
    await waitFor(() => expect(readsOf(USAGE_PATH)).toHaveLength(1));
    await act(async () => answerRead(USAGE_PATH, 0, usageOf(42)));
    await waitFor(() => expect(result.current.usage?.session_usage_percentage).toBe(42));

    signOutCookies();
    await act(async () => store.getState().resyncSession());
    await settle();

    expect(result.current.usage).toBeNull();
    expect(readsOf(USAGE_PATH)).toHaveLength(1);

    await resolveNextAs(store, 'user_b', 300);
    await settle();

    expect(readsOf(USAGE_PATH)).toHaveLength(2);
    await act(async () => answerRead(USAGE_PATH, 1, usageOf(7)));
    await waitFor(() => expect(result.current.usage?.session_usage_percentage).toBe(7));
  });
});
