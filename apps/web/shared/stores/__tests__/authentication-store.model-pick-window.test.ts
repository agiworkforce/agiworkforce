import { act, renderHook } from '@testing-library/react';
import { eventually } from './eventually';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');
type DefaultModelPreferenceModule = typeof import('@features/chat/lib/default-model-preference');

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

/** The next account's plan and saved default, told to the hook the way the stores tell it. */
const plan = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const value = { tier: 'max' as string | null, savedDefault: null as string | null };
  return {
    value,
    set(next: Partial<typeof value>) {
      Object.assign(value, next);
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});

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
vi.mock('@features/chat/lib/default-model-preference', async (importOriginal) => {
  const { useSyncExternalStore } = await import('react');
  return {
    ...(await importOriginal<DefaultModelPreferenceModule>()),
    useKnownPlanTier: () => useSyncExternalStore(plan.subscribe, () => plan.value.tier),
    useDefaultModelPreference: () => ({
      modelId: useSyncExternalStore(plan.subscribe, () => plan.value.savedDefault),
      status: 'ready',
      error: null,
      saving: false,
      save: async () => undefined,
      retry: () => undefined,
    }),
  };
});
vi.mock('@features/chat/hooks/use-free-model-promotion', () => ({
  useFreeModelPromotion: () => ({ ready: true, promotion: null }),
}));

const MODEL_KEY = 'agi-last-picked-model';
const SCOPE_KEY = 'agi.cache-scope';
const pendingLookups: Array<(response: AuthResponse) => void> = [];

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

/** What this tab sees when another tab writes the shared storage: the write and its storage event. */
function writeFromOtherTab(key: string, value: string): void {
  const oldValue = localStorage.getItem(key);
  localStorage.setItem(key, value);
  window.dispatchEvent(
    new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage }),
  );
}

function account(id: string): AuthUser {
  return { id, email: `${id}@example.com`, name: `Account ${id}`, plan: 'max' };
}

