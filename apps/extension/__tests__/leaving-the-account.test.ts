// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONTEXT_HANDOFF_STORAGE_KEY,
  createSelectionContextHandoff,
} from '../src/features/context-handoff';
import type { ManagedCloudOwner } from '../src/features/cloud-bridge/managedCloudAuthority';

/**
 * The real worker while the account of the browser changes under it. Chrome, the sign-in client
 * and the network are faked; every read, clean-up and message goes through the shipped code.
 */

type ManagedChatHandlerModule = typeof import('../src/features/cloud-bridge/managedChatHandler');
type ManagedRunControlModule = typeof import('../src/features/cloud-bridge/managedRunControl');
type Listener = (message: unknown, sender: unknown, respond: (answer?: unknown) => void) => unknown;

const harness = vi.hoisted(() => {
  process.env['CLERK_PUBLISHABLE_KEY'] = 'pk_test_x';
  process.env['CLERK_SYNC_HOST'] = 'http://localhost';
  const EXTENSION_ID = 'agi-leaving-the-account';
  const localStore: Record<string, unknown> = {};
  const sessionStore: Record<string, unknown> = {};
  const failing = { removeOf: null as string | null };
  const messageListeners: unknown[] = [];
  const alarmListeners: Array<(alarm: { name: string }) => void> = [];
  const installListeners: Array<(details: { reason: string }) => void> = [];
  const cookie = { value: '1', listeners: [] as Array<(change: unknown) => void> };
  const open = new Set<string>();
  const connectNative = vi.fn(() => {
    throw new Error('the native host is not part of this file');
  });
  const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
  const area = (store: Record<string, unknown>) => ({
    QUOTA_BYTES: 10 * 1024 * 1024,
    setAccessLevel: () => Promise.resolve(),
    get: (keys?: unknown, callback?: (result: Record<string, unknown>) => void) => {
      const names =
        typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys ?? store);
      const result = structuredClone({
        ...(keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {}),
        ...Object.fromEntries(names.filter((key) => key in store).map((key) => [key, store[key]])),
      }) as Record<string, unknown>;
      callback?.(result);
      return Promise.resolve(result);
    },
    set: (items: Record<string, unknown>, callback?: () => void) => {
      Object.assign(store, structuredClone(items));
      callback?.();
      return Promise.resolve();
    },
    remove: (keys: string | string[], callback?: () => void) => {
      const names = [keys].flat();
      if (failing.removeOf && names.includes(failing.removeOf))
        return Promise.reject(new Error('Storage unavailable'));
      for (const key of names) delete store[key];
      callback?.();
      return Promise.resolve();
    },
  });
  const chromeMock = {
    runtime: {
      id: EXTENSION_ID,
      lastError: undefined,
      getURL: (path: string) => `chrome-extension://${EXTENSION_ID}${path}`,
      getManifest: () => ({ version: '0.0.0-test' }),
      getPlatformInfo: (callback?: () => void) => callback?.(),
      onMessage: { addListener: (listener: unknown) => messageListeners.push(listener) },
      onConnect: event(),
      onInstalled: {
        addListener: (listener: (details: { reason: string }) => void) =>
          installListeners.push(listener),
      },
      onStartup: event(),
      onSuspend: event(),
      onSuspendCanceled: event(),
      sendMessage: () => Promise.resolve(),
      connectNative,
    },
    storage: {
      local: area(localStore),
      sync: area({}),
      managed: area({}),
      session: area(sessionStore),
      onChanged: event(),
    },
    tabs: {
      query: () => Promise.resolve([]),
      onCreated: event(),
      onRemoved: event(),
      onUpdated: event(),
      onActivated: event(),
    },
    windows: { onFocusChanged: event() },
    alarms: {
      get: async () => undefined,
      clear: async () => true,
      getAll: async () => [],
      create: (_name: string, _info: unknown, callback?: () => void) => callback?.(),
      onAlarm: {
        addListener: (listener: (alarm: { name: string }) => void) => alarmListeners.push(listener),
        removeListener: vi.fn(),
      },
    },
    notifications: {
      create: vi.fn((id: string) => void open.add(id)),
      clear: vi.fn(async (id: string) => open.delete(id)),
      getAll: vi.fn(async () => Object.fromEntries([...open].map((id) => [id, true]))),
      onClicked: event(),
      onButtonClicked: event(),
    },
    contextMenus: { create: vi.fn(), removeAll: async () => undefined, onClicked: event() },
    sidePanel: { setPanelBehavior: async () => undefined },
    commands: { onCommand: event() },
    action: {
      onClicked: event(),
      setBadgeText: vi.fn(),
      setBadgeBackgroundColor: vi.fn(),
      setTitle: vi.fn(),
      setPopup: async () => undefined,
    },
    debugger: { onDetach: event(), onEvent: event() },
    cookies: {
      getAll: async () => [{ name: '__client_uat', value: cookie.value, domain: 'localhost' }],
      onChanged: {
        addListener: (listener: (change: unknown) => void) => cookie.listeners.push(listener),
        removeListener: vi.fn(),
      },
    },
    i18n: { getMessage: (key: string) => key },
  };
  Object.assign(globalThis, {
    chrome: chromeMock,
    self: Object.assign(globalThis, {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
    fetch: (input: unknown) =>
      String(input).startsWith('http://localhost:8787')
        ? Promise.resolve(new Response('Not found', { status: 404 }))
        : Promise.reject(new Error('no network in this file')),
  });
  return {
    EXTENSION_ID,
    localStore,
    sessionStore,
    failing,
    messageListeners,
    alarmListeners,
    installListeners,
    cookie,
    open,
    connectNative,
    notifications: chromeMock.notifications,
    createClerkClient: vi.fn(),
    executeChat: vi.fn(),
    cancelRun: vi.fn(),
  };
});

vi.mock('@clerk/chrome-extension/client', () => ({ createClerkClient: harness.createClerkClient }));
vi.mock('../src/features/cloud-bridge/managedChatHandler', async (importOriginal) => ({
  ...(await importOriginal<ManagedChatHandlerModule>()),
  executeChromeManagedChat: harness.executeChat,
}));
vi.mock('../src/features/cloud-bridge/managedRunControl', async (importOriginal) => ({
  ...(await importOriginal<ManagedRunControlModule>()),
  cancelChromeManagedRun: harness.cancelRun,
  cancelAndConfirmChromeManagedRun: harness.cancelRun,
}));

const FIRST: ManagedCloudOwner = { accountId: 'user-a', authIncarnation: 'session-a' };
const NEXT: ManagedCloudOwner = { accountId: 'user-b', authIncarnation: 'session-b' };
const ORIGIN = `chrome-extension://${harness.EXTENSION_ID}`;
const EXPIRY = Math.floor(Date.now() / 1000) + 3600;

const OWNED = {
  local: {
    agi_cu_all_sites_approval: true,
    agi_paired_desktop: { fingerprint: 'abcd', accountId: FIRST.accountId, token: 't'.repeat(40) },
    agi_account_memory_cache: { owner: FIRST, fetchedAtMs: Date.now(), items: [] },
    agi_autofill_profile: { firstName: 'Ada' },
    agi_active_project: { owner: FIRST, project: { id: 'p', name: 'Merger' } },
    agi_project_names: { p: 'Merger' },
    agi_automation_audit_outbox: [{ eventId: 'e' }],
  },
  session: {
    agi_recording_sessions: {
      7: {
        origin: 'https://bank.example',
        state: 'recording',
        actions: [{ id: '1', type: 'input', selector: '#x', value: 'typed' }],
      },
    },
    agi_schedule_draft: { name: 'Draft', prompt: 'Private' },
    agi_pending_chat: { text: 'Private', timestamp: Date.now() },
  },
};
const OWNED_KEYS = [...Object.keys(OWNED.local), ...Object.keys(OWNED.session)];
const SITE_CHOICES = { agi_site_allowlist: ['https://shop.example'] };

function signedIn(owner: ManagedCloudOwner): unknown {
  const claims = {
    sub: owner.accountId,
    sid: owner.authIncarnation,
    azp: ORIGIN,
    exp: EXPIRY,
  };
  const session = {
    id: owner.authIncarnation,
    user: { id: owner.accountId },
    getToken: async () => `h.${btoa(JSON.stringify(claims))}.s`,
  };
  return {
    session,
    user: session.user,
    client: { id: 'client_1', signedInSessions: [session] },
    addListener: vi.fn(),
  };
}
const NOBODY = { session: null, user: null, client: { id: 'client_1', signedInSessions: [] } };
const NO_ANSWER = { session: null, user: null, client: { signedInSessions: [] } };

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The keys of the first account that are still there; `false` counts as gone. */
function kept(): string[] {
  const stored = { ...harness.localStore, ...harness.sessionStore };
  return OWNED_KEYS.filter((key) => stored[key] !== undefined && stored[key] !== false);
}

const PANEL = { id: harness.EXTENSION_ID, url: `${ORIGIN}/side_panel.html`, origin: ORIGIN };

function dispatch(
  message: Record<string, unknown>,
  sender: Record<string, unknown> = PANEL,
): Promise<Record<string, unknown>> {
  const listener = harness.messageListeners.at(-1) as Listener;
  return new Promise((resolve) => {
    listener(message, sender, (answer) => resolve((answer ?? {}) as Record<string, unknown>));
  });
}

async function startWorker(): Promise<void> {
  vi.resetModules();
  harness.messageListeners.length = 0;
  harness.alarmListeners.length = 0;
  harness.installListeners.length = 0;
  harness.cookie.listeners.length = 0;
  await import('../src/background');
  await pause(20);
}

const readAccount = async (): Promise<unknown> =>
  (await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN' }))['owner'];

/** What the website does to its cookie when somebody signs in (a time) or out (zero). */
function siteCookie(value: string): void {
  harness.cookie.value = value;
  for (const listener of harness.cookie.listeners)
    listener({
      cookie: { name: '__client_uat', value, domain: 'localhost' },
      removed: false,
      cause: 'explicit',
    });
}

beforeEach(async () => {
  for (const store of [harness.localStore, harness.sessionStore])
    for (const key of Object.keys(store)) delete store[key];
  Object.assign(harness.localStore, structuredClone({ ...OWNED.local, ...SITE_CHOICES }));
  Object.assign(harness.sessionStore, structuredClone(OWNED.session));
  // This worker keeps running beside the one a case starts, so it must not take attempts of its own.
  harness.sessionStore['agi_native_reconnect'] = { attempt: 8, lastAttemptAt: Date.now() };
  harness.cookie.value = '1';
  harness.failing.removeOf = null;
  harness.open.clear();
  harness.notifications.create.mockClear();
  harness.createClerkClient.mockReset().mockResolvedValue(signedIn(FIRST));
  harness.cancelRun.mockReset().mockResolvedValue({ status: 'error', code: 'x', message: 'x' });
  await startWorker();
});

describe('everything of an account goes before the next one can use it', () => {
  beforeEach(async () => {
    expect(await readAccount()).toEqual(FIRST);
    expect(kept()).toEqual(OWNED_KEYS);
  });

  it('when it is logged out on the website with no panel open', async () => {
    harness.open.add('agi_answer');
    harness.createClerkClient.mockResolvedValue(NOBODY);
    siteCookie('0');
    await vi.waitFor(() => expect(kept()).toEqual([]), { timeout: 2_000 });
    expect(harness.open.size).toBe(0);
    expect(harness.localStore['agi_site_allowlist']).toEqual(SITE_CHOICES.agi_site_allowlist);
  });

  it('when another account signs in on the website, before it is handed out', async () => {
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    const answer = await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true });
    expect(answer['owner']).toEqual(NEXT);
    expect(kept()).toEqual([]);
  });

  it('when the session was ended from another device and the cookie never changed', async () => {
    harness.createClerkClient.mockResolvedValue(NOBODY);
    await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true });
    expect(kept()).toEqual([]);
  });

  it('when the website logged out while the worker was not running', async () => {
    harness.cookie.value = '0';
    harness.createClerkClient.mockResolvedValue(NOBODY);
    await startWorker();
    await vi.waitFor(() => expect(kept()).toEqual([]), { timeout: 2_000 });
  });

  it('when another account signed in while the worker was not running', async () => {
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await startWorker();
    expect(await readAccount()).toEqual(NEXT);
    expect(kept()).toEqual([]);
  });

  it('and nobody is handed out while something of it could not be removed', async () => {
    harness.failing.removeOf = 'agi_account_memory_cache';
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    expect((await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true }))['success']).toBe(
      false,
    );
    expect(kept()).toEqual(['agi_account_memory_cache', 'agi_active_project', 'agi_project_names']);
    harness.failing.removeOf = null;
    expect(await readAccount()).toEqual(NEXT);
    expect(kept()).toEqual([]);
  });

  it('but the same person signing in again loses nothing', async () => {
    const again = { ...FIRST, authIncarnation: 'session-a2' };
    harness.createClerkClient.mockResolvedValue(signedIn(again));
    expect((await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true }))['owner']).toEqual(
      again,
    );
    await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: FIRST });
    expect(kept()).toEqual(OWNED_KEYS);
  });
});

