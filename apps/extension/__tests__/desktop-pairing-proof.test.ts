import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NATIVE_BROWSER_POLL_MESSAGE,
  NATIVE_BROWSER_UNPAIR_MESSAGE,
  NATIVE_SELECTED_TEXT_MESSAGE,
} from '@agiworkforce/types';
import {
  CONTEXT_HANDOFF_STORAGE_KEY,
  createSelectionContextHandoff,
} from '../src/features/context-handoff';
import {
  NATIVE_RECONNECT_MAX_ATTEMPTS,
  NATIVE_RECONNECT_MAX_DELAY_MS,
} from '../src/features/native-bridge/reconnect';

type DesktopAnswer = Record<string, unknown> | null;

vi.setConfig({ testTimeout: 30_000 });

const harness = vi.hoisted(() => {
  const EXTENSION_ID = 'agi-desktop-pairing-proof-test';
  const SESSION_SECRET = '6b'.repeat(32);
  const SITE = 'https://recorded.example';
  const localStore: Record<string, unknown> = {};
  const sessionStore: Record<string, unknown> = {};
  const posted: Array<Record<string, unknown>> = [];
  const messageListeners: Array<
    (message: unknown, sender: unknown, sendResponse: (response?: unknown) => void) => unknown
  > = [];
  const tabRemovedListeners: Array<(tabId: number) => void> = [];
  const alarmListeners: Array<(alarm: { name: string }) => void> = [];
  const commandListeners: Array<(command: string, tab?: unknown) => void> = [];
  const alarms = new Map<string, { name: string; periodInMinutes?: number }>();
  // Whether a program listens on the bridge's port. A closed Desktop leaves nobody there.
  const bridge = {
    listening: false,
    asked: 0,
    held: null as Promise<Response> | null,
  };
  const desktop = {
    answer: (_message: Record<string, unknown>): DesktopAnswer => ({ success: true }),
    disconnectWith: null as string | null,
    answerAfterMs: 0,
  };
  const page = { recording: true, reachable: true };
  const ports: Array<{ disconnect: ReturnType<typeof vi.fn>; exit: () => void }> = [];

  // Every startWorker evaluates a fresh background module against these shared
  // mocks, and nothing can unload the previous one. Each case is one worker
  // generation, retired when the next case begins: a timer from a retired
  // generation never runs, and an async chain it started that is still awaiting
  // real work, such as WebCrypto, can no longer open the native host, post to a
  // port or write storage. Generations are per case, not per startWorker: vitest
  // builds its fake clock lazily from these globals, so its shouldAdvanceTime
  // interval is one of these timers and has to outlive a startWorker in the case.
  const workers = { generation: 0 };
  const { AsyncLocalStorage } = process.getBuiltinModule('node:async_hooks');
  const workerCalls = new AsyncLocalStorage<number>();
  const asLiveWorker = <T>(run: () => T): T => workerCalls.run(workers.generation, run);
  const fromRetiredWorker = (): boolean => {
    const generation = workerCalls.getStore();
    return generation !== undefined && generation !== workers.generation;
  };

  const event = () => ({
    addListener: vi.fn(),
    removeListener: vi.fn(),
    hasListener: vi.fn(() => false),
  });
  const pick = (store: Record<string, unknown>, keys: unknown): Record<string, unknown> => {
    const requested =
      keys === undefined || keys === null
        ? Object.keys(store)
        : typeof keys === 'string'
          ? [keys]
          : Array.isArray(keys)
            ? (keys as string[])
            : Object.keys(keys as Record<string, unknown>);
    const out: Record<string, unknown> = {};
    for (const key of requested) if (key in store) out[key] = structuredClone(store[key]);
    return out;
  };
  const area = (store: Record<string, unknown>) => ({
    get: vi.fn(async (keys?: unknown) => pick(store, keys)),
    set: vi.fn(async (items: Record<string, unknown>) => {
      if (fromRetiredWorker()) return;
      Object.assign(store, structuredClone(items));
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      if (fromRetiredWorker()) return;
      for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
    }),
    clear: vi.fn(async () => undefined),
    setAccessLevel: vi.fn(async () => undefined),
  });

  const sign = (id: string, body: Record<string, unknown>) => {
    const timestamp = Date.now();
    const mac = createHmac('sha256', Buffer.from(SESSION_SECRET, 'hex'))
      .update(`${id}|${timestamp}|${JSON.stringify(body)}`)
      .digest('hex');
    return { ...body, id, timestamp, mac };
  };

  const connectNative = vi.fn(() => {
    const messageHandlers: Array<(message: unknown) => void> = [];
    const disconnectHandlers: Array<() => void> = [];
    const reply = (message: Record<string, unknown>): void => {
      setTimeout(() => {
        for (const listener of [...messageHandlers]) listener(message);
      }, desktop.answerAfterMs);
    };
    const port = {
      name: 'com.agiworkforce.browser',
      onMessage: {
        addListener: vi.fn((listener: (message: unknown) => void) =>
          messageHandlers.push(listener),
        ),
        removeListener: vi.fn(),
        hasListener: vi.fn(() => false),
      },
      onDisconnect: {
        addListener: vi.fn((listener: () => void) => disconnectHandlers.push(listener)),
        removeListener: vi.fn(),
      },
      disconnect: vi.fn(),
      postMessage: vi.fn((envelope: { id: string; message: Record<string, unknown> }) => {
        if (fromRetiredWorker()) return;
        const { id, message } = envelope;
        posted.push(message);
        const answer = desktop.answer(message);
        if (answer === null) return;
        reply(
          message['type'] === 'connect'
            ? { ...sign(id, answer), session_secret: SESSION_SECRET }
            : sign(id, answer),
        );
      }),
    };
    ports.push({
      disconnect: port.disconnect,
      exit: () => {
        chromeMock.runtime.lastError = { message: 'Specified native messaging host not found.' };
        for (const listener of disconnectHandlers) listener();
        chromeMock.runtime.lastError = null;
      },
    });
    if (desktop.disconnectWith !== null) {
      const error = desktop.disconnectWith;
      setTimeout(() => {
        chromeMock.runtime.lastError = { message: error };
        for (const listener of disconnectHandlers) listener();
        chromeMock.runtime.lastError = null;
      }, 0);
    }
    return port;
  });
  const retiredPort = () => ({
    name: 'com.agiworkforce.browser',
    onMessage: event(),
    onDisconnect: event(),
    postMessage: () => undefined,
    disconnect: () => undefined,
  });

  const chromeMock = {
    runtime: {
      id: EXTENSION_ID,
      lastError: null as { message: string } | null,
      getURL: (path: string) => `chrome-extension://${EXTENSION_ID}${path}`,
      getManifest: () => ({ version: '0.0.0-test' }),
      getPlatformInfo: vi.fn(() => Promise.resolve({ os: 'mac' })),
      onMessage: {
        addListener: vi.fn((listener: (typeof messageListeners)[number]) =>
          messageListeners.push(listener),
        ),
        removeListener: vi.fn(),
        hasListener: vi.fn(() => false),
      },
      onConnect: event(),
      onInstalled: event(),
      onStartup: event(),
      onSuspend: event(),
      onSuspendCanceled: event(),
      sendMessage: vi.fn(() => Promise.resolve()),
      connectNative: () => (fromRetiredWorker() ? retiredPort() : connectNative()),
    },
    storage: {
      local: area(localStore),
      sync: area({}),
      session: area(sessionStore),
      managed: area({}),
      onChanged: event(),
    },
    tabs: {
      get: vi.fn(async (id: number) => ({ id, url: `${SITE}/form`, windowId: 1, active: true })),
      query: vi.fn(() => Promise.resolve([])),
      sendMessage: vi.fn(async (_tabId: number, message: { type?: string }) => {
        if (!page.reachable) throw new Error('Could not establish connection.');
        if (message.type === 'GET_RECORDED_ACTIONS')
          return { success: true, recording: page.recording, actions: [] };
        if (message.type === 'START_RECORDING') return { success: true, recording: true };
        return { success: true, recording: false, actions: [] };
      }),
      update: vi.fn(() => Promise.resolve()),
      onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
      onRemoved: {
        addListener: vi.fn((listener: (tabId: number) => void) =>
          tabRemovedListeners.push(listener),
        ),
        removeListener: vi.fn(),
      },
      onActivated: event(),
      onUpdated: event(),
    },
    windows: {
      get: vi.fn(() => Promise.resolve({ id: 1 })),
      getLastFocused: vi.fn(() => Promise.resolve({ id: 1 })),
      onFocusChanged: event(),
    },
    debugger: {
      attach: vi.fn(),
      detach: vi.fn(),
      sendCommand: vi.fn(),
      onDetach: event(),
      onEvent: event(),
    },
    alarms: {
      create: vi.fn((name: string, info: { periodInMinutes?: number }, callback?: () => void) => {
        if (!fromRetiredWorker()) alarms.set(name, { name, ...info });
        callback?.();
      }),
      get: vi.fn((name: string) => Promise.resolve(alarms.get(name))),
      clear: vi.fn((name: string) =>
        Promise.resolve(fromRetiredWorker() ? false : alarms.delete(name)),
      ),
      getAll: vi.fn(() => Promise.resolve([...alarms.values()])),
      onAlarm: {
        addListener: vi.fn((listener: (alarm: { name: string }) => void) =>
          alarmListeners.push(listener),
        ),
        removeListener: vi.fn(),
      },
    },
    notifications: {
      create: vi.fn(),
      clear: vi.fn(),
      onClicked: event(),
      onButtonClicked: event(),
    },
    contextMenus: {
      create: vi.fn(),
      removeAll: vi.fn((callback?: () => void) => callback?.()),
      onClicked: event(),
    },
    sidePanel: {
      setPanelBehavior: vi.fn(() => Promise.resolve()),
      open: vi.fn(() => Promise.resolve()),
    },
    commands: {
      onCommand: {
        addListener: vi.fn((listener: (command: string, tab?: unknown) => void) =>
          commandListeners.push(listener),
        ),
        removeListener: vi.fn(),
      },
    },
    action: {
      onClicked: event(),
      setBadgeText: vi.fn(),
      setBadgeBackgroundColor: vi.fn(),
      setTitle: vi.fn(),
    },
    scripting: { executeScript: vi.fn(() => Promise.resolve([])) },
    permissions: {
      contains: vi.fn(() => Promise.resolve(true)),
      request: vi.fn(() => Promise.resolve(true)),
      getAll: vi.fn(() => Promise.resolve({ origins: [] })),
      remove: vi.fn(() => Promise.resolve(true)),
    },
    i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
  };

  const liveSetTimeout = globalThis.setTimeout;
  const liveSetInterval = globalThis.setInterval;
  const liveClearInterval = globalThis.clearInterval;
  const ownedByLiveWorker = <Args extends unknown[]>(
    handler: (...args: Args) => void,
    onRetired: () => void = () => undefined,
  ) => {
    const generation = workers.generation;
    return (...args: Args): void => {
      if (generation === workers.generation) handler(...args);
      else onRetired();
    };
  };
  globalThis.setTimeout = ((
    handler: (...args: unknown[]) => void,
    delay?: number,
    ...args: unknown[]
  ) => liveSetTimeout(ownedByLiveWorker(handler), delay, ...args)) as unknown as typeof setTimeout;
  globalThis.setInterval = ((
    handler: (...args: unknown[]) => void,
    delay?: number,
    ...args: unknown[]
  ) => {
    const interval = liveSetInterval(
      ownedByLiveWorker(handler, () => liveClearInterval(interval)),
      delay,
      ...args,
    );
    return interval;
  }) as unknown as typeof setInterval;
  const retireWorkers = (): void => {
    workers.generation += 1;
  };

  // The worker signs and verifies every native envelope with real asynchronous
  // WebCrypto, which fake timers cannot see. Counting it lets a fake-time test
  // wait for that work instead of advancing the clock past it.
  const envelopeCrypto = { inFlight: 0 };
  const subtle = globalThis.crypto.subtle as unknown as Record<
    'importKey' | 'sign',
    (...args: unknown[]) => Promise<unknown>
  >;
  for (const method of ['importKey', 'sign'] as const) {
    const run = subtle[method].bind(globalThis.crypto.subtle);
    subtle[method] = (...args: unknown[]) => {
      envelopeCrypto.inFlight += 1;
      return run(...args).finally(() => {
        envelopeCrypto.inFlight -= 1;
      });
    };
  }

  Object.assign(globalThis, {
    chrome: chromeMock,
    fetch: vi.fn((input: unknown) => {
      if (String(input).startsWith('http://localhost:8787')) {
        bridge.asked += 1;
        if (bridge.held) return bridge.held;
        if (bridge.listening) return Promise.resolve(new Response('Not found', { status: 404 }));
      }
      return Promise.reject(new TypeError('Failed to fetch'));
    }),
  });

  return {
    EXTENSION_ID,
    SITE,
    localStore,
    sessionStore,
    posted,
    messageListeners,
    tabRemovedListeners,
    alarmListeners,
    commandListeners,
    alarms,
    bridge,
    desktop,
    page,
    ports,
    connectNative,
    notify: chromeMock.notifications.create,
    retireWorkers,
    asLiveWorker,
    envelopeCrypto,
  };
});

