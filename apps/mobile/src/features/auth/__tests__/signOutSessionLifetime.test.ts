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

/**
 * A log-out whose request never arrives, as clerk-js 6.39.0 behaves with `resourceCache`: for the
 * last session it swallows the failure and resolves, for one of several it rejects. Either way no
 * session is active afterwards, and the client still holds every one of them.
 */
async function lostSignOut(options?: { sessionId?: string }) {
  const last = !options?.sessionId || mockClerk.client.signedInSessions.length === 1;
  mockClerk.session = null;
  if (!last) throw Object.assign(new Error('Network request failed'), { code: 'network_error' });
}

const mockGetAuthToken = jest.fn<Promise<string | null>, []>();
const mockReleasePush = jest.fn<Promise<void>, [string, string?]>();
const mockRevokeSiri = jest.fn<Promise<void>, [string, unknown]>();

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

async function flush() {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
}

beforeEach(() => {
  jest.clearAllMocks();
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

describe('a log-out whose request never reaches the server', () => {
  const UNREACHED = 'Could not reach the server. Check your connection and try again.';
  const SECOND = session('sess_c1', 'user_c');

  it.each([
    ['the last session', [ENDING]],
    ['one of several sessions', [ENDING, SECOND]],
  ])('is not reported as done for %s, and can be finished later', async (_label, sessions) => {
    mockClerk.client.signedInSessions = sessions;
    mockClerk.session = ENDING;
    for (let call = 0; call < sessions.length + 1; call += 1) {
      mockClerk.signOut.mockImplementationOnce(lostSignOut);
    }

    await expect(useAuthStore.getState().signOut()).rejects.toThrow(UNREACHED);
    expect(mockClerk.client.signedInSessions).toEqual(sessions);
    await expect(useAuthStore.getState().finishSignOut()).rejects.toThrow(UNREACHED);

    mockClerk.signOut.mockReset().mockImplementation(async (options) => {
      mockClerk.client.signedInSessions = mockClerk.client.signedInSessions.filter(
        (entry) => entry.id !== options?.sessionId,
      );
    });
    await useAuthStore.getState().finishSignOut();
    expect(mockClerk.client.signedInSessions).toEqual([]);

    mockClerk.signOut.mockClear();
    await useAuthStore.getState().finishSignOut();
    expect(mockClerk.signOut).not.toHaveBeenCalled();
  });

  it('is not finished once somebody has signed in on this device', async () => {
    mockClerk.signOut.mockImplementationOnce(lostSignOut);
    await expect(useAuthStore.getState().signOut()).rejects.toThrow(UNREACHED);

    mockClerk.signOut.mockClear();
    useAuthStore.setState({ isClerkSignedIn: true });
    await useAuthStore.getState().finishSignOut();

    expect(mockClerk.signOut).not.toHaveBeenCalled();
    useAuthStore.setState({ isClerkSignedIn: false });
  });

  it('is not reported as done for a whole-phone log-out either', async () => {
    mockClerk.signOut.mockImplementationOnce(lostSignOut);
    await expect(useAuthStore.getState().signOutAllAccounts()).rejects.toThrow(UNREACHED);
  });
});
