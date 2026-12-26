const mockUnregisterPushToken = jest.fn();
const mockReleaseKind = jest.fn();
const mockStorage = new Map<string, string>();
const mockStopPushDelivery = jest.fn();

jest.mock('@/services/notifications', () => ({
  stopPushDeliveryToThisDevice: () => mockStopPushDelivery(),
}));

jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStorage.get(key),
    set: (key: string, value: string) => mockStorage.set(key, value),
    delete: (key: string) => mockStorage.delete(key),
  },
}));

jest.mock('@/src/features/auth/services/signOutPushTokenCleanup', () => ({
  PushTokenCleanupCredentialRejectedError: class PushTokenCleanupCredentialRejectedError extends Error {
    constructor(mockStatus: number) {
      super(`rejected ${mockStatus}`);
    }
  },
  releasePushDeviceRegistration: (token: string, release?: string) => {
    mockReleaseKind(release ?? 'device');
    return mockUnregisterPushToken(token);
  },
}));

import { PushTokenCleanupCredentialRejectedError } from '@/src/features/auth/services/signOutPushTokenCleanup';
import {
  beginPendingSignOut,
  endPendingSignOut,
} from '@/src/features/auth/services/pendingSignOut';
import {
  __resetPushTokenAccountLifecycleForTests,
  beginPushTokenAccountSession,
  clearPushTokenAccountSession,
  markPushSessionEnding,
  pendingPushDeviceReleases,
  releasePushDeviceForAccountChange,
  holdPushForSignOut,
  releasePushDeviceForSignOut,
  resumePushAfterSignOut,
  usePushRegistrationRequestStore,
  settlePendingPushDeviceReleases,
} from '../src/features/auth/services/pushTokenAccountLifecycle';

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const LEAVING_A = { token: 'jwt-a', surfaceProof: null };

