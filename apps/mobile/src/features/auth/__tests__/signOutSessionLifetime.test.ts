/**
 * MOBILE-LOGOUT-SESSION-LIFETIME-01, and what a log out may change. A log out on the phone, run on the installed Clerk SDK against a sign-in service held in memory:
 * what stays and what goes with no connection, without our own server, with a lost or a late answer,
 * with several accounts, and when the app was closed in the middle.
 */
import { act, renderHook } from '@testing-library/react-native';
import {
  fakeSignInService,
  loadInstalledClerk,
  type InstalledClerk,
  type SignInService,
} from '@/test-utils/installedClerk';
import { openAppWithInstalledClerk } from '@/test-utils/installedExpoClerk';

const mockStorage = new Map<string, string>();
const mockSdk: { clerk: InstalledClerk | null } = { clerk: null };
const mockOurServer = jest.fn();
const mockStopPush = jest.fn(async () => undefined);
const mockRegisterPush = jest.fn(async (_account: unknown) => 'expo-push-token');
const mockClearAccount = jest.fn();
const mockRevokeSiri = jest.fn(async (..._args: unknown[]) => undefined);

const mockKeychain = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => mockKeychain.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockKeychain.set(key, value),
  deleteItemAsync: async (key: string) => void mockKeychain.delete(key),
}));
jest.mock('@clerk/expo', () => ({ getClerkInstance: () => mockSdk.clerk }));
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));
jest.mock('@/lib/deviceId', () => ({ getDeviceId: async () => 'device-1' }));
jest.mock('@/services/secureFetch', () => ({
  secureFetch: (...args: unknown[]) => mockOurServer(...args),
}));
jest.mock('@/services/notifications', () => ({
  stopPushDeliveryToThisDevice: () => mockStopPush(),
  registerForPushNotifications: (account: unknown) => mockRegisterPush(account),
  setPushAccountContext: jest.fn(),
}));
jest.mock('@/src/features/auth/services/cloudAccountTeardown', () => ({
  clearLocalCloudAccountState: (...args: unknown[]) => mockClearAccount(...args),
  clearUnsentCloudWork: jest.fn(),
}));
jest.mock('@/src/features/siri/askIntentToken', () => ({
  captureAskIntentForSignOut: () => ({ hadToken: false }),
  restoreAskIntentAfterCapture: jest.fn(),
  revokeAskIntentForSignOut: (...args: unknown[]) => mockRevokeSiri(...args),
}));
jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: { getState: () => ({ appMode: 'cloud' }) },
}));

import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  recordedCloudAccountOwnerId,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  __resetPushTokenAccountLifecycleForTests,
  beginPushTokenAccountSession,
  pendingPushDeviceReleases,
  usePushRegistrationRequestStore,
} from '@/src/features/auth/services/pushTokenAccountLifecycle';
import type * as ClerkSessionRecord from '@/src/features/auth/services/clerkSessionRecord';
import {
  __resetClerkSessionRecordForTests,
  isLoggedOutClerkSession,
  markClerkSessionsLoggedOut,
} from '@/src/features/auth/services/clerkSessionRecord';
import { readDeviceAccounts } from '@/src/features/accounts/deviceAccounts';
import {
  readPendingSignOut,
  settlePendingSignOutOf,
} from '@/src/features/auth/services/pendingSignOut';
import {
  idleLimitHasPassed,
  noteIdleLimit,
  noteIdleLimitPassed,
} from '@/src/features/auth/services/sessionIdleLimit';
import { usePushTokenAccountRegistration } from '@/src/features/auth/hooks/usePushTokenAccountRegistration';
import { useAuthStore } from '@/src/features/auth/store';
import { getClerkToken } from '@/src/integrations/clerk';

const A = { id: 'sess_a', userId: 'user_a' };
const B = { id: 'sess_b', userId: 'user_b' };
const LONG_AFTER_EVERY_DEADLINE_MS = 60_000;

let service: SignInService;

const clerk = () => mockSdk.clerk!;
const registrationsAsked = () => usePushRegistrationRequestStore.getState().generation;