describe('a paired Desktop this browser is waiting for', () => {
  const waiting = { agi_native_reconnect: { attempt: 8, lastAttemptAt: 0 } };

  async function minuteOf(owner: ManagedCloudOwner, answeredBefore = true): Promise<void> {
    if (answeredBefore) harness.localStore['connectedToDesktop'] = true;
    else delete harness.localStore['connectedToDesktop'];
    Object.assign(harness.sessionStore, structuredClone(waiting));
    harness.connectNative.mockClear();
    harness.createClerkClient.mockResolvedValue(signedIn(owner));
    await startWorker();
    for (const listener of harness.alarmListeners) listener({ name: 'agi-maintenance' });
    await pause(50);
  }

  it.each([true, false])(
    'is connected to again for the account that paired it (answered before: %s)',
    async (answeredBefore) => {
      await minuteOf(FIRST, answeredBefore);
      expect(harness.connectNative).toHaveBeenCalled();
    },
  );

  it.each([true, false])(
    'is unpaired and never connected to for another account (answered before: %s)',
    async (answeredBefore) => {
      await minuteOf(NEXT, answeredBefore);
      await vi.waitFor(() => expect(harness.localStore['agi_paired_desktop']).toBeUndefined());
      const tokens = harness.connectNative.mock.calls.length;
      expect(harness.localStore['connectedToDesktop']).not.toBe(true);
      // The one connection left is the unpair that Desktop is still owed.
      expect(tokens).toBeLessThanOrEqual(1);
      expect(harness.localStore['agi_pending_desktop_revocation']).toBeDefined();
    },
  );
});

