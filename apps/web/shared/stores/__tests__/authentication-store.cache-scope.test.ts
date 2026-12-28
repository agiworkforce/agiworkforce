import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventually } from './eventually';
import { resolveModelFamilySlot } from '@agiworkforce/types';
import { MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH } from '@agiworkforce/cloud-contracts';
import type { AuthResponse, AuthUser } from '@shared/services/authentication-manager';

vi.mock('@shared/lib/logger', () => {
  const logger = { auth: vi.fn(), debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  return { logger, default: logger };
});

const {
  stopStreaming,
  cancelActiveOperations,
  cancelListening,
  chatReset,
  chatWorkspaceReset,
  modelReset,
  modelClear,
  voiceReset,
  voiceClear,
  resetModelFavourites,
  resetConnectors,
  resetConnectorCapabilities,
} = vi.hoisted(() => ({
  stopStreaming: vi.fn(),
  cancelActiveOperations: vi.fn(),
  cancelListening: vi.fn(),
  chatReset: vi.fn(),
  chatWorkspaceReset: vi.fn(),
  modelReset: vi.fn(),
  modelClear: vi.fn(),
  voiceReset: vi.fn(),
  voiceClear: vi.fn(),
  resetModelFavourites: vi.fn(),
  resetConnectors: vi.fn(),
  resetConnectorCapabilities: vi.fn(),
}));

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  cancelQueries: vi.fn(async () => undefined),
  resetQueries: vi.fn(async () => undefined),
  retireAccountMutations: vi.fn(),
}));

const preferences = vi.hoisted(() => ({
  answers: [] as Array<(memory: boolean) => void>,
}));

function storeModule(state: Record<string, unknown>) {
  return { useTestStore: { getState: () => state } };
}

vi.mock('@shared/services/authentication-manager', () => ({
  authService: {
    getCurrentUser: mocks.getCurrentUser,
    logout: vi.fn(async () => ({ error: null })),
    isSessionSuperseded: vi.fn(() => false),
  },
}));
// Each test loads a fresh store; a session watcher left polling from an earlier
// test would resync that test's store and take this test's lookups.
type ClerkSessionModule = typeof import('@/lib/clerk-session');

vi.mock('@/lib/clerk-session', async (importOriginal) => ({
  ...(await importOriginal<ClerkSessionModule>()),
  subscribeToClerkSessionChange: () => () => undefined,
}));
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');

vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));
type QueryClientModule = typeof import('../query-client');

vi.mock('../query-client', async (importOriginal) => ({
  ...(await importOriginal<QueryClientModule>()),
  queryClient: { cancelQueries: mocks.cancelQueries, resetQueries: mocks.resetQueries },
  retireAccountMutations: mocks.retireAccountMutations,
}));
vi.mock('../layout-store', () => ({}));
vi.mock('../web-chat-store', () =>
  storeModule({
    stopStreaming,
    cancelActiveOperations,
    resetOnWorkspaceSwitch: chatWorkspaceReset,
    reset: chatReset,
  }),
);
// A persisted store: `theme` is saved to shared storage, `openPanels` lives in memory only.
vi.mock('../web-settings-store', async () => {
  const { create } = await import('zustand');
  const { createJSONStorage, persist } = await import('zustand/middleware');
  interface FixtureSettings {
    theme: string;
    openPanels: number;
    reset: () => void;
  }
  return {
    useFixtureSettingsStore: create<FixtureSettings>()(
      persist(
        (set) => ({
          theme: 'system',
          openPanels: 0,
          reset: () => set({ theme: 'system', openPanels: 0 }),
        }),
        {
          name: 'agi-fixture-settings',
          storage: createJSONStorage(() => localStorage),
          partialize: (state) => ({ theme: state.theme }),
        },
      ),
    ),
  };
});
vi.mock('../model-store', () => ({
  useModelStore: {
    getState: () => ({ reset: modelReset }),
    persist: { getOptions: () => ({ name: 'agi-model-store' }), clearStorage: modelClear },
  },
}));
vi.mock('../thinking-store', () => ({}));
vi.mock('@/features/chat/stores/artifacts-store', () => ({}));
vi.mock('@/features/chat/stores/voice-input-store', () => storeModule({ cancelListening }));
vi.mock('@/features/chat/stores/voice-session-store', () => ({
  useVoiceSessionStore: {
    getState: () => ({ resetOnLogout: voiceReset }),
    persist: { getOptions: () => ({ name: 'agi-web-voice-session' }), clearStorage: voiceClear },
  },
}));
vi.mock('@/features/chat/stores/style-store', () => ({}));
vi.mock('@/features/connectors/stores/tool-permissions-store', () => ({}));
vi.mock('@/features/chat/lib/use-model-favourites', () => ({
  invalidateModelFavouritesCache: resetModelFavourites,
}));
vi.mock('@/features/connectors/hooks/use-connectors', () => ({
  invalidateConnectorsCache: resetConnectors,
}));
vi.mock('@/features/connectors/hooks/use-connector-capabilities', () => ({
  invalidateConnectorCapabilityCatalog: resetConnectorCapabilities,
}));
vi.mock('@agiworkforce/unified-chat', () => ({}));