async function signedIn(...accounts: Parameters<SignInService['signIn']>) {
  service = fakeSignInService();
  service.signIn(...accounts);
  mockSdk.clerk = await loadInstalledClerk(service);
  jest.useFakeTimers();
  service.requests.length = 0;
  await appShows(accounts[0]!);
}

/** With the provider of the root layout, which opens accounts by itself, around the SDK. */
async function signedInInExpo(...accounts: Parameters<SignInService['signIn']>) {
  service = fakeSignInService();
  service.signIn(...accounts);
  const app = await openAppWithInstalledClerk(service);
  mockSdk.clerk = app.clerk;
  jest.useFakeTimers();
  service.requests.length = 0;
  await appShows(accounts[0]!);
  return app;
}

/** What the root layout does once the SDK shows somebody. */
async function appShows({ userId }: { userId: string }) {
  activateCloudAccount(userId);
  useAuthStore.setState({ isClerkSignedIn: true, clerkUserId: userId, isClerkLoaded: true });
  await beginPushTokenAccountSession(userId, async () => `push-token-of-${userId}`);
}

/** Runs a log out to its end, however long it waits. */
async function outcomeOf(leaving: Promise<void>): Promise<'done' | Error> {
  const outcome = leaving.then(
    () => 'done' as const,
    (error: Error) => error,
  );
  await jest.advanceTimersByTimeAsync(LONG_AFTER_EVERY_DEADLINE_MS);
  return outcome;
}

function expectNothingChangedFor({ id, userId }: typeof A) {
  expect(mockClearAccount).not.toHaveBeenCalled();
  expect(useAuthStore.getState()).toMatchObject({ isClerkSignedIn: true, clerkUserId: userId });
  expect(recordedCloudAccountOwnerId()).toBe(userId);
  expect(clerk().session?.id).toBe(id);
}