describe('the account changes while the worker is waiting for Desktop', () => {
  const HANDOFF_ID = 'ctx_other_account_1';
  /** What was stored each time the host was started: the token it is given is read from there. */
  const atConnect: Array<{ paired: boolean; owed: boolean }> = [];
  let clockAheadMs = 0;

  beforeEach(async () => {
    atConnect.length = 0;
    clockAheadMs = 0;
    const now = Date.now.bind(Date);
    vi.spyOn(Date, 'now').mockImplementation(() => now() + clockAheadMs);
    const client = signedIn(FIRST) as object;
    harness.createClerkClient.mockResolvedValue(client);
    harness.localStore['connectedToDesktop'] = true;
    harness.sessionStore['agi_native_reconnect'] = {
      attempt: 8,
      lastAttemptAt: Date.now(),
      answeredAttempts: 0,
    };
    await startWorker();
    harness.connectNative.mockClear();
    harness.connectNative.mockImplementation(() => {
      atConnect.push({
        paired: harness.localStore['agi_paired_desktop'] !== undefined,
        owed: harness.localStore['agi_pending_desktop_revocation'] !== undefined,
      });
      throw new Error('the native host is not part of this file');
    });
    expect(harness.localStore['agi_paired_desktop']).toBeDefined();
    // The client the worker already holds now has the other person, and nothing said so.
    Object.assign(client, signedIn(NEXT));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    harness.connectNative.mockImplementation(() => {
      throw new Error('the native host is not part of this file');
    });
  });

  it('unpairs before a selection opens the connection', async () => {
    harness.sessionStore[CONTEXT_HANDOFF_STORAGE_KEY] = createSelectionContextHandoff({
      selectedText: 'Private',
      pageUrl: 'https://shop.example/',
      tabId: 9,
      id: HANDOFF_ID,
    });

    expect(
      await dispatch({ type: 'APPROVE_CONTEXT_HANDOFF', handoffId: HANDOFF_ID }),
    ).toMatchObject({ success: false });
    await vi.waitFor(() => expect(atConnect).not.toEqual([]));

    expect(atConnect).toEqual([{ paired: false, owed: true }]);
  });

  it('unpairs before a page that asks for the status opens the connection', async () => {
    clockAheadMs = 60_000;
    await dispatch({ type: 'GET_CONNECTION_STATUS' });
    await vi.waitFor(() => expect(atConnect).not.toEqual([]));

    expect(atConnect).toEqual([{ paired: false, owed: true }]);
  });

  it('unpairs before the maintenance alarm opens the connection', async () => {
    clockAheadMs = 60_000;
    for (const listener of harness.alarmListeners) listener({ name: 'agi-maintenance' });
    await vi.waitFor(() => expect(atConnect).not.toEqual([]));

    expect(atConnect).toEqual([{ paired: false, owed: true }]);
  });
});