type AuthStoreModule = typeof import('../authentication-store');
type AuthStore = AuthStoreModule['useAuthStore'];
type MediaStoreModule = typeof import('../media-store');
type MemoryCapabilityModule = typeof import('@/lib/runtime/memory-capability');
type UnreadConversationsModule = typeof import('../unread-conversations-store');
type CoworkFolderModule = typeof import('../cowork-folder-store');
type ImageTranscriptRecoveryModule =
  typeof import('@/features/chat/stores/image-transcript-recovery-store');
type SupportMessengerModule = typeof import('@/features/support/lib/messenger-store');

const SCOPE_KEY = 'agi.cache-scope';
const DRAFT_KEY = 'agi-composer-draft:v1:owner:new';
const SETTINGS_KEY = 'agi-fixture-settings';
const MESSENGER_KEY = 'agi.support.messenger.v1';
const MESSENGER_AT_REST = {
  open: false,
  view: { kind: 'home' },
  request: null,
  sessionEnd: null,
};
const mediaOwner = {
  userId: 'media-user',
  sessionId: 'media-session',
  isCurrent: () => true,
  getToken: async () => 'media-token',
};
const MODEL_PREFERENCES = JSON.stringify([resolveModelFamilySlot('openai/gpt-fast')]);
const pendingLookups: Array<(response: AuthResponse) => void> = [];
let sharedLookup: { subject: string | null; lookup: Promise<AuthResponse> } | null = null;

const fetchMock = vi.fn(async (url: unknown) => {
  if (url !== MANAGED_CLOUD_SETTINGS_PREFERENCES_PATH) {
    return new Response('{}', { status: 503 });
  }
  const memory = await new Promise<boolean>((resolve) => preferences.answers.push(resolve));
  return new Response(JSON.stringify({ settings: { capabilities: { memory } }, version: 'v1' }), {
    status: 200,
  });
});

function base64Url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signInAs(subject: string, updatedAt: number): void {
  const token = `${base64Url({ alg: 'none' })}.${base64Url({ sub: subject })}.fixture`;
  document.cookie = `__client_uat=${updatedAt}; path=/`;
  document.cookie = `__session=${token}; path=/`;
}

function sessionSubjectInCookie(): string | null {
  const payload = document.cookie.match(/(?:^|;\s*)__session=([^;]*)/)?.[1]?.split('.')[1];
  if (!payload) return null;
  const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
    sub?: string;
  };
  return claims.sub ?? null;
}

/** What this tab sees when another tab writes the shared storage: the write and its storage event. */
function writeFromOtherTab(key: string, value: string): void {
  const oldValue = localStorage.getItem(key);
  localStorage.setItem(key, value);
  window.dispatchEvent(
    new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage }),
  );
}

function signOutCookies(): void {
  document.cookie = '__client_uat=; Max-Age=0; path=/';
  document.cookie = '__session=; Max-Age=0; path=/';
}

async function fixtureSettingsStore() {
  return (await import('../web-settings-store')) as unknown as {
    useFixtureSettingsStore: {
      getState: () => { theme: string; openPanels: number };
      setState: (state: { theme?: string; openPanels?: number }) => void;
    };
  };
}