function expectGone({ id }: typeof A) {
  expect(service.alive()).not.toContain(id);
  expect(clerk().client.signedInSessions.map((session) => session.id)).not.toContain(id);
  expect(clerk().session?.id).not.toBe(id);
  expect(mockClearAccount).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStorage.clear();
  mockKeychain.clear();
  __resetClerkSessionRecordForTests();
  __resetCloudAccountSessionForTests();
  __resetPushTokenAccountLifecycleForTests();
  mockOurServer.mockResolvedValue({ ok: true, status: 200 });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(async () => {
  service.be('answers');
  service.answerNow();
  await jest.advanceTimersByTimeAsync(LONG_AFTER_EVERY_DEADLINE_MS);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('a log out of the only account', () => {
  it('ends the session, clears the account and gives the push registration back', async () => {
    await signedIn(A);

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expectGone(A);
    expect(clerk().session).toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ isClerkSignedIn: false, clerkUserId: null });
    const releases = mockOurServer.mock.calls.map(([url]) => new URL(String(url)).searchParams);
    expect(releases.at(-1)?.get('release')).toBe('session');
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it.each([
    ['refuses', () => mockOurServer.mockResolvedValue({ ok: false, status: 503 })],
    ['never answers', () => mockOurServer.mockReturnValue(new Promise(() => undefined))],
  ])('works when our own server %s, and leaves no notifications on', async (_case, arrange) => {
    await signedIn(A);
    arrange();
    let settled = false;
    const leaving = useAuthStore
      .getState()
      .signOut()
      .finally(() => {
        settled = true;
      });

    await jest.advanceTimersByTimeAsync(1_000);

    expect(settled).toBe(true);
    await leaving;
    expectGone(A);
    expect(mockStopPush).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(LONG_AFTER_EVERY_DEADLINE_MS);
    expect(pendingPushDeviceReleases()).toEqual([A.userId]);
  });

  it('changes nothing without a connection, says so, and brings notifications back once it is known to be alive', async () => {
    await signedIn(A);
    service.be('offline');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBeInstanceOf(Error);

    expect(service.alive()).toEqual([A.id]);
    expectNothingChangedFor(A);
    expect(mockStopPush).toHaveBeenCalled();
    expect(registrationsAsked()).toBe(0);

    service.be('answers');
    await jest.advanceTimersByTimeAsync(LONG_AFTER_EVERY_DEADLINE_MS);
    expectNothingChangedFor(A);
    expect(registrationsAsked()).toBe(1);
  });

  it('changes nothing when the sign-in service refuses, and can be tried again', async () => {
    await signedIn(A);
    service.be('fails');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBeInstanceOf(Error);
    expectNothingChangedFor(A);
    expect(registrationsAsked()).toBe(1);

    service.be('answers');
    expect(await outcomeOf(useAuthStore.getState().finishSignOut())).toBe('done');
    expectGone(A);
  });

  it('is done when only the answer was lost', async () => {
    await signedIn(A);
    service.be('loses-one-answer');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expectGone(A);
  });

  it('clears nothing while nobody can say, and follows by itself when the session turns out to be over', async () => {
    await signedIn(A);
    service.be('loses-answers');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBeInstanceOf(Error);
    expect(service.alive()).toEqual([]);
    expectNothingChangedFor(A);
    expect(registrationsAsked()).toBe(0);

    service.be('answers');
    await jest.advanceTimersByTimeAsync(LONG_AFTER_EVERY_DEADLINE_MS);
    expectGone(A);
    expect(useAuthStore.getState().isClerkSignedIn).toBe(false);
    expect(registrationsAsked()).toBe(0);
  });

  it('never lets a late answer touch the account that signed in meanwhile', async () => {
    await signedIn(A);
    service.be('answers-late');
    const leaving = useAuthStore.getState().signOut();
    await jest.advanceTimersByTimeAsync(500);

    service.signIn(B);
    await clerk().client.reload();
    await clerk().setActive({ session: B.id });
    await appShows(B);
    mockClearAccount.mockClear();
    service.answerNow();

    await outcomeOf(leaving);
    expectNothingChangedFor(B);
    expect(service.alive()).toEqual([B.id]);
    expect(clerk().client.signedInSessions.map(({ id }) => id)).toEqual([B.id]);
  });

  it('ends only the session it started for when another account signs in before the request leaves', async () => {
    await signedIn(A);
    let giveToken!: (token: string) => void;
    jest
      .spyOn(clerk().session as never, 'getToken')
      .mockImplementation(() => new Promise((resolve) => (giveToken = resolve)) as never);
    const leaving = useAuthStore.getState().signOut();
    service.signIn(A, B);
    await clerk().client.reload();
    await clerk().setActive({ session: B.id });
    await appShows(B);
    giveToken('token-of-a');

    expect(await outcomeOf(leaving)).toBe('done');

    expect(service.alive()).toEqual([B.id]);
    expectNothingChangedFor(B);
    expect(clerk().client.signedInSessions.map(({ id }) => id)).toEqual([B.id]);
  });

  it('gives up on an answer that takes too long, and the late one changes nothing by itself', async () => {
    await signedIn(A);
    service.be('answers-late');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');
    expectGone(A);
  });

  it('is over by the word of our own server when the sign-in service cannot be asked', async () => {
    await signedIn(A, B);
    service.be('offline');

    expect(await outcomeOf(useAuthStore.getState().signOut({ endedByServer: true }))).toBe('done');

    expect(clerk().client.signedInSessions.map(({ id }) => id)).toEqual([B.id]);
    expect(clerk().session?.id).not.toBe(A.id);
    expect(mockClearAccount).toHaveBeenCalledTimes(1);
  });

  it('does not take our own server at its word when the sign-in service says the session is alive', async () => {
    await signedIn(A);
    service.be('fails');

    expect(
      await outcomeOf(useAuthStore.getState().signOut({ endedByServer: true })),
    ).toBeInstanceOf(Error);
    expectNothingChangedFor(A);
  });

  it('joins a second press to the first', async () => {
    await signedIn(A);

    const first = useAuthStore.getState().signOut();
    const second = useAuthStore.getState().signOut();
    expect(await outcomeOf(Promise.all([first, second]).then(() => undefined))).toBe('done');

    // The first is what the phone shows our own server once it has left. A minute later, when a
    // token of the account would have been due for renewal, nothing more was asked for.
    expect(service.requests.filter((request) => /sessions/.test(request))).toEqual([
      'POST /v1/client/sessions/sess_a/tokens/agi-mobile',
      'POST /v1/client/sessions/sess_a/remove',
    ]);
    expect(mockClearAccount).toHaveBeenCalledTimes(1);
  });
});

describe('several accounts on one phone', () => {
  it('ends the active one only and goes on as the other', async () => {
    await signedIn(A, B);

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expectGone(A);
    expect(service.alive()).toEqual([B.id]);
    expect(clerk().session?.id).toBe(B.id);
  });

  it('keeps the other one when our own server cannot release the push registration', async () => {
    await signedIn(A, B);
    mockOurServer.mockResolvedValue({ ok: false, status: 503 });

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expect(service.alive()).toEqual([B.id]);
    expect(clerk().session?.id).toBe(B.id);
  });

  it('keeps the other one when it cannot be opened right away', async () => {
    await signedIn(A, B);
    jest.spyOn(clerk(), 'setActive').mockRejectedValue(new TypeError('Network request failed'));

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expectGone(A);
    expect(service.alive()).toEqual([B.id]);
  });

  it('keeps one that still has a step to finish', async () => {
    await signedIn(A, { ...B, status: 'pending' });

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');

    expect(service.alive()).toEqual([B.id]);
  });

  it('changes nothing for either without a connection', async () => {
    await signedIn(A, B);
    service.be('offline');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBeInstanceOf(Error);

    expectNothingChangedFor(A);
    expect(service.alive()).toEqual([A.id, B.id]);
  });

  it('ends them all when that was asked', async () => {
    await signedIn(A, B);

    expect(await outcomeOf(useAuthStore.getState().signOutAllAccounts())).toBe('done');

    expect(service.alive()).toEqual([]);
    expect(clerk().session).toBeNull();
  });
});

describe('with the provider of the SDK and its iOS and Android half', () => {
  const later = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  const removals = () => service.requests.filter((request) => request.endsWith('/remove'));

  it('ends one account once, goes on as the other and stays there', async () => {
    const { clerk: sdk, nativeSessionIds } = await signedInInExpo(A, B);
    const { signOut } = useAuthStore.getState();

    const leaving = Promise.all([signOut(), signOut()]);
    await later(LONG_AFTER_EVERY_DEADLINE_MS);
    await leaving;

    expectGone(A);
    expect(removals()).toEqual(['POST /v1/client/sessions/sess_a/remove']);
    expect(service.alive()).toEqual([B.id]);
    expect(sdk.session?.id).toBe(B.id);
    expect(nativeSessionIds()).toEqual([B.id]);
  });

  it('shows nobody after a log out of them all', async () => {
    const { clerk: sdk, nativeSessionIds } = await signedInInExpo(A, B);

    const leaving = useAuthStore.getState().signOutAllAccounts();
    await later(LONG_AFTER_EVERY_DEADLINE_MS);
    await leaving;

    expect(removals()).toHaveLength(2);
    expect(sdk.session).toBeNull();
    expect(nativeSessionIds()).toEqual([]);
  });

  it('gives no token to an account the SDK opens again after an erase without a connection', async () => {
    const { clerk: sdk, listChanged } = await signedInInExpo(A);
    service.be('offline');
    const erasing = useAuthStore.getState().signOutAllAccounts({ regardless: true });
    await later(LONG_AFTER_EVERY_DEADLINE_MS);
    await erasing;
    expect(sdk.session).toBeNull();

    service.be('answers');
    listChanged();
    await later(1_000);
    expect(sdk.session?.id).toBe(A.id);
    expect(await getClerkToken()).toBeNull();

    const ending = useAuthStore.getState().endLoggedOutSessions();
    await later(1_000);
    await ending;
    expect(service.alive()).toEqual([]);
    expect(sdk.session).toBeNull();
  });
});

describe('an app closed in the middle of a log out', () => {
  async function closedWhileAsking(mode: Parameters<SignInService['be']>[0]) {
    await signedIn(A);
    service.be(mode);
    void useAuthStore
      .getState()
      .signOut()
      .catch(() => undefined);
    await jest.advanceTimersByTimeAsync(100);
    return { ...readPendingSignOut()! };
  }

  it('has written down what was asked, and that the phone must stay off the account', async () => {
    expect(await closedWhileAsking('answers-late')).toEqual({
      sessionIds: [A.id],
      ownerId: A.userId,
      keepUnsentWork: false,
    });
    expect(pendingPushDeviceReleases()).toEqual([A.userId]);
  });

  it('knows a session that is gone at the next start as the log out the person asked for', async () => {
    await closedWhileAsking('answers-late');

    expect(settlePendingSignOutOf(A.userId)).toBe(true);
    expect(settlePendingSignOutOf(A.userId)).toBe(false);
  });

  it('asks again at the next start: a session that is alive stays, one that is over goes', async () => {
    const record = JSON.stringify({ sessionIds: [A.id], ownerId: A.userId, keepUnsentWork: false });
    await signedIn(A);
    mockStorage.set('sign-out.pending:v1', record);

    useAuthStore.getState().settleInterruptedSignOut();
    await jest.advanceTimersByTimeAsync(1_000);
    expectNothingChangedFor(A);
    expect(readPendingSignOut()).toBeNull();

    mockStorage.set('sign-out.pending:v1', record);
    service.revoke(A.id);
    useAuthStore.getState().settleInterruptedSignOut();
    await jest.advanceTimersByTimeAsync(1_000);
    expectGone(A);
  });
});

describe('notifications of the account, with the registration the root layout runs', () => {
  const PENDING_KEY = 'sign-out.pending:v1';
  const pendingOf = ({ id, userId }: typeof A) =>
    JSON.stringify({ sessionIds: [id], ownerId: userId, keepUnsentWork: false });

  function rootLayoutRegistration() {
    return renderHook(
      ({ isCloud }: { isCloud: boolean }) => {
        const isClerkSignedIn = useAuthStore((state) => state.isClerkSignedIn);
        const clerkUserId = useAuthStore((state) => state.clerkUserId);
        usePushTokenAccountRegistration({
          isClerkSignedIn,
          clerkUserId,
          isCloud,
          isInitialized: true,
        });
      },
      { initialProps: { isCloud: true } },
    );
  }

  const later = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

  it('stay off while nobody can say, also after a switch to Local and back', async () => {
    await signedIn(A);
    const layout = rootLayoutRegistration();
    await later(1_000);
    expect(mockRegisterPush).toHaveBeenCalledTimes(1);
    mockRegisterPush.mockClear();

    service.be('loses-answers');
    const leaving = useAuthStore
      .getState()
      .signOut()
      .catch((error: Error) => error);
    await later(20_000);
    expect(await leaving).toBeInstanceOf(Error);

    layout.rerender({ isCloud: false });
    await later(1_000);
    layout.rerender({ isCloud: true });
    usePushRegistrationRequestStore.setState(({ generation }) => ({ generation: generation + 1 }));
    await later(1_000);
    expect(mockRegisterPush).not.toHaveBeenCalled();
    expect(pendingPushDeviceReleases()).toEqual([A.userId]);
  });

  it('come back by themselves after a switch to Local and back once the session is known to be alive', async () => {
    await signedIn(A);
    const layout = rootLayoutRegistration();
    await later(1_000);
    mockRegisterPush.mockClear();
    service.be('offline');
    void useAuthStore
      .getState()
      .signOut()
      .catch(() => undefined);
    await later(20_000);
    layout.rerender({ isCloud: false });
    await later(1_000);
    layout.rerender({ isCloud: true });
    await later(1_000);
    expect(mockRegisterPush).not.toHaveBeenCalled();

    service.be('answers');
    await later(LONG_AFTER_EVERY_DEADLINE_MS);
    expect(mockRegisterPush).toHaveBeenCalledTimes(1);
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('come back when the app was closed during the log out and opened again offline for long', async () => {
    await signedIn(A);
    __resetPushTokenAccountLifecycleForTests();
    mockStorage.set(PENDING_KEY, pendingOf(A));
    service.be('offline');
    rootLayoutRegistration();
    useAuthStore.getState().settleInterruptedSignOut();
    await later(10 * 60_000);
    expect(mockRegisterPush).not.toHaveBeenCalled();

    service.be('answers');
    await later(2 * LONG_AFTER_EVERY_DEADLINE_MS);
    expect(readPendingSignOut()).toBeNull();
    expect(mockRegisterPush).toHaveBeenCalledTimes(1);
  });

  it('come back when the same account signed in anew before the old session was looked up', async () => {
    const anew = { id: 'sess_a2', userId: A.userId };
    await signedIn(anew);
    __resetPushTokenAccountLifecycleForTests();
    mockStorage.set(PENDING_KEY, pendingOf(A));
    rootLayoutRegistration();
    await later(1_000);
    expect(mockRegisterPush).not.toHaveBeenCalled();

    useAuthStore.getState().settleInterruptedSignOut();
    await later(1_000);
    expect(mockRegisterPush).toHaveBeenCalledTimes(1);
    expectNothingChangedFor(anew);
  });
});

describe('the inactivity limit of the account', () => {
  const isUp = () => idleLimitHasPassed(A.userId, A.id, Date.now());

  it('stays up while the session may be alive, and goes with the session', async () => {
    await signedIn(A);
    noteIdleLimit(A.userId, A.id, 15);
    noteIdleLimitPassed(A.userId, A.id);
    service.be('offline');

    expect(await outcomeOf(useAuthStore.getState().signOut())).toBeInstanceOf(Error);
    expect(isUp()).toBe(true);

    service.be('answers');
    expect(await outcomeOf(useAuthStore.getState().signOut())).toBe('done');
    expect(isUp()).toBe(false);
  });
});

describe('an erase of this device', () => {
  it('forgets every account without a connection, and ends a session the SDK brings back', async () => {
    await signedIn(A, B);
    service.be('offline');

    expect(await outcomeOf(useAuthStore.getState().signOutAllAccounts({ regardless: true }))).toBe(
      'done',
    );
    expect(clerk().session).toBeNull();
    expect(clerk().client.signedInSessions).toEqual([]);
    expect(isLoggedOutClerkSession(A.id) && isLoggedOutClerkSession(B.id)).toBe(true);

    service.be('answers');
    await clerk().client.reload();
    await clerk().setActive({ session: A.id });
    await useAuthStore.getState().endLoggedOutSessions();

    expect(service.alive()).toEqual([]);
    expect(clerk().session).toBeNull();
  });

  it('ends one that comes back beside another account, and shows and touches that account only', async () => {
    await signedIn(A, B);
    void markClerkSessionsLoggedOut([B.id]);
    const accounts = readDeviceAccounts(clerk() as never).accounts;
    expect(accounts.map(({ sessionId }) => sessionId)).toEqual([A.id]);

    await useAuthStore.getState().endLoggedOutSessions();

    expect(service.alive()).toEqual([A.id]);
    expect(clerk().session?.id).toBe(A.id);
  });

  it('is still known after the storage of the app is gone and it starts again', async () => {
    await signedIn(A);
    service.be('offline');
    await outcomeOf(useAuthStore.getState().signOutAllAccounts({ regardless: true }));
    mockStorage.clear();

    let record!: typeof ClerkSessionRecord;
    jest.isolateModules(() => {
      record = jest.requireActual('@/src/features/auth/services/clerkSessionRecord');
    });
    await record.loadClerkSessionRecord();
    expect(record.isLoggedOutClerkSession(A.id)).toBe(true);
    expect(record.isLoggedOutClerkSession(B.id)).toBe(false);
  });
});