const PAIR_TOKEN = 'e'.repeat(64);
const OWED_TOKEN = 'f'.repeat(64);
const POLL_PICKUP_BUDGET_MS = 5 * 60_000;
const LONGER_THAN_ANY_RECONNECT_MS = 2 * NATIVE_RECONNECT_MAX_DELAY_MS;
const OPTIONS_SENDER = {
  id: harness.EXTENSION_ID,
  url: `chrome-extension://${harness.EXTENSION_ID}/src/options.html`,
  origin: `chrome-extension://${harness.EXTENSION_ID}`,
};
const PAGE_SENDER = {
  id: harness.EXTENSION_ID,
  url: `${harness.SITE}/form`,
  origin: harness.SITE,
  tab: { id: 9, url: `${harness.SITE}/form`, windowId: 1 },
};

/** Shorter than the limit of a test, so that a test that waits in vain ends with its own words. */
const SETTLED_WITHIN_MS = 15_000;

async function settled(predicate: () => boolean): Promise<void> {
  const until = performance.now() + SETTLED_WITHIN_MS;
  while (!predicate() && performance.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 5));
}

async function envelopeCryptoSettled(): Promise<void> {
  while (harness.envelopeCrypto.inFlight > 0)
    await new Promise<void>((resolve) => setImmediate(resolve));
}