function storedTheme(): string | undefined {
  const raw = localStorage.getItem(SETTINGS_KEY);
  return raw ? (JSON.parse(raw) as { state: { theme: string } }).state.theme : undefined;
}

function account(id: string): AuthUser {
  return { id, email: `${id}@example.com`, name: `Account ${id}`, plan: 'max' };
}

function answer(index: number, user: AuthUser): void {
  const resolve = pendingLookups[index];
  if (!resolve) throw new Error(`no session lookup #${index}`);
  resolve({ user, error: null });
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function loadSignedInAs(subject: string): Promise<AuthStore> {
  signInAs(subject, 100);
  const { useAuthStore } = await import('../authentication-store');
  await eventually(() => expect(pendingLookups).toHaveLength(1));
  answer(0, account(subject));
  await eventually(() => expect(useAuthStore.getState().user?.id).toBe(subject));
  return useAuthStore;
}

// The account cleanup loads these for real; the first load must not eat a test's wait budget.
beforeAll(async () => {
  await Promise.all([
    import('@/app/settings/_lib/preferences-client'),
    import('@/lib/runtime/memory-capability'),
    import('../unread-conversations-store'),
    import('../cowork-folder-store'),
    import('@/features/chat/stores/image-transcript-recovery-store'),
    import('@/features/support/lib/messenger-store'),
    import('../authentication-store'),
  ]);
}, 60_000);

// The auth store keeps its account state in the module and resolves the session
// as it loads, so every case loads it, and every store it resets, afresh.
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  pendingLookups.length = 0;
  sharedLookup = null;
  // Like `requestMe`, concurrent callers for the same account share the one lookup in flight.
  mocks.getCurrentUser.mockImplementation(() => {
    const subject = sessionSubjectInCookie();
    if (sharedLookup?.subject === subject) return sharedLookup.lookup;
    const entry = {
      subject,
      lookup: new Promise<AuthResponse>((resolve) => {
        pendingLookups.push(resolve);
      }).finally(() => {
        if (sharedLookup === entry) sharedLookup = null;
      }),
    };
    sharedLookup = entry;
    return entry.lookup;
  });
});

afterEach(() => {
  signOutCookies();
});

