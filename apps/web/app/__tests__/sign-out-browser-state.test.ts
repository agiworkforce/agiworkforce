import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { registerNotificationWorker } from '@/features/notifications/lib/web-push-client';
import { useMemoryStore } from '@agiworkforce/unified-chat';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';
import { putNotificationsBack, stopWaitingForLateAnswer } from '@/lib/identity/end-session';
import { logOutOrOfferAgain } from '@shared/hooks/useLogOut';
import { cleanupAllStores, useAuthStore } from '@shared/stores/authentication-store';

const notice = vi.hoisted(() => ({ error: vi.fn(() => 'failed'), dismiss: vi.fn() }));
vi.mock('sonner', () => ({ toast: notice }));

const WEB_ROOT = path.join(__dirname, '..', '..');
const PUBLIC_ROOT = path.join(WEB_ROOT, 'public');
const SOURCE_DIRECTORIES = ['app', 'features', 'shared', 'lib', 'components'];
const SKIPPED_DIRECTORIES = new Set(['node_modules', '.next', '__tests__', '__mocks__']);
const SOURCE_FILE = /\.(?:tsx?|jsx?|mjs)$/;
const TEST_FILE = /\.(?:test|spec)\.(?:tsx?|jsx?)$/;

const WORKER_REGISTRATION = /\bserviceWorker\s*\.\s*register\s*\(/;
const CACHE_STORAGE_USE =
  /\bcaches\s*\.\s*(?:open|match|matchAll|keys|delete|has)\s*\(|\bCacheStorage\b/;
const WORKER_EVENT = /\bself\s*\.\s*addEventListener\(\s*['"]([a-z]+)['"]/g;

const PUSH_ENDPOINT = 'https://push.example.test/push/signed-in-account';
const DISMISSED_NOTICE_KEY = 'agi.notice.free-plan-training';

function sourceFiles(directory: string, found: string[] = []): string[] {
  if (!fs.existsSync(directory)) return found;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) sourceFiles(full, found);
    else if (SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)) found.push(full);
  }
  return found;
}

const APP_SOURCES = SOURCE_DIRECTORIES.flatMap((directory) =>
  sourceFiles(path.join(WEB_ROOT, directory)),
).map((file) => ({
  file: path.relative(WEB_ROOT, file),
  source: fs.readFileSync(file, 'utf8'),
}));

interface InstalledBrowser {
  register: ReturnType<typeof vi.fn>;
  unsubscribe: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  fetch: ReturnType<typeof vi.fn>;
  events: string[];
  sdk: ReturnType<typeof signOutSdk>;
  /** Whether this browser still takes the account's notifications. */
  holdsPush: () => boolean;
}

function installBrowser(
  options: { deleteFails?: boolean; deleteHangs?: boolean; sessionStays?: boolean } = {},
): InstalledBrowser {
  const events: string[] = [];
  const unsubscribe = vi.fn(async () => {
    events.push('unsubscribe');
    held = null;
    return true;
  });
  const subscription = { endpoint: PUSH_ENDPOINT, unsubscribe, toJSON: () => ({}) };
  let held: typeof subscription | null = subscription;
  const subscribe = vi.fn(async () => {
    events.push('subscribe');
    held = subscription;
    return subscription;
  });
  const registration = {
    pushManager: { getSubscription: vi.fn(async () => held), subscribe },
  };
  const register = vi.fn(async () => registration);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register,
      getRegistration: async () => registration,
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'granted' });

  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url === '/api/csrf') return Response.json({ token: 'csrf', expiresIn: 3_600_000 });
    if (url === '/api/web-push' && init?.method === undefined)
      return Response.json({ publicKey: 'AQAB' });
    if (url === '/api/web-push' && init?.method === 'POST') return Response.json({});
    if (url === '/api/web-push' && init?.method === 'DELETE') {
      events.push('revoke');
      if (options.deleteFails) throw new TypeError('Failed to fetch');
      if (options.deleteHangs) await new Promise(() => undefined);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetch);

  const sdk = signOutSdk();
  const { clerk, state } = sdk;
  const { removeSessions } = clerk.client!;
  clerk.client!.removeSessions = async () => {
    events.push('sign-out');
    await removeSessions();
  };
  state.line = options.sessionStays ? 'refused' : 'open';
  Object.defineProperty(window, 'Clerk', { configurable: true, value: clerk });

  return {
    unsubscribe,
    subscribe,
    register,
    fetch,
    events,
    sdk,
    holdsPush: () => held !== null,
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(window, 'Clerk');
});