describe('push-token account lifecycle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetPushTokenAccountLifecycleForTests();
    mockStorage.clear();
    mockUnregisterPushToken.mockResolvedValue(undefined);
  });

  afterEach(() => {
    __resetPushTokenAccountLifecycleForTests();
  });

  it('waits for account A DELETE before it permits account B registration', async () => {
    const accountA = await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    expect(accountA).not.toBeNull();

    const deleteAccountA = deferred<void>();
    const deleteStarted = deferred<void>();
    mockUnregisterPushToken.mockImplementationOnce(() => {
      deleteStarted.resolve();
      return deleteAccountA.promise;
    });

    let accountBReady = false;
    const accountBPromise = beginPushTokenAccountSession('account-b', async () => 'jwt-b').then(
      (context) => {
        accountBReady = true;
        return context;
      },
    );

    await deleteStarted.promise;

    expect(mockUnregisterPushToken).toHaveBeenCalledWith('jwt-a');
    expect(accountA?.isCurrent()).toBe(false);
    expect(accountA?.signal.aborted).toBe(true);
    expect(accountBReady).toBe(false);

    deleteAccountA.resolve();
    const accountB = await accountBPromise;

    expect(accountB?.ownerId).toBe('account-b');
    expect(accountB?.isCurrent()).toBe(true);
    await expect(accountB?.getAuthToken()).resolves.toBe('jwt-b');
  });

  it('drops a token callback that resolves after its Clerk owner changed', async () => {
    const staleRefresh = deferred<string | null>();
    const getAccountAToken = jest
      .fn<Promise<string | null>, []>()
      .mockResolvedValueOnce('jwt-a')
      .mockReturnValueOnce(staleRefresh.promise);
    const accountA = await beginPushTokenAccountSession('account-a', getAccountAToken);
    expect(accountA).not.toBeNull();
    const pendingRefresh = accountA!.getAuthToken();

    await beginPushTokenAccountSession('account-b', async () => 'jwt-b');
    staleRefresh.resolve('fresh-jwt-a');

    await expect(pendingRefresh).resolves.toBeNull();
  });

  it('uses the cached owner credential when clearing the active account', async () => {
    const accountA = await beginPushTokenAccountSession('account-a', async () => 'jwt-a');

    await clearPushTokenAccountSession();

    expect(mockUnregisterPushToken).toHaveBeenCalledTimes(1);
    expect(mockUnregisterPushToken).toHaveBeenCalledWith('jwt-a');
    expect(accountA?.isCurrent()).toBe(false);
    expect(accountA?.signal.aborted).toBe(true);
  });

  it('lets the same account register again after a session whose credential was never captured', async () => {
    await expect(beginPushTokenAccountSession('account-a', async () => null)).resolves.toBeNull();

    await expect(clearPushTokenAccountSession()).resolves.toBeUndefined();
    expect(mockUnregisterPushToken).not.toHaveBeenCalled();

    const again = await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    expect(again?.ownerId).toBe('account-a');
    expect(again?.isCurrent()).toBe(true);
  });

  it('does not block the next account behind a session whose credential mint failed', async () => {
    await beginPushTokenAccountSession('account-a', async () => {
      throw new Error('mint failed');
    });

    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');

    expect(mockUnregisterPushToken).not.toHaveBeenCalled();
    expect(accountB?.ownerId).toBe('account-b');
  });

  it('cleans up a registered session with its credential when a same-account rebind could not capture one', async () => {
    const registered = await beginPushTokenAccountSession('account-a', async () => 'jwt-a0');
    expect(registered).not.toBeNull();
    await expect(beginPushTokenAccountSession('account-a', async () => null)).resolves.toBeNull();

    await clearPushTokenAccountSession();

    expect(mockUnregisterPushToken).toHaveBeenCalledTimes(1);
    expect(mockUnregisterPushToken).toHaveBeenCalledWith('jwt-a0');
  });

  it('keeps a failed DELETE at the head and retries it before the next account registers', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('offline'));

    await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');

    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');

    expect(mockUnregisterPushToken).toHaveBeenCalledTimes(2);
    expect(mockUnregisterPushToken).toHaveBeenLastCalledWith('jwt-a');
    expect(accountB?.ownerId).toBe('account-b');
  });

  it('settles cleanup when the server rejects the stored credential for good, so a later sign-in registers again', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'expired-jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new PushTokenCleanupCredentialRejectedError(401));

    await expect(clearPushTokenAccountSession()).resolves.toBeUndefined();

    const again = await beginPushTokenAccountSession('account-a', async () => 'jwt-a2');
    expect(again?.ownerId).toBe('account-a');
    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');

    expect(mockUnregisterPushToken.mock.calls).toEqual([['expired-jwt-a'], ['jwt-a2']]);
    expect(again?.isCurrent()).toBe(false);
    expect(accountB?.ownerId).toBe('account-b');
    expect(accountB?.isCurrent()).toBe(true);
  });

  it('lets the next account in after a rejected credential but still retries a transient failure', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'expired-jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new PushTokenCleanupCredentialRejectedError(401));

    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');
    expect(accountB?.ownerId).toBe('account-b');

    mockUnregisterPushToken.mockRejectedValueOnce(new Error('HTTP 503'));
    await expect(clearPushTokenAccountSession()).rejects.toThrow('HTTP 503');

    const accountC = await beginPushTokenAccountSession('account-c', async () => 'jwt-c');

    expect(mockUnregisterPushToken.mock.calls).toEqual([['expired-jwt-a'], ['jwt-b'], ['jwt-b']]);
    expect(accountC?.ownerId).toBe('account-c');
  });

  it('lets the next account register while the previous one still cannot be released, and keeps retrying it', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValue(new Error('offline'));
    await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');

    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');
    expect(accountB?.ownerId).toBe('account-b');
    expect(accountB?.isCurrent()).toBe(true);

    mockUnregisterPushToken.mockResolvedValue(undefined);
    await clearPushTokenAccountSession();
    expect(mockUnregisterPushToken.mock.calls.map(([token]) => token)).toEqual([
      'jwt-a',
      'jwt-a',
      'jwt-a',
      'jwt-b',
    ]);
  });

  it('keeps an account whose credential expired before its release could be retried pending, and still lets the next account register', async () => {
    const SESSION_TOKEN_LIFETIME_MS = 60_000;
    let now = 1_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    const issuedAt = new Map<string, number>();
    const issue = (token: string) => {
      issuedAt.set(token, now);
      return token;
    };
    let online = false;
    mockUnregisterPushToken.mockImplementation(async (token: string) => {
      if (!online) throw new Error('offline');
      if (now - (issuedAt.get(token) ?? 0) > SESSION_TOKEN_LIFETIME_MS) {
        throw new PushTokenCleanupCredentialRejectedError(401);
      }
    });
    try {
      await beginPushTokenAccountSession('account-a', async () => issue('jwt-a'));
      await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');
      expect(pendingPushDeviceReleases()).toEqual(['account-a']);

      now += 5 * 60_000;
      online = true;
      const accountB = await beginPushTokenAccountSession('account-b', async () => issue('jwt-b'));

      expect(mockUnregisterPushToken).toHaveBeenLastCalledWith('jwt-a');
      expect(accountB?.ownerId).toBe('account-b');
      expect(accountB?.isCurrent()).toBe(true);
      expect(pendingPushDeviceReleases()).toEqual(['account-a']);

      settlePendingPushDeviceReleases();
      expect(pendingPushDeviceReleases()).toEqual([]);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('owes a sign-out release that failed and retries it as a session release when the account leaves', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('HTTP 503'));

    await expect(releasePushDeviceForSignOut(LEAVING_A, markPushSessionEnding())).rejects.toThrow(
      'HTTP 503',
    );
    expect(pendingPushDeviceReleases()).toEqual(['account-a']);

    await clearPushTokenAccountSession();

    expect(mockReleaseKind.mock.calls).toEqual([['session'], ['session']]);
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('ends the session even when the layout clears the account before the sign-out releases it', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValue(new Error('HTTP 503'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const ending = markPushSessionEnding();
      await expect(clearPushTokenAccountSession()).rejects.toThrow('HTTP 503');
      await expect(releasePushDeviceForSignOut(LEAVING_A, ending)).rejects.toThrow('HTTP 503');
    } finally {
      warn.mockRestore();
    }

    expect(mockReleaseKind.mock.calls).toEqual([['session'], ['session']]);
    expect(pendingPushDeviceReleases()).toEqual(['account-a']);
  });

  it("never touches the binding of an account that signed in before the sign-out's release ran", async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    const ending = markPushSessionEnding();
    await clearPushTokenAccountSession();
    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');

    // A hand-over sign-out whose first release failed releases a second time.
    await releasePushDeviceForSignOut(LEAVING_A, ending);
    await releasePushDeviceForSignOut(LEAVING_A, ending);

    expect(accountB?.isCurrent()).toBe(true);
    await clearPushTokenAccountSession();
    expect(mockUnregisterPushToken.mock.calls).toEqual([
      ['jwt-a'],
      ['jwt-a'],
      ['jwt-a'],
      ['jwt-b'],
    ]);
    expect(mockReleaseKind.mock.calls).toEqual([['session'], ['session'], ['session'], ['device']]);
  });

  it('leaves a later account alone when the sign-out started with no binding at all', async () => {
    const ending = markPushSessionEnding();
    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');

    await releasePushDeviceForSignOut(LEAVING_A, ending);

    expect(accountB?.isCurrent()).toBe(true);
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('owes a sign-out release that had no credential to send', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');

    await expect(
      releasePushDeviceForSignOut({ token: null, surfaceProof: null }, markPushSessionEnding()),
    ).rejects.toThrow('credential');

    expect(mockUnregisterPushToken).not.toHaveBeenCalled();
    expect(pendingPushDeviceReleases()).toEqual(['account-a']);
  });

  it('does not release again after a sign-out release went through', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');

    await releasePushDeviceForSignOut(LEAVING_A, markPushSessionEnding());
    await clearPushTokenAccountSession();

    expect(mockReleaseKind.mock.calls).toEqual([['session']]);
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('turns delivery off while a sign-out is under way without ending the session on the server', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');

    await holdPushForSignOut(markPushSessionEnding(), Promise.resolve(LEAVING_A));

    expect(mockStopPushDelivery).toHaveBeenCalledTimes(1);
    expect(mockReleaseKind.mock.calls).toEqual([['device']]);
    expect(pendingPushDeviceReleases()).toEqual(['account-a']);
  });

  it('registers again after a sign-out that did not happen, but never for a later account', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    markPushSessionEnding();
    const before = usePushRegistrationRequestStore.getState().generation;

    await resumePushAfterSignOut(Promise.resolve(), () => true);
    expect(usePushRegistrationRequestStore.getState().generation).toBe(before + 1);

    await resumePushAfterSignOut(Promise.resolve(), () => false);
    expect(usePushRegistrationRequestStore.getState().generation).toBe(before + 1);
  });

  it('binds nothing to an account whose log out has no answer yet, and leaves others alone', async () => {
    beginPendingSignOut({ sessionIds: ['sess_a'], ownerId: 'account-a', keepUnsentWork: false });

    expect(await beginPushTokenAccountSession('account-a', async () => 'jwt-a')).toBeNull();
    expect(await beginPushTokenAccountSession('account-b', async () => 'jwt-b')).not.toBeNull();

    endPendingSignOut();
    expect(await beginPushTokenAccountSession('account-a', async () => 'jwt-a')).not.toBeNull();
  });

  it('keeps an account switch a device release that owes nothing when it fails', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('offline'));

    await expect(releasePushDeviceForAccountChange('jwt-a')).rejects.toThrow('offline');

    expect(mockReleaseKind.mock.calls).toEqual([['device']]);
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('records a successful release as settled', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('offline'));
    await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');
    expect(pendingPushDeviceReleases()).toEqual(['account-a']);

    await beginPushTokenAccountSession('account-b', async () => 'jwt-b');
    expect(pendingPushDeviceReleases()).toEqual([]);
  });

  it('retires this phone push token while a signed-out account still holds it on the server', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('offline'));
    await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');
    expect(mockStopPushDelivery).toHaveBeenCalledTimes(1);
  });

  it('does not retire the token of an account that has registered on this phone since', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    mockUnregisterPushToken.mockRejectedValueOnce(new Error('offline'));
    await expect(clearPushTokenAccountSession()).rejects.toThrow('offline');
    mockStopPushDelivery.mockClear();

    mockUnregisterPushToken.mockRejectedValue(new Error('still offline'));
    const accountB = await beginPushTokenAccountSession('account-b', async () => 'jwt-b');
    expect(accountB?.isCurrent()).toBe(true);
    mockStopPushDelivery.mockClear();

    await beginPushTokenAccountSession('account-b', async () => 'jwt-b2');
    expect(mockStopPushDelivery).not.toHaveBeenCalled();
  });

  it('leaves the token alone when every release went through', async () => {
    await beginPushTokenAccountSession('account-a', async () => 'jwt-a');
    await clearPushTokenAccountSession();
    expect(mockStopPushDelivery).not.toHaveBeenCalled();
  });
});
