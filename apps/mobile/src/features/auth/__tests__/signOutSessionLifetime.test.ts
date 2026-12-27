/**
 * MOBILE-LOGOUT-SESSION-LIFETIME-01: a log-out started for one Clerk session
 * must never end a session that replaced it while the log-out was waiting.
 *
 * The Clerk fake follows clerk-js 6.39.0 `signOut` (the version @clerk/expo
 * 4.10.1 resolves to): with no session id, or when the client holds exactly
 * one signed-in session, it removes every session on the client whatever id
 * was passed; otherwise it removes only the named session. A guard that let a
 * stale id reach Clerk while a replacement is the only session would therefore
 * end the replacement here, as it would on a phone.
 */

interface FakeSession {
  id: string;
  status: 'active';
  user: { id: string; primaryEmailAddress: { emailAddress: string } };
}

function session(id: string, userId: string): FakeSession {
  return {
    id,
    status: 'active',
    user: { id: userId, primaryEmailAddress: { emailAddress: `${userId}@example.com` } },
  };
}

const mockClerk = {
  session: null as FakeSession | null,
  client: { signedInSessions: [] as FakeSession[] },
  __internal_environment: { authConfig: { singleSessionMode: true } },
  setActive: jest.fn(async ({ session: id }: { session: string }) => {
    mockClerk.session = mockClerk.client.signedInSessions.find((entry) => entry.id === id) ?? null;
  }),
  signOut: jest.fn(async (options?: { sessionId?: string }) => {
    if (!options?.sessionId || mockClerk.client.signedInSessions.length === 1) {
      mockClerk.client.signedInSessions = [];
      mockClerk.session = null;
      return;
    }
    mockClerk.client.signedInSessions = mockClerk.client.signedInSessions.filter(
      (entry) => entry.id !== options.sessionId,
    );
    if (mockClerk.session?.id === options.sessionId) mockClerk.session = null;
  }),
};

const mockGetAuthToken = jest.fn<Promise<string | null>, []>();
const mockReleasePush = jest.fn<Promise<void>, [string, string?]>();
const mockRevokeSiri = jest.fn<Promise<void>, [string, unknown]>();

const mockKeychain = new Map<string, string>();
const mockDeleteKeychainItem = jest.fn(async (key: string) => {
  mockKeychain.delete(key);
});
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'after-first-unlock',
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: (key: string) => mockDeleteKeychainItem(key),
}));
const mockStorage = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));

jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockClerk }));
jest.mock('@/src/integrations/clerk', () => ({ CLERK_PUBLISHABLE_KEY: 'pk_test_fixture' }));
jest.mock('@/services/authSession', () => ({ getAuthToken: () => mockGetAuthToken() }));
jest.mock('@/src/features/auth/services/pushTokenAccountLifecycle', () => ({
  markPushSessionEnding: () => ({ binding: null }),
  releasePushDeviceForAccountChange: jest.fn(async () => undefined),
  releasePushDeviceForSignOut: async (token: string | null) => {
    if (!token) throw new Error('no credential to release with');
    return mockReleasePush(token, 'session');
  },
  requestPushReregistration: jest.fn(),
}));
const mockSiriTarget = { publishedTokenId: 'siri-a', pendingTokenId: undefined, hadToken: true };
const mockCaptureSiri = jest.fn(() => mockSiriTarget);
jest.mock('@/src/features/siri/askIntentToken', () => ({
  captureAskIntentForSignOut: () => mockCaptureSiri(),
  restoreAskIntentAfterCapture: jest.fn(),
  revokeAskIntentForSignOut: (token: string, target: unknown) => mockRevokeSiri(token, target),
}));
jest.mock('@/src/features/auth/services/cloudAccountTeardown', () => ({
  clearLocalCloudAccountState: jest.fn(),
  clearUnsentCloudWork: jest.fn(),
}));
jest.mock('@/src/features/auth/services/cloudAccountSession', () => ({
  activateCloudAccount: jest.fn(),
  captureCloudAccountEpoch: jest.fn(() => null),
  invalidateCloudAccount: jest.fn(),
  recordedCloudAccountOwnerId: jest.fn(() => null),
}));
jest.mock('@/src/features/auth/services/postAuthIntent', () => ({
  CLOUD_CHAT_POST_AUTH_INTENT: 'cloud-chat',
  clearPostAuthIntent: jest.fn(),
  stagePostAuthIntent: jest.fn(),
}));
jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: { getState: () => ({ appMode: 'cloud' }) },
}));

