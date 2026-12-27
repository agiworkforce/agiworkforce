import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const createClerkClient = vi.hoisted(() => vi.fn());

vi.mock('@clerk/chrome-extension/client', () => ({ createClerkClient }));

const fetchMock = vi.fn();
const ORIGINAL_ENV = { ...process.env };

const TEST_TOKEN_EXPIRY = Math.floor(Date.now() / 1000) + 3600;

function sessionToken(
  accountId: string,
  sessionId: string,
  claims: Record<string, unknown> = {},
): string {
  return (
    'header.' +
    btoa(
      JSON.stringify({
        sub: accountId,
        sid: sessionId,
        azp: 'chrome-extension://stable-extension',
        exp: TEST_TOKEN_EXPIRY,
        ...claims,
      }),
    ) +
    '.signature'
  );
}

async function importClerkAuth() {
  return import('../src/features/cloud-bridge/clerkAuth');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function ownedClient() {
  return {
    session: {
      id: 'session-a',
      user: { id: 'user-a' },
      getToken: vi.fn().mockResolvedValue(sessionToken('user-a', 'session-a')),
    },
    user: { id: 'user-a' },
  };
}

describe('Clerk Chrome Extension auth', () => {
  beforeEach(() => {
    vi.resetModules();
    createClerkClient.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    process.env = { ...ORIGINAL_ENV };
    delete process.env['CLERK_PUBLISHABLE_KEY'];
    delete process.env['CLERK_SYNC_HOST'];
    vi.stubEnv('VITE_AGI_WEB_API_BASE_URL', '');
    vi.stubEnv('VITE_API_BASE_URL', '');
    vi.stubGlobal('chrome', {
      runtime: {
        getURL: vi.fn((path: string) => `chrome-extension://stable-extension/${path}`),
        sendMessage: vi.fn(),
      },
      tabs: {
        create: vi.fn().mockResolvedValue({ id: 42 }),
      },
    });
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  describe('background client ownership', () => {
    beforeEach(() => {
      process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
      process.env['CLERK_SYNC_HOST'] = 'http://localhost';
      vi.stubGlobal('document', undefined);
    });

    it('does not evict a refreshed client when the older creation rejects', async () => {
      const oldCreation = deferred<ReturnType<typeof ownedClient>>();
      const current = ownedClient();
      createClerkClient.mockReturnValueOnce(oldCreation.promise).mockResolvedValueOnce(current);
      const auth = await importClerkAuth();
      const failure = new Error('old creation failed');
      const oldResult = expect(auth.getFreshClerkAuthContext()).rejects.toBe(failure);

      await expect(auth.getFreshClerkAuthContext(true)).resolves.toMatchObject({
        token: sessionToken('user-a', 'session-a'),
      });
      oldCreation.reject(failure);
      await oldResult;
      await expect(auth.getFreshClerkAuthContext()).resolves.toMatchObject({
        token: sessionToken('user-a', 'session-a'),
      });
      expect(createClerkClient).toHaveBeenCalledTimes(2);
    });

    it('evicts the current failed creation so a later read can retry', async () => {
      const failure = new Error('creation failed');
      createClerkClient.mockRejectedValueOnce(failure).mockResolvedValueOnce(ownedClient());
      const auth = await importClerkAuth();

      await expect(auth.getFreshClerkAuthContext()).rejects.toBe(failure);
      await expect(auth.getFreshClerkAuthContext()).resolves.toMatchObject({
        token: sessionToken('user-a', 'session-a'),
      });
      expect(createClerkClient).toHaveBeenCalledTimes(2);
    });

    it('answers an unreachable identity provider from one shared read without reloading the SDK', async () => {
      const failure = new Error('ClerkJS: Network error');
      createClerkClient.mockRejectedValue(failure);
      const auth = await importClerkAuth();
      const { getManagedCloudAuthContext } =
        await import('../src/features/cloud-bridge/freeTrialClient');

      const clerkRead = auth.getFreshClerkAuthContext();
      await expect(clerkRead).rejects.toBe(failure);
      await expect(getManagedCloudAuthContext(false, clerkRead)).resolves.toBeNull();
      await expect(getManagedCloudAuthContext(true, clerkRead)).rejects.toBe(failure);
      expect(createClerkClient).toHaveBeenCalledTimes(1);
    });

    it('tells a session it could not read apart from a signed-out one when asked to', async () => {
      const { getManagedCloudAuthContextOrThrow, ManagedCloudAuthUnavailableError } =
        await import('../src/features/cloud-bridge/freeTrialClient');
      const failure = new Error('ClerkJS: Network error');

      const unreadable = getManagedCloudAuthContextOrThrow(false, Promise.reject(failure));
      await expect(unreadable).rejects.toBeInstanceOf(ManagedCloudAuthUnavailableError);
      await expect(unreadable).rejects.toMatchObject({ readError: failure });
      await expect(
        getManagedCloudAuthContextOrThrow(false, Promise.resolve(null)),
      ).resolves.toBeNull();
      await expect(getManagedCloudAuthContextOrThrow(true, Promise.reject(failure))).rejects.toBe(
        failure,
      );
    });

    it.each([false, true])(
      'rejects obsolete creation before reading its session (signed out: %s)',
      async (signedOut) => {
        const old = ownedClient();
        const oldCreation = deferred<ReturnType<typeof ownedClient> | { session: null }>();
        createClerkClient
          .mockReturnValueOnce(oldCreation.promise)
          .mockResolvedValueOnce(ownedClient());
        const auth = await importClerkAuth();
        const oldResult = expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);

        await auth.getFreshClerkAuthContext(true);
        oldCreation.resolve(signedOut ? { session: null } : old);
        await oldResult;
        expect(old.session.getToken).not.toHaveBeenCalled();
      },
    );

    it.each([
      { renewal: false, token: null },
      { renewal: false, token: sessionToken('user-a', 'session-a') },
      { renewal: true, token: null },
      { renewal: true, token: sessionToken('user-a', 'session-a') },
    ])('rejects a retired client after token completion %j', async ({ renewal, token }) => {
      const old = ownedClient();
      const pendingToken = deferred<string | null>();
      const tokenStarted = deferred<void>();
      old.session.getToken.mockReset();
      if (renewal) {
        old.session.getToken.mockResolvedValueOnce(
          sessionToken('user-a', 'session-a', { azp: null }),
        );
      }
      old.session.getToken.mockImplementationOnce(() => {
        tokenStarted.resolve();
        return pendingToken.promise;
      });
      createClerkClient.mockResolvedValueOnce(old).mockResolvedValueOnce(ownedClient());
      const auth = await importClerkAuth();
      const oldResult = expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);
      await tokenStarted.promise;

      await auth.getFreshClerkAuthContext(true);
      pendingToken.resolve(token);
      await oldResult;
      expect(old.session.getToken).toHaveBeenCalledTimes(renewal ? 2 : 1);
    });

    it.each(['session object', 'account id', 'session id'])(
      'rejects a changed %s before a null token result',
      async (change) => {
        const clerk = ownedClient();
        const pendingToken = deferred<string | null>();
        const tokenStarted = deferred<void>();
        const getToken = clerk.session.getToken.mockImplementationOnce(() => {
          tokenStarted.resolve();
          return pendingToken.promise;
        });
        createClerkClient.mockResolvedValue(clerk);
        const auth = await importClerkAuth();
        const result = expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);
        await tokenStarted.promise;

        if (change === 'session object') clerk.session = { ...clerk.session };
        if (change === 'account id') clerk.user.id = 'user-b';
        if (change === 'session id') clerk.session.id = 'session-b';
        pendingToken.resolve(null);
        await result;
        expect(getToken).toHaveBeenCalledTimes(1);
      },
    );

    it.each([false, true])(
      'preserves a current null token result (renewal: %s)',
      async (renewal) => {
        const clerk = ownedClient();
        clerk.session.getToken.mockReset();
        if (renewal) {
          clerk.session.getToken.mockResolvedValueOnce(
            sessionToken('user-a', 'session-a', { azp: null }),
          );
        }
        clerk.session.getToken.mockResolvedValueOnce(null);
        createClerkClient.mockResolvedValue(clerk);
        const auth = await importClerkAuth();

        await expect(auth.getFreshClerkAuthContext()).resolves.toBeNull();
        expect(clerk.session.getToken).toHaveBeenCalledTimes(renewal ? 2 : 1);
      },
    );

    it('answers two overlapping forced reads from the newest client instead of failing the first', async () => {
      const firstCreation = deferred<ReturnType<typeof ownedClient>>();
      const newest = ownedClient();
      createClerkClient.mockReturnValueOnce(firstCreation.promise).mockResolvedValueOnce(newest);
      const auth = await importClerkAuth();

      const first = auth.getFreshClerkAuthContext(true);
      const second = auth.getFreshClerkAuthContext(true);
      firstCreation.resolve(ownedClient());

      const expected = { token: sessionToken('user-a', 'session-a') };
      await expect(first).resolves.toMatchObject(expected);
      await expect(second).resolves.toMatchObject(expected);
      expect(createClerkClient).toHaveBeenCalledTimes(2);
    });

    it('reports signed out to a forced read overtaken by the sign-out it raced', async () => {
      const old = ownedClient();
      const pendingToken = deferred<string | null>();
      const tokenStarted = deferred<void>();
      old.session.getToken.mockReset();
      old.session.getToken.mockImplementationOnce(() => {
        tokenStarted.resolve();
        return pendingToken.promise;
      });
      createClerkClient.mockResolvedValueOnce(old).mockResolvedValueOnce({ session: null });
      const auth = await importClerkAuth();

      const overtaken = auth.getFreshClerkAuthContext(true);
      await tokenStarted.promise;
      await expect(auth.getFreshClerkAuthContext(true)).resolves.toBeNull();
      pendingToken.resolve(sessionToken('user-a', 'session-a'));

      await expect(overtaken).resolves.toBeNull();
    });

    it('preserves token retrieval errors without renewing', async () => {
      const clerk = ownedClient();
      const failure = new Error('token retrieval failed');
      clerk.session.getToken.mockRejectedValueOnce(failure);
      createClerkClient.mockResolvedValue(clerk);
      const auth = await importClerkAuth();

      await expect(auth.getFreshClerkAuthContext()).rejects.toBe(failure);
      expect(clerk.session.getToken).toHaveBeenCalledTimes(1);
    });
  });

  it('does not load the SDK when the publishable key is absent', async () => {
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBeNull();
    expect(auth.isClerkExtensionAuthConfigured()).toBe(false);
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('fails closed when a key is baked in without the required Sync Host', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    const auth = await importClerkAuth();

    expect(auth.isClerkExtensionAuthConfigured()).toBe(false);
    await expect(auth.openClerkSignIn()).rejects.toThrow(/CLERK_SYNC_HOST is required/i);
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('gets foreground tokens from the background Sync Host client', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-ada', 'session-ada'),
      owner: { accountId: 'user-ada', authIncarnation: 'session-ada' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBe(sessionToken('user-ada', 'session-ada'));
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'GET_CLOUD_AUTH_TOKEN',
      refresh: false,
    });
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('forces the background Sync Host client to reload after web sign-in', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-ada', 'session-new'),
      owner: { accountId: 'user-ada', authIncarnation: 'session-new' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken(true)).resolves.toBe(
      sessionToken('user-ada', 'session-new'),
    );
    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({
      type: 'GET_CLOUD_AUTH_TOKEN',
      refresh: true,
    });
  });

  it('rejects a Sync Host that is not an origin-only HTTPS URL', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_live_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com/untrusted/path';

    const auth = await importClerkAuth();

    expect(auth.isClerkExtensionAuthConfigured()).toBe(false);
    await expect(auth.openClerkSignIn()).rejects.toThrow(/origin only/i);
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('opens the web sign-in flow so OAuth is supported outside the side panel', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';

    const auth = await importClerkAuth();
    await auth.openClerkSignIn();

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'https://agiworkforce.com/sign-in?redirectTo=%2Fauth%2Fchrome-extension',
    });
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('signs into the configured local web app instead of a different Clerk instance', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost:3100';
    vi.stubEnv('VITE_AGI_WEB_API_BASE_URL', 'http://localhost:3100');

    const auth = await importClerkAuth();
    await auth.openClerkSignIn();

    expect(chrome.tabs.create).toHaveBeenCalledWith({
      url: 'http://localhost:3100/sign-in?redirectTo=%2Fauth%2Fchrome-extension',
    });
  });

  it('fails closed instead of opening sign-in on an untrusted web origin', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.stubEnv('VITE_AGI_WEB_API_BASE_URL', 'https://untrusted.example');

    const auth = await importClerkAuth();

    await expect(auth.openClerkSignIn()).rejects.toThrow(/invalid web origin/i);
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('uses the background service-worker client so tokens remain fresh', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const getToken = vi
      .fn()
      .mockResolvedValue(sessionToken('user-background', 'session-background'));
    createClerkClient.mockResolvedValue({
      session: { id: 'session-background', user: { id: 'user-background' }, getToken },
      user: { id: 'user-background' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBe(
      sessionToken('user-background', 'session-background'),
    );
    expect(createClerkClient).toHaveBeenCalledWith({
      publishableKey: 'pk_test_repo_contract',
      syncHost: 'http://localhost',
      background: true,
    });
    expect(getToken).toHaveBeenCalledWith({ skipCache: true });
  });

  it('recreates the background client when a web sign-in refresh is requested', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    createClerkClient.mockResolvedValueOnce({ session: null }).mockResolvedValueOnce({
      session: {
        id: 'session-refreshed',
        user: { id: 'user-refreshed' },
        getToken: vi.fn().mockResolvedValue(sessionToken('user-refreshed', 'session-refreshed')),
      },
      user: { id: 'user-refreshed' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBeNull();
    await expect(auth.getFreshClerkToken(true)).resolves.toBe(
      sessionToken('user-refreshed', 'session-refreshed'),
    );
    expect(createClerkClient).toHaveBeenCalledTimes(2);
  });

  it('preserves SDK caching for an existing token bound to this extension origin', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const getToken = vi
      .fn()
      .mockResolvedValue(sessionToken('user-background', 'session-background'));
    createClerkClient.mockResolvedValue({
      session: {
        id: 'session-background',
        user: { id: 'user-background' },
        lastActiveToken: { jwt: { claims: { azp: 'chrome-extension://stable-extension' } } },
        getToken,
      },
      user: { id: 'user-background' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBe(
      sessionToken('user-background', 'session-background'),
    );
    expect(getToken).toHaveBeenCalledWith({ skipCache: false });
  });

  it('renews a token minted for another origin before returning an extension credential', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const getToken = vi
      .fn()
      .mockResolvedValue(sessionToken('user-background', 'session-background'));
    createClerkClient.mockResolvedValue({
      session: {
        id: 'session-background',
        user: { id: 'user-background' },
        lastActiveToken: { jwt: { claims: { azp: 'https://other.example' } } },
        getToken,
      },
      user: { id: 'user-background' },
    });

    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkToken()).resolves.toBe(
      sessionToken('user-background', 'session-background'),
    );
    expect(getToken).toHaveBeenCalledWith({ skipCache: true });
  });

  it('renews the actual cached token when SDK lastActiveToken incorrectly appears origin-bound', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const unbound = sessionToken('user-a', 'session-a', { azp: null });
    const bound = sessionToken('user-a', 'session-a');
    const getToken = vi.fn().mockResolvedValueOnce(unbound).mockResolvedValueOnce(bound);
    createClerkClient.mockResolvedValue({
      session: {
        id: 'session-a',
        user: { id: 'user-a' },
        lastActiveToken: { jwt: { claims: { azp: 'chrome-extension://stable-extension' } } },
        getToken,
      },
      user: { id: 'user-a' },
    });
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext()).resolves.toEqual({
      token: bound,
      owner: { accountId: 'user-a', authIncarnation: 'session-a' },
    });
    expect(getToken.mock.calls).toEqual([[{ skipCache: false }], [{ skipCache: true }]]);
  });

  it.each([
    { azp: null },
    { azp: 'http://localhost' },
    { exp: 0 },
    { sub: 'user-b' },
    { sid: 'session-b' },
  ])('fails closed if renewal still returns invalid actual claims %j', async (claims) => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const getToken = vi.fn().mockResolvedValue(sessionToken('user-a', 'session-a', claims));
    const signOut = vi.fn();
    createClerkClient.mockResolvedValue({
      session: { id: 'session-a', user: { id: 'user-a' }, getToken },
      user: { id: 'user-a' },
      signOut,
    });
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);
    expect(getToken).toHaveBeenCalledTimes(2);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('does not label a token from a replaced session as the previous owner', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.stubGlobal('document', undefined);
    const session = { id: 'session-a', user: { id: 'user-a' }, getToken: vi.fn() };
    const clerk = { session, user: { id: 'user-a' } };
    session.getToken.mockImplementation(async () => {
      clerk.session = { ...session, id: 'session-b' };
      return sessionToken('user-a', 'session-b');
    });
    createClerkClient.mockResolvedValue(clerk);
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);
  });

  it('forces one background renewal when the foreground relay actually carries an unbound token', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    const owner = { accountId: 'user-a', authIncarnation: 'session-a' };
    const bound = sessionToken('user-a', 'session-a');
    vi.mocked(chrome.runtime.sendMessage)
      .mockResolvedValueOnce({
        success: true,
        token: sessionToken('user-a', 'session-a', { azp: null }),
        owner,
      })
      .mockResolvedValueOnce({ success: true, token: bound, owner });
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext()).resolves.toEqual({ token: bound, owner });
    expect(chrome.runtime.sendMessage).toHaveBeenNthCalledWith(1, {
      type: 'GET_CLOUD_AUTH_TOKEN',
      refresh: false,
    });
    expect(chrome.runtime.sendMessage).toHaveBeenNthCalledWith(2, {
      type: 'GET_CLOUD_AUTH_TOKEN',
      refresh: true,
    });
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('rejects a foreground relay whose actual sid/sub differs from its reported owner', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-b', 'session-b'),
      owner: { accountId: 'user-a', authIncarnation: 'session-a' },
    });
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext()).rejects.toThrow(/origin-bound/);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(2);
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('bounds an explicit foreground refresh to one request when the response remains unbound', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-a', 'session-a', { azp: null }),
      owner: { accountId: 'user-a', authIncarnation: 'session-a' },
    });
    const auth = await importClerkAuth();

    await expect(auth.getFreshClerkAuthContext(true)).rejects.toThrow(/origin-bound/);
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('signs out from the panel without navigating its extension page', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost';
    const signOut = vi.fn().mockImplementation(async (onSignOut: () => void) => onSignOut());
    createClerkClient.mockResolvedValue({ signOut });

    const auth = await importClerkAuth();

    await expect(auth.signOutClerk()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledWith(expect.any(Function));
    expect(chrome.tabs.create).not.toHaveBeenCalled();
  });

  it('does not call the sync host to revoke a session that does not exist', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({ success: true, token: null });

    const auth = await importClerkAuth();
    await auth.revokeSyncedWebSession();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('revokes the captured retiring session after background auth has been retired', async () => {
    vi.stubEnv('VITE_AGI_WEB_API_BASE_URL', 'http://localhost:3000');
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost:3000';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({ success: true, token: null });
    fetchMock
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ token: 'csrf-token' }) })
      .mockResolvedValueOnce({ ok: true, status: 200 });
    const auth = await importClerkAuth();
    const token = sessionToken('user-a', 'sess_captured');
    await auth.revokeSyncedWebSession({
      token,
      owner: { accountId: 'user-a', authIncarnation: 'sess_captured' },
    });
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://localhost:3000/api/settings/sessions/sess_captured',
      expect.objectContaining({
        method: 'DELETE',
        credentials: 'include',
        headers: expect.objectContaining({ authorization: `Bearer ${token}` }),
      }),
    );
  });

  it('does not replace an absent captured session with a newly signed-in account', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost:3000';
    const auth = await importClerkAuth();
    await auth.revokeSyncedWebSession(null);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', { exp: 1 }],
    ['foreign origin', { azp: 'https://unrelated.example' }],
    ['different account', { sub: 'user-other' }],
    ['different session', { sid: 'sess_other' }],
  ])('refuses a captured %s credential before network access', async (_name, claims) => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'http://localhost:3000';
    const auth = await importClerkAuth();
    await expect(
      auth.revokeSyncedWebSession({
        token: sessionToken('user-a', 'sess_captured', claims),
        owner: { accountId: 'user-a', authIncarnation: 'sess_captured' },
      }),
    ).rejects.toThrow(/Invalid retiring session credential/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fetches a CSRF token then deletes the current session on the sync host, reading the session id from the same background relay the rest of the panel trusts', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-ada', 'sess_current'),
      owner: { accountId: 'user-ada', authIncarnation: 'sess_current' },
    });
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ token: 'csrf-test-token' }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: vi.fn().mockResolvedValue({}) });

    const auth = await importClerkAuth();
    await auth.revokeSyncedWebSession();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://agiworkforce.com/api/csrf',
      expect.objectContaining({ method: 'GET', credentials: 'include' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://agiworkforce.com/api/settings/sessions/sess_current',
      expect.objectContaining({
        method: 'DELETE',
        credentials: 'include',
        headers: expect.objectContaining({
          authorization: `Bearer ${sessionToken('user-ada', 'sess_current')}`,
          'x-csrf-token': 'csrf-test-token',
          'x-requested-with': 'agiworkforce-chrome-extension',
        }),
      }),
    );
    expect(createClerkClient).not.toHaveBeenCalled();
  });

  it('surfaces a refused session-revoke response to the caller instead of swallowing it', async () => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
    process.env['CLERK_SYNC_HOST'] = 'https://clerk.agiworkforce.com';
    vi.mocked(chrome.runtime.sendMessage).mockResolvedValue({
      success: true,
      token: sessionToken('user-ada', 'sess_current'),
      owner: { accountId: 'user-ada', authIncarnation: 'sess_current' },
    });
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: vi.fn().mockResolvedValue({ token: 'csrf-test-token' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 403, json: vi.fn().mockResolvedValue({}) });

    const auth = await importClerkAuth();

    await expect(auth.revokeSyncedWebSession()).rejects.toThrow(/403/);
  });

  it.each(['sign-in', 'sign-out'] as const)(
    'invalidates the cached client on web %s',
    async (change) => {
      vi.useFakeTimers();
      let stop: () => void = () => undefined;
      try {
        process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_repo_contract';
        process.env['CLERK_SYNC_HOST'] = 'http://localhost';
        vi.stubGlobal('document', undefined);
        let listener: ((change: chrome.cookies.CookieChangeInfo) => void) | undefined;
        const cookies = {
          getAll: vi
            .fn()
            .mockResolvedValue(
              change === 'sign-in'
                ? []
                : [{ name: '__client_uat', value: '1', domain: 'localhost' }],
            ),
          onChanged: {
            addListener: vi.fn((fn: typeof listener) => {
              listener = fn;
            }),
            removeListener: vi.fn(),
          },
        };
        Object.assign(chrome, { cookies });
        const signedIn = {
          session: {
            id: 'session-synced',
            user: { id: 'user-synced' },
            getToken: vi.fn().mockResolvedValue(sessionToken('user-synced', 'session-synced')),
          },
          user: { id: 'user-synced' },
        };
        const token = sessionToken('user-synced', 'session-synced');
        createClerkClient
          .mockResolvedValueOnce(change === 'sign-in' ? { session: null } : signedIn)
          .mockResolvedValueOnce(change === 'sign-in' ? signedIn : { session: null });
        const auth = await importClerkAuth();
        const onChange = vi.fn();
        stop = auth.watchSyncHostSession(onChange);
        await expect(auth.getFreshClerkToken()).resolves.toBe(change === 'sign-in' ? null : token);

        listener!({
          cookie: {
            name: '__client_uat',
            value: change === 'sign-in' ? '1' : '0',
            domain: 'localhost',
          } as chrome.cookies.Cookie,
          removed: false,
          cause: 'explicit',
        });
        await vi.advanceTimersByTimeAsync(301);

        expect(onChange).toHaveBeenCalledOnce();
        await expect(auth.getFreshClerkToken()).resolves.toBe(change === 'sign-in' ? token : null);
        expect(createClerkClient).toHaveBeenCalledTimes(2);
      } finally {
        stop();
        vi.useRealTimers();
      }
    },
  );

  it.each([
    ['a live session', [['__client_uat', '1792370668']], 'present'],
    [
      'a live session under the suffixed name',
      [
        ['__client_uat', '0'],
        ['__client_uat_x', '17'],
      ],
      'present',
    ],
    ['a session that was ended', [['__client_uat', '0']], 'absent'],
    ['no cookie', [], 'absent'],
  ] as const)('tells %s from the value of the site cookie', async (_case, cookies, state) => {
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_example';
    process.env['CLERK_SYNC_HOST'] = 'https://agiworkforce.com';
    Object.assign(chrome, {
      cookies: {
        getAll: async () =>
          cookies.map(([name, value]) => ({ name, value, domain: '.agiworkforce.com' })),
      },
    });
    const auth = await importClerkAuth();
    await expect(auth.syncHostSessionCookieState()).resolves.toBe(state);
  });

  it('refreshes once per real sign-in change, not on same-value cookie rewrites', async () => {
    vi.useFakeTimers();
    process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_example';
    process.env['CLERK_SYNC_HOST'] = 'https://agiworkforce.com';
    let listener: ((change: chrome.cookies.CookieChangeInfo) => void) | null = null;
    const chromeStub = globalThis.chrome as unknown as Record<string, unknown>;
    chromeStub['cookies'] = {
      getAll: vi
        .fn()
        .mockResolvedValue([
          { name: '__client_uat', value: '1792370668', domain: '.agiworkforce.com' },
        ]),
      onChanged: {
        addListener: vi.fn((fn: typeof listener) => {
          listener = fn;
        }),
        removeListener: vi.fn(),
      },
    };
    const auth = await importClerkAuth();
    const onChange = vi.fn();
    auth.watchSyncHostSession(onChange);
    await vi.waitFor(() => expect(listener).not.toBeNull());
    await Promise.resolve();
    const fire = (value: string, removed: boolean, cause: string, name = '__client_uat') =>
      listener!({
        cookie: { name, value, domain: '.agiworkforce.com' } as chrome.cookies.Cookie,
        removed,
        cause: cause as chrome.cookies.OnChangedCause,
      });

    fire('1792370668', true, 'expired_overwrite');
    fire('1792370668', false, 'explicit');
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();

    fire('0', false, 'explicit');
    fire('0', false, 'explicit', '__client_uat_suffix');
    vi.advanceTimersByTime(1000);
    expect(onChange).toHaveBeenCalledTimes(1);

    fire('1792370999', false, 'explicit', 'session_cookie_elsewhere');
    fire('1792370999', false, 'explicit');
    vi.advanceTimersByTime(1000);
    expect(onChange).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