describe('service workers this app installs', () => {
  it('are registered from one place, and that place names a worker the app serves', async () => {
    const registering = APP_SOURCES.filter(({ source }) => WORKER_REGISTRATION.test(source));
    expect(registering.map(({ file }) => file)).toEqual([
      path.join('features', 'notifications', 'lib', 'web-push-client.ts'),
    ]);

    const browser = installBrowser();
    await registerNotificationWorker();
    const [workerPath] = browser.register.mock.calls[0] as [string];
    expect(fs.existsSync(path.join(PUBLIC_ROOT, workerPath))).toBe(true);
  });

  it('never intercept a request or keep a response the signed-in account fetched', async () => {
    const browser = installBrowser();
    await registerNotificationWorker();
    const [workerPath] = browser.register.mock.calls[0] as [string];
    const worker = fs.readFileSync(path.join(PUBLIC_ROOT, workerPath), 'utf8');

    const handled = [...worker.matchAll(WORKER_EVENT)].map((match) => match[1]);
    expect(handled.length).toBeGreaterThan(0);
    expect(handled).not.toContain('fetch');
    expect(worker).not.toMatch(CACHE_STORAGE_USE);
    expect(worker).not.toMatch(/\bimportScripts\s*\(|\bindexedDB\b/);
  });
});

describe('page scripts', () => {
  it('keep nothing in Cache Storage that sign-out would have to find and drop', () => {
    const offenders = APP_SOURCES.filter(({ source }) => CACHE_STORAGE_USE.test(source)).map(
      ({ file }) => file,
    );
    expect(offenders).toEqual([]);
  });
});

describe('signing out', () => {
  const STORE_MODULE_LOAD_MS = 60_000;

  beforeAll(async () => {
    await cleanupAllStores();
  }, STORE_MODULE_LOAD_MS);

  it('revokes this browser push registration before the session ends', async () => {
    const browser = installBrowser();

    await useAuthStore.getState().logout();

    const revoke = browser.fetch.mock.calls.find(
      ([url, init]) => url === '/api/web-push' && (init as RequestInit)?.method === 'DELETE',
    );
    expect(JSON.parse(String((revoke?.[1] as RequestInit).body))).toEqual({
      endpoint: PUSH_ENDPOINT,
    });
    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
    expect(browser.events.at(-1)).toBe('sign-out');
    expect(browser.events).toHaveLength(3);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('still drops the browser subscription and ends the session when the server cannot be told', async () => {
    const browser = installBrowser({ deleteFails: true });

    await useAuthStore.getState().logout();

    expect(browser.unsubscribe).toHaveBeenCalledTimes(1);
    expect(browser.events.at(-1)).toBe('sign-out');
    expect(browser.events).toHaveLength(3);
  });

  it('takes notifications again when the session could not be ended', async () => {
    const browser = installBrowser({ sessionStays: true });

    await expect(useAuthStore.getState().logout()).rejects.toThrow();

    await vi.waitFor(() => expect(browser.subscribe).toHaveBeenCalledOnce());
    expect(browser.events.slice(-2)).toEqual(['sign-out', 'subscribe']);
    expect(localStorage.getItem('agi.web-push.disabled')).toBeNull();
  });

  describe('when the answer is late, lost or never comes', () => {
    const ACCOUNT = { id: 'user-a', email: 'a@example.com', role: 'user' };
    const DRAFT_KEY = 'agi-composer-draft:v1:next';
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    const cookies = (names: Record<string, string>) => {
      for (const [name, value] of Object.entries(names))
        document.cookie = `${name}=${value}; path=/`;
    };

    beforeEach(() => {
      vi.useFakeTimers();
      notice.error.mockClear();
      notice.dismiss.mockClear();
      useAuthStore.getState().updateUser(ACCOUNT);
    });

    afterEach(() => {
      vi.useRealTimers();
      for (const name of ['__session', '__client_uat'])
        document.cookie = `${name}=; path=/; max-age=0`;
    });

    it('takes no notifications again while nobody can say whether the session is over', async () => {
      const browser = installBrowser();
      browser.sdk.state.line = 'silent';
      const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
      await pass(11_000);
      await failed;
      expect(browser.holdsPush()).toBe(false);

      void browser.sdk.answer();
      await pass(20_000);
      expect(browser.sdk.state.alive).toEqual([]);
      expect(browser.holdsPush()).toBe(false);
      expect(browser.subscribe).not.toHaveBeenCalled();
      expect(browser.sdk.move).toHaveBeenCalledOnce();
      expect(useAuthStore.getState().user).toBeNull();
    });

    it('takes them again once a late answer says the session is alive', async () => {
      const browser = installBrowser();
      browser.sdk.state.line = 'blocked';
      const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
      await pass(11_000);
      await failed;
      expect(browser.holdsPush()).toBe(false);

      void browser.sdk.answer();
      await pass(20_000);
      expect(browser.sdk.state.alive).toEqual(['session-1']);
      expect(browser.holdsPush()).toBe(true);
      expect(useAuthStore.getState().user).toMatchObject(ACCOUNT);
    });

    describe('and the notifications are still owed', () => {
      const signedIn = (sid: string) =>
        cookies({
          __session: `h.${btoa(JSON.stringify({ sub: 'user-a', sid }))}.s`,
          __client_uat: '1760000000',
        });

      async function failedLogOut() {
        const browser = installBrowser();
        signedIn('session-1');
        browser.sdk.state.line = 'blocked';
        const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
        await pass(11_000);
        await failed;
        expect(browser.holdsPush()).toBe(false);
        return browser;
      }

      it('takes them again on the page that loads after it', async () => {
        const browser = await failedLogOut();
        // The page before it is gone with all it was waiting for; the client comes a moment later.
        stopWaitingForLateAnswer();
        Reflect.deleteProperty(window, 'Clerk');
        void putNotificationsBack();
        await pass(500);
        Object.defineProperty(window, 'Clerk', { configurable: true, value: signOutSdk().clerk });
        await pass(1_000);
        expect(browser.holdsPush()).toBe(true);
        expect(localStorage.getItem('agi.web-push.disabled')).toBeNull();
      });

      it('takes them again when the answer comes after nobody waits for it any more', async () => {
        const browser = await failedLogOut();
        await pass(6 * 60_000);
        expect(browser.holdsPush()).toBe(false);
        void browser.sdk.answer();
        await pass(20_000);
        expect(browser.sdk.state.alive).toEqual(['session-1']);
        expect(browser.holdsPush()).toBe(true);
      });

      it('takes them again when the page comes back into use', async () => {
        const browser = await failedLogOut();
        browser.sdk.state.line = 'open';
        window.dispatchEvent(new Event('online'));
        await pass(1_000);
        expect(browser.holdsPush()).toBe(true);
      });

      it('leaves them off while the service cannot say, or our server cannot take them', async () => {
        const browser = await failedLogOut();
        window.dispatchEvent(new Event('online'));
        await pass(5_000);
        expect(browser.holdsPush()).toBe(false);

        browser.sdk.state.line = 'open';
        const answered = browser.fetch.getMockImplementation() as typeof fetch;
        browser.fetch.mockResolvedValue(new Response(null, { status: 503 }));
        window.dispatchEvent(new Event('online'));
        await pass(5_000);
        expect(browser.holdsPush()).toBe(false);

        browser.fetch.mockImplementation(answered);
        window.dispatchEvent(new Event('online'));
        await pass(5_000);
        expect(browser.holdsPush()).toBe(true);
      });

      it('owes them to nobody who signed in since', async () => {
        const browser = await failedLogOut();
        browser.sdk.state.line = 'open';
        signedIn('session-b');
        await putNotificationsBack();
        signedIn('session-1');
        await putNotificationsBack();
        expect(browser.holdsPush()).toBe(false);
      });
    });

    it('stops a put-back that is still under way when the next log out begins', async () => {
      const browser = installBrowser({ sessionStays: true });
      const answered = browser.fetch.getMockImplementation() as typeof fetch;
      const registered: (() => void)[] = [];
      browser.fetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') await new Promise<void>((resolve) => registered.push(resolve));
        return answered(input, init);
      });
      const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
      await pass(1_000);
      await failed;
      expect(browser.holdsPush()).toBe(true);
      expect(registered).toHaveLength(1);

      browser.sdk.state.line = 'open';
      const loggedOut = useAuthStore.getState().logout();
      await pass(15_000);
      await loggedOut;
      expect(browser.holdsPush()).toBe(false);
      expect(browser.events.at(-1)).toBe('sign-out');
    });

    it('lets a second press join the first, and leaves once', async () => {
      const browser = installBrowser();
      browser.sdk.state.line = 'silent';
      const presses = [useAuthStore.getState().logout()];
      const settled = [expect(presses[0]).rejects.toThrow()];
      await pass(3_000);
      presses.push(useAuthStore.getState().logout());
      settled.push(expect(presses[1]).rejects.toThrow());
      await pass(9_000);
      await Promise.all(settled);
      expect(browser.events.filter((event) => event === 'sign-out')).toHaveLength(1);

      void browser.sdk.answer();
      await pass(20_000);
      expect(browser.sdk.state.alive).toEqual([]);
      expect(browser.holdsPush()).toBe(false);
      expect(browser.sdk.move).toHaveBeenCalledOnce();
    });

    it('gives two presses one answer, and leaves no failure on the page once it is over', async () => {
      const browser = installBrowser({ sessionStays: true });
      const { removeSessions } = browser.sdk.clerk.client!;
      browser.sdk.clerk.client!.removeSessions = async () => {
        await new Promise((resolve) => setTimeout(resolve, 4_000));
        await removeSessions();
      };
      const logOut = () => logOutOrOfferAgain(() => useAuthStore.getState().logout());
      const presses = [logOut()];
      await pass(2_000);
      presses.push(logOut());
      await pass(10_000);
      expect(await Promise.all(presses)).toEqual([false, false]);
      expect(browser.events.filter((event) => event === 'sign-out')).toHaveLength(1);
      expect(notice.error).toHaveBeenCalledOnce();

      browser.sdk.state.line = 'open';
      const again = logOut();
      await pass(10_000);
      expect(await again).toBe(true);
      expect(browser.sdk.state.alive).toEqual([]);
      expect(notice.dismiss).toHaveBeenLastCalledWith('failed');
      expect(notice.error).toHaveBeenCalledOnce();
    });

    it('drops the browser subscription although our own server never answers', async () => {
      const browser = installBrowser({ deleteHangs: true });
      const loggedOut = useAuthStore.getState().logout();
      await pass(15_000);
      await loggedOut;
      expect(browser.holdsPush()).toBe(false);
      expect(browser.events.indexOf('unsubscribe')).toBeGreaterThan(-1);
      expect(browser.events.indexOf('unsubscribe')).toBeLessThan(
        browser.events.indexOf('sign-out'),
      );
      expect(browser.sdk.state.alive).toEqual([]);
    });

    it('leaves the next account alone when it signed in before the answer came', async () => {
      const browser = installBrowser();
      const { clerk, state, move } = browser.sdk;
      state.line = 'silent';
      const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
      await pass(11_000);
      await failed;

      // Another tab signed in: this one's SDK shows nobody, only the cookie names the session.
      const claims = btoa(JSON.stringify({ sub: 'user-b', sid: 'session-b' }));
      cookies({ __session: `h.${claims}.s`, __client_uat: '1760000000' });
      useAuthStore.getState().updateUser({ id: 'user-b', email: 'b@example.com', role: 'user' });
      localStorage.setItem(DRAFT_KEY, '{"accountId":"user-b","text":"unsent"}');
      void browser.sdk.answer();
      await pass(20_000);
      expect(clerk.session).toBeNull();
      expect(document.cookie).toContain(claims);

      expect(useAuthStore.getState().user?.id).toBe('user-b');
      expect(localStorage.getItem(DRAFT_KEY)).not.toBeNull();
      expect(move).not.toHaveBeenCalled();
    });

    it('does not call a session over that the SDK never got to see', async () => {
      const browser = installBrowser();
      const { clerk, state } = browser.sdk;
      const listed = clerk.client!.sessions;
      clerk.client!.sessions = [];
      clerk.session = null;
      state.line = 'blocked';
      cookies({ __client_uat: '1760000000' });
      const failed = expect(useAuthStore.getState().logout()).rejects.toThrow();
      await pass(20_000);
      await failed;
      expect(state.alive).toEqual(['session-1']);
      expect(useAuthStore.getState().user).toMatchObject(ACCOUNT);
      expect(browser.holdsPush()).toBe(true);

      state.line = 'open';
      const loggedOut = useAuthStore.getState().logout();
      await pass(20_000);
      await loggedOut;
      expect(listed).toHaveLength(1);
      expect(state.alive).toEqual([]);
      expect(useAuthStore.getState().user).toBeNull();
    });

    it('takes the token along when our server ended the session and nobody else can be asked', async () => {
      const browser = installBrowser();
      const { clerk, state } = browser.sdk;
      const assign = vi.fn();
      vi.stubGlobal('location', { ...window.location, assign });
      state.line = 'blocked';
      cookies({ __session: 'a.b.c', __client_uat: '1760000000' });
      const loggedOut = useAuthStore
        .getState()
        .logout({ alreadyEnded: true, redirectUrl: '/login' });
      await pass(20_000);
      await loggedOut;

      expect(clerk.session).toBeNull();
      expect(document.cookie).not.toContain('__session');
      expect(document.cookie).not.toContain('__client_uat');
      expect(useAuthStore.getState().user).toBeNull();
      expect(browser.holdsPush()).toBe(false);
      expect(assign).toHaveBeenCalledExactlyOnceWith('/login');
    });
  });

  it('forgets the account memories held in this browser without erasing them on the server', async () => {
    const browser = installBrowser();
    useMemoryStore.setState({
      facts: [
        {
          id: 'mem_local',
          serverId: 'server-memory-1',
          text: 'Prefers metric units',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    });

    await useAuthStore.getState().logout();

    const memoryCalls = browser.fetch.mock.calls.filter(([url]) =>
      String(url).startsWith('/api/memory'),
    );
    expect(memoryCalls).toEqual([]);
    expect(useMemoryStore.getState().facts).toEqual([]);
  });

  it('removes the app-owned tokens this browser kept for the account', async () => {
    installBrowser();
    localStorage.setItem('auth_token', 'encrypted-access');
    localStorage.setItem('refresh_token', 'encrypted-refresh');

    await useAuthStore.getState().logout();

    expect(localStorage.getItem('auth_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
  });

  // Fails before TC-01, when the sweep took the notice keys with the rest.
  it('keeps a dismissed notice dismissed, as /cookies says, while the account keys go', async () => {
    installBrowser();
    localStorage.setItem(DISMISSED_NOTICE_KEY, 'user_1');
    localStorage.setItem('agi-user-profile-store', '{"name":"Ada"}');
    localStorage.setItem('agi_last_activity', '1760000000000');

    await useAuthStore.getState().logout();

    expect(localStorage.getItem(DISMISSED_NOTICE_KEY)).toBe('user_1');
    expect(localStorage.getItem('agi-user-profile-store')).toBeNull();
    expect(localStorage.getItem('agi_last_activity')).toBeNull();
  });
});