// clearTimeout belongs to the same clock: without it an answered request still times out when its
// answer is being verified as the clock moves on.
function startFakeClock(): void {
  harness.asLiveWorker(() =>
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'Date'] }),
  );
}

async function advanceFakeTime(ms: number): Promise<void> {
  await harness.asLiveWorker(() => vi.advanceTimersByTimeAsync(ms));
  await envelopeCryptoSettled();
}

async function advanceUntilCounted(count: () => number, target: number): Promise<void> {
  for (let elapsed = 0; elapsed < POLL_PICKUP_BUDGET_MS && count() < target; elapsed += 1_000)
    await advanceFakeTime(1_000);
}

function clearStore(store: Record<string, unknown>): void {
  for (const key of Object.keys(store)) delete store[key];
}

async function startWorker(): Promise<void> {
  harness.messageListeners.length = 0;
  harness.tabRemovedListeners.length = 0;
  harness.alarmListeners.length = 0;
  harness.commandListeners.length = 0;
  vi.resetModules();
  await harness.asLiveWorker(() => import('../src/background'));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function dispatch(
  message: Record<string, unknown>,
  sender: Record<string, unknown> = OPTIONS_SENDER,
): Promise<Record<string, unknown>> {
  const listener = harness.messageListeners.at(-1);
  if (!listener) throw new Error('background did not register a runtime message listener');
  return new Promise((resolve) => {
    harness.asLiveWorker(() =>
      listener(message, sender, (response) => resolve((response ?? {}) as Record<string, unknown>)),
    );
  });
}

function postedTypes(): unknown[] {
  return harness.posted.map((message) => message['type']);
}

beforeEach(() => {
  harness.retireWorkers();
  clearStore(harness.localStore);
  clearStore(harness.sessionStore);
  harness.posted.length = 0;
  harness.ports.length = 0;
  harness.connectNative.mockClear();
  harness.desktop.answer = (message) =>
    message['type'] === NATIVE_BROWSER_POLL_MESSAGE ? null : { success: true };
  harness.desktop.disconnectWith = null;
  harness.desktop.answerAfterMs = 0;
  harness.notify.mockClear();
  harness.page.recording = true;
  harness.page.reachable = true;
  harness.alarms.clear();
  harness.bridge.listening = false;
  harness.bridge.asked = 0;
  harness.bridge.held = null;
});

afterEach(async () => {
  vi.useRealTimers();
  for (const port of harness.ports) harness.asLiveWorker(port.exit);
  await new Promise((resolve) => setTimeout(resolve, 20));
});

describe('a profile proves its pairing before it runs Desktop work', () => {
  it('never opens the native host from a profile with no pairing record', async () => {
    harness.localStore['connectedToDesktop'] = true;
    await startWorker();

    const reconnect = await dispatch({ type: 'RECONNECT_NATIVE' });

    expect(reconnect['nativeConnected']).toBe(false);
    expect(harness.connectNative).not.toHaveBeenCalled();
    expect(harness.posted).toHaveLength(0);
  });

  it('sends the stored pair token in connect and then polls for work', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = (message) =>
      message['type'] === NATIVE_BROWSER_POLL_MESSAGE ? null : { success: true };
    await startWorker();
    await settled(() => postedTypes().includes(NATIVE_BROWSER_POLL_MESSAGE));

    expect(harness.posted[0]).toMatchObject({ type: 'connect', pair_token: PAIR_TOKEN });
    expect(postedTypes()).toContain(NATIVE_BROWSER_POLL_MESSAGE);
  });

  it('drops a pairing Desktop no longer recognizes instead of retrying it', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = (message) =>
      message['type'] === 'connect'
        ? { success: false, code: 'pairing-rejected', error: 'Not the paired profile.' }
        : { success: true };
    await startWorker();
    await settled(() => harness.localStore['agi_paired_desktop'] === undefined);
    await advanceFakeTime(LONGER_THAN_ANY_RECONNECT_MS);

    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
    expect(harness.localStore['connectedToDesktop']).toBe(false);
    expect(harness.connectNative).toHaveBeenCalledTimes(1);
    expect(postedTypes()).not.toContain(NATIVE_BROWSER_POLL_MESSAGE);
  });
});

