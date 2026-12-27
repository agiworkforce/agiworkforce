/**
 * The three browser capabilities the side panel and the computer-use runner
 * share: downloads, console capture and network capture. Each one reaches a
 * real page, so the cases that matter are the refusals, what is redacted before
 * anything is stored, and that a watch and a per-action attach cannot tear each
 * other down.
 *
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { packagedManifest } from './fixtures/packaged-manifest';

const SITE = 'https://allowed.example';
const OTHER = 'https://other.example';
const TAB_ID = 31;

const store: Record<string, unknown> = {};
const sessionStore: Record<string, unknown> = {};
const grantedOrigins = new Set<string>();
const tabs = new Map<number, { id: number; url: string }>();

const debuggerCalls = { attach: 0, detach: 0 };
const sentCommands: Array<{ tabId: number | undefined; method: string }> = [];
type DebuggerEventListener = (source: { tabId?: number }, method: string, params: unknown) => void;
const debuggerEventHandlers: DebuggerEventListener[] = [];

function areaFor(backing: Record<string, unknown>) {
  return {
    get: vi.fn((keys?: unknown) => {
      if (typeof keys === 'string') return Promise.resolve({ [keys]: backing[keys] });
      if (Array.isArray(keys)) {
        return Promise.resolve(Object.fromEntries(keys.map((key) => [key, backing[key]])));
      }
      return Promise.resolve({ ...backing });
    }),
    set: vi.fn((items: Record<string, unknown>) => {
      Object.assign(backing, items);
      return Promise.resolve();
    }),
  };
}

vi.stubGlobal('chrome', {
  runtime: { id: 'browser-tools-test', lastError: undefined, getManifest: packagedManifest },
  storage: { local: areaFor(store), session: areaFor(sessionStore) },
  permissions: {
    contains: vi.fn((permissions: { origins?: string[] }) =>
      Promise.resolve((permissions.origins ?? []).every((p) => grantedOrigins.has(p))),
    ),
    request: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(() => Promise.resolve(true)),
  },
  tabs: {
    get: vi.fn((tabId: number) => {
      const tab = tabs.get(tabId);
      return tab ? Promise.resolve(tab) : Promise.reject(new Error('no tab'));
    }),
  },
  downloads: {
    download: vi.fn(() => Promise.resolve(900)),
    search: vi.fn(() => Promise.resolve([])),
    show: vi.fn(),
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
    cancel: vi.fn(() => Promise.resolve()),
    removeFile: vi.fn(() => Promise.resolve()),
    erase: vi.fn(() => Promise.resolve([])),
  },
  debugger: {
    attach: vi.fn((_target: unknown, _version: string, callback: () => void) => {
      debuggerCalls.attach += 1;
      callback();
    }),
    detach: vi.fn((_target: unknown, callback: () => void) => {
      debuggerCalls.detach += 1;
      callback();
    }),
    sendCommand: vi.fn(
      (
        target: { tabId?: number },
        method: string,
        _params: unknown,
        callback: (result: unknown) => void,
      ) => {
        sentCommands.push({ tabId: target.tabId, method });
        callback({});
      },
    ),
    onDetach: { addListener: vi.fn() },
    onEvent: {
      addListener: vi.fn((handler: DebuggerEventListener) => {
        debuggerEventHandlers.push(handler);
      }),
    },
  },
});

const { authorizeBrowserToolTab } = await import('../src/features/browser-tools/tabAuthority');
const {
  resolveDownloadUrl,
  startBrowserToolDownload,
  listSessionDownloads,
  revealDownload,
  watchDownloadsStartedBy,
} = await import('../src/features/browser-tools/downloads');
const { recordConsoleEvent, readConsoleEntries, clearConsoleEntries, formatConsoleEntries } =
  await import('../src/features/browser-tools/consoleCapture');
const {
  recordNetworkEvent,
  readNetworkEntries,
  clearNetworkEntries,
  summarizeRequestUrl,
  NETWORK_URL_MAX_CHARS,
} = await import('../src/features/browser-tools/networkCapture');
const {
  startPageWatch,
  stopPageWatch,
  isPageWatchActive,
  forgetPageWatchTab,
  getPageWatch,
  suspendPageWatchForNavigation,
  resumePageWatchAfterNavigation,
} = await import('../src/features/browser-tools/pageWatch');
const { acquireDebugger, releaseDebugger } =
  await import('../src/features/computer-use/debuggerSession');
const { MESSAGE_POLICY } = await import('../src/background/policy');

function approveSite(): void {
  store['agi_site_allowlist'] = [SITE];
  store['agi_cu_browser_control_consent'] = [SITE];
  grantedOrigins.add(`${SITE}/*`);
}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  for (const key of Object.keys(sessionStore)) delete sessionStore[key];
  grantedOrigins.clear();
  tabs.clear();
  tabs.set(TAB_ID, { id: TAB_ID, url: `${SITE}/article` });
  debuggerCalls.attach = 0;
  debuggerCalls.detach = 0;
  sentCommands.length = 0;
  clearConsoleEntries(TAB_ID);
  clearNetworkEntries(TAB_ID);
  forgetPageWatchTab(TAB_ID);
});

describe('browser-tool permission gate', () => {
  it('refuses a tab whose origin is not on the approved-site list', async () => {
    await expect(authorizeBrowserToolTab(TAB_ID, { task: undefined })).rejects.toThrow(
      /approved-sites list/,
    );
  });

  it('refuses an approved site that has not granted full browser control', async () => {
    store['agi_site_allowlist'] = [SITE];
    await expect(authorizeBrowserToolTab(TAB_ID, { task: undefined })).rejects.toThrow(
      /has not been granted full Chrome DevTools Protocol control/,
    );
  });

  it('refuses an approved, consented origin that Chrome has not granted host access to', async () => {
    store['agi_site_allowlist'] = [SITE];
    store['agi_cu_browser_control_consent'] = [SITE];
    await expect(authorizeBrowserToolTab(TAB_ID, { task: undefined })).rejects.toThrow(
      /DevTools Protocol control/,
    );
  });

  it('reads the origin from the tab at call time, not from the caller', async () => {
    approveSite();
    tabs.set(TAB_ID, { id: TAB_ID, url: `${OTHER}/moved-here` });
    await expect(authorizeBrowserToolTab(TAB_ID, { task: undefined })).rejects.toThrow(
      /approved-sites list/,
    );
  });

  it('admits an approved, consented, host-granted tab', async () => {
    approveSite();
    await expect(authorizeBrowserToolTab(TAB_ID, { task: undefined })).resolves.toMatchObject({
      origin: SITE,
    });
  });

  it('gates all three new message types to extension pages only', () => {
    for (const type of [
      'START_DOWNLOAD',
      'LIST_DOWNLOADS',
      'REVEAL_DOWNLOAD',
      'SET_PAGE_WATCH',
      'READ_PAGE_CONSOLE',
      'READ_PAGE_NETWORK',
    ]) {
      expect(MESSAGE_POLICY[type]?.senderClass, type).toBe('extension-page-only');
    }
  });
});

describe('downloads', () => {
  it('refuses a destination that is neither the page origin nor allowlisted', async () => {
    approveSite();
    await expect(
      resolveDownloadUrl(`${OTHER}/payload.exe`, `${SITE}/article`, { task: undefined }),
    ).rejects.toThrow(/approved-sites list/);
  });

  it('refuses a non-http scheme', async () => {
    approveSite();
    await expect(
      resolveDownloadUrl('file:///etc/passwd', `${SITE}/article`, { task: undefined }),
    ).rejects.toThrow(/only http and https/);
  });

  it('resolves a relative path against the page it was invoked from', async () => {
    approveSite();
    await expect(
      resolveDownloadUrl('/files/report.pdf', `${SITE}/article`, { task: undefined }),
    ).resolves.toBe(`${SITE}/files/report.pdf`);
  });

  it('refuses to start before the gate passes, and never calls Chrome', async () => {
    await expect(
      startBrowserToolDownload(TAB_ID, `${SITE}/f.pdf`, undefined, { run: { task: undefined } }),
    ).rejects.toThrow(/approved-sites list/);
    expect(chrome.downloads.download).not.toHaveBeenCalled();
  });

  it('lets Chrome choose the filename so a page cannot steer the path', async () => {
    approveSite();
    await startBrowserToolDownload(TAB_ID, `${SITE}/files/report.pdf`, undefined, {
      run: { task: undefined },
    });
    const [request] = vi.mocked(chrome.downloads.download).mock.calls.at(-1) ?? [];
    expect(request).toEqual({ url: `${SITE}/files/report.pdf`, conflictAction: 'uniquify' });
  });

  it('records the download in the session ledger', async () => {
    approveSite();
    await startBrowserToolDownload(TAB_ID, `${SITE}/files/report.pdf`, undefined, {
      run: { task: undefined },
    });
    const ledger = await listSessionDownloads();
    expect(ledger.map((entry) => entry.origin)).toContain(SITE);
  });

  it('cancels, and never deletes, a download that redirected to a blocked site', async () => {
    approveSite();
    vi.mocked(chrome.downloads.search).mockResolvedValue([
      { id: 900, finalUrl: 'https://blocked.example/payload.zip', state: 'in_progress' },
    ] as never);

    await startBrowserToolDownload(
      TAB_ID,
      `${SITE}/files/report.pdf`,
      {
        allow: [],
        deny: ['blocked.example'],
      },
      { run: { task: undefined } },
    );

    await vi.waitFor(() => expect(chrome.downloads.cancel).toHaveBeenCalledWith(900));
    expect(chrome.downloads.removeFile).not.toHaveBeenCalled();
    vi.mocked(chrome.downloads.search).mockResolvedValue([]);
  });

  it('refuses a download from a blocked address before Chrome starts it', async () => {
    approveSite();
    vi.mocked(chrome.downloads.download).mockClear();

    await expect(
      startBrowserToolDownload(
        TAB_ID,
        `${SITE}/files/report.pdf`,
        {
          allow: ['elsewhere.example'],
          deny: [],
        },
        { run: { task: undefined } },
      ),
    ).rejects.toThrow(/does not allow/);
    expect(chrome.downloads.download).not.toHaveBeenCalled();
  });

  it('holds a download a click started to the rules, and stops watching after', async () => {
    vi.mocked(chrome.downloads.search).mockResolvedValue([
      { id: 901, finalUrl: 'https://blocked.example/x.exe', state: 'in_progress' },
    ] as never);
    const stop = watchDownloadsStartedBy({ allow: [], deny: ['blocked.example'] }, async () => [
      `${SITE}/page`,
    ]);
    const [onCreated] = vi.mocked(chrome.downloads.onCreated.addListener).mock.calls.at(-1) ?? [];
    (onCreated as (item: { id: number; referrer: string }) => void)({
      id: 901,
      referrer: `${SITE}/page`,
    });

    await vi.waitFor(() => expect(chrome.downloads.cancel).toHaveBeenCalledWith(901));
    stop();
    expect(chrome.downloads.onCreated.removeListener).toHaveBeenCalledWith(onCreated);
    vi.mocked(chrome.downloads.search).mockResolvedValue([]);
  });

  it('leaves a download another page or an unknown page started alone', async () => {
    vi.mocked(chrome.downloads.search).mockResolvedValue([
      { id: 902, finalUrl: 'https://blocked.example/mine.zip', state: 'in_progress' },
      { id: 903, finalUrl: 'https://blocked.example/mine.zip', state: 'in_progress' },
    ] as never);
    vi.mocked(chrome.downloads.cancel).mockClear();
    vi.mocked(chrome.downloads.removeFile).mockClear();
    vi.mocked(chrome.downloads.erase).mockClear();
    const stop = watchDownloadsStartedBy({ allow: [], deny: ['blocked.example'] }, async () => [
      `${SITE}/page`,
    ]);
    const [onCreated] = vi.mocked(chrome.downloads.onCreated.addListener).mock.calls.at(-1) ?? [];
    const created = onCreated as (item: { id: number; referrer: string }) => void;
    created({ id: 902, referrer: 'https://elsewhere.example/tab-b' });
    created({ id: 903, referrer: '' });

    await new Promise((resolveTimer) => setTimeout(resolveTimer, 20));
    stop();
    expect(chrome.downloads.cancel).not.toHaveBeenCalled();
    expect(chrome.downloads.removeFile).not.toHaveBeenCalled();
    expect(chrome.downloads.erase).not.toHaveBeenCalled();
    vi.mocked(chrome.downloads.search).mockResolvedValue([]);
  });

  it('refuses to reveal a download AGI did not start', async () => {
    await expect(revealDownload(4242)).rejects.toThrow(/not started by AGI/);
    expect(chrome.downloads.show).not.toHaveBeenCalled();
  });
});

describe('console capture', () => {
  it('captures a console.error with its level and origin file', () => {
    recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
      type: 'error',
      timestamp: 1_000,
      args: [{ type: 'string', value: 'boom failed' }],
      stackTrace: { callFrames: [{ url: `${SITE}/app.js`, lineNumber: 11 }] },
    });
    expect(readConsoleEntries(TAB_ID)).toEqual([
      {
        at: 1_000,
        level: 'error',
        source: 'console',
        text: 'boom failed',
        url: `${SITE}/app.js`,
        line: 12,
      },
    ]);
  });

  it('captures an uncaught exception', () => {
    recordConsoleEvent(TAB_ID, 'Runtime.exceptionThrown', {
      timestamp: 2_000,
      exceptionDetails: {
        text: 'Uncaught',
        exception: { description: 'TypeError: x is not a function' },
      },
    });
    expect(readConsoleEntries(TAB_ID)[0]).toMatchObject({
      level: 'error',
      source: 'uncaught',
      text: 'TypeError: x is not a function',
    });
  });

  it('redacts a secret a page logged before it is ever buffered', () => {
    recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
      type: 'log',
      timestamp: 3_000,
      args: [
        { type: 'string', value: 'auth sk-ant-api03-ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ' },
      ],
    });
    const [entry] = readConsoleEntries(TAB_ID);
    expect(entry?.text).not.toContain('ZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ');
  });

  describe('credential-bearing source locations', () => {
    const SENTINEL = 'DAYSTAR_SENTINEL_123';
    const LEAKY = `${SITE}/app.js?access_token=${SENTINEL}&v=2#frag`;

    function expectScrubbed(): void {
      const entries = readConsoleEntries(TAB_ID);
      expect(entries).toHaveLength(1);
      expect(JSON.stringify(entries)).not.toContain(SENTINEL);
      expect(formatConsoleEntries(entries)).not.toContain(SENTINEL);
      expect(entries[0]?.url).toBe(`${SITE}/app.js?access_token=&v=2`);
      expect(entries[0]?.line).toBe(7);
    }

    it('scrubs the first stack frame of a console call', () => {
      recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
        type: 'log',
        timestamp: 1_000,
        args: [{ type: 'string', value: 'ready' }],
        stackTrace: { callFrames: [{ url: LEAKY, lineNumber: 6 }] },
      });
      expectScrubbed();
    });

    it('scrubs the url of an uncaught exception', () => {
      recordConsoleEvent(TAB_ID, 'Runtime.exceptionThrown', {
        timestamp: 1_000,
        exceptionDetails: { text: 'Uncaught', url: LEAKY, lineNumber: 6 },
      });
      expectScrubbed();
    });

    it('scrubs the stack fallback of an uncaught exception', () => {
      recordConsoleEvent(TAB_ID, 'Runtime.exceptionThrown', {
        timestamp: 1_000,
        exceptionDetails: {
          text: 'Uncaught',
          lineNumber: 6,
          stackTrace: { callFrames: [{ url: LEAKY, lineNumber: 0 }] },
        },
      });
      expectScrubbed();
    });

    it('scrubs the url of a browser log entry', () => {
      recordConsoleEvent(TAB_ID, 'Log.entryAdded', {
        entry: { level: 'error', source: 'network', text: 'blocked', url: LEAKY, lineNumber: 6 },
      });
      expectScrubbed();
    });

    it('drops userinfo and caps the length of a source location', () => {
      recordConsoleEvent(TAB_ID, 'Log.entryAdded', {
        entry: {
          level: 'info',
          text: 'loaded',
          url: `https://user:${SENTINEL}@host.example/${'a'.repeat(2_000)}.js`,
        },
      });
      const [entry] = readConsoleEntries(TAB_ID);
      expect(entry?.url).not.toContain(SENTINEL);
      expect(entry?.url?.length).toBeLessThanOrEqual(NETWORK_URL_MAX_CHARS);
    });

    it('keeps an ordinary source location intact', () => {
      recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
        type: 'log',
        timestamp: 1_000,
        args: [{ type: 'string', value: 'ready' }],
        stackTrace: { callFrames: [{ url: `${SITE}/app.js?page=2`, lineNumber: 6 }] },
      });
      expect(readConsoleEntries(TAB_ID)[0]).toMatchObject({
        url: `${SITE}/app.js?page=2`,
        line: 7,
      });
    });
  });

  it('filters by pattern and by level', () => {
    recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
      type: 'error',
      timestamp: 4_000,
      args: [{ value: 'fetch failed for /api/orders' }],
    });
    recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
      type: 'log',
      timestamp: 5_000,
      args: [{ value: 'ready' }],
    });
    expect(readConsoleEntries(TAB_ID, { level: 'error' })).toHaveLength(1);
    expect(readConsoleEntries(TAB_ID, { pattern: 'orders' })).toHaveLength(1);
    expect(readConsoleEntries(TAB_ID, { pattern: 'nothing-here' })).toHaveLength(0);
  });

  it('rejects a pattern that is not a regular expression rather than matching everything', () => {
    expect(() => readConsoleEntries(TAB_ID, { pattern: '([' })).toThrow(/valid regular expression/);
  });

  it('keeps only the most recent messages once the buffer is full', () => {
    for (let index = 0; index < 250; index += 1) {
      recordConsoleEvent(TAB_ID, 'Runtime.consoleAPICalled', {
        type: 'log',
        timestamp: 10_000 + index * 1_000,
        args: [{ value: `message ${index}` }],
      });
    }
    const entries = readConsoleEntries(TAB_ID);
    expect(entries).toHaveLength(200);
    expect(entries.at(-1)?.text).toBe('message 249');
  });
});

describe('network capture', () => {
  function sendRequest(requestId: string, url: string, type = 'XHR'): void {
    recordNetworkEvent(TAB_ID, 'Network.requestWillBeSent', {
      requestId,
      timestamp: 1,
      type,
      request: { url, method: 'GET' },
    });
  }

  it('records url, method, status, type and timing', () => {
    sendRequest('r1', `${SITE}/api/items`);
    recordNetworkEvent(TAB_ID, 'Network.responseReceived', {
      requestId: 'r1',
      type: 'XHR',
      response: { status: 200, statusText: 'OK' },
    });
    recordNetworkEvent(TAB_ID, 'Network.loadingFinished', {
      requestId: 'r1',
      timestamp: 1.25,
      encodedDataLength: 812,
    });
    expect(readNetworkEntries(TAB_ID)[0]).toMatchObject({
      method: 'GET',
      status: 200,
      resourceType: 'XHR',
      durationMs: 250,
      bytes: 812,
      url: `${SITE}/api/items`,
    });
  });

  it('records a failure with its reason', () => {
    sendRequest('r2', `${SITE}/api/down`);
    recordNetworkEvent(TAB_ID, 'Network.loadingFailed', {
      requestId: 'r2',
      timestamp: 1.1,
      errorText: 'net::ERR_CONNECTION_REFUSED',
    });
    expect(readNetworkEntries(TAB_ID, { failedOnly: true })[0]?.failure).toBe(
      'net::ERR_CONNECTION_REFUSED',
    );
  });

  it('strips credentials out of the request line before storing it', () => {
    expect(summarizeRequestUrl('https://user:pass@host.example/a?access_token=abc&page=2')).toBe(
      'https://host.example/a?access_token=&page=2',
    );
  });

  it('never stores a fragment or a body field', () => {
    sendRequest('r3', `${SITE}/page?q=shoes#section`);
    const [entry] = readNetworkEntries(TAB_ID);
    expect(entry?.url).toBe(`${SITE}/page?q=shoes`);
    expect(Object.keys(entry ?? {})).not.toContain('body');
    expect(Object.keys(entry ?? {})).not.toContain('headers');
  });

  it('filters by url pattern and resource type', () => {
    sendRequest('r4', `${SITE}/api/a`, 'Fetch');
    sendRequest('r5', `${SITE}/img/b.png`, 'Image');
    expect(readNetworkEntries(TAB_ID, { pattern: 'img' })).toHaveLength(1);
    expect(readNetworkEntries(TAB_ID, { resourceType: 'fetch' })).toHaveLength(1);
  });
});

describe('page watch lifecycle', () => {
  it('refuses to start on a tab that has not passed the gate', async () => {
    await expect(startPageWatch(TAB_ID, 'user', { task: undefined })).rejects.toThrow(
      /approved-sites list/,
    );
    expect(isPageWatchActive(TAB_ID)).toBe(false);
  });

  it('enables the console and network domains once the gate passes', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    expect(sentCommands.map((entry) => entry.method)).toEqual([
      // Sent on attach so a task's tab works while it stays in the background.
      'Emulation.setFocusEmulationEnabled',
      'Page.setWebLifecycleState',
      // Also on attach: a page's own dialog can be answered only if Page events are on when it opens.
      'Page.enable',
      // And frames from other sites, which Chrome runs out of process, are reached as child sessions.
      'Target.setAutoAttach',
      'Runtime.enable',
      'Log.enable',
      'Network.enable',
    ]);
    await stopPageWatch(TAB_ID, 'user');
  });

  it('survives a per-action attach and detach while a user watch is open', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    const detachesAfterStart = debuggerCalls.detach;

    await acquireDebugger(TAB_ID);
    await releaseDebugger(TAB_ID);

    expect(debuggerCalls.detach).toBe(detachesAfterStart);
    expect(isPageWatchActive(TAB_ID)).toBe(true);

    await stopPageWatch(TAB_ID, 'user');
    expect(debuggerCalls.detach).toBe(detachesAfterStart + 1);
    expect(isPageWatchActive(TAB_ID)).toBe(false);
  });

  it('holds the watch open until both the run and the user have let go', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'run', { task: undefined });
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    await stopPageWatch(TAB_ID, 'run');
    expect(isPageWatchActive(TAB_ID)).toBe(true);
    await stopPageWatch(TAB_ID, 'user');
    expect(isPageWatchActive(TAB_ID)).toBe(false);
  });
});

describe('page watch across a navigation', () => {
  const emitEvents = (): void => {
    for (const handler of debuggerEventHandlers) {
      handler({ tabId: TAB_ID }, 'Runtime.consoleAPICalled', {
        type: 'error',
        args: [{ type: 'string', value: 'line from the page the tab moved to' }],
      });
      handler({ tabId: TAB_ID }, 'Network.responseReceived', {
        requestId: 'nav-1',
        response: { url: `${OTHER}/private/balance`, status: 200 },
        type: 'Fetch',
      });
    }
  };

  it('drops what the previous page left behind so no row outlives its page', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    emitEvents();
    expect(readConsoleEntries(TAB_ID).length).toBeGreaterThan(0);

    suspendPageWatchForNavigation(TAB_ID);
    expect(readConsoleEntries(TAB_ID)).toHaveLength(0);
    expect(readNetworkEntries(TAB_ID)).toHaveLength(0);
    await stopPageWatch(TAB_ID, 'user');
  });

  it('records nothing between the navigation and the re-check of the new origin', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    suspendPageWatchForNavigation(TAB_ID);
    emitEvents();
    expect(readConsoleEntries(TAB_ID)).toHaveLength(0);
    expect(readNetworkEntries(TAB_ID)).toHaveLength(0);
    await stopPageWatch(TAB_ID, 'user');
  });

  it('ends the watch when the tab lands on an origin the user never approved', async () => {
    approveSite();
    await startPageWatch(TAB_ID, 'user', { task: undefined });
    const detachesBefore = debuggerCalls.detach;

    tabs.set(TAB_ID, { id: TAB_ID, url: `${OTHER}/somewhere-else` });
    suspendPageWatchForNavigation(TAB_ID);
    await resumePageWatchAfterNavigation(TAB_ID);

    expect(isPageWatchActive(TAB_ID)).toBe(false);
    expect(debuggerCalls.detach).toBe(detachesBefore + 1);
    emitEvents();
    expect(readConsoleEntries(TAB_ID)).toHaveLength(0);
    expect(readNetworkEntries(TAB_ID)).toHaveLength(0);
  });

  it('resumes on the new origin once the tab lands somewhere still approved', async () => {
    store['agi_site_allowlist'] = [SITE, OTHER];
    store['agi_cu_browser_control_consent'] = [SITE, OTHER];
    grantedOrigins.add(`${SITE}/*`);
    grantedOrigins.add(`${OTHER}/*`);
    await startPageWatch(TAB_ID, 'user', { task: undefined });

    tabs.set(TAB_ID, { id: TAB_ID, url: `${OTHER}/next` });
    suspendPageWatchForNavigation(TAB_ID);
    await resumePageWatchAfterNavigation(TAB_ID);

    expect(getPageWatch(TAB_ID)).toMatchObject({ origin: OTHER, suspended: false });
    emitEvents();
    expect(readConsoleEntries(TAB_ID).length).toBeGreaterThan(0);
    await stopPageWatch(TAB_ID, 'user');
  });
});