async function loadSignedInAs(subject: string) {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  pendingLookups[0]?.({ user: account(subject), error: null });
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

/** Another tab moved the shared storage on to user_b first; this tab then sees the switch. */
async function switchToUserBAfterAnotherTab(
  store: Awaited<ReturnType<typeof loadSignedInAs>>,
): Promise<void> {
  writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
  signInAs('user_b', 200);
  void store.getState().resyncSession();
  await eventually(() => expect(pendingLookups).toHaveLength(2));
  pendingLookups[1]?.({ user: account('user_b'), error: null });
  await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
}

async function settle(): Promise<void> {
  await act(async () => {
    await vi.dynamicImportSettled();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function modules() {
  const lastPick = await import('@/features/chat/lib/last-picked-model');
  const modelStore = await import('../model-store');
  const defaults = await import('@/features/chat/lib/default-model-preference');
  const hook = await import('@/features/chat/hooks/use-new-chat-default-model');
  const onMax = modelStore.AVAILABLE_MODELS.map((model) =>
    modelStore.findSelectableModel(model.id),
  ).filter(
    (model): model is NonNullable<typeof model> =>
      model !== null &&
      model.id !== modelStore.useModelStore.getInitialState().selectedModelId &&
      model.id !==
        hook.resolveNewChatModelId({
          lastPickedModelId: null,
          promotionModelId: null,
          savedDefaultModelId: null,
          tier: 'max',
        }) &&
      defaults.isModelOnPlan(model, 'max'),
  );
  const [leavingPick, nextDefault] = onMax.map((model) => model.id);
  if (!leavingPick || !nextDefault) throw new Error('need two selectable models on Max');
  return { lastPick, modelStore, hook, leavingPick, nextDefault };
}

/**
 * Re-renders on the model-store reset the cleanup makes and reads the last
 * pick each time, as the new-chat page's plan notice does. Records whether the
 * leaving pick was still saved when it read, so a read in the window between
 * the reset and the storage step is shown to have happened.
 */
function mountRenderTimeReader(m: Awaited<ReturnType<typeof modules>>) {
  const reads: Array<{ read: string | null; saved: string | null }> = [];
  renderHook(() => {
    m.modelStore.useModelStore((state) => state.selectedModelId);
    reads.push({ read: m.lastPick.getLastPickedModelId(), saved: localStorage.getItem(MODEL_KEY) });
  });
  return reads;
}

/**
 * The plan goes unknown in the middle of the cleanup, the way the billing
 * store drops the leaving account's plan when it sees the next session.
 */
function dropPlanWhenTheModelStoreResets(m: Awaited<ReturnType<typeof modules>>): () => void {
  const initial = m.modelStore.useModelStore.getInitialState().selectedModelId;
  return m.modelStore.useModelStore.subscribe((state, previous) => {
    if (state.selectedModelId === initial && previous.selectedModelId !== initial) {
      plan.set({ tier: null });
    }
  });
}

beforeAll(async () => {
  const { cleanupAllStores } = await import('../authentication-store');
  await cleanupAllStores();
}, 60_000);

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  pendingLookups.length = 0;
  plan.value.tier = 'max';
  plan.value.savedDefault = null;
  mocks.getCurrentUser.mockReset();
  mocks.getCurrentUser.mockImplementation(
    () => new Promise<AuthResponse>((resolve) => pendingLookups.push(resolve)),
  );
});

afterEach(() => {
  signOutCookies();
});

describe('the last pick across an account change, with a read during the cleanup', () => {
  it('is gone after the sign-out cleanup even when a render read it before the storage was purged', async () => {
    const m = await modules();
    m.lastPick.resetLastPickedModelForTest();
    act(() => m.modelStore.useModelStore.getState().setSelectedModelId(m.leavingPick));
    expect(m.lastPick.getLastPickedModelId()).toBe(m.leavingPick);
    const reads = mountRenderTimeReader(m);
    const before = reads.length;

    const { cleanupAllStores } = await import('../authentication-store');
    await cleanupAllStores();

    const inWindow = reads.slice(before).filter((entry) => entry.saved === m.leavingPick);
    expect(inWindow.length).toBeGreaterThan(0);
    expect(localStorage.getItem(MODEL_KEY)).toBeNull();
    expect(m.lastPick.getLastPick()).toBeNull();
  });

  it('is gone after a late tab sees the switch even when a render read it before the purge', async () => {
    const store = await loadSignedInAs('user_a');
    const m = await modules();
    act(() => m.modelStore.useModelStore.getState().setSelectedModelId(m.leavingPick));
    expect(m.lastPick.getLastPickedModelId()).toBe(m.leavingPick);
    const reads = mountRenderTimeReader(m);
    const before = reads.length;

    await switchToUserBAfterAnotherTab(store);
    await settle();

    const inWindow = reads.slice(before).filter((entry) => entry.saved === m.leavingPick);
    expect(inWindow.length).toBeGreaterThan(0);
    expect(localStorage.getItem(MODEL_KEY)).toBeNull();
    expect(m.lastPick.getLastPick()).toBeNull();
  });

  it('keeps the pick the next account made in another tab when a late tab sees the switch', async () => {
    const store = await loadSignedInAs('user_a');
    const m = await modules();
    act(() => m.modelStore.useModelStore.getState().setSelectedModelId(m.leavingPick));
    mountRenderTimeReader(m);
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(MODEL_KEY, m.nextDefault);

    await switchToUserBAfterAnotherTab(store);
    await settle();

    expect(m.lastPick.getLastPick()?.modelId).toBe(m.nextDefault);
  });
});

describe('a mounted new chat across an account change', () => {
  it('ends on the model of the next account after a sign-out cleanup that changes the plan midway', async () => {
    const m = await modules();
    m.lastPick.resetLastPickedModelForTest();
    act(() => m.modelStore.useModelStore.getState().setSelectedModelId(m.leavingPick));
    expect(m.lastPick.getLastPickedModelId()).toBe(m.leavingPick);
    // New chat opens on the leaving account's pick.
    renderHook(() => m.hook.useNewChatDefaultModel(null));
    await settle();
    expect(m.modelStore.useModelStore.getState().selectedModelId).toBe(m.leavingPick);
    const stopWatching = dropPlanWhenTheModelStoreResets(m);

    const { cleanupAllStores } = await import('../authentication-store');
    await cleanupAllStores();
    stopWatching();
    await settle();
    expect(plan.value.tier).toBeNull();
    expect(m.modelStore.useModelStore.getState().selectedModelId).not.toBe(m.leavingPick);

    act(() => plan.set({ tier: 'max', savedDefault: m.nextDefault }));
    await settle();
    expect(m.modelStore.useModelStore.getState().selectedModelId).toBe(m.nextDefault);
    expect(m.lastPick.getLastPick()).toBeNull();
  });

  it('ends on the model of the next account after a late tab sees the switch with the plan changing midway', async () => {
    const store = await loadSignedInAs('user_a');
    const m = await modules();
    act(() => m.modelStore.useModelStore.getState().setSelectedModelId(m.leavingPick));
    expect(m.lastPick.getLastPickedModelId()).toBe(m.leavingPick);
    // New chat opens on the leaving account's pick.
    renderHook(() => m.hook.useNewChatDefaultModel(null));
    await settle();
    expect(m.modelStore.useModelStore.getState().selectedModelId).toBe(m.leavingPick);
    const stopWatching = dropPlanWhenTheModelStoreResets(m);

    await switchToUserBAfterAnotherTab(store);
    await settle();
    stopWatching();
    expect(plan.value.tier).toBeNull();
    expect(m.modelStore.useModelStore.getState().selectedModelId).not.toBe(m.leavingPick);

    act(() => plan.set({ tier: 'max', savedDefault: m.nextDefault }));
    await settle();
    expect(m.modelStore.useModelStore.getState().selectedModelId).toBe(m.nextDefault);
    expect(m.lastPick.getLastPick()).toBeNull();
  });
});