describe('command pickup after Desktop has been away', () => {
  it('keeps asking with backoff and picks up work once Desktop answers again', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    let desktopRunning = false;
    let polls = 0;
    harness.desktop.answer = (message) => {
      if (message['type'] !== NATIVE_BROWSER_POLL_MESSAGE) return { success: true };
      polls += 1;
      return desktopRunning ? null : { success: false, error: 'Desktop is not running.' };
    };
    await startWorker();
    await settled(() => polls >= 1);

    await advanceUntilCounted(() => polls, 3);
    const whileAway = polls;
    expect(whileAway).toBeGreaterThanOrEqual(3);
    expect(harness.localStore['agi_paired_desktop']).toMatchObject({ token: PAIR_TOKEN });
    expect(harness.ports[0]?.disconnect).not.toHaveBeenCalled();

    desktopRunning = true;
    await advanceUntilCounted(() => polls, whileAway + 1);
    expect(polls).toBeGreaterThan(whileAway);
    const resumed = polls;
    await advanceFakeTime(10_000);
    expect(polls).toBe(resumed);
  });
});

const MAINTENANCE_ALARM = 'agi-maintenance';
const DESKTOP_AWAY_MS = 3 * 60_000;
const PAIRED = { fingerprint: 'eeee', accountId: null, token: PAIR_TOKEN };

/** The host Chrome starts always runs; with Desktop closed it can only say so. */
function closeDesktop(): void {
  harness.bridge.listening = false;
  harness.desktop.answer = () => ({ success: false, error: 'Desktop is not running.' });
}

function openDesktop(): void {
  harness.bridge.listening = true;
  harness.desktop.answer = (message) =>
    message['type'] === NATIVE_BROWSER_POLL_MESSAGE ? null : { success: true };
}

/** What Chrome does each minute, and only while the extension keeps the alarm set. */
async function minutePasses(): Promise<void> {
  await advanceFakeTime(60_000);
  if (harness.alarms.has(MAINTENANCE_ALARM))
    harness.asLiveWorker(() => harness.alarmListeners.at(-1)?.({ name: MAINTENANCE_ALARM }));
  await advanceFakeTime(1_000);
}

async function pairedWorkerWithDesktopAway(): Promise<void> {
  startFakeClock();
  harness.localStore['connectedToDesktop'] = true;
  harness.localStore['agi_paired_desktop'] = { ...PAIRED };
  harness.localStore['agi_site_allowlist'] = [harness.SITE];
  closeDesktop();
  await startWorker();
  for (let gone = 0; gone < DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);
}

const isPolling = (): boolean => postedTypes().includes(NATIVE_BROWSER_POLL_MESSAGE);

describe('a paired Desktop that was away comes back by itself', () => {
  it('is connected again within a minute of being opened, with no action from the person', async () => {
    await pairedWorkerWithDesktopAway();
    expect(isPolling()).toBe(false);

    openDesktop();
    await minutePasses();
    await settled(isPolling);

    expect(isPolling()).toBe(true);
    await minutePasses();
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(false);
  });

  it('starts no host process while Desktop stays closed, also in new workers and for pages', async () => {
    await pairedWorkerWithDesktopAway();
    const quickAttempts = harness.connectNative.mock.calls.length;
    expect(quickAttempts).toBeGreaterThan(1);

    for (let minute = 0; minute < 5; minute += 1) {
      await minutePasses();
      await startWorker();
      expect(await dispatch({ type: 'GET_CONNECTION_STATUS' }, PAGE_SENDER)).toMatchObject({
        success: true,
        nativeConnected: false,
      });
      await advanceFakeTime(1_000);
    }

    expect(harness.connectNative).toHaveBeenCalledTimes(quickAttempts);
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(true);
    openDesktop();
    await minutePasses();
    await settled(isPolling);
    expect(isPolling()).toBe(true);
  });

  it('asks another program on that port for Desktop at most twice a minute', async () => {
    await pairedWorkerWithDesktopAway();
    const quickAttempts = harness.connectNative.mock.calls.length;
    harness.bridge.listening = true;

    for (let load = 0; load < 20; load += 1) {
      await dispatch({ type: 'GET_CONNECTION_STATUS' }, PAGE_SENDER);
      await advanceFakeTime(1_000);
    }

    expect(harness.connectNative).toHaveBeenCalledTimes(quickAttempts + 1);
  });

  it('asks another program on that port less and less, also in new workers', async () => {
    await pairedWorkerWithDesktopAway();
    const quickAttempts = harness.connectNative.mock.calls.length;
    harness.bridge.listening = true;

    for (let minute = 0; minute < 60; minute += 1) {
      await minutePasses();
      if (minute % 10 === 0) await startWorker();
    }

    const asked = harness.connectNative.mock.calls.length - quickAttempts;
    expect(asked).toBeGreaterThan(1);
    expect(asked).toBeLessThanOrEqual(10);

    harness.bridge.listening = false;
    await minutePasses();
    openDesktop();
    harness.posted.length = 0;
    await minutePasses();
    await settled(isPolling);
    expect(isPolling()).toBe(true);
  });

  it('answers what the connection is while a port that never answers is asked', async () => {
    await pairedWorkerWithDesktopAway();
    let release = (): void => undefined;
    harness.bridge.held = new Promise((_resolve, reject) => {
      release = () => reject(new Error('timed out'));
    });
    const asked = harness.bridge.asked;
    let answer: Record<string, unknown> | null = null;

    void dispatch({ type: 'GET_CONNECTION_STATUS' }).then((response) => (answer = response));
    await settled(() => harness.bridge.asked > asked);
    await advanceFakeTime(100);
    const answeredWhileAsking = answer;
    release();

    expect(answeredWhileAsking).toMatchObject({ success: true, nativeConnected: false });
  });

  it('is still tried now and then when its port cannot be asked', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();
    harness.bridge.listening = false;

    for (let minute = 0; minute < 16 && !isPolling(); minute += 1) await minutePasses();
    await settled(isPolling);

    expect(isPolling()).toBe(true);
  });

  it('keeps its place when Chrome stops the worker between two quick attempts', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = { ...PAIRED };
    closeDesktop();
    await startWorker();
    await settled(() => harness.connectNative.mock.calls.length > 0);
    for (let second = 0; second < 8; second += 1) await advanceFakeTime(1_000);

    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(true);
    const progress = harness.sessionStore['agi_native_reconnect'] as { attempt: number };
    expect(progress.attempt).toBeGreaterThan(1);
  });

  it('gives a new worker only the quick attempts that are left', async () => {
    harness.sessionStore['agi_native_reconnect'] = { attempt: 6, lastAttemptAt: 0 };
    await pairedWorkerWithDesktopAway();

    expect(harness.connectNative).toHaveBeenCalledTimes(2);
  });

  it('lets go of an open connection when Desktop stays away, and takes it up again', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = { ...PAIRED };
    openDesktop();
    harness.desktop.answer = (message) =>
      message['type'] === NATIVE_BROWSER_POLL_MESSAGE
        ? { success: false, error: 'Desktop is not running.' }
        : { success: true };
    harness.bridge.listening = false;
    await startWorker();
    await settled(isPolling);
    const opened = harness.connectNative.mock.calls.length;

    for (let gone = 0; gone < 2 * DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);

    expect(harness.ports.at(-1)?.disconnect).toHaveBeenCalled();
    await minutePasses();
    expect(harness.connectNative).toHaveBeenCalledTimes(opened);
    expect(await dispatch({ type: 'GET_CONNECTION_STATUS' })).toMatchObject({
      nativeConnected: false,
    });
    harness.posted.length = 0;
    openDesktop();
    await minutePasses();
    await settled(isPolling);
    expect(isPolling()).toBe(true);
  });
});