describe('a sign-in that could not be read', () => {
  it('clears nothing, is said to be unreadable, and is read again', async () => {
    expect(await readAccount()).toEqual(FIRST);
    harness.createClerkClient.mockResolvedValue(NO_ANSWER);
    await startWorker();
    expect(await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN' })).toMatchObject({ success: false });
    expect(kept()).toEqual(OWNED_KEYS);
    harness.createClerkClient.mockResolvedValue(signedIn(FIRST));
    expect(await readAccount()).toEqual(FIRST);
    expect(kept()).toEqual(OWNED_KEYS);
  });
});

describe('a sign-in service that answers in part', () => {
  it.each(['1', '0'])(
    'is not taken for a log out while it lists the session (site cookie %s)',
    async (cookie) => {
      expect(await readAccount()).toEqual(FIRST);
      harness.cookie.value = cookie;
      harness.createClerkClient.mockResolvedValue({
        ...(signedIn(FIRST) as object),
        session: undefined,
        user: undefined,
      });
      await startWorker();
      expect(await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN' })).toMatchObject({ success: false });
      expect(kept()).toEqual(OWNED_KEYS);
      harness.createClerkClient.mockResolvedValue(signedIn(FIRST));
      expect(await readAccount()).toEqual(FIRST);
      expect(kept()).toEqual(OWNED_KEYS);
    },
  );
});

describe('the first start after a version that did not record the account', () => {
  const PAIRING = OWNED.local.agi_paired_desktop;
  const NEVER_NAMED = {
    agi_cu_all_sites_approval: true,
    agi_autofill_profile: { firstName: 'Ada' },
    agi_project_names: { p: 'Merger' },
  };

  function installedBefore(local: Record<string, unknown>): void {
    for (const store of [harness.localStore, harness.sessionStore])
      for (const key of Object.keys(store)) delete store[key];
    Object.assign(harness.localStore, structuredClone({ ...local, ...SITE_CHOICES }));
  }

  it('leaves nothing of an account that had logged out, and does so once', async () => {
    installedBefore(OWNED.local);
    harness.cookie.value = '0';
    harness.createClerkClient.mockResolvedValue(NOBODY);
    await startWorker();
    await vi.waitFor(() => expect(kept()).toEqual([]), { timeout: 2_000 });
    expect(harness.localStore['agi_site_allowlist']).toEqual(SITE_CHOICES.agi_site_allowlist);

    const madeSignedOut = { agi_autofill_profile: { firstName: 'Bea' } };
    Object.assign(harness.localStore, structuredClone(madeSignedOut));
    harness.cookie.value = '1';
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await startWorker();
    expect(await readAccount()).toEqual(NEXT);
    expect(harness.localStore).toMatchObject(madeSignedOut);
  });

  it.each([
    ['named by what it left', OWNED.local],
    ['named by its pairing only', { ...NEVER_NAMED, agi_paired_desktop: PAIRING }],
    ['named by nothing', NEVER_NAMED],
  ])('hands nothing to the next account from an earlier one %s', async (_case, left) => {
    installedBefore(left);
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await startWorker();
    expect(await readAccount()).toEqual(NEXT);
    expect(kept()).toEqual([]);
  });

  it('takes nothing from the account that is still signed in', async () => {
    installedBefore(OWNED.local);
    await startWorker();
    expect(await readAccount()).toEqual(FIRST);
    expect(kept()).toEqual(Object.keys(OWNED.local));
  });

  it('puts the account on record at once, before any page asks for it', async () => {
    installedBefore(OWNED.local);
    await startWorker();
    await vi.waitFor(() => expect(harness.localStore['agi_last_account_v1']).toEqual(FIRST));
  });

  it('waits for a sign-in that can be read', async () => {
    installedBefore(OWNED.local);
    harness.createClerkClient.mockResolvedValue(NO_ANSWER);
    await startWorker();
    expect(await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN' })).toMatchObject({ success: false });
    expect(kept()).toEqual(Object.keys(OWNED.local));
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    expect(await readAccount()).toEqual(NEXT);
    expect(kept()).toEqual([]);
  });

  it('finishes in a later worker what it could not remove', async () => {
    installedBefore({
      ...OWNED.local,
      agi_paired_desktop: { ...PAIRING, accountId: NEXT.accountId },
    });
    harness.failing.removeOf = 'agi_autofill_profile';
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await startWorker();
    expect(await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN' })).toMatchObject({ success: false });
    expect(kept()).toEqual(['agi_paired_desktop', 'agi_autofill_profile']);
    harness.failing.removeOf = null;
    await startWorker();
    expect(await readAccount()).toEqual(NEXT);
    expect(kept()).toEqual(['agi_paired_desktop']);
  });

  it('keeps a pairing that no account made', async () => {
    const pairing = { ...PAIRING, accountId: null };
    installedBefore({ ...NEVER_NAMED, agi_paired_desktop: pairing });
    harness.cookie.value = '0';
    harness.createClerkClient.mockResolvedValue(NOBODY);
    await startWorker();
    await vi.waitFor(() => expect(kept()).toEqual(['agi_paired_desktop']), { timeout: 2_000 });
    expect(harness.localStore['agi_paired_desktop']).toEqual(pairing);
  });

  it('is not the first start after installing, so the first account gets what was made before it', async () => {
    installedBefore({});
    harness.createClerkClient.mockResolvedValue(NO_ANSWER);
    await startWorker();
    for (const listener of harness.installListeners) listener({ reason: 'install' });
    await pause(20);
    Object.assign(harness.localStore, structuredClone(NEVER_NAMED));
    harness.createClerkClient.mockResolvedValue(signedIn(FIRST));
    expect(await readAccount()).toEqual(FIRST);
    expect(kept()).toEqual(Object.keys(NEVER_NAMED));
  });
});

describe('the message a page sends after a log out', () => {
  it('clears everything of the account, and says whether the profile went', async () => {
    await readAccount();
    harness.failing.removeOf = 'agi_autofill_profile';
    expect(
      await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: FIRST }),
    ).toMatchObject({ success: false, profileCleared: false });
    expect(kept()).toEqual(['agi_autofill_profile']);
    harness.failing.removeOf = null;
    harness.createClerkClient.mockResolvedValue(NOBODY);
    expect(
      await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: FIRST }),
    ).toMatchObject({ success: true, profileCleared: true });
    expect(kept()).toEqual([]);
  });

  it('touches nothing of an account that signed in meanwhile', async () => {
    await readAccount();
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true });
    const theirs = { agi_cu_all_sites_approval: true, agi_autofill_profile: { firstName: 'Bea' } };
    Object.assign(harness.localStore, structuredClone(theirs));
    await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: FIRST });
    expect(harness.localStore).toMatchObject(theirs);
    expect(await readAccount()).toEqual(NEXT);
  });

  it('removes the pairing and the recording although a running reply cannot be stopped', async () => {
    await readAccount();
    const runId = '22222222-2222-4222-8222-222222222222';
    harness.executeChat.mockImplementationOnce(
      async (
        { signal }: { signal: AbortSignal },
        dependencies: { onRunReference: (run: unknown) => Promise<void> },
      ) => {
        await dependencies.onRunReference({
          runId,
          runPath: `/api/llm/v1/chat/completions/runs/${runId}`,
          lastSequence: 0,
          state: 'running',
          detachable: true,
        });
        return new Promise((resolve) =>
          signal.addEventListener('abort', () =>
            resolve({ status: 'error', code: 'cancelled', message: 'Cancelled.' }),
          ),
        );
      },
    );
    await dispatch({
      type: 'CHAT_MESSAGE',
      owner: FIRST,
      clientInstanceId: 'panel-1',
      id: 'stream-1',
      text: 'Hello',
      historyConversationId: 'chat-1',
    });
    await vi.waitFor(() => expect(harness.executeChat).toHaveBeenCalled());
    await pause(50);
    const answer = await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: FIRST });
    expect(harness.cancelRun).toHaveBeenCalled();
    expect(answer).toMatchObject({ success: false, profileCleared: true });
    expect(kept()).toEqual([]);
  });
});