describe('applyCacheScope', () => {
  let applyCacheScope: AuthStoreModule['applyCacheScope'];
  let useMediaStore: MediaStoreModule['useMediaStore'];

  beforeEach(async () => {
    ({ applyCacheScope } = await import('../authentication-store'));
    ({ useMediaStore } = await import('../media-store'));
    useMediaStore.getState().reset();
  });

  it.each(['account', 'workspace'] as const)(
    'resets actual media jobs on a %s scope change',
    async (kind) => {
      await applyCacheScope({ accountId: 'user_1', workspaceId: null });
      useMediaStore.getState().addJob(
        {
          id: 'previous-scope-job',
          type: 'video',
          prompt: 'previous scope prompt',
          status: 'generating',
          createdAt: '2026-11-04T00:00:00.000Z',
        },
        mediaOwner,
      );
      await applyCacheScope(
        kind === 'account'
          ? { accountId: 'user_2', workspaceId: null }
          : { accountId: 'user_1', workspaceId: 'org_a' },
      );
      expect(useMediaStore.getState().jobs).toEqual([]);
    },
  );

  it('preserves current media work on first and unchanged scope observation', async () => {
    const job = {
      id: 'current-job',
      type: 'image' as const,
      prompt: 'current prompt',
      status: 'generating' as const,
      createdAt: '2026-11-04T00:00:00.000Z',
    };
    useMediaStore.getState().addJob(job, mediaOwner);
    expect(await applyCacheScope({ accountId: 'user_1', workspaceId: null })).toBe(false);
    expect(useMediaStore.getState().jobs).toEqual([{ ...job, owner: mediaOwner }]);
    expect(await applyCacheScope({ accountId: 'user_1', workspaceId: null })).toBe(false);
    expect(useMediaStore.getState().jobs).toEqual([{ ...job, owner: mediaOwner }]);
  });

  it('does not purge or record scope after the captured owner retires during cancellation', async () => {
    await applyCacheScope({ accountId: 'user_1', workspaceId: null });
    let current = true;
    stopStreaming.mockImplementationOnce(() => {
      current = false;
    });
    localStorage.setItem('agi-composer-draft:v2:tab-a:conversation-a', 'kept');
    expect(
      await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' }, () => current),
    ).toBe(false);
    expect(chatWorkspaceReset).not.toHaveBeenCalled();
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_1/personal');
    expect(localStorage.getItem('agi-composer-draft:v2:tab-a:conversation-a')).toBe('kept');
  });

  it('does not enter account-wide logout cleanup from a captured workspace switch', async () => {
    await applyCacheScope({ accountId: 'user_2', workspaceId: null });
    await expect(
      applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' }, () => true),
    ).rejects.toThrow('Account cache scope is still resolving');
    expect(chatReset).not.toHaveBeenCalled();
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_2/personal');
  });

  it('does not invoke later cancellation methods or clear replacement state after a cancellation changes ownership', async () => {
    await applyCacheScope({ accountId: 'old-account', workspaceId: 'old-workspace' });
    let current = true;
    const replacementJob = {
      id: 'replacement-job',
      type: 'image' as const,
      prompt: 'replacement workspace prompt',
      status: 'generating' as const,
      createdAt: '2026-11-06T00:00:00.000Z',
    };
    stopStreaming.mockImplementationOnce(() => {
      current = false;
      localStorage.setItem(SCOPE_KEY, 'replacement-account/replacement-workspace');
      localStorage.setItem('agi-composer-draft:v2:replacement', 'replacement draft');
      useMediaStore.getState().addJob(replacementJob, mediaOwner);
    });

    expect(
      await applyCacheScope(
        { accountId: 'old-account', workspaceId: 'next-workspace' },
        () => current,
      ),
    ).toBe(false);
    expect(stopStreaming).toHaveBeenCalledOnce();
    expect(cancelActiveOperations).not.toHaveBeenCalled();
    expect(chatWorkspaceReset).not.toHaveBeenCalled();
    expect(chatReset).not.toHaveBeenCalled();
    expect(localStorage.getItem(SCOPE_KEY)).toBe('replacement-account/replacement-workspace');
    expect(localStorage.getItem('agi-composer-draft:v2:replacement')).toBe('replacement draft');
    expect(useMediaStore.getState().jobs).toEqual([{ ...replacementJob, owner: mediaOwner }]);
  });
  it('adopts the first scope it sees without dropping the signed-in account state', async () => {
    localStorage.setItem('agi.chat-drafts', 'draft');

    expect(await applyCacheScope({ accountId: 'user_1' })).toBe(false);

    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_1/personal');
    expect(localStorage.getItem('agi.chat-drafts')).toBe('draft');
    expect(chatReset).not.toHaveBeenCalled();
  });

  it('drops the previous account caches on a fast switch that never signed out', async () => {
    await applyCacheScope({ accountId: 'user_1' });
    localStorage.setItem('agi.chat-drafts', 'first account draft');

    expect(await applyCacheScope({ accountId: 'user_2' })).toBe(true);

    expect(localStorage.getItem('agi.chat-drafts')).toBeNull();
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_2/personal');
    expect(chatReset).toHaveBeenCalled();
    expect(modelReset).toHaveBeenCalled();
    expect(modelClear).toHaveBeenCalled();
    expect(voiceReset).toHaveBeenCalled();
    expect(voiceClear).toHaveBeenCalled();
    expect(resetModelFavourites).toHaveBeenCalled();
    expect(resetConnectors).toHaveBeenCalled();
    expect(resetConnectorCapabilities).toHaveBeenCalled();
  });

  // Fails before TC-01: the account switch runs the sign-out sweep, which took
  // the notice keys too. The stored value names the account that dismissed it,
  // so the next account is still shown the notice once.
  it('keeps the notices dismissed on this browser through an account switch', async () => {
    await applyCacheScope({ accountId: 'user_1' });
    localStorage.setItem('agi.notice.free-plan-training', 'user_1');

    expect(await applyCacheScope({ accountId: 'user_2' })).toBe(true);

    expect(localStorage.getItem('agi.notice.free-plan-training')).toBe('user_1');
  });

  it('drops workspace content without clearing account model preferences', async () => {
    await applyCacheScope({ accountId: 'user_1', workspaceId: null });
    localStorage.setItem('agi-composer-draft:v1:conversation-a', 'personal draft');
    localStorage.setItem('agi-composer-draft:v2:tab-a:conversation-a', 'current draft');
    sessionStorage.setItem(
      'agi-composer-draft:document-owner',
      '{"current":"tab-a","previous":[]}',
    );
    localStorage.setItem('agi-model-picker-favourites', MODEL_PREFERENCES);
    localStorage.setItem('agi.sidebar.unreadConversationIds', '["conversation-a"]');
    localStorage.setItem('agi:steps-card:conversation-a:member-a', '{"expanded":true}');
    localStorage.setItem('agi.workspace-policy.user_1', '{"policy":{"organizationId":null}}');
    sessionStorage.setItem(
      'agi:mcp-context-pending',
      '{"resources":[{"connectorId":"personal","uri":"private://resource"}]}',
    );

    expect(await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' })).toBe(true);

    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_1/org_a');
    expect(localStorage.getItem('agi-composer-draft:v1:conversation-a')).toBeNull();
    expect(localStorage.getItem('agi-composer-draft:v2:tab-a:conversation-a')).toBeNull();
    expect(sessionStorage.getItem('agi-composer-draft:document-owner')).toBeNull();
    expect(localStorage.getItem('agi.sidebar.unreadConversationIds')).toBeNull();
    expect(localStorage.getItem('agi:steps-card:conversation-a:member-a')).toBeNull();
    expect(localStorage.getItem('agi.workspace-policy.user_1')).toBeNull();
    expect(sessionStorage.getItem('agi:mcp-context-pending')).toBeNull();
    expect(localStorage.getItem('agi-model-picker-favourites')).toBe(MODEL_PREFERENCES);
    expect(chatWorkspaceReset).toHaveBeenCalled();
    expect(chatReset).not.toHaveBeenCalled();
    expect(modelReset).not.toHaveBeenCalled();
    expect(modelClear).not.toHaveBeenCalled();
    expect(voiceReset).not.toHaveBeenCalled();
    expect(voiceClear).not.toHaveBeenCalled();
    expect(resetModelFavourites).not.toHaveBeenCalled();
    expect(resetConnectors).toHaveBeenCalled();
    expect(resetConnectorCapabilities).toHaveBeenCalled();
  });

  it('cancels the streams and microphones the previous workspace started', async () => {
    await applyCacheScope({ accountId: 'user_1', workspaceId: null });

    await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' });

    expect(stopStreaming).toHaveBeenCalled();
    expect(cancelListening).toHaveBeenCalled();
  });

  it('keeps the recorded workspace when the caller only knows the account', async () => {
    await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' });

    expect(await applyCacheScope({ accountId: 'user_1' })).toBe(false);
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_1/org_a');
  });

  it('does nothing when neither the account nor the workspace moved', async () => {
    await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' });
    localStorage.setItem('agi.chat-drafts', 'still mine');

    expect(await applyCacheScope({ accountId: 'user_1', workspaceId: 'org_a' })).toBe(false);
    expect(localStorage.getItem('agi.chat-drafts')).toBe('still mine');
    expect(stopStreaming).not.toHaveBeenCalled();
  });
});

describe('account cleanup reaches every cache that holds account data', () => {
  let cleanupAllStores: AuthStoreModule['cleanupAllStores'];
  let isMemoryCapabilityEnabled: MemoryCapabilityModule['isMemoryCapabilityEnabled'];
  let subscribeMemoryCapability: MemoryCapabilityModule['subscribeMemoryCapability'];
  let useUnreadConversationsStore: UnreadConversationsModule['useUnreadConversationsStore'];
  let UNREAD_STORAGE_KEY: UnreadConversationsModule['UNREAD_STORAGE_KEY'];
  let useCoworkFolderStore: CoworkFolderModule['useCoworkFolderStore'];
  let useImageTranscriptRecoveryStore: ImageTranscriptRecoveryModule['useImageTranscriptRecoveryStore'];
  let openSupportMessenger: SupportMessengerModule['openSupportMessenger'];
  let getMessengerState: SupportMessengerModule['getMessengerState'];

  async function answerNext(memory: boolean): Promise<void> {
    await eventually(() => expect(preferences.answers.length).toBeGreaterThan(0));
    preferences.answers.shift()?.(memory);
  }

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    ({ cleanupAllStores } = await import('../authentication-store'));
    ({ isMemoryCapabilityEnabled, subscribeMemoryCapability } =
      await import('@/lib/runtime/memory-capability'));
    ({ useUnreadConversationsStore, UNREAD_STORAGE_KEY } =
      await import('../unread-conversations-store'));
    ({ useCoworkFolderStore } = await import('../cowork-folder-store'));
    ({ useImageTranscriptRecoveryStore } =
      await import('@/features/chat/stores/image-transcript-recovery-store'));
    ({ openSupportMessenger, getMessengerState } =
      await import('@/features/support/lib/messenger-store'));
    await cleanupAllStores();
    fetchMock.mockClear();
    preferences.answers.length = 0;
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the next account its own memory capability', async () => {
    const forA = isMemoryCapabilityEnabled();
    await answerNext(true);
    await expect(forA).resolves.toBe(true);

    await cleanupAllStores();

    const forB = isMemoryCapabilityEnabled();
    await answerNext(false);
    await expect(forB).resolves.toBe(false);
  });

  it('leaves a subscriber on the next account answer when the previous read was in flight', async () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeMemoryCapability(() => {
      void isMemoryCapabilityEnabled().then((enabled) => seen.push(enabled));
    });
    const forA = isMemoryCapabilityEnabled();
    await eventually(() => expect(preferences.answers).toHaveLength(1));

    await cleanupAllStores();
    await answerNext(true);
    await forA;
    // Every read started after the change answers for the next account.
    for (let round = 0; round < 3 && preferences.answers.length === 0; round += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    while (preferences.answers.length > 0) await answerNext(false);
    await eventually(() => expect(seen.length).toBeGreaterThan(0));
    unsubscribe();

    expect(seen.at(-1)).toBe(false);
    await expect(isMemoryCapabilityEnabled()).resolves.toBe(false);
  });

  it('forgets the unread marks the previous account made in this tab', async () => {
    useUnreadConversationsStore.getState().toggle('conversation-of-a');
    expect(localStorage.getItem(UNREAD_STORAGE_KEY)).toContain('conversation-of-a');

    await cleanupAllStores();

    expect(useUnreadConversationsStore.getState().ids.size).toBe(0);
    expect(localStorage.getItem(UNREAD_STORAGE_KEY)).toBeNull();
  });

  it('forgets the local folder the previous account picked', async () => {
    useCoworkFolderStore.setState({
      handle: { name: 'a-private-folder' } as FileSystemDirectoryHandle,
      folderName: 'a-private-folder',
    });

    await cleanupAllStores();

    expect(useCoworkFolderStore.getState().handle).toBeNull();
    expect(useCoworkFolderStore.getState().folderName).toBeNull();
  });

  it('forgets the image recoveries the previous account had pending', async () => {
    useImageTranscriptRecoveryStore.setState({
      recoveries: { 'message-of-a': {} as never },
      mutationsInFlight: { 'message-of-a': true },
    });

    await cleanupAllStores();

    expect(useImageTranscriptRecoveryStore.getState().recoveries).toEqual({});
    expect(useImageTranscriptRecoveryStore.getState().mutationsInFlight).toEqual({});
  });

  it('closes the support messenger on the conversation the previous account had open', async () => {
    signInAs('user_a', 100);
    await cleanupAllStores();
    openSupportMessenger({ conversationId: 'conversation-of-a' });
    expect(sessionStorage.getItem(MESSENGER_KEY)).toContain('conversation-of-a');

    signOutCookies();
    await cleanupAllStores();

    expect(getMessengerState()).toEqual(MESSENGER_AT_REST);
    expect(sessionStorage.getItem(MESSENGER_KEY)).toBeNull();
  });
});