describe('an open connection whose polls fail while something answers on the port', () => {
  it('is let go when that program is not Desktop', async () => {
    let quit = false;
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = { ...PAIRED };
    harness.bridge.listening = true;
    harness.desktop.answer = (message) => {
      if (message['type'] === NATIVE_BROWSER_POLL_MESSAGE) quit = true;
      return quit ? { success: false, error: 'Desktop is not running.' } : { success: true };
    };
    await startWorker();
    await settled(isPolling);

    for (let gone = 0; gone < DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);

    expect(harness.ports[0]?.disconnect).toHaveBeenCalled();
    expect(await dispatch({ type: 'GET_CONNECTION_STATUS' })).toMatchObject({
      nativeConnected: false,
    });
  });

  it('is kept when Desktop itself answers and only refuses the polls', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = { ...PAIRED };
    harness.bridge.listening = true;
    harness.desktop.answer = (message) =>
      message['type'] === NATIVE_BROWSER_POLL_MESSAGE
        ? { success: false, error: 'The command protocols do not match.' }
        : { success: true };
    await startWorker();
    await settled(isPolling);

    for (let gone = 0; gone < 5 * DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);

    expect(harness.ports[0]?.disconnect).not.toHaveBeenCalled();
    expect(harness.connectNative).toHaveBeenCalledTimes(1);
  });
});

describe('work that needs Desktop does not wait for the next attempt', () => {
  const HANDOFF_ID = 'ctx_desktop_back_1';
  const holdSelection = (): void => {
    harness.sessionStore[CONTEXT_HANDOFF_STORAGE_KEY] = createSelectionContextHandoff({
      selectedText: 'Quarterly numbers',
      pageUrl: 'https://recorded.example/form',
      tabId: 9,
      id: HANDOFF_ID,
    });
  };
  const approve = () => dispatch({ type: 'APPROVE_CONTEXT_HANDOFF', handoffId: HANDOFF_ID });
  const sentSelections = (): number =>
    postedTypes().filter((type) => type === NATIVE_SELECTED_TEXT_MESSAGE).length;

  it('sends a selection at once when Desktop is open again', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();
    holdSelection();

    expect(await approve()).toMatchObject({ success: true });
    expect(sentSelections()).toBe(1);
  });

  it('sends it once when the button is pressed twice while the connection is made', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();
    holdSelection();

    const answers = await Promise.all([approve(), approve()]);

    expect(answers.filter((answer) => answer['success'] === true)).toHaveLength(1);
    expect(sentSelections()).toBe(1);
  });

  it('keeps the selection when Desktop is still closed', async () => {
    await pairedWorkerWithDesktopAway();
    holdSelection();

    expect(await approve()).toMatchObject({ success: false, consumed: false });
    expect(harness.sessionStore[CONTEXT_HANDOFF_STORAGE_KEY]).toMatchObject({ id: HANDOFF_ID });
    expect(sentSelections()).toBe(0);
  });

  it('waits for a handshake that is already under way', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = { ...PAIRED };
    openDesktop();
    holdSelection();
    await startWorker();

    expect(await approve()).toMatchObject({ success: true });
    expect(harness.connectNative).toHaveBeenCalledTimes(1);
  });

  it('opens the connection for the page screenshot shortcut', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();

    harness.asLiveWorker(() => harness.commandListeners.at(-1)?.('capture_page'));
    await settled(isPolling);

    expect(isPolling()).toBe(true);
  });
});

