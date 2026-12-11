/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('../lib/mmkv', () => ({
  ...jest.requireActual('../lib/mmkv'),
  mmkvStorage: {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  },
  rehydrateWhenMmkvReady: () => undefined,
  whenMmkvReady: () => undefined,
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

jest.mock('../services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    uploadFile: jest.fn(),
  },
  ApiPaywallError: class MockApiPaywallError extends Error {},
}));

jest.mock('../services/streaming', () => ({ streamChat: jest.fn() }));

describe('the Cloud message store on a fresh install', () => {
  it('rehydrates from nothing without reporting a failure', async () => {
    const { useChatCloudMessageStore } = require('../stores/chat/chatCloudMessageStore');
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    await useChatCloudMessageStore.persist.rehydrate();

    expect(useChatCloudMessageStore.persist.hasHydrated()).toBe(true);
    expect(warn).not.toHaveBeenCalledWith(
      '[chatCloudMessageStore] Hydration failed:',
      expect.anything(),
    );
    warn.mockRestore();
  });
});
