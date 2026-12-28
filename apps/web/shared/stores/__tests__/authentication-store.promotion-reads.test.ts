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

const FUTURE = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();

interface PendingRead {
  url: string;
  resolve: (response: Response) => void;
}

const pendingReads: PendingRead[] = [];
const pendingLookups: Array<(response: AuthResponse) => void> = [];

const fetchMock = vi.fn((input: unknown) => {
  const url = String(input);
  if (url !== FREE_MODEL_PROMOTION_PATH) {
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

function promotionReads(): number {
  return readsOf(FREE_MODEL_PROMOTION_PATH).length;
}

describe('free model promotion reads', () => {
  it('asks once for a signed-out visitor however many readers mount, and once more after sign-in', async () => {
    const { useAuthStore } = await import('../authentication-store');
    await eventually(() => expect(useAuthStore.getState().initialized).toBe(true));
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const readers = [1, 2, 3].map(() => renderHook(() => useFreeModelPromotion(true)));
    await waitFor(() => expect(promotionReads()).toBe(1));
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 0));
    for (const { result } of readers) {
      await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));
    }

    const later = [1, 2].map(() => renderHook(() => useFreeModelPromotion(true)));
    await settle();
    expect(promotionReads()).toBe(1);
    for (const { result } of later)
      expect(result.current).toEqual({ ready: true, promotion: null });

    // The visitor signs in in this tab: no account was cleaned up before.
    signInAs('user_a', 100);
    void useAuthStore.getState().resyncSession();
    await eventually(() => expect(pendingLookups.length).toBeGreaterThan(0));
    await act(async () => pendingLookups.at(-1)?.({ user: account('user_a'), error: null }));
    await eventually(() => expect(useAuthStore.getState().user?.id).toBe('user_a'));
    await settle();

    expect(promotionReads()).toBe(2);
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
    for (const { result } of [...readers, ...later]) {
      await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));
    }
  });

  it('reads again for an account that resolves while the visitor read is still in flight', async () => {
    const { useAuthStore } = await import('../authentication-store');
    await eventually(() => expect(useAuthStore.getState().initialized).toBe(true));
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(1));

    signInAs('user_a', 100);
    void useAuthStore.getState().resyncSession();
    await eventually(() => expect(pendingLookups.length).toBeGreaterThan(0));
    await act(async () => pendingLookups.at(-1)?.({ user: account('user_a'), error: null }));
    await eventually(() => expect(useAuthStore.getState().user?.id).toBe('user_a'));
    await settle();

    expect(promotionReads()).toBe(2);
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 0));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));
    expect(promotionReads()).toBe(2);
  });

  it.each([429, 500, 503])(
    'asks again on the next reader after a %i, which says nothing about who is asking',
    async (status) => {
      await loadSignedInAs('user_a');
      const { useFreeModelPromotion } =
        await import('@/features/chat/hooks/use-free-model-promotion');
      const first = renderHook(() => useFreeModelPromotion(true));
      await waitFor(() => expect(promotionReads()).toBe(1));
      await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, { error: 'busy' }, status));
      await waitFor(() => expect(first.result.current).toEqual({ ready: true, promotion: null }));

      const next = renderHook(() => useFreeModelPromotion(true));
      await waitFor(() => expect(promotionReads()).toBe(2));
      await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
      await waitFor(() => expect(next.result.current.promotion?.modelId).toBe('promoted-model'));
      expect(first.result.current.promotion?.modelId).toBe('promoted-model');
    },
  );

  it.each([429, 503, 400, 404, 'network', 'a body that is not JSON'] as const)(
    'gives every mounted reader the same answer after a read fails with %s',
    async (failure) => {
      await loadSignedInAs('user_a');
      const { useFreeModelPromotion } =
        await import('@/features/chat/hooks/use-free-model-promotion');
      const chat = renderHook(() => useFreeModelPromotion(true));
      const picker = renderHook(() => useFreeModelPromotion(true));
      await waitFor(() => expect(promotionReads()).toBe(1));
      await act(async () => {
        const read = readsOf(FREE_MODEL_PROMOTION_PATH)[0];
        if (!read) throw new Error('no first read');
        if (failure === 'network') {
          read.resolve(Promise.reject(new TypeError('Failed to fetch')) as unknown as Response);
        } else if (failure === 'a body that is not JSON') {
          read.resolve(new Response('<html>gateway</html>', { status: 200 }));
        } else {
          answerRead(FREE_MODEL_PROMOTION_PATH, 0, { error: 'busy' }, failure);
        }
      });
      // A failed read shows no offer and leaves no reader waiting.
      for (const { result } of [chat, picker]) {
        await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));
      }

      const composer = renderHook(() => useFreeModelPromotion(true));
      await waitFor(() => expect(promotionReads()).toBe(2));
      await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
      for (const { result } of [chat, picker, composer]) {
        await waitFor(() =>
          expect(result.current).toEqual({ ready: true, promotion: OFFER.promotion }),
        );
      }
      expect(promotionReads()).toBe(2);
    },
  );

  it('updates a reader that kept mounted through a failed read when a later reader gets the answer', async () => {
    await loadSignedInAs('user_a');
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const kept = renderHook(() => useFreeModelPromotion(true));
    const left = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(1));
    left.unmount();
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, { error: 'busy' }, 503));
    await waitFor(() => expect(kept.result.current).toEqual({ ready: true, promotion: null }));
    await settle();
    expect(promotionReads()).toBe(1);

    const newcomer = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(2));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
    for (const { result } of [kept, newcomer]) {
      await waitFor(() =>
        expect(result.current).toEqual({ ready: true, promotion: OFFER.promotion }),
      );
    }
  });

  it('keeps a refusal shared by every reader, those that got a failed read first included', async () => {
    await loadSignedInAs('user_a');
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const first = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(1));
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, { error: 'busy' }, 503));
    await waitFor(() => expect(first.result.current).toEqual({ ready: true, promotion: null }));

    const second = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(2));
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 1));
    for (const { result } of [first, second]) {
      await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));
    }

    renderHook(() => useFreeModelPromotion(true));
    await settle();
    expect(promotionReads()).toBe(2);
  });

  it('shares a refusal sent with a session among later readers until an account resolves', async () => {
    const store = await loadSignedInAs('user_a');
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(1));
    await act(async () => refuseRead(FREE_MODEL_PROMOTION_PATH, 0));
    await waitFor(() => expect(result.current).toEqual({ ready: true, promotion: null }));

    renderHook(() => useFreeModelPromotion(true));
    renderHook(() => useFreeModelPromotion(true));
    await settle();
    expect(promotionReads()).toBe(1);

    // The session is renewed and the account resolves again: the refusal is not its answer.
    signInAs('user_a', 150);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    await act(async () => pendingLookups[1]?.({ user: account('user_a'), error: null }));
    await settle();

    expect(promotionReads()).toBe(2);
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 1, OFFER));
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));
  });

  it('does not read again when the account resolves while its own read is in flight', async () => {
    signInAs('user_a', 100);
    const { useAuthStore } = await import('../authentication-store');
    const { useFreeModelPromotion } =
      await import('@/features/chat/hooks/use-free-model-promotion');
    const { result } = renderHook(() => useFreeModelPromotion(true));
    await waitFor(() => expect(promotionReads()).toBe(1));

    await eventually(() => expect(pendingLookups).toHaveLength(1));
    await act(async () => pendingLookups[0]?.({ user: account('user_a'), error: null }));
    await eventually(() => expect(useAuthStore.getState().user?.id).toBe('user_a'));
    await settle();

    expect(promotionReads()).toBe(1);
    await act(async () => answerRead(FREE_MODEL_PROMOTION_PATH, 0, OFFER));
    await waitFor(() => expect(result.current.promotion?.modelId).toBe('promoted-model'));
  });
});