describe('work that needs Desktop while the connection is slow to make or fails', () => {
  const HANDOFF_ID = 'ctx_desktop_slow_1';
  const HOST_START_MS = 3_000;
  const pressScreenshot = (): void =>
    harness.asLiveWorker(() => harness.commandListeners.at(-1)?.('capture_page'));
  const said = (): string => JSON.stringify(harness.notify.mock.calls);

  it('waits for a host that takes longer to start', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();
    harness.desktop.answerAfterMs = HOST_START_MS;
    harness.sessionStore[CONTEXT_HANDOFF_STORAGE_KEY] = createSelectionContextHandoff({
      selectedText: 'Quarterly numbers',
      pageUrl: 'https://recorded.example/form',
      tabId: 9,
      id: HANDOFF_ID,
    });

    const approved = dispatch({ type: 'APPROVE_CONTEXT_HANDOFF', handoffId: HANDOFF_ID });
    for (let second = 0; second < 12; second += 1) await advanceFakeTime(1_000);

    expect(await approved).toMatchObject({ success: true });
  });

  it('waits for it with the screenshot shortcut too', async () => {
    await pairedWorkerWithDesktopAway();
    openDesktop();
    harness.desktop.answerAfterMs = HOST_START_MS;

    pressScreenshot();
    for (let second = 0; second < 12; second += 1) await advanceFakeTime(1_000);

    expect(isPolling()).toBe(true);
    expect(said()).not.toContain('AGI Desktop');
  });

  it('says at once that a paired Desktop did not answer, not to install it', async () => {
    await pairedWorkerWithDesktopAway();
    const from = Date.now();

    pressScreenshot();
    await settled(() => harness.notify.mock.calls.length > 0);

    expect(Date.now() - from).toBeLessThan(1_500);
    expect(said()).toContain("didn't answer");
    expect(said()).not.toContain('Install');
  });

  it('says to pair it when it is not paired', async () => {
    startFakeClock();
    await startWorker();

    pressScreenshot();
    await settled(() => harness.notify.mock.calls.length > 0);

    expect(said()).toContain(
      'Page capture needs AGI Desktop. Pair it in the extension options, then try again.',
    );
  });
});

/** What the settings page does once Desktop took the code; here Desktop never answers after that. */
async function pairingWhoseFirstAttemptsFail(): Promise<void> {
  startFakeClock();
  closeDesktop();
  await startWorker();
  harness.localStore['agi_paired_desktop'] = { ...PAIRED };
  void dispatch({ type: 'RECONNECT_NATIVE' });
  for (let gone = 0; gone < DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);
}

/** Chrome keeps local storage through a restart, and neither session storage nor every alarm. */
async function browserRestarts(): Promise<void> {
  clearStore(harness.sessionStore);
  harness.alarms.clear();
  await startWorker();
}

describe('a pairing whose first attempts all fail', () => {
  const isConnected = async (): Promise<unknown> =>
    (await dispatch({ type: 'GET_CONNECTION_STATUS' }))['nativeConnected'];

  it('is connected within a minute once Desktop answers, with nobody pressing Reconnect', async () => {
    await pairingWhoseFirstAttemptsFail();
    const quickAttempts = harness.connectNative.mock.calls.length;
    expect(quickAttempts).toBe(NATIVE_RECONNECT_MAX_ATTEMPTS);
    for (let minute = 0; minute < 3; minute += 1) await minutePasses();
    expect(harness.connectNative).toHaveBeenCalledTimes(quickAttempts);

    openDesktop();
    await minutePasses();
    await settled(isPolling);

    expect(isPolling()).toBe(true);
    expect(await isConnected()).toBe(true);
  });

  it('is still waited for by a new worker, which starts no host while Desktop is closed', async () => {
    await pairingWhoseFirstAttemptsFail();
    const quickAttempts = harness.connectNative.mock.calls.length;

    await startWorker();
    for (let minute = 0; minute < 3; minute += 1) await minutePasses();

    expect(harness.connectNative).toHaveBeenCalledTimes(quickAttempts);
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(true);
    openDesktop();
    await minutePasses();
    await settled(isPolling);
    expect(isPolling()).toBe(true);
  });

  it('is taken up again after the browser restarts, first quickly and then by the minute', async () => {
    await pairingWhoseFirstAttemptsFail();
    harness.connectNative.mockClear();

    await browserRestarts();
    for (let gone = 0; gone < DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);
    for (let minute = 0; minute < 3; minute += 1) await minutePasses();
    expect(harness.connectNative).toHaveBeenCalledTimes(NATIVE_RECONNECT_MAX_ATTEMPTS);

    openDesktop();
    await minutePasses();
    await settled(isPolling);
    expect(isPolling()).toBe(true);
  });

  it('connects at once when Desktop is open as the browser starts', async () => {
    await pairingWhoseFirstAttemptsFail();
    openDesktop();

    await browserRestarts();
    await settled(isPolling);

    expect(isPolling()).toBe(true);
  });

  it('is never said to be connected before Desktop has answered', async () => {
    await pairingWhoseFirstAttemptsFail();

    expect(await dispatch({ type: 'GET_CONNECTION_STATUS' })).toMatchObject({
      nativeConnected: false,
      connectionStatus: 'disconnected',
    });
    expect(harness.localStore['connectedToDesktop']).not.toBe(true);
  });
});

describe('an unpair that could not be recorded, so the pairing was kept', () => {
  const PENDING_KEY = 'agi_pending_desktop_revocation';

  async function unpairThatIsKept(): Promise<void> {
    await pairedWorkerWithDesktopAway();
    const write = chrome.storage.local.set;
    chrome.storage.local.set = (async (items: Record<string, unknown>) => {
      if (PENDING_KEY in items) throw new Error('The disk is full.');
      await write(items);
    }) as typeof write;
    try {
      const answer = await dispatch({ type: 'UNPAIR_NATIVE' });
      expect(answer).toMatchObject({ success: false });
      expect(answer['revocationOwed']).not.toBe(true);
    } finally {
      chrome.storage.local.set = write;
    }
    expect(harness.localStore['agi_paired_desktop']).toMatchObject({ token: PAIR_TOKEN });
    openDesktop();
    harness.connectNative.mockClear();
  }

  it('is not connected again by itself, also after the browser restarts', async () => {
    await unpairThatIsKept();

    for (let minute = 0; minute < 3; minute += 1) await minutePasses();
    await browserRestarts();
    for (let minute = 0; minute < 3; minute += 1) await minutePasses();

    expect(harness.connectNative).not.toHaveBeenCalled();
  });

  it('is waited for again once the person asks for the connection', async () => {
    await unpairThatIsKept();
    closeDesktop();
    void dispatch({ type: 'RECONNECT_NATIVE' });
    for (let gone = 0; gone < DESKTOP_AWAY_MS; gone += 1_000) await advanceFakeTime(1_000);

    openDesktop();
    await minutePasses();
    await settled(isPolling);

    expect(isPolling()).toBe(true);
  });
});