import {
  CLERK_CLIENT_TOKEN_KEY,
  clerkResourceCacheBase,
  endLoggedOutClerkSessions,
  finishInterruptedSignOut,
} from '@/src/features/auth/services/clerkCredential';
import type * as ClerkSessionRecord from '@/src/features/auth/services/clerkSessionRecord';
import {
  __resetClerkSessionRecordForTests,
  isLoggedOutClerkSession,
  rememberClerkSessions,
} from '@/src/features/auth/services/clerkSessionRecord';
import {
  readDeviceAccounts,
  type DeviceAccountsClerk,
} from '@/src/features/accounts/deviceAccounts';
import { useAuthStore } from '@/src/features/auth/store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

const ENDING = session('sess_a1', 'user_a');
const REPLACEMENT = session('sess_b1', 'user_b');
const SAME_ACCOUNT_AGAIN = session('sess_a2', 'user_a');

function signedInAs(current: FakeSession | null) {
  mockClerk.client.signedInSessions = current ? [current] : [];
  mockClerk.session = current;
}

/** Another log-out finished the first session and `next` signed in, all while this one waited. */
function replacedBy(next: FakeSession) {
  signedInAs(next);
}

const clerkKeys = () => [...mockKeychain.keys()].filter((key) => key.startsWith('__clerk_'));

async function flush() {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStorage.clear();
  mockKeychain.clear();
  __resetClerkSessionRecordForTests();
  mockKeychain.set(CLERK_CLIENT_TOKEN_KEY, 'client-token');
  signedInAs(ENDING);
  mockGetAuthToken.mockResolvedValue('token-for-sess_a1');
  mockReleasePush.mockResolvedValue(undefined);
  mockRevokeSiri.mockResolvedValue(undefined);
});

describe('a log-out keeps to the session it was started for', () => {
  it('ends the captured session and releases its push registration as a sign-out', async () => {
    await useAuthStore.getState().signOut();

    expect(mockReleasePush).toHaveBeenCalledWith('token-for-sess_a1', 'session');
    expect(mockRevokeSiri).toHaveBeenCalledWith('token-for-sess_a1', mockSiriTarget);
    expect(mockClerk.signOut.mock.calls).toEqual([[{ sessionId: 'sess_a1' }]]);
    expect(mockClerk.session).toBeNull();
  });

  it.each([
    ['its credential', 'token'],
    ['the push release', 'push'],
    ['the Ask from Siri revoke', 'siri'],
  ] as const)(
    'leaves another account that signed in while it waited for %s',
    async (_label, step) => {
      const gate = deferred<void>();
      if (step === 'token') {
        mockGetAuthToken.mockImplementationOnce(async () => {
          await gate.promise;
          return 'token-for-sess_a1';
        });
      } else if (step === 'push') {
        mockReleasePush.mockImplementationOnce(() => gate.promise);
      } else {
        mockRevokeSiri.mockImplementationOnce(() => gate.promise);
      }

      const ending = useAuthStore.getState().signOut();
      await flush();
      replacedBy(REPLACEMENT);
      gate.resolve(undefined);
      await ending;

      expect(mockClerk.signOut).not.toHaveBeenCalled();
      expect(mockClerk.session).toBe(REPLACEMENT);
      expect(mockClerk.client.signedInSessions).toEqual([REPLACEMENT]);
    },
  );

  it('fixes the Ask from Siri target when the log-out starts, before anything can replace it', async () => {
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);

    const ending = useAuthStore.getState().signOut();
    expect(mockCaptureSiri).toHaveBeenCalledTimes(1);
    await flush();
    replacedBy(REPLACEMENT);
    gate.resolve(undefined);
    await ending;

    expect(mockRevokeSiri).toHaveBeenCalledWith('token-for-sess_a1', mockSiriTarget);
  });

  it('leaves a new session of the same account that signed in while it waited', async () => {
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);

    const ending = useAuthStore.getState().signOut();
    await flush();
    replacedBy(SAME_ACCOUNT_AGAIN);
    gate.resolve(undefined);
    await ending;

    expect(mockClerk.signOut).not.toHaveBeenCalled();
    expect(mockClerk.session).toBe(SAME_ACCOUNT_AGAIN);
  });

  it('ends nothing that appears later when it started with no session at all', async () => {
    signedInAs(null);
    const gate = deferred<void>();
    mockGetAuthToken.mockResolvedValueOnce(null);
    mockRevokeSiri.mockImplementationOnce(() => gate.promise);

    const ending = useAuthStore.getState().signOut();
    await flush();
    replacedBy(REPLACEMENT);
    gate.resolve(undefined);
    await ending;

    expect(mockReleasePush).not.toHaveBeenCalled();
    expect(mockClerk.signOut).not.toHaveBeenCalled();
    expect(mockClerk.session).toBe(REPLACEMENT);
  });

  it('lets a second log-out of the same session finish while the first still waits, and the first then ends nothing', async () => {
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);

    const first = useAuthStore.getState().signOut();
    await flush();
    await useAuthStore.getState().signOut();
    expect(mockClerk.signOut.mock.calls).toEqual([[{ sessionId: 'sess_a1' }]]);

    replacedBy(REPLACEMENT);
    gate.resolve(undefined);
    await first;

    expect(mockClerk.signOut).toHaveBeenCalledTimes(1);
    expect(mockClerk.session).toBe(REPLACEMENT);
  });

  it('ends every captured session for a whole-phone log-out, and none that replaced them', async () => {
    const SECOND = session('sess_c1', 'user_c');
    mockClerk.client.signedInSessions = [ENDING, SECOND];
    mockClerk.session = ENDING;

    await useAuthStore.getState().signOutAllAccounts();
    expect(mockClerk.signOut.mock.calls).toEqual([
      [{ sessionId: 'sess_a1' }],
      [{ sessionId: 'sess_c1' }],
    ]);

    jest.clearAllMocks();
    mockClerk.client.signedInSessions = [ENDING, SECOND];
    mockClerk.session = ENDING;
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);
    const ending = useAuthStore.getState().signOutAllAccounts();
    await flush();
    replacedBy(REPLACEMENT);
    gate.resolve(undefined);
    await ending;

    expect(mockClerk.signOut).not.toHaveBeenCalled();
    expect(mockClerk.session).toBe(REPLACEMENT);
  });
});