describe('the assistant on a page', () => {
  const SITE = 'https://wiki.example';
  const ask = () =>
    dispatch(
      { type: 'IN_PAGE_PROMPT', prompt: 'Summarize', pageContext: 'Page text' },
      {
        id: harness.EXTENSION_ID,
        url: `${SITE}/a`,
        origin: SITE,
        frameId: 0,
        tab: { id: 5, url: `${SITE}/a` },
      },
    );

  it.each([
    ['works under the approval of the account that is signed in', FIRST, 1],
    ['never works under the approval of an account that left unseen', NEXT, 0],
  ])('%s', async (_case, owner, asked) => {
    await readAccount();
    harness.sessionStore['agi_served_addresses_v1'] = {
      5: [{ tabId: 5, frameId: 0, origin: SITE, ip: '93.184.216.34', time: 1 }],
    };
    harness.executeChat.mockReset().mockResolvedValue({ status: 'error', code: 'x', message: 'x' });
    // The page's message wakes the worker, so it is there before the account has been read.
    harness.createClerkClient.mockImplementation(async () => {
      await pause(200);
      return signedIn(owner);
    });
    await startWorker();
    await ask();
    expect(harness.executeChat).toHaveBeenCalledTimes(asked);
  });
});

describe('a schedule for a recording of an account that is not signed in', () => {
  const schedule = {
    id: 'task_1',
    name: 'Check my clinic results',
    scheduleType: 'hourly',
    enabled: true,
    createdAt: 1,
    shortcutId: 'sc_1',
    createdByOrigin: '__extension_page__',
  };
  const recording = {
    id: 'sc_1',
    name: 'Clinic',
    createdAt: 1,
    ownerAccountId: FIRST.accountId,
    createdByOrigin: '__extension_page__',
    startUrl: 'https://clinic.example/',
    actions: [{ id: '1', type: 'click', selector: '#a' }],
  };
  const listed = async (): Promise<unknown> =>
    ((await dispatch({ type: 'LIST_SCHEDULED_TASKS' }))['tasks'] as unknown[]).length;
  async function fireAlarm(): Promise<string[]> {
    const { TASK_ALARM_PREFIX } = await import('../src/features/background/tasks');
    for (const listener of harness.alarmListeners) listener({ name: `${TASK_ALARM_PREFIX}task_1` });
    await pause(300);
    return harness.notifications.create.mock.calls.map((call) =>
      JSON.stringify((call as unknown[])[1]),
    );
  }

  beforeEach(async () => {
    Object.assign(harness.localStore, {
      agi_scheduled_tasks: [schedule],
      agi_saved_shortcuts: [recording],
    });
    harness.createClerkClient.mockResolvedValue(signedIn(NEXT));
    await startWorker();
  });

  it('shows no notification, is not listed and cannot be changed or deleted', async () => {
    expect(await fireAlarm()).toEqual([]);
    expect(await listed()).toBe(0);
    for (const message of [
      { type: 'UPDATE_SCHEDULED_TASK', taskId: 'task_1', updates: { enabled: false } },
      { type: 'DELETE_SCHEDULED_TASK', taskId: 'task_1' },
    ])
      expect(await dispatch(message)).toMatchObject({ success: false });
    expect(harness.localStore['agi_scheduled_tasks']).toEqual([schedule]);
  });

  it('is back for its own account', async () => {
    harness.createClerkClient.mockResolvedValue(signedIn(FIRST));
    await startWorker();
    expect(await listed()).toBe(1);
  });

  it('still reports a recording that was really deleted', async () => {
    harness.localStore['agi_saved_shortcuts'] = [];
    expect((await fireAlarm()).join()).toContain(schedule.name);
    expect(await listed()).toBe(1);
  });
});