describe.each([
  ['a Desktop that was connected before', pairedWorkerWithDesktopAway],
  ['a Desktop that never answered yet', pairingWhoseFirstAttemptsFail],
])('what ends the wait for %s', (_name, startWaiting) => {
  const attemptsAfter = async (stop: () => Promise<unknown>): Promise<number> => {
    await startWaiting();
    await stop();
    const before = harness.connectNative.mock.calls.length;
    openDesktop();
    for (let minute = 0; minute < 3; minute += 1) await minutePasses();
    await startWorker();
    await advanceFakeTime(1_000);
    return harness.connectNative.mock.calls.length - before;
  };

  it('a host that is gone for good', async () => {
    const attempts = await attemptsAfter(async () => {
      harness.bridge.listening = true;
      harness.desktop.answer = () => null;
      harness.desktop.disconnectWith = 'Specified native messaging host not found.';
      await minutePasses();
      await settled(() => harness.localStore['agi_paired_desktop'] === undefined);
      harness.desktop.disconnectWith = null;
    });

    expect(attempts).toBe(0);
    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(false);
  });

  it('a pairing Desktop no longer holds', async () => {
    const attempts = await attemptsAfter(async () => {
      harness.bridge.listening = true;
      harness.desktop.answer = () => ({ success: false, code: 'pairing-rejected', error: 'No.' });
      await minutePasses();
      await settled(() => harness.localStore['agi_paired_desktop'] === undefined);
    });

    expect(attempts).toBe(0);
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(false);
  });

  it('an unpair, which is delivered and never turned into a connection', async () => {
    await attemptsAfter(async () => {
      expect(await dispatch({ type: 'UNPAIR_NATIVE' })).toMatchObject({ revocationOwed: true });
    });
    await settled(() => harness.localStore['agi_pending_desktop_revocation'] === undefined);

    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
    expect(harness.localStore['agi_pending_desktop_revocation']).toBeUndefined();
    expect(isPolling()).toBe(false);
    expect(harness.alarms.has(MAINTENANCE_ALARM)).toBe(false);
  });
});

describe('a pairing Desktop removes while this browser is connected', () => {
  it('is dropped here at once, the port is closed and nothing polls again', async () => {
    startFakeClock();
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    let polls = 0;
    harness.desktop.answer = (message) => {
      if (message['type'] !== NATIVE_BROWSER_POLL_MESSAGE) return { success: true };
      polls += 1;
      return {
        success: false,
        code: 'pairing-rejected',
        error: 'This browser profile is not the one paired with Desktop.',
      };
    };
    await startWorker();
    await settled(() => harness.localStore['agi_paired_desktop'] === undefined);

    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
    expect(harness.localStore['connectedToDesktop']).toBe(false);
    expect(harness.ports[0]?.disconnect).toHaveBeenCalled();
    const afterRelease = polls;
    for (let step = 0; step < 4; step += 1) await advanceFakeTime(61_000);
    expect(polls).toBe(afterRelease);
    expect(harness.connectNative).toHaveBeenCalledTimes(1);
  });
});

describe('a refusal of an older pairing never removes a newer one', () => {
  const NEWER = {
    fingerprint: 'dddd',
    accountId: null,
    token: 'd'.repeat(64),
  };

  it('keeps a pairing stored while the old connection was being refused, and reconnects with it', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    let polls = 0;
    harness.desktop.answer = (message) => {
      if (message['type'] !== NATIVE_BROWSER_POLL_MESSAGE) return { success: true };
      polls += 1;
      if (polls > 1) return null;
      harness.localStore['agi_paired_desktop'] = { ...NEWER };
      return { success: false, code: 'pairing-rejected', error: 'Not the paired profile.' };
    };
    await startWorker();
    await settled(() => harness.connectNative.mock.calls.length >= 2);
    await settled(() => polls >= 2);

    expect(harness.localStore['agi_paired_desktop']).toEqual(NEWER);
    expect(harness.ports[0]?.disconnect).toHaveBeenCalled();
    const connects = harness.posted.filter((message) => message['type'] === 'connect');
    expect(connects.at(-1)).toMatchObject({ pair_token: NEWER.token });
  });

  it('keeps a newer pairing when the refused handshake used the older token', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    let connects = 0;
    harness.desktop.answer = (message) => {
      if (message['type'] === NATIVE_BROWSER_POLL_MESSAGE) return null;
      if (message['type'] !== 'connect') return { success: true };
      connects += 1;
      if (connects > 1) return { success: true };
      harness.localStore['agi_paired_desktop'] = { ...NEWER };
      return { success: false, code: 'pairing-rejected', error: 'Not the paired profile.' };
    };
    await startWorker();
    await settled(() => {
      const progress = harness.sessionStore['agi_native_reconnect'] as { attempt: number };
      return progress?.attempt > 0;
    });

    expect(harness.localStore['agi_paired_desktop']).toEqual(NEWER);
    expect(harness.localStore['connectedToDesktop']).not.toBe(false);
  });
});

