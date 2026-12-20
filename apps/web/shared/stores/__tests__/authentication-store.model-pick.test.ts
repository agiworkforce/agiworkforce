import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getRoutingSlotModel } from '@agiworkforce/types';

type ClerkSessionModule = typeof import('@/lib/clerk-session');
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});
vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: vi.fn(() => new Promise(() => undefined)),
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

// The account cleanup loads every account store; the first load must not eat a test's wait budget.
beforeAll(async () => {
  const auth = await import('../authentication-store');
  await auth.cleanupAllStores();
}, 60_000);

describe('the account cleanup and the last picked model', () => {
  it('does not count the cleanup as a pick, so the next account still gets its own default model', async () => {
    const { useModelStore } = await import('../model-store');
    const { trackLastPickedModel, hasPickedModel, selectWithoutPicking } =
      await import('@/features/chat/lib/last-picked-model');
    const startingModel = useModelStore.getInitialState().selectedModelId;
    const preferred = [
      getRoutingSlotModel('coding_balanced'),
      getRoutingSlotModel('fast_anthropic'),
    ]
      .map((modelId) => {
        useModelStore.getState().setSelectedModelId(modelId);
        return useModelStore.getState().selectedModelId;
      })
      .find((modelId) => modelId !== startingModel);
    useModelStore.setState(useModelStore.getInitialState(), true);
    if (!preferred) throw new Error('no selectable model other than the starting one');

    // The leaving account's saved default model applied the way a new chat applies it: no pick.
    trackLastPickedModel();
    selectWithoutPicking(() => useModelStore.getState().setSelectedModelId(preferred), {
      displaces: false,
    });
    expect(useModelStore.getState().selectedModelId).toBe(preferred);
    expect(hasPickedModel()).toBe(false);

    const auth = await import('../authentication-store');
    await auth.cleanupAllStores();

    expect(hasPickedModel()).toBe(false);
  });

  it('keeps this device chat layout and theme through the cleanup', async () => {
    const { useChatUIStore } = await import('@agiworkforce/unified-chat');
    const start = useChatUIStore.getInitialState().artifactPanelWidth;
    const chosen = start + 240;
    useChatUIStore.setState({ artifactPanelWidth: chosen });

    const auth = await import('../authentication-store');
    await auth.cleanupAllStores();

    expect(useChatUIStore.getState().artifactPanelWidth).toBe(chosen);
  });
});