describe('auth store across a direct account switch', () => {
  it('clears the previous account at once and drops its late answers', async () => {
    const store = await loadSignedInAs('user_a');
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_a/personal');

    // A refetch for account A is still waiting on the server when B takes over.
    void store.getState().fetchUser();
    await eventually(() => expect(pendingLookups).toHaveLength(2));

    const seen: Array<AuthUser | null> = [];
    const unsubscribe = store.subscribe((state) => seen.push(state.user));
    signInAs('user_b', 200);
    void store.getState().resyncSession();

    expect(store.getState().user).toBeNull();
    expect(store.getState().isAuthenticated).toBe(false);
    expect(store.getState().isLoading).toBe(true);
    expect(store.getState().initialized).toBe(false);

    await eventually(() => expect(chatReset).toHaveBeenCalledTimes(1));
    expect(stopStreaming).toHaveBeenCalled();
    await eventually(() => expect(mocks.resetQueries).toHaveBeenCalledTimes(1));
    expect(mocks.cancelQueries).toHaveBeenCalled();
    expect(mocks.retireAccountMutations).toHaveBeenCalled();

    // B asks for its own account while A's refetch is still unanswered.
    await eventually(() => expect(pendingLookups).toHaveLength(3));
    answer(1, account('user_a'));
    await settle();
    expect(store.getState().user).toBeNull();

    answer(2, account('user_b'));
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    unsubscribe();

    expect(store.getState().isAuthenticated).toBe(true);
    expect(seen.some((user) => user?.id === 'user_a')).toBe(false);
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
    // The caches went once, at the switch, not again after B had begun to load.
    expect(chatReset).toHaveBeenCalledTimes(1);
  });

  it('does not let a lookup in flight at sign-out restore the signed-out account', async () => {
    const store = await loadSignedInAs('user_a');
    void store.getState().fetchUser();
    await eventually(() => expect(pendingLookups).toHaveLength(2));

    await store.getState().logout();
    expect(store.getState().user).toBeNull();

    answer(1, account('user_a'));
    await settle();
    expect(store.getState().user).toBeNull();
    expect(store.getState().isAuthenticated).toBe(false);
  });

  it('keeps the account when the session token is reissued for the same user', async () => {
    const store = await loadSignedInAs('user_a');

    signInAs('user_a', 100);
    await store.getState().resyncSession();

    expect(store.getState().user?.id).toBe('user_a');
    expect(chatReset).not.toHaveBeenCalled();
    expect(pendingLookups).toHaveLength(1);
  });

  it('does not wait on a lookup of the previous account that never answers', async () => {
    const store = await loadSignedInAs('user_a');
    void store.getState().fetchUser();
    await eventually(() => expect(pendingLookups).toHaveLength(2));

    signInAs('user_b', 200);
    void store.getState().resyncSession();

    await eventually(() => expect(pendingLookups).toHaveLength(3));
    answer(2, account('user_b'));
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    expect(store.getState().initialized).toBe(true);
    expect(store.getState().isLoading).toBe(false);
  });
});