/** clerk-js swallows a network failure, clears its own session and leaves the client as it was. */
function clerkCannotReachServer() {
  mockClerk.signOut.mockImplementation(async () => {
    mockClerk.session = null;
  });
}

function clerkRefuses() {
  mockClerk.signOut.mockRejectedValue(new Error('503'));
}

describe('a log-out the server did not confirm leaves no credential on the phone', () => {
  const cachedClient = `${clerkResourceCacheBase('__clerk_cache_client', 'pk_test_fixture')}-A`;
  const signOutAsBuilt = mockClerk.signOut.getMockImplementation()!;

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockKeychain.set(`${cachedClient}-complete`, 'true');
    mockKeychain.set(`${cachedClient}-metadata`, JSON.stringify({ totalChunks: 1 }));
    mockKeychain.set(`${cachedClient}-chunk-0`, 'signed-in client');
  });

  afterEach(() => {
    mockClerk.signOut.mockImplementation(signOutAsBuilt);
    jest.restoreAllMocks();
  });

  it.each([
    ['the network is down', clerkCannotReachServer, 'signOut'],
    ['the server refuses', clerkRefuses, 'signOut'],
    ['the network is down', clerkCannotReachServer, 'signOutAllAccounts'],
  ] as const)('when %s', async (_label, fail, action) => {
    fail();

    await expect(useAuthStore.getState()[action]()).resolves.toEqual({ serverConfirmed: false });

    expect(clerkKeys()).toEqual([]);
  });

  it('keeps the client token when the server confirmed the log-out', async () => {
    await expect(useAuthStore.getState().signOut()).resolves.toEqual({ serverConfirmed: true });

    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
    await finishInterruptedSignOut();
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
  });

  it('keeps the credential of an account that signed in while the log-out waited', async () => {
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);

    const ending = useAuthStore.getState().signOut();
    await flush();
    replacedBy(REPLACEMENT);
    gate.resolve(undefined);
    await ending;
    await finishInterruptedSignOut();

    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);
  });

  it('is finished at the next launch when the app closed before the log-out ended', async () => {
    mockReleasePush.mockImplementationOnce(() => new Promise<void>(() => undefined));
    void useAuthStore.getState().signOut();
    await flush();
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);

    await finishInterruptedSignOut();
    expect(clerkKeys()).toEqual([]);
    expect(mockStorage.size).toBe(0);
  });

  it('is tried again at the next launch when the keychain could not be cleared', async () => {
    clerkCannotReachServer();
    mockDeleteKeychainItem.mockRejectedValueOnce(new Error('keychain busy'));

    await expect(useAuthStore.getState().signOut()).resolves.toEqual({ serverConfirmed: false });
    expect(mockKeychain.has(CLERK_CLIENT_TOKEN_KEY)).toBe(true);

    await finishInterruptedSignOut();
    expect(clerkKeys()).toEqual([]);
  });

  it('clears the credential when the log-out starts before Clerk has loaded', async () => {
    const client = mockClerk.client;
    mockClerk.session = null;
    (mockClerk as { client: unknown }).client = undefined;

    await expect(useAuthStore.getState().signOutAllAccounts()).resolves.toEqual({
      serverConfirmed: false,
    });
    expect(clerkKeys()).toEqual([]);
    mockClerk.client = client;
  });
});