describe('an unpair Desktop could not hear is finished later', () => {
  it('records the unpair as owed with the token when Desktop is closed', async () => {
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = (message) =>
      message['type'] === 'connect'
        ? { success: false, error: 'Desktop is not running.' }
        : { success: true };
    await startWorker();

    const receipt = await dispatch({ type: 'UNPAIR_NATIVE' });

    expect(receipt).toMatchObject({ success: false, revocationOwed: true });
    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
    expect(harness.localStore['agi_pending_desktop_revocation']).toMatchObject({
      token: PAIR_TOKEN,
    });
  });

  it('owes the unpair when Desktop answered that it could not save it', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = (message) => {
      if (message['type'] === NATIVE_BROWSER_POLL_MESSAGE) return null;
      return message['type'] === NATIVE_BROWSER_UNPAIR_MESSAGE
        ? { success: false, error: 'The change could not be saved, so it is still paired.' }
        : { success: true };
    };
    await startWorker();
    await settled(() => postedTypes().includes(NATIVE_BROWSER_POLL_MESSAGE));

    const receipt = await dispatch({ type: 'UNPAIR_NATIVE' });

    expect(postedTypes()).toContain(NATIVE_BROWSER_UNPAIR_MESSAGE);
    expect(receipt).toMatchObject({ success: false, revocationOwed: true });
    expect(harness.localStore['agi_pending_desktop_revocation']).toMatchObject({
      token: PAIR_TOKEN,
    });
  });

  it('blames no unreachable Desktop when the pairing is kept because the debt was not stored', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = (message) => {
      if (message['type'] === NATIVE_BROWSER_POLL_MESSAGE) return null;
      return { success: message['type'] !== NATIVE_BROWSER_UNPAIR_MESSAGE };
    };
    await startWorker();
    await settled(() => postedTypes().includes(NATIVE_BROWSER_POLL_MESSAGE));
    const set = chrome.storage.local.set as unknown as ReturnType<typeof vi.fn>;
    const store = set.getMockImplementation()!;
    set.mockImplementation(async (items: Record<string, unknown>) => {
      if ('agi_pending_desktop_revocation' in items) throw new Error('quota');
      return store(items);
    });

    const receipt = await dispatch({ type: 'UNPAIR_NATIVE' });
    set.mockImplementation(store);

    expect(receipt['error']).toBe("Desktop hasn't removed the pairing. Try again.");
    expect(harness.localStore['agi_paired_desktop']).toBeDefined();
  });

  it('delivers the owed unpair on a later worker start, with no action from the user', async () => {
    startFakeClock();
    harness.localStore['agi_pending_desktop_revocation'] = { id: 'owed-1', token: OWED_TOKEN };
    harness.desktop.answer = (message) =>
      message['type'] === 'connect'
        ? { success: false, error: 'Desktop is not running.' }
        : { success: true };
    await startWorker();
    await settled(() => harness.connectNative.mock.calls.length > 0);
    await advanceFakeTime(LONGER_THAN_ANY_RECONNECT_MS);
    expect(postedTypes()).not.toContain(NATIVE_BROWSER_UNPAIR_MESSAGE);
    expect(harness.connectNative).toHaveBeenCalledTimes(1);

    harness.desktop.answer = (message) =>
      message['type'] === NATIVE_BROWSER_POLL_MESSAGE ? null : { success: true };
    await startWorker();
    await settled(() => harness.localStore['agi_pending_desktop_revocation'] === undefined);

    expect(postedTypes()).toContain(NATIVE_BROWSER_UNPAIR_MESSAGE);
    expect(postedTypes()).not.toContain(NATIVE_BROWSER_POLL_MESSAGE);
    expect(harness.posted.find((message) => message['type'] === 'connect')).toMatchObject({
      pair_token: OWED_TOKEN,
    });
    expect(harness.localStore['agi_pending_desktop_revocation']).toBeUndefined();
  });

  it('forgets an owed unpair once Desktop says it holds no such pairing', async () => {
    harness.localStore['agi_pending_desktop_revocation'] = { id: 'owed-2', token: OWED_TOKEN };
    harness.desktop.answer = (message) =>
      message['type'] === 'connect'
        ? { success: false, code: 'pairing-rejected', error: 'Not paired.' }
        : { success: true };
    await startWorker();
    await settled(() => harness.localStore['agi_pending_desktop_revocation'] === undefined);

    expect(harness.localStore['agi_pending_desktop_revocation']).toBeUndefined();
  });

  it('releases the pairing when Desktop has removed its host', async () => {
    harness.localStore['connectedToDesktop'] = true;
    harness.localStore['agi_paired_desktop'] = {
      fingerprint: 'eeee',
      accountId: null,
      token: PAIR_TOKEN,
    };
    harness.desktop.answer = () => null;
    harness.desktop.disconnectWith = 'Specified native messaging host not found.';
    await startWorker();
    await settled(() => harness.localStore['agi_paired_desktop'] === undefined);

    expect(harness.localStore['agi_paired_desktop']).toBeUndefined();
  });
});

describe('a recording lives in the worker, so a new page cannot take it away', () => {
  beforeEach(() => {
    harness.localStore['agi_site_allowlist'] = [harness.SITE];
  });

  it('refuses to start a recording after approval is removed', async () => {
    harness.localStore['agi_site_allowlist'] = [];
    await startWorker();
    expect(await dispatch({ type: 'START_RECORDING', tabId: 9 })).toMatchObject({
      success: false,
      error: expect.stringContaining('Approve this site'),
    });
  });

  it('keeps the steps recorded before a page load and says the recording stopped there', async () => {
    await startWorker();
    expect(await dispatch({ type: 'START_RECORDING', tabId: 9 })).toMatchObject({
      success: true,
    });
    for (const selector of ['#name', '#next']) {
      expect(
        await dispatch(
          { type: 'RECORDING_ACTION', action: { type: 'click', selector, timestamp: 1 } },
          PAGE_SENDER,
        ),
      ).toMatchObject({ success: true, recording: true });
    }

    harness.page.recording = false;
    const polled = await dispatch({ type: 'GET_RECORDED_ACTIONS', tabId: 9 });

    expect(polled).toMatchObject({ success: true, recording: false, stoppedBy: 'navigation' });
    expect((polled['actions'] as Array<{ selector: string }>).map((a) => a.selector)).toEqual([
      '#name',
      '#next',
    ]);
    expect(
      await dispatch(
        { type: 'RECORDING_ACTION', action: { type: 'click', selector: '#late', timestamp: 2 } },
        PAGE_SENDER,
      ),
    ).toMatchObject({ recording: false });
    const stopped = await dispatch({ type: 'STOP_RECORDING', tabId: 9 });
    expect(stopped).toMatchObject({ stoppedBy: 'navigation' });
    expect(stopped['actions']).toHaveLength(2);
  });

  it('takes no step from a page on another site than the one being recorded', async () => {
    await startWorker();
    await dispatch({ type: 'START_RECORDING', tabId: 9 });
    const elsewhere = {
      ...PAGE_SENDER,
      url: 'https://other.example/x',
      origin: 'https://other.example',
      tab: { ...PAGE_SENDER.tab, url: 'https://other.example/x' },
    };
    harness.localStore['agi_site_allowlist'] = [harness.SITE, 'https://other.example'];

    await dispatch(
      { type: 'RECORDING_ACTION', action: { type: 'click', selector: '#x', timestamp: 1 } },
      elsewhere,
    );

    expect((await dispatch({ type: 'GET_RECORDED_ACTIONS', tabId: 9 }))['actions']).toEqual([]);
  });
});