describe('auth store when the session ends outside it', () => {
  it('does not let a refetch in flight sign the account back in', async () => {
    const store = await loadSignedInAs('user_a');
    void store.getState().fetchUser();
    await eventually(() => expect(pendingLookups).toHaveLength(2));

    signOutCookies();
    await store.getState().resyncSession();
    expect(store.getState().user).toBeNull();

    answer(1, account('user_a'));
    await settle();
    expect(store.getState().user).toBeNull();
    expect(store.getState().isAuthenticated).toBe(false);
  });

  it('does not let a session resolution in flight sign the account back in', async () => {
    const store = await loadSignedInAs('user_a');
    // The session is renewed for the same account, so it is resolved again.
    signInAs('user_a', 150);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));

    signOutCookies();
    await store.getState().resyncSession();
    expect(store.getState().user).toBeNull();

    answer(1, account('user_a'));
    await settle();
    expect(store.getState().user).toBeNull();
    expect(store.getState().isAuthenticated).toBe(false);
    expect(store.getState().initialized).toBe(true);
  });
});

describe('the shared storage across a switch seen by several tabs', () => {
  it('lets the first tab to see the switch drop what the previous account saved', async () => {
    const store = await loadSignedInAs('user_a');
    const { useFixtureSettingsStore } = await fixtureSettingsStore();
    useFixtureSettingsStore.setState({ theme: 'dark', openPanels: 2 });
    localStorage.setItem(DRAFT_KEY, 'a draft of account A');
    expect(storedTheme()).toBe('dark');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    answer(1, account('user_b'));
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));

    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(storedTheme()).toBeUndefined();
    expect(useFixtureSettingsStore.getState()).toMatchObject({ theme: 'system', openPanels: 0 });
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
  });

  it('keeps what the next account saved from another tab when this tab sees the switch late', async () => {
    const store = await loadSignedInAs('user_a');
    const { useFixtureSettingsStore } = await fixtureSettingsStore();
    useFixtureSettingsStore.setState({ theme: 'dark', openPanels: 2 });

    const { usePublishedSitesStore } =
      await import('@/features/sites/stores/published-sites-store');
    usePublishedSitesStore.setState({
      byArtifactId: {
        'artifact-of-a': {
          token: 'a',
          shareUrl: 'https://example.com/a',
          visibility: 'public',
          sitePath: '/s/a',
        },
      },
    });

    // Another tab switched to B first and B has used it since.
    writeFromOtherTab(SCOPE_KEY, 'user_b/personal');
    writeFromOtherTab(DRAFT_KEY, 'a draft of account B');
    writeFromOtherTab(SETTINGS_KEY, JSON.stringify({ state: { theme: 'light' }, version: 0 }));
    sessionStorage.setItem('agi.tab-state', 'this tab, account A');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    expect(store.getState().user).toBeNull();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    answer(1, account('user_b'));
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));
    await eventually(() => expect(chatReset).toHaveBeenCalledTimes(1));

    expect(localStorage.getItem(DRAFT_KEY)).toBe('a draft of account B');
    expect(storedTheme()).toBe('light');
    expect(useFixtureSettingsStore.getState()).toMatchObject({ theme: 'light', openPanels: 0 });
    expect(localStorage.getItem(SCOPE_KEY)).toBe('user_b/personal');
    expect(sessionStorage.getItem('agi.tab-state')).toBeNull();
    expect(mocks.resetQueries).toHaveBeenCalled();
    expect(usePublishedSitesStore.getState().byArtifactId).toEqual({});
    expect(usePublishedSitesStore.getState().lease).not.toBeNull();
  });

  it('closes the support messenger in a tab that sees the switch late', async () => {
    const store = await loadSignedInAs('user_a');
    const { openSupportMessenger, getMessengerState } =
      await import('@/features/support/lib/messenger-store');
    openSupportMessenger({ conversationId: 'conversation-of-a' });

    // Another tab switched to B first.
    localStorage.setItem(SCOPE_KEY, 'user_b/personal');

    signInAs('user_b', 200);
    void store.getState().resyncSession();
    await eventually(() => expect(pendingLookups).toHaveLength(2));
    answer(1, account('user_b'));
    await eventually(() => expect(store.getState().user?.id).toBe('user_b'));

    await eventually(() => expect(getMessengerState()).toEqual(MESSENGER_AT_REST));
    expect(sessionStorage.getItem(MESSENGER_KEY)).toBeNull();
  });

  it('keeps what the next account wrote to support in a tab that cleans up late', async () => {
    const store = await loadSignedInAs('user_a');
    const { openSupportMessenger, getMessengerState, forgetSupportMessengerAccount } =
      await import('@/features/support/lib/messenger-store');
    const { readDraft, writeDraft } = await import('@/features/support/lib/written-here');
    openSupportMessenger({ conversationId: 'conversation-of-a' });
    writeDraft('new', 'of account A');
    localStorage.setItem(SCOPE_KEY, 'user_b/personal');

    signInAs('user_b', 200);
    forgetSupportMessengerAccount();
    expect(readDraft('new')).toBe('');
    openSupportMessenger({ newConversation: true });
    writeDraft('new', 'of account B');

    void store.getState().resyncSession();
    await vi.waitFor(() => expect(pendingLookups).toHaveLength(2));
    answer(1, account('user_b'));
    await vi.waitFor(() => expect(store.getState().user?.id).toBe('user_b'));

    expect(chatReset).toHaveBeenCalled();
    expect(readDraft('new')).toBe('of account B');
    expect(getMessengerState()).toMatchObject({
      open: true,
      view: { kind: 'conversation', conversationId: null },
    });
    expect(sessionStorage.getItem(MESSENGER_KEY)).toContain('user_b');
  });
});