/**
 * Clerk's own iOS and Android SDK keeps a second copy of the client token that no JS call can
 * remove, and `@clerk/expo` signs the phone in from it when its own copy is gone.
 */
describe('a session this phone logged out of', () => {
  const signOutAsBuilt = mockClerk.signOut.getMockImplementation()!;
  const clerk = mockClerk as unknown as DeviceAccountsClerk;

  /** A new process: nothing in memory, the same keychain. */
  async function relaunched(): Promise<typeof ClerkSessionRecord> {
    let record!: typeof ClerkSessionRecord;
    jest.isolateModules(() => {
      record = jest.requireActual<typeof ClerkSessionRecord>(
        '@/src/features/auth/services/clerkSessionRecord',
      );
    });
    await record.loadClerkSessionRecord();
    return record;
  }

  afterEach(() => mockClerk.signOut.mockImplementation(signOutAsBuilt));

  it('is still refused after a relaunch, once app storage was erased too', async () => {
    clerkCannotReachServer();
    await useAuthStore.getState().signOut();
    mockStorage.clear();

    const record = await relaunched();
    expect(record.isLoggedOutClerkSession('sess_a1')).toBe(true);
    expect(record.isLoggedOutClerkSession('sess_a2')).toBe(false);
  });

  it('is refused when the app closed while the log-out waited', async () => {
    mockReleasePush.mockImplementationOnce(() => new Promise<void>(() => undefined));
    void useAuthStore.getState().signOut();
    await flush();

    expect((await relaunched()).isLoggedOutClerkSession('sess_a1')).toBe(true);
  });

  it('is known from its last sign-in when Clerk never loaded for the log-out', async () => {
    rememberClerkSessions(['sess_held']);
    const client = mockClerk.client;
    mockClerk.session = null;
    (mockClerk as { client: unknown }).client = undefined;
    await useAuthStore.getState().signOutAllAccounts();
    mockClerk.client = client;

    expect((await relaunched()).isLoggedOutClerkSession('sess_held')).toBe(true);
  });

  it('is ended on the server when it comes back, and no other session is', async () => {
    clerkCannotReachServer();
    await useAuthStore.getState().signOut();
    mockClerk.signOut.mockClear().mockImplementation(signOutAsBuilt);
    mockClerk.client.signedInSessions = [ENDING, REPLACEMENT];
    mockClerk.session = REPLACEMENT;

    expect(readDeviceAccounts(clerk).accounts.map((account) => account.sessionId)).toEqual([
      'sess_b1',
    ]);
    await endLoggedOutClerkSessions(clerk);

    expect(mockClerk.signOut.mock.calls).toEqual([[{ sessionId: 'sess_a1' }]]);
    expect(mockClerk.client.signedInSessions).toEqual([REPLACEMENT]);
    expect(isLoggedOutClerkSession('sess_b1')).toBe(false);
  });

  it('is left to the log-out that still needs it to release the phone', async () => {
    const gate = deferred<void>();
    mockReleasePush.mockImplementationOnce(() => gate.promise);
    const ending = useAuthStore.getState().signOut();
    await flush();

    await endLoggedOutClerkSessions(clerk);
    expect(mockClerk.signOut).not.toHaveBeenCalled();

    gate.resolve(undefined);
    await expect(ending).resolves.toEqual({ serverConfirmed: true });
  });

  it('is not reported as ended when the connection drops after the next account took over', async () => {
    mockClerk.__internal_environment.authConfig.singleSessionMode = false;
    mockClerk.client.signedInSessions = [ENDING, REPLACEMENT];
    mockClerk.signOut.mockImplementation(async () => undefined);
    try {
      await expect(useAuthStore.getState().signOut()).resolves.toEqual({ serverConfirmed: false });
      expect(mockClerk.session).toBe(REPLACEMENT);
      expect(readDeviceAccounts(clerk).accounts.map((account) => account.sessionId)).toEqual([
        'sess_b1',
      ]);
    } finally {
      mockClerk.__internal_environment.authConfig.singleSessionMode = true;
    }
  });
});
