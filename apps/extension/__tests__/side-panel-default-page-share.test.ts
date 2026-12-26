// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The panel is mounted dozens of times here, so a busy runner needs more than the default second. */
const eventually = <T>(
  check: () => T | Promise<T>,
  options: { timeout: number } = { timeout: 10_000 },
): Promise<T> => vi.waitFor(check, options);

type ScanModule0 = typeof import('../src/features/cloud-bridge/clerkAuth');
type ScanModule1 = typeof import('../src/features/cloud-bridge/freeTrialClient');
type ScanModule2 = typeof import('../src/features/cloud-bridge/capabilityDocument');

const chromeMock = vi.hoisted(() => {
  Object.defineProperty(document, 'adoptedStyleSheets', {
    configurable: true,
    writable: true,
    value: [],
  });
  const messageListeners: Array<(message: unknown, sender: { id: string; url: string }) => void> =
    [];
  const event = () => ({ addListener: vi.fn(), removeListener: vi.fn(), hasListener: vi.fn() });
  const area = () => {
    const values: Record<string, unknown> = {};
    return {
      get: vi.fn(
        async (
          keys: string | string[] | Record<string, unknown> | null,
          callback?: (result: Record<string, unknown>) => void,
        ) => {
          // As chrome.storage does: an object names the keys and gives each a default.
          const defaults =
            keys !== null && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
          const names =
            keys === null
              ? Object.keys(values)
              : typeof keys === 'string'
                ? [keys]
                : Array.isArray(keys)
                  ? keys
                  : Object.keys(keys);
          const result = Object.fromEntries(
            names
              .filter((key) => key in values || key in defaults)
              .map((key) => [
                key,
                structuredClone(
                  key in values ? values[key] : (defaults as Record<string, unknown>)[key],
                ),
              ]),
          );
          callback?.(result);
          return result;
        },
      ),
      set: vi.fn(async (items: Record<string, unknown>, callback?: () => void) => {
        Object.assign(values, structuredClone(items));
        callback?.();
      }),
      remove: vi.fn(async (keys: string | string[], callback?: () => void) => {
        for (const key of typeof keys === 'string' ? [keys] : keys) delete values[key];
        callback?.();
      }),
    };
  };
  const mock = {
    messageListeners,
    openTurns: [] as Array<Record<string, unknown>>,
    cancellationReply: undefined as (() => Promise<unknown>) | undefined,
    adoptReply: (_message: Record<string, unknown>): Promise<unknown> =>
      Promise.resolve({ success: true }),
    screenshotDataUrl: '' as string,
    screenshotError: '' as string,
    deferScreenshots: false,
    screenshotReplies: [] as Array<
      (response: { success: boolean; data?: string; error?: string }) => void
    >,
    taskCallback: undefined as ((response: unknown) => void) | undefined,
    // What the worker reports the open page is served from; 'private' for a public name on a
    // private address (an intranet site, or the local fixture hosts).
    siteAddress: 'public' as 'public' | 'private',
    // Tabs served from a private address while the open page is public.
    privateTabIds: [] as number[],
    // Auto routing modes the fixture account is admitted to; none by default.
    allowedAutoModes: [] as string[],
    tasks: [] as Array<Record<string, unknown>>,
    runtime: {
      id: 'test-extension',
      onMessage: {
        ...event(),
        addListener: vi.fn((listener: (typeof messageListeners)[number]) =>
          messageListeners.push(listener),
        ),
      },
      onConnect: event(),
      connect: vi.fn(() => ({
        onMessage: event(),
        onDisconnect: event(),
        postMessage: vi.fn(),
        disconnect: vi.fn(),
      })),
      sendMessage: vi.fn((message: { type?: string }, callback?: (response: unknown) => void) => {
        if (message.type === 'CHAT_MESSAGE')
          mock.openTurns.push(message as Record<string, unknown>);
        if (message.type === 'CANCEL_STREAM' && mock.cancellationReply)
          return mock.cancellationReply();
        if (message.type === 'ADOPT_CHAT_TURN')
          return mock.adoptReply(message as Record<string, unknown>);
        // The worker reports the open page as served from its public address.
        if (message.type === 'CHECK_TASK_SITE_ADDRESS') {
          const tabId = (message as { tabId?: number }).tabId;
          const known = (tabs: unknown): { url?: string } | undefined =>
            (Array.isArray(tabs) ? tabs : []).find((tab: { id?: number }) => tab.id === tabId);
          // The worker answers for the tab it was asked about, found by id among the open tabs.
          return Promise.resolve(chromeMock.tabs.query({}))
            .then(known)
            .then((tab) => tab ?? chromeMock.tabs.get?.(tabId))
            .then(async (tab: { url?: string } | undefined) => {
              // As the real worker does, a 'public' answer is backed by a probe record in the
              // session ledger that the all-sites approval reads.
              if (mock.siteAddress === 'private')
                return { success: Boolean(tab?.url), address: 'private', url: tab?.url };
              if (tabId !== undefined && mock.privateTabIds.includes(tabId))
                return { success: Boolean(tab?.url), address: 'local', url: tab?.url };
              if (tab?.url)
                await chromeMock.storage.session?.set?.({
                  agi_served_addresses_v1: {
                    probes: [
                      {
                        tabId: -1,
                        frameId: 0,
                        origin: new URL(tab.url).origin,
                        ip: '93.184.216.34',
                        time: Date.now(),
                      },
                    ],
                  },
                });
              return { success: Boolean(tab?.url), address: 'public', url: tab?.url };
            });
        }
        if (message?.type === 'CAPTURE_SCREENSHOT') {
          if (mock.deferScreenshots)
            return new Promise((resolve) => {
              mock.screenshotReplies.push((response) => {
                callback?.(response);
                resolve(response);
              });
            });
          const response = mock.screenshotError
            ? { success: false, error: mock.screenshotError }
            : { success: true, data: mock.screenshotDataUrl };
          callback?.(response);
          return Promise.resolve(response);
        }
        if (message.type === 'CREATE_SCHEDULED_TASK' || message.type === 'UPDATE_SCHEDULED_TASK') {
          mock.taskCallback = callback;
          return Promise.resolve(undefined);
        }
        const response =
          message.type === 'LIST_SCHEDULED_TASKS'
            ? { success: true, tasks: mock.tasks }
            : { success: true };
        callback?.(response);
        return Promise.resolve(response);
      }),
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      getManifest: vi.fn(() => ({ version: '1.2.0' })),
      lastError: undefined as { message: string } | undefined,
    },
    storage: {
      local: area(),
      session: { ...area(), onChanged: event() },
      sync: area(),
      onChanged: event(),
    },
    tabs: {
      query: vi.fn(async () => []),
      sendMessage: vi.fn(),
      create: vi.fn(),
      onActivated: event(),
      onUpdated: event(),
    },
    windows: { getCurrent: vi.fn(async () => ({ id: 1 })) },
    commands: { getAll: vi.fn(async () => []) },
    permissions: {
      contains: vi.fn(async () => true),
      request: vi.fn(async () => true),
      remove: vi.fn(async () => true),
    },
    action: { onClicked: event() },
    sidePanel: { setPanelBehavior: vi.fn(async () => undefined) },
    i18n: {
      getMessage: vi.fn((key: string, substitutions: string[] = []) =>
        catalogMessage(key, substitutions),
      ),
      getUILanguage: vi.fn(() => 'en'),
    },
  };
  (globalThis as Record<string, unknown>).chrome = mock;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 })),
  );
  return mock;
});

const account = vi.hoisted(() => ({
  signedIn: true,
  uploadsAllowed: true,
  ready: true,
  modelIds: [] as string[],
  onChange: undefined as (() => void) | undefined,
  owner: { accountId: 'account-fixture', authIncarnation: 'session-fixture' },
  revoke: vi.fn(async (): Promise<void> => undefined),
  signOut: vi.fn(async (): Promise<void> => {
    account.signedIn = false;
  }),
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isClerkExtensionAuthConfigured: () => true,
  getFreshClerkAuthContext: async () =>
    account.signedIn ? { token: 'fixture-session', owner: account.owner } : null,
  getFreshClerkToken: async () => (account.signedIn ? 'fixture-session' : null),
  observeClerkAuth: async (onChange: () => void) => {
    account.onChange = onChange;
    return () => undefined;
  },
  revokeSyncedWebSession: () => account.revoke(),
  signOutClerk: () => account.signOut(),
}));

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  return {
    ...actual,
    getManagedModelAccess: async (): Promise<
      import('../src/features/cloud-bridge/freeTrialClient').ManagedModelAccess
    > => ({
      subscriptionTier: 'premium',
      subscriptionStatus: 'active',
      modelIds: [actual.FREE_TRIAL_MODEL],
      allowedAutoModes: [...chromeMock.allowedAutoModes],
      usage: parseManagedUsageSummaryResponse({
        plan_tier: 'premium',
        usage_percentage: 0,
        usage_reset_at: null,
        period_start: null,
        period_end: null,
        session_usage_percentage: 0,
        session_reset_at: null,
        weekly_usage_percentage: 0,
        weekly_reset_at: null,
        flagship_weekly_usage_percentage: 0,
        flagship_weekly_reset_at: null,
        has_usage_remaining: true,
        usage_allocation: account.ready ? 'provisioned' : 'pending',
        subscription_status: 'active',
      }),
    }),
  };
});
vi.mock('../src/features/cloud-bridge/capabilityDocument', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  fetchAccountSummary: async () => ({
    displayName: account.owner.authIncarnation,
    email: null,
    capabilityDocument: {
      granted: account.uploadsAllowed ? ['canUploadFiles'] : [],
      deniedBy: account.uploadsAllowed ? {} : { canUploadFiles: ['settings'] },
      sources: {
        model: 'fixture-model',
        tier: 'fixture-tier',
        surface: 'fixture-surface',
        settings: 'fixture-settings',
      },
    },
  }),
}));
import { getRoutingSlotModel, parseManagedUsageSummaryResponse } from '@agiworkforce/types';

import catalog from '../_locales/en/messages.json';
import {
  getConversation,
  saveActiveConversation,
  settleDetachedAssistantTurn,
} from '../src/features/background/conversation-history';

const OWNER = { accountId: 'account-fixture', authIncarnation: 'session-fixture' };

function catalogMessage(key: string, substitutions: string[]): string {
  const entry = (
    catalog as Record<
      string,
      { message: string; placeholders?: Record<string, { content: string }> }
    >
  )[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

const sendButton = (): HTMLButtonElement =>
  document.getElementById('sp-send-btn') as HTMLButtonElement;

function adoptRequests(): Array<Record<string, unknown>> {
  return chromeMock.runtime.sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .filter((message) => message['type'] === 'ADOPT_CHAT_TURN');
}

function transcriptText(): string {
  return document.getElementById('sp-messages')?.textContent ?? '';
}

function chunk(clientInstanceId: unknown, patch: Record<string, unknown>): void {
  for (const listener of chromeMock.messageListeners)
    listener(
      { type: 'CHAT_CHUNK', owner: OWNER, clientInstanceId, id: 'stream-closed-panel', ...patch },
      { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
    );
}

const PAGE = {
  id: 7,
  windowId: 1,
  active: true,
  status: 'complete',
  title: 'Careers',
  url: 'https://careers.example.com/en/sites/CX_1',
};

interface Fixture {
  hostPermission: boolean;
  page: typeof PAGE;
}

// Every case re-imports the whole side panel entry after vi.resetModules, and the first import
// also transforms it: about 0.75 s on a quiet machine and past the 5 s default on a loaded CI
// runner, with no other wait in the case. The sibling side-panel suites give the same budget.
vi.setConfig({ testTimeout: 30_000 });

// Under the time a case gets, so a panel that never finishes its account check fails on the
// composer in openPanel, and not as a bare timeout somewhere in the case.
const PANEL_READY_MS = 4_000;

// A panel lives until its page closes, and every case shares this one page. Left alone, the panels
// of the cases before keep their timers and still answer clicks, typing and tab changes, so each
// case is slower than the last and a wait runs out on a busy machine.
const panelTimers = new Set<ReturnType<typeof setTimeout>>();
for (const name of ['setTimeout', 'setInterval'] as const) {
  const start = globalThis[name] as (...args: unknown[]) => ReturnType<typeof setTimeout>;
  vi.stubGlobal(name, (...args: unknown[]) => {
    const timer = start(...args);
    panelTimers.add(timer);
    return timer;
  });
}
const panelListeners: Array<() => void> = [];
for (const target of [document, window]) {
  const add = target.addEventListener.bind(target) as EventTarget['addEventListener'];
  target.addEventListener = ((...args: Parameters<EventTarget['addEventListener']>) => {
    add(...args);
    panelListeners.push(() => target.removeEventListener(args[0], args[1], args[2]));
  }) as typeof target.addEventListener;
}

function closePanel(): void {
  for (const timer of panelTimers) clearTimeout(timer);
  panelTimers.clear();
  for (const remove of panelListeners.splice(0)) remove();
  chromeMock.messageListeners.length = 0;
  chromeMock.tabs.onActivated.addListener.mockClear();
  chromeMock.storage.onChanged.addListener.mockClear();
}

afterEach(closePanel);

async function openPanel(fixture: Fixture): Promise<void> {
  closePanel();
  vi.resetModules();
  document.body.replaceChildren();
  await chromeMock.storage.local.set({ agi_share_current_page: true });
  chromeMock.tabs.query.mockImplementation(
    async (_query: unknown, callback?: (tabs: unknown[]) => void) => {
      callback?.([fixture.page]);
      return [fixture.page];
    },
  );
  Object.assign(chromeMock.tabs, {
    get: vi.fn(async () => fixture.page),
    sendMessage: vi.fn(async () => ({
      success: true,
      text: 'LISTING-TEXT senior data engineer, San Francisco',
      truncated: false,
    })),
  });
  Object.assign(chromeMock, {
    scripting: {
      executeScript: vi.fn(async () => [{ documentId: 'document-1', result: fixture.page.url }]),
    },
  });
  chromeMock.permissions.contains.mockImplementation(async () => fixture.hostPermission);
  await import('../src/side_panel');
  // The panel is open once its first account check is over: the composer is disabled until then,
  // and the approval card is drawn in the same step that enables it. The Send button reads "send"
  // from the moment it is built, so it cannot stand for that.
  await eventually(
    () => expect((document.getElementById('sp-input') as HTMLTextAreaElement).disabled).toBe(false),
    { timeout: PANEL_READY_MS },
  );
  for (const listener of chromeMock.tabs.onActivated.addListener.mock.calls.map(
    ([registered]) => registered as () => void,
  ))
    listener();
}

/** Send stays disabled while the panel is still opening the last chat, as it does for a person. */
async function pressSend(): Promise<void> {
  await eventually(() => expect(sendButton().disabled).toBe(false));
  sendButton().click();
}

async function send(text: string): Promise<Record<string, unknown>> {
  chromeMock.runtime.sendMessage.mockClear();
  const input = document.getElementById('sp-input') as HTMLTextAreaElement;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await pressSend();
  await eventually(() =>
    expect(
      chromeMock.runtime.sendMessage.mock.calls.some(
        ([message]) => (message as { type?: string }).type === 'CHAT_MESSAGE',
      ),
    ).toBe(true),
  );
  return chromeMock.runtime.sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .find((message) => message['type'] === 'CHAT_MESSAGE')!;
}

function finishTurn(turn: Record<string, unknown>): void {
  for (const listener of chromeMock.messageListeners)
    listener(
      {
        type: 'CHAT_CHUNK',
        owner: OWNER,
        clientInstanceId: turn['clientInstanceId'],
        id: turn['id'],
        text: 'ok',
        done: true,
      },
      { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
    );
}

// A turn nobody answers runs into its time limit while a later case is on, and is then saved as a stop
// the cloud has not confirmed, which holds that case's Send.
afterEach(() => {
  for (const turn of chromeMock.openTurns.splice(0)) finishTurn(turn);
});

const chip = (): HTMLElement | null => document.querySelector('.sp-attachment-shared');

describe('the open page goes with the message by default', () => {
  // Chrome's access is held from install; a page is shared once the user gave the one approval.
  beforeEach(async () => {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
  });

  it('shows a chip, sends the page text, and stops when the chip is removed', async () => {
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(chip()).not.toBeNull());
    expect(chip()?.textContent).toContain('careers.example.com');

    const first = await send('can you get me top matching jobs');
    expect(String(first['pageContext'])).toContain('LISTING-TEXT');
    finishTurn(first);
    await eventually(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));

    (chip()!.querySelector('.sp-attachment-remove') as HTMLButtonElement).click();
    await eventually(() => expect(chip()).toBeNull());
    const second = await send('and what about remote ones');
    expect(second['pageContext']).toBeUndefined();
  });

  it('retries a turn by deciding again, so a page the user stopped sharing is not read', async () => {
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(chip()).not.toBeNull());
    const first = await send('find me roles here');
    expect(String(first['pageContext'])).toContain('LISTING-TEXT');
    finishTurn(first);
    await eventually(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));

    (chip()!.querySelector('.sp-attachment-remove') as HTMLButtonElement).click();
    await eventually(() => expect(chip()).toBeNull());
    chromeMock.runtime.sendMessage.mockClear();
    const trigger = document.querySelector('.sp-regenerate__trigger') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    trigger.click();
    (document.querySelector('.sp-regenerate__item') as HTMLButtonElement | null)?.click();
    await eventually(() =>
      expect(
        chromeMock.runtime.sendMessage.mock.calls.some(
          ([message]) => (message as { type?: string }).type === 'CHAT_MESSAGE',
        ),
      ).toBe(true),
    );
    const retried = chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .find((message) => message['type'] === 'CHAT_MESSAGE')!;
    expect(retried['pageContext']).toBeUndefined();
  });

  it('sends nothing from a site Chrome has not given AGI access to, and offers one tap', async () => {
    await openPanel({ hostPermission: false, page: PAGE });
    await eventually(() => expect(chip()).not.toBeNull());
    expect(chip()?.textContent).toContain('Not shared');
    const turn = await send('hello');
    expect(turn['pageContext']).toBeUndefined();
    expect(chromeMock.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('never shares the AGI account site', async () => {
    await openPanel({
      hostPermission: true,
      page: { ...PAGE, url: 'https://agiworkforce.com/chat' },
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(chip()).toBeNull();
    const turn = await send('hello');
    expect(turn['pageContext']).toBeUndefined();
  });

  it('stops sharing for good when the menu setting is turned off', async () => {
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(chip()).not.toBeNull());
    (document.getElementById('sp-page-sharing-item') as HTMLButtonElement).click();
    await eventually(() => expect(chip()).toBeNull());
    const turn = await send('hello');
    expect(turn['pageContext']).toBeUndefined();
    expect(
      (await chromeMock.storage.local.get('agi_share_current_page'))['agi_share_current_page'],
    ).toBe(false);
  });
});

describe('the start of an empty chat', () => {
  const startActions = (): HTMLButtonElement[] => [
    ...document.querySelectorAll<HTMLButtonElement>('#sp-start-actions:not([hidden]) button'),
  ];

  it('offers what AGI can do with the open page, and sends it in plain words', async () => {
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(startActions()).toHaveLength(4));
    expect(document.getElementById('sp-empty-greeting')?.textContent).toBe(
      'What do you need from this page?',
    );
    for (const action of startActions()) expect(action.hasAttribute('aria-label')).toBe(false);
    expect(startActions()[0]!.textContent).toBe('Summarize Key points in a few lines');
    chromeMock.runtime.sendMessage.mockClear();
    startActions()[0]!.click();
    await eventually(() =>
      expect([...document.querySelectorAll('.sp-msg-user .sp-bubble')].at(-1)?.textContent).toBe(
        'Summarize this page',
      ),
    );
    await eventually(() =>
      expect(JSON.stringify(chromeMock.runtime.sendMessage.mock.calls)).toContain(
        'Summarize this page concisely.',
      ),
    );
  });

  it('greets the person and offers no page action on a page Chrome does not let AGI read', async () => {
    await openPanel({ hostPermission: false, page: { ...PAGE, url: 'chrome://settings/' } });
    await eventually(() =>
      expect(document.getElementById('sp-blocked')?.classList.contains('visible')).toBe(true),
    );
    expect(startActions()).toHaveLength(0);
    expect(document.getElementById('sp-empty-greeting')?.textContent).not.toBe(
      'What do you need from this page?',
    );
  });
});

describe('reading the open page while the turn runs', () => {
  async function readThroughTool(
    turn: Record<string, unknown>,
    handoffId: string,
  ): Promise<string> {
    chromeMock.runtime.sendMessage.mockClear();
    for (const listener of chromeMock.messageListeners)
      listener(
        {
          type: 'CHAT_TOOL_HANDOFF',
          owner: OWNER,
          clientInstanceId: turn['clientInstanceId'],
          id: turn['id'],
          handoffId,
          calls: [
            {
              id: `read-${handoffId}`,
              type: 'function',
              function: { name: 'browser_read_page', arguments: '{}' },
            },
          ],
        },
        { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
      );
    await eventually(() =>
      expect(
        chromeMock.runtime.sendMessage.mock.calls.some(
          ([message]) => (message as { type?: string }).type === 'RESOLVE_CHAT_TOOLS',
        ),
      ).toBe(true),
    );
    const resolved = chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as { type?: string; results?: Array<{ content: string }> })
      .find((message) => message.type === 'RESOLVE_CHAT_TOOLS')!;
    return resolved.results![0]!.content;
  }

  it('follows a single-page site that moved its address, and stops at another site', async () => {
    const fixture: Fixture = { hostPermission: true, page: PAGE };
    await openPanel(fixture);
    await eventually(() => expect(chip()).not.toBeNull());
    const turn = await send('read the open listings');

    fixture.page = { ...PAGE, url: `${PAGE.url}?mode=location#results` };
    const moved = await readThroughTool(turn, 'moved');
    expect(moved).toContain('LISTING-TEXT');
    expect(moved).not.toContain('active page changed');

    fixture.page = { ...PAGE, url: 'https://other.example.org/jobs' };
    const elsewhere = await readThroughTool(turn, 'elsewhere');
    expect(elsewhere).toContain('active page changed');
    expect(elsewhere).not.toContain('LISTING-TEXT');

    fixture.page = { ...PAGE, id: 9 };
    const otherTab = await readThroughTool(turn, 'other-tab');
    expect(otherTab).toContain('active page changed');
  });
});

describe('what a conversation is bound to', () => {
  // Chrome's access is held from install; a page is shared once the user gave the one approval.
  beforeEach(async () => {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
  });

  it('takes the panel’s current tab for each new turn, never the page an old turn was sent from', async () => {
    await saveActiveConversation(OWNER, [
      {
        role: 'user',
        content: 'Asking what is visible',
        timestamp: 1_000,
        runtime: 'managed-cloud',
      },
      { role: 'assistant', content: 'Earlier answer', timestamp: 1_001, runtime: 'managed-cloud' },
    ]);
    const fixture: Fixture = { hostPermission: true, page: PAGE };
    await openPanel(fixture);
    await eventually(() =>
      expect(document.getElementById('sp-messages')?.textContent).toContain('Earlier answer'),
    );
    await eventually(() => expect(chip()).not.toBeNull());

    const first = await send('look at this tab');
    expect(first['browserContext']).toMatchObject({ tabId: 7, url: PAGE.url });
    finishTurn(first);
    await eventually(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));

    // The person moves the same panel to another tab, on another address entirely.
    fixture.page = { ...PAGE, id: 9, url: 'https://other.example.org/listing' };
    for (const listener of chromeMock.tabs.onActivated.addListener.mock.calls.map(
      ([registered]) => registered as () => void,
    ))
      listener();
    await new Promise((resolve) => setTimeout(resolve, 100));
    const second = await send('and this one');
    expect(second['browserContext']).toMatchObject({
      tabId: 9,
      url: 'https://other.example.org/listing',
    });
    expect(String(second['pageContext'] ?? '')).toContain('LISTING-TEXT');
  });
});

describe('pointing at another tab', () => {
  const OTHER = {
    id: 9,
    windowId: 1,
    active: false,
    status: 'complete',
    title: 'Pricing plans',
    url: 'https://shop.example.org/pricing',
    incognito: false,
  };
  const HIDDEN = {
    id: 11,
    windowId: 1,
    active: false,
    status: 'complete',
    title: 'SECRET-TITLE-NEVER-SENT',
    url: 'https://private.example.net/inbox',
    incognito: true,
  };
  const ELSEWHERE = {
    id: 12,
    windowId: 1,
    active: false,
    status: 'complete',
    title: 'SECOND-SECRET-TITLE',
    url: 'https://another.example.net/page',
    incognito: false,
  };

  async function openWithTabs(extra: Array<typeof OTHER>): Promise<void> {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
    await openPanel({ hostPermission: true, page: PAGE });
    const all = [PAGE, ...extra];
    chromeMock.tabs.query.mockImplementation(
      async (query: { active?: boolean }, callback?: (tabs: unknown[]) => void) => {
        const found = query?.active ? [PAGE] : all;
        callback?.(found);
        return found;
      },
    );
    Object.assign(chromeMock.tabs, {
      // Chrome answers with a new object each time, so a moved tab is not the object read before.
      get: vi.fn(async (id: number) => ({ ...(all.find((tab) => tab.id === id) ?? PAGE) })),
      sendMessage: vi.fn(async (id: number) => ({
        success: true,
        text:
          id === OTHER.id ? 'PRICING-TEXT plan A costs 10' : 'LISTING-TEXT senior data engineer',
        truncated: false,
      })),
    });
    Object.assign(chromeMock, {
      scripting: {
        executeScript: vi.fn(async ({ target }: { target: { tabId: number } }) => {
          const tab = all.find((entry) => entry.id === target.tabId) ?? PAGE;
          return [{ documentId: `document-${tab.id}`, result: tab.url }];
        }),
      },
    });
    await eventually(() => expect(chip()).not.toBeNull());
  }

  function type(text: string): void {
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  const sentTurns = (): Array<Record<string, unknown>> =>
    chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .filter((message) => message['type'] === 'CHAT_MESSAGE');

  it('shows the window’s other ordinary tabs before sending, and one click attaches one and sends', async () => {
    await openWithTabs([OTHER, HIDDEN, ELSEWHERE]);
    chromeMock.runtime.sendMessage.mockClear();
    type('Compare the plans on my other tab with this page');
    await pressSend();
    await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
    expect(sentTurns()).toHaveLength(0);
    const row = document.getElementById('sp-other-tabs')!;
    expect(row.textContent).toContain('Pricing plans');
    expect(row.textContent).toContain('SECOND-SECRET-TITLE');
    // A private window's tab is never offered.
    expect(row.textContent).not.toContain('SECRET-TITLE-NEVER-SENT');
    (row.querySelector('[data-tab-id="9"]') as HTMLButtonElement).click();
    await eventually(() => expect(sentTurns()).toHaveLength(1));
    const turn = sentTurns()[0]!;
    const wire = JSON.stringify(turn);
    // Attaching adds the tab: both pages reach the model, each labelled with its title and address,
    // and the one the user has open says so.
    const context = String(turn['pageContext']);
    expect(context).toContain('PRICING-TEXT');
    expect(context).toContain('LISTING-TEXT');
    expect(context).toContain(
      'Tab 9 (another tab, not the page the user has open) <https://shop.example.org/pricing>:',
    );
    expect(context).toContain('Title: Pricing plans');
    expect(context).toMatch(
      /Tab 7 \(this page, the one the user has open\) <https:\/\/careers\.example\.com\/en\/sites\/CX_1>:/u,
    );
    // Each tab sits in its own fence with its own marker: one page cannot close or forge another's.
    const markers = [...context.matchAll(/<(tab_\d+_[0-9a-f]{24})>/gu)].map((m) => m[1]);
    expect(new Set(markers).size).toBe(2);
    expect(turn['pageCount']).toBe(2);
    // The tabs the user did not pick are not in anything that leaves the panel.
    expect(wire).not.toContain('SECOND-SECRET-TITLE');
    expect(wire).not.toContain('SECRET-TITLE-NEVER-SENT');
    expect(document.getElementById('sp-other-tabs')).toBeNull();
  });

  it('does not read a tab that moved to a bank after the row was drawn', async () => {
    await openWithTabs([OTHER]);
    chromeMock.runtime.sendMessage.mockClear();
    type('Compare the plans on my other tab with this page');
    await pressSend();
    await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
    // The tab is somewhere else by the time the user clicks.
    OTHER.url = 'https://www.chase.com/accounts';
    try {
      (document.querySelector('#sp-other-tabs [data-tab-id="9"]') as HTMLButtonElement).click();
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(sentTurns()).toHaveLength(0);
      expect(chromeMock.tabs.sendMessage).not.toHaveBeenCalledWith(
        9,
        expect.anything(),
        expect.anything(),
      );
      expect(document.body.textContent).toContain('different page now');
    } finally {
      OTHER.url = 'https://shop.example.org/pricing';
    }
  });

  it('preselects the one other tab when the message plainly means it, so Enter confirms', async () => {
    await openWithTabs([OTHER]);
    chromeMock.runtime.sendMessage.mockClear();
    type('What does the form on the other tab ask for?');
    await pressSend();
    await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
    await eventually(() =>
      expect((document.activeElement as HTMLElement | null)?.dataset['tabId']).toBe('9'),
    );
  });

  const grantCard = (): HTMLElement | null => document.querySelector('.sp-browser-grant');
  const cardButton = (label: string): HTMLButtonElement =>
    [...grantCard()!.querySelectorAll('button')].find((button) => button.textContent === label)!;
  const readTabs = (): unknown[] =>
    (chromeMock.tabs.sendMessage as ReturnType<typeof vi.fn>).mock.calls.map(([id]) => id);

  /** Every stored approval that names the host, whichever list holds it. */
  const approvalsFor = async (host: string): Promise<string[]> =>
    Object.entries((await chromeMock.storage.local.get(null)) as Record<string, unknown>)
      .filter(
        ([key, value]) =>
          /sensitive_read|consent|allowlist|approved/iu.test(key) &&
          JSON.stringify(value ?? null).includes(host),
      )
      .map(([key]) => key);
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 100));
  const allow = async (label = 'Allow for this task'): Promise<void> => {
    await eventually(() => expect(cardButton(label).disabled).toBe(false));
    cardButton(label).click();
  };
  const block = (host: string): Promise<void> =>
    chromeMock.storage.local.set({ agi_site_blocklist: [host] });

  async function pickOther(
    tab: typeof OTHER,
    text = 'Compare the plans on my other tab with this page',
  ) {
    await openWithTabs([tab]);
    chromeMock.runtime.sendMessage.mockClear();
    (chromeMock.tabs.sendMessage as ReturnType<typeof vi.fn>).mockClear();
    type(text);
    await pressSend();
    await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
    (document.querySelector('#sp-other-tabs [data-tab-id="9"]') as HTMLButtonElement).click();
    await eventually(() => expect(grantCard()).not.toBeNull());
  }

  it('asks in the panel about a tab on a private address, then reads it and sends the message', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      expect(grantCard()!.textContent).toContain('shop.example.org');
      expect(document.getElementById('sp-other-tabs')).toBeNull();
      expect(readTabs()).not.toContain(OTHER.id);
      expect(sentTurns()).toHaveLength(0);
      await eventually(() => expect(cardButton('Allow for this task').disabled).toBe(false));
      cardButton('Allow for this task').click();
      await eventually(() => expect(sentTurns()).toHaveLength(1));
      const context = String(sentTurns()[0]!['pageContext']);
      expect(context).toContain('PRICING-TEXT');
      expect(context).toContain('LISTING-TEXT');
      expect(context).toContain(
        'Tab 9 (another tab, not the page the user has open) <https://shop.example.org/pricing>:',
      );
      expect(grantCard()).toBeNull();
      expect(await approvalsFor('shop.example.org')).toEqual([]);
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('says the attached tab is not the open page when the open page is not attached', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      chromeMock.privateTabIds = [PAGE.id, OTHER.id];
      await eventually(() => expect(cardButton('Allow for this task').disabled).toBe(false));
      cardButton('Allow for this task').click();
      await eventually(() => expect(sentTurns()).toHaveLength(1));
      const context = String(sentTurns()[0]!['pageContext']);
      expect(context).toContain('Tab 9 (another tab, not the page the user has open)');
      expect(context).not.toContain('LISTING-TEXT');
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('reads and sends nothing when the person declines, and keeps the message', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      cardButton('Decline').click();
      await eventually(() => expect(grantCard()).toBeNull());
      await eventually(() =>
        expect(document.body.textContent).toContain('Nothing from that page was attached'),
      );
      expect(readTabs()).not.toContain(OTHER.id);
      expect(sentTurns()).toHaveLength(0);
      expect((document.getElementById('sp-input') as HTMLTextAreaElement).value).toContain(
        'my other tab',
      );
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('offers the tabs again when the same message is sent after a decline', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      cardButton('Decline').click();
      await eventually(() => expect(grantCard()).toBeNull());
      await eventually(() => expect(sendButton().disabled).toBe(false));
      await pressSend();
      await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
      expect(sentTurns()).toHaveLength(0);
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('asks once for a sensitive site, for reading only, and remembers the answer', async () => {
    const bank = { ...OTHER, title: 'Accounts', url: 'https://www.chase.com/accounts' };
    await pickOther(bank);
    expect(readTabs()).not.toContain(bank.id);
    // Reading a sensitive site is a remembered approval, so there is no one-time choice to offer.
    expect(cardButton('Allow for this task')).toBeUndefined();
    await eventually(() => expect(cardButton('Always allow on this site').disabled).toBe(false));
    cardButton('Always allow on this site').click();
    await eventually(() => expect(sentTurns()).toHaveLength(1));
    const stored = await chromeMock.storage.local.get(null);
    expect(JSON.stringify(stored['agi_sensitive_read_sites'])).toContain('www.chase.com');
    // The answer covers reading; it does not let AGI act there.
    const actingGrants = Object.entries(stored as Record<string, unknown>).filter(
      ([key]) => key !== 'agi_sensitive_read_sites' && /consent|allowlist|approved/iu.test(key),
    );
    expect(JSON.stringify(actingGrants)).not.toContain('chase.com');
  });

  it.each([
    ['the tab moved', 'https://www.wellsfargo.com/accounts'],
    ['a new chat was started', 'https://www.citi.com/accounts'],
  ])(
    'keeps no approval for a sensitive site when %s before the answer took hold',
    async (change, url) => {
      const bank = { ...OTHER, title: 'Accounts', url };
      await pickOther(bank);
      await eventually(() => expect(cardButton('Always allow on this site').disabled).toBe(false));
      if (change === 'the tab moved') bank.url = 'https://ordinary.example/';
      else
        Object.assign(chromeMock.tabs, {
          get: vi.fn(async () => {
            type('');
            document.getElementById('sp-new-chat-btn')!.click();
            return { ...bank };
          }),
        });
      cardButton('Always allow on this site').click();
      await eventually(() => expect(grantCard()).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 100));
      const stored = await chromeMock.storage.local.get(null);
      expect(JSON.stringify(stored)).not.toContain(new URL(url).host);
      expect(readTabs()).not.toContain(bank.id);
      expect(sentTurns()).toHaveLength(0);
    },
  );

  it('does not read a tab that moved while the question was open', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    const moving = { ...OTHER };
    try {
      await pickOther(moving);
      moving.url = 'https://www.chase.com/accounts';
      await eventually(() => expect(cardButton('Allow for this task').disabled).toBe(false));
      cardButton('Allow for this task').click();
      await eventually(() => expect(grantCard()).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(readTabs()).not.toContain(OTHER.id);
      expect(sentTurns()).toHaveLength(0);
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('closes the question unanswered when the person starts a new chat', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      // An unsent draft holds an empty chat open, so the person clears it first.
      type('');
      document.getElementById('sp-new-chat-btn')!.click();
      await eventually(() => expect(grantCard()).toBeNull());
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(readTabs()).not.toContain(OTHER.id);
      expect(sentTurns()).toHaveLength(0);
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it.each([
    ['a private page', 'https://shop.example.org/pricing', true, 'Allow for this task'],
    ['a sensitive site', 'https://www.capitalone.com/accounts', false, 'Always allow on this site'],
  ])(
    'reads, sends and stores nothing when %s was blocked while its question was open',
    async (_kind, url, isPrivate, answer) => {
      const tab = { ...OTHER, url };
      const { host } = new URL(url);
      if (isPrivate) chromeMock.privateTabIds = [tab.id];
      try {
        await pickOther(tab);
        await block(host);
        await allow(answer);
        await eventually(() =>
          expect(document.body.textContent).toContain(`You blocked AGI on ${host}`),
        );
        await settle();
        expect(readTabs()).not.toContain(tab.id);
        expect(sentTurns()).toHaveLength(0);
        expect(await approvalsFor(host)).toEqual([]);
      } finally {
        chromeMock.privateTabIds = [];
        await chromeMock.storage.local.remove('agi_site_blocklist');
      }
    },
  );

  it.each(['was blocked', 'moved'])(
    'attaches none of several tabs when the first %s while the second was asked about',
    async (change) => {
      const first = { ...OTHER };
      chromeMock.privateTabIds = [first.id, ELSEWHERE.id];
      try {
        await openWithTabs([first, ELSEWHERE]);
        chromeMock.runtime.sendMessage.mockClear();
        type('Compare the three tabs I have open');
        await pressSend();
        await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
        const row = document.getElementById('sp-other-tabs')!;
        for (const id of [first.id, ELSEWHERE.id])
          (row.querySelector(`[data-tab-id="${id}"]`) as HTMLButtonElement).click();
        (row.querySelector('.sp-other-tabs__send') as HTMLButtonElement).click();
        await eventually(() => expect(grantCard()?.textContent).toContain('shop.example.org'));
        await allow();
        await eventually(() => expect(grantCard()?.textContent).toContain('another.example.net'));
        if (change === 'moved') first.url = 'https://ordinary.example/';
        else await block('shop.example.org');
        await allow();
        await eventually(() => expect(grantCard()).toBeNull());
        await settle();
        expect(sentTurns()).toHaveLength(0);
        expect(document.body.textContent).toContain(
          change === 'moved' ? 'changed' : 'You blocked AGI on shop.example.org',
        );
      } finally {
        chromeMock.privateTabIds = [];
        await chromeMock.storage.local.remove('agi_site_blocklist');
      }
    },
  );

  it('leaves out a tab picked in Attach tabs when it was blocked during the next one’s question', async () => {
    chromeMock.privateTabIds = [OTHER.id, ELSEWHERE.id];
    try {
      await openWithTabs([OTHER, ELSEWHERE]);
      await attachTabs(/Pricing plans|SECOND-SECRET-TITLE/u);
      await eventually(() => expect(grantCard()?.textContent).toContain('shop.example.org'));
      await allow();
      await eventually(() => expect(grantCard()?.textContent).toContain('another.example.net'));
      await block('shop.example.org');
      await allow();
      await eventually(() => expect(grantCard()).toBeNull());
      await eventually(() =>
        expect(document.body.textContent).toContain('You blocked AGI on shop.example.org'),
      );
      const turn = await send('What do these pages say?');
      const context = String(turn['pageContext']);
      expect(context).toContain('<https://another.example.net/page>');
      expect(context).not.toContain('shop.example.org');
      expect(context).not.toContain('PRICING-TEXT');
    } finally {
      chromeMock.privateTabIds = [];
      await chromeMock.storage.local.remove('agi_site_blocklist');
    }
  });

  const attachTabs = async (titles: RegExp): Promise<void> => {
    const item = [...document.querySelectorAll<HTMLButtonElement>('.sp-attach-menu-item')].find(
      (button) => button.textContent === 'Attach tabs',
    )!;
    item.click();
    const picker = () => document.querySelector('.sp-tab-picker');
    await eventually(() => expect(picker()?.querySelectorAll('input').length).toBeGreaterThan(1));
    for (const label of picker()!.querySelectorAll('label'))
      if (titles.test(label.textContent ?? '')) label.querySelector('input')!.click();
    (picker()!.querySelector('button[data-primary]') as HTMLButtonElement).click();
  };
  const storageChanged = (key: string, area = 'local'): void => {
    for (const [listener] of chromeMock.storage.onChanged.addListener.mock.calls)
      (listener as (changes: unknown, area: string) => void)({ [key]: { newValue: {} } }, area);
  };

  it.each([
    ['the person blocks its site', 'agi_site_blocklist', ['shop.example.org'], 'You blocked AGI'],
    [
      'the organization rules it out',
      'agi_admin_site_policy',
      { version: 1, blocklist: [{ pattern: 'https://shop.example.org' }], allowlist: [] },
      'Your organization does not allow AGI to read shop.example.org',
    ],
  ])(
    'takes an attached tab off a message not sent yet when %s, and keeps the others',
    async (_who, key, value, notice) => {
      // Only this panel hears the change, not the ones earlier cases opened.
      chromeMock.storage.onChanged.addListener.mockClear();
      try {
        await openWithTabs([OTHER, ELSEWHERE]);
        await attachTabs(/Pricing plans|SECOND-SECRET-TITLE/u);
        const bar = () => document.getElementById('sp-attachment-bar')!.textContent;
        await eventually(() => expect(bar()).toContain('SECOND-SECRET-TITLE'));
        expect(bar()).toContain('Pricing plans');
        await chromeMock.storage.local.set({ [key]: value });
        storageChanged(key);
        await eventually(() => expect(document.body.textContent).toContain(notice));
        expect(bar()).not.toContain('Pricing plans');
        const context = String((await send('What do these pages say?'))['pageContext']);
        expect(context).toContain('<https://another.example.net/page>');
        expect(context).not.toContain('PRICING-TEXT');
      } finally {
        await chromeMock.storage.local.remove(key);
      }
    },
  );

  it('asks one question about a sensitive site on a private address and keeps no answer', async () => {
    const bank = { ...OTHER, title: 'Accounts', url: 'https://www.pnc.com/accounts' };
    chromeMock.privateTabIds = [bank.id];
    try {
      await pickOther(bank);
      const text = grantCard()!.textContent!;
      expect(text).toContain("reads this page's text and sends it to AGI Cloud");
      expect(text).toContain('is loaded from a private network address');
      expect(cardButton('Always allow on this site')).toBeUndefined();
      await allow();
      await eventually(() => expect(sentTurns()).toHaveLength(1));
      expect(grantCard()).toBeNull();
      expect(String(sentTurns()[0]!['pageContext'])).toContain('PRICING-TEXT');
      expect(await approvalsFor('www.pnc.com')).toEqual([]);
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it.each(['Allow for this task', 'Decline'])(
    'gives back the Chrome permission the pick added after %s',
    async (answer) => {
      const pattern = 'https://shop.example.org/*';
      chromeMock.privateTabIds = [OTHER.id];
      let held = false;
      try {
        await openWithTabs([OTHER]);
        chromeMock.permissions.contains.mockImplementation(
          (async (query: { origins?: string[] }) =>
            !query.origins?.includes(pattern) || held) as () => Promise<boolean>,
        );
        chromeMock.permissions.request.mockImplementation(async () => (held = true));
        chromeMock.permissions.remove.mockClear();
        chromeMock.runtime.sendMessage.mockClear();
        type('Compare the plans on my other tab with this page');
        await pressSend();
        await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
        (document.querySelector('#sp-other-tabs [data-tab-id="9"]') as HTMLButtonElement).click();
        await eventually(() => expect(grantCard()).not.toBeNull());
        expect(chromeMock.permissions.remove).not.toHaveBeenCalled();
        if (answer === 'Decline') cardButton('Decline').click();
        else await allow();
        await eventually(() =>
          expect(chromeMock.permissions.remove).toHaveBeenCalledWith({ origins: [pattern] }),
        );
      } finally {
        chromeMock.privateTabIds = [];
        chromeMock.permissions.request.mockImplementation(async () => true);
      }
    },
  );

  it('does not send a message the person changed while the question was open', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      type('Actually, only tell me the cheapest plan');
      await allow();
      await eventually(() => expect(grantCard()).toBeNull());
      await settle();
      expect(sentTurns()).toHaveLength(0);
      expect((document.getElementById('sp-input') as HTMLTextAreaElement).value).toBe(
        'Actually, only tell me the cheapest plan',
      );
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('reads a tab that finished loading while its question was open', async () => {
    const slow = { ...OTHER, status: 'loading' };
    chromeMock.privateTabIds = [slow.id];
    try {
      await pickOther(slow);
      slow.status = 'complete';
      await allow();
      await eventually(() => expect(sentTurns()).toHaveLength(1));
      expect(String(sentTurns()[0]!['pageContext'])).toContain('PRICING-TEXT');
    } finally {
      chromeMock.privateTabIds = [];
    }
  });

  it('closes the question when another account signs in', async () => {
    const before = account.owner;
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await pickOther(OTHER);
      account.owner = { accountId: 'account-second', authIncarnation: 'session-second' };
      account.onChange!();
      await eventually(() => expect(grantCard()).toBeNull());
      await settle();
      expect(readTabs()).not.toContain(OTHER.id);
      expect(sentTurns()).toHaveLength(0);
    } finally {
      account.owner = before;
      chromeMock.privateTabIds = [];
    }
  });

  // An earlier case's sent message can name the same page, so only the composer's own row is read.
  const attached = (): string => document.getElementById('sp-attachment-bar')?.textContent ?? '';
  const rightClickSelection = async (frameUrl?: string): Promise<void> => {
    const pending = {
      type: 'ask-selection',
      text: 'SELECTED-TEXT the refund window is 30 days',
      url: OTHER.url,
      tabId: OTHER.id,
      windowId: 1,
      timestamp: Date.now(),
      ...(frameUrl ? { frameUrl } : {}),
    };
    // Only this panel hears the request, not the ones earlier cases opened.
    chromeMock.storage.onChanged.addListener.mockClear();
    await openWithTabs([OTHER]);
    await chromeMock.storage.session.set({ agi_pending_chat: pending });
    for (const [listener] of chromeMock.storage.onChanged.addListener.mock.calls)
      (listener as (changes: unknown, area: string) => void)(
        { agi_pending_chat: { newValue: pending } },
        'session',
      );
    await eventually(() => expect(grantCard()?.textContent).toContain('shop.example.org'));
  };

  it('asks in the panel about text selected on a private page and sent by right-click', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await rightClickSelection();
      expect(attached()).not.toContain('Selected text from shop.example.org');
      await allow();
      await eventually(() => expect(attached()).toContain('Selected text from shop.example.org'));
      expect(grantCard()).toBeNull();
      const turn = await send('What is the refund window?');
      expect(String(turn['pageContext'])).toContain('SELECTED-TEXT');
    } finally {
      chromeMock.privateTabIds = [];
      await chromeMock.storage.session.remove('agi_pending_chat');
    }
  });

  it('says so when Allow does nothing because the person typed meanwhile', async () => {
    chromeMock.privateTabIds = [OTHER.id];
    try {
      await rightClickSelection();
      type('Something else entirely');
      await allow();
      await eventually(() => expect(attached()).toContain('then select the text again'));
      expect(attached()).not.toContain('Selected text from shop.example.org');
    } finally {
      chromeMock.privateTabIds = [];
      await chromeMock.storage.session.remove('agi_pending_chat');
    }
  });

  it.each([
    ['its site', undefined, 'shop.example.org'],
    ['the embedded frame it came from', 'https://frame.example.com/terms', 'frame.example.com'],
  ])(
    'takes attached selected text off the message when %s is blocked',
    async (_what, frameUrl, host) => {
      chromeMock.privateTabIds = [OTHER.id];
      try {
        await rightClickSelection(frameUrl);
        await allow();
        await eventually(() => expect(attached()).toContain(`Selected text from ${host}`));
        await block(host);
        storageChanged('agi_site_blocklist');
        await eventually(() => expect(attached()).toContain(`You blocked AGI on ${host}`));
        expect(attached()).not.toContain(`Selected text from ${host}`);
        const turn = await send('What is the refund window?');
        const { conversationHistory: _history, ...thisTurn } = turn;
        expect(JSON.stringify(thisTurn)).not.toContain('SELECTED-TEXT');
      } finally {
        chromeMock.privateTabIds = [];
        await chromeMock.storage.local.remove('agi_site_blocklist');
        await chromeMock.storage.session.remove('agi_pending_chat');
      }
    },
  );

  it('keeps saying why an attached tab went when the next one is allowed after it', async () => {
    chromeMock.privateTabIds = [ELSEWHERE.id];
    chromeMock.storage.onChanged.addListener.mockClear();
    try {
      await openWithTabs([OTHER, ELSEWHERE]);
      await attachTabs(/Pricing plans/u);
      await eventually(() => expect(attached()).toContain('Pricing plans'));
      await attachTabs(/SECOND-SECRET-TITLE/u);
      await eventually(() => expect(grantCard()?.textContent).toContain('another.example.net'));
      await block('shop.example.org');
      storageChanged('agi_site_blocklist');
      await eventually(() => expect(attached()).not.toContain('Pricing plans'));
      await allow();
      await eventually(() => expect(attached()).toContain('SECOND-SECRET-TITLE'));
      expect(attached()).not.toContain('Pricing plans');
      expect(attached()).toContain('You blocked AGI on shop.example.org');
      const context = String((await send('What does this page say?'))['pageContext']);
      expect(context).not.toContain('PRICING-TEXT');
    } finally {
      chromeMock.privateTabIds = [];
      await chromeMock.storage.local.remove('agi_site_blocklist');
    }
  });

  it('lets the person pick several tabs when the message means several', async () => {
    await openWithTabs([OTHER, ELSEWHERE]);
    chromeMock.runtime.sendMessage.mockClear();
    type('Compare the three tabs I have open');
    await pressSend();
    await eventually(() => expect(document.getElementById('sp-other-tabs')).not.toBeNull());
    const row = document.getElementById('sp-other-tabs')!;
    expect(row.querySelector('.sp-other-tabs__question')?.textContent).toBe(
      'Which tabs do you mean?',
    );
    const submit = row.querySelector('.sp-other-tabs__send') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const tab = (id: number) => row.querySelector(`[data-tab-id="${id}"]`) as HTMLButtonElement;
    tab(9).click();
    tab(12).click();
    expect(tab(9).getAttribute('aria-pressed')).toBe('true');
    expect(sentTurns()).toHaveLength(0);
    submit.click();
    await eventually(() => expect(sentTurns()).toHaveLength(1));
    const context = String(sentTurns()[0]!['pageContext']);
    expect(context).toContain(
      'Tab 9 (another tab, not the page the user has open) <https://shop.example.org/pricing>:',
    );
    expect(context).toContain(
      'Tab 12 (another tab, not the page the user has open) <https://another.example.net/page>:',
    );
    expect(sentTurns()[0]!['pageCount']).toBe(3);
  });

  it('sends without a row when the message does not point at another tab', async () => {
    await openWithTabs([OTHER]);
    const turn = await send('What jobs are listed on this page?');
    expect(document.getElementById('sp-other-tabs')).toBeNull();
    // Nothing of the other tab goes with this turn. The history may name pages earlier turns read
    // (title and address only), which is not this turn's content.
    const { conversationHistory: _history, ...thisTurn } = turn as Record<string, unknown>;
    expect(JSON.stringify(thisTurn)).not.toContain('Pricing plans');
  });

  it('does not slow an ordinary message that has an apostrophe', async () => {
    await openWithTabs([OTHER]);
    const turn = await send("What's the salary range on this page?");
    expect(document.getElementById('sp-other-tabs')).toBeNull();
    expect(turn['type']).toBe('CHAT_MESSAGE');
  });
});

describe('before the user agreed to AGI working on websites', () => {
  const card = (): HTMLElement => document.getElementById('sp-access-card')!;
  const turns = (): Array<Record<string, unknown>> =>
    chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .filter((message) => message['type'] === 'CHAT_MESSAGE');

  it('sends no page text on a question about the page until Continue is pressed, then sends it', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(card().classList.contains('visible')).toBe(true));
    chromeMock.runtime.sendMessage.mockClear();
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = 'What jobs are listed on this page? Give me the first three titles.';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await pressSend();
    await new Promise((resolve) => setTimeout(resolve, 150));
    // The one prompt is the Continue card; nothing was read and nothing was sent.
    expect(turns()).toHaveLength(0);
    expect(document.getElementById('sp-access-card-allow')?.textContent).toBe('Continue');
    expect(chromeMock.tabs.sendMessage).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ type: 'GET_PAGE_OBSERVATION' }),
      expect.anything(),
    );
    (document.getElementById('sp-access-card-allow') as HTMLButtonElement).click();
    await eventually(() => expect(turns()).toHaveLength(1));
    expect(String(turns()[0]!['pageContext'])).toContain('LISTING-TEXT');
  });

  it('holds a question about a privately served page on the Continue card too', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    chromeMock.siteAddress = 'private';
    try {
      await openPanel({ hostPermission: true, page: PAGE });
      await eventually(() => expect(card().classList.contains('visible')).toBe(true));
      chromeMock.runtime.sendMessage.mockClear();
      const input = document.getElementById('sp-input') as HTMLTextAreaElement;
      input.value = 'Which job titles are listed on the page I am viewing?';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await pressSend();
      await new Promise((resolve) => setTimeout(resolve, 150));
      // Without the hold the turn went out with no page and no page tool, and the model said it
      // could not see the browser.
      expect(turns()).toHaveLength(0);
      expect(document.getElementById('sp-access-card-allow')?.textContent).toBe('Continue');
      (document.getElementById('sp-access-card-allow') as HTMLButtonElement).click();
      await eventually(() => expect(turns()).toHaveLength(1));
      // A private page is still not shared by default: the model reads it with its page tool,
      // behind the site's own card.
      expect(String(turns()[0]!['pageContext'] ?? '')).not.toContain('LISTING-TEXT');
    } finally {
      chromeMock.siteAddress = 'public';
    }
  });

  it('does not hold an ordinary message on a privately served page', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    chromeMock.siteAddress = 'private';
    try {
      await openPanel({ hostPermission: true, page: PAGE });
      chromeMock.runtime.sendMessage.mockClear();
      const input = document.getElementById('sp-input') as HTMLTextAreaElement;
      input.value = 'What is the capital of Australia?';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await pressSend();
      await eventually(() => expect(turns()).toHaveLength(1));
    } finally {
      chromeMock.siteAddress = 'public';
    }
  });

  it('sends the question without the page when they say not now', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(card().classList.contains('visible')).toBe(true));
    chromeMock.runtime.sendMessage.mockClear();
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = 'What roles are listed on this page?';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await pressSend();
    await new Promise((resolve) => setTimeout(resolve, 100));
    (document.getElementById('sp-access-card-later') as HTMLButtonElement).click();
    await eventually(() => expect(turns()).toHaveLength(1));
    expect(String(turns()[0]!['pageContext'] ?? '')).not.toContain('LISTING-TEXT');
  });
});

describe('a saved Quick preference', () => {
  it('is not sent for an account that is not admitted to Quick routing', async () => {
    await chromeMock.storage.local.set({ agi_quick_mode: true });
    // Auto is admitted, but not its economy (Quick) profile.
    const { getAutoRoutingProfileTiers } = await import('@agiworkforce/types');
    chromeMock.allowedAutoModes = getAutoRoutingProfileTiers()
      .filter((profile) => profile.profile !== 'economy')
      .map((profile) => profile.id);
    try {
      await openPanel({ hostPermission: true, page: PAGE });
      chromeMock.runtime.sendMessage.mockClear();
      const input = document.getElementById('sp-input') as HTMLTextAreaElement;
      input.value = 'What is the capital of Australia?';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await pressSend();
      const turns = (): Array<Record<string, unknown>> =>
        chromeMock.runtime.sendMessage.mock.calls
          .map(([message]) => message as Record<string, unknown>)
          .filter((message) => message['type'] === 'CHAT_MESSAGE');
      await eventually(() => expect(turns()).toHaveLength(1));
      // The fixture account has no admitted Auto modes, so a Quick turn would be refused as
      // model_not_admitted with no Quick control left on screen to turn it off.
      expect(turns()[0]!['modelSelection'] ?? turns()[0]!['model']).toMatch(/^auto/);
      expect(turns()[0]!['quickMode']).not.toBe(true);
    } finally {
      chromeMock.allowedAutoModes = [];
      await chromeMock.storage.local.remove('agi_quick_mode');
    }
  });
});

describe('the model picked last time', () => {
  const retiredId = (): string => {
    const registry = JSON.parse(
      readFileSync(
        join(
          dirname(fileURLToPath(import.meta.url)),
          '../../../packages/ai/model-registry/generated/registry.json',
        ),
        'utf8',
      ),
    ) as { retiredModels: Record<string, unknown> };
    return Object.keys(registry.retiredModels)[0]!;
  };

  it('is replaced in the default setting and the new chat when it has been retired', async () => {
    const retired = retiredId();
    await chromeMock.storage.local.set({ agi_default_model: retired });
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(async () => {
      const saved = (await chromeMock.storage.local.get('agi_default_model'))['agi_default_model'];
      expect(saved).not.toBe(retired);
    });
    expect(
      (await chromeMock.storage.local.get('agi_default_model'))['agi_default_model'],
    ).toBeDefined();
  });

  it('is not the next chat\u2019s default: a new task starts on Auto and the old saved pick is dropped', async () => {
    await chromeMock.storage.local.remove('agi_default_model');
    await chromeMock.storage.local.set({ agi_model: retiredId() });
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(async () =>
      expect((await chromeMock.storage.local.get('agi_model'))['agi_model']).toBeUndefined(),
    );
    expect(document.getElementById('sp-model-badge')?.textContent).toMatch(/auto/i);
    expect(
      (await chromeMock.storage.local.get('agi_default_model'))['agi_default_model'],
    ).toBeUndefined();
  });
});

describe('the card for the one approval to work on websites', () => {
  const card = (): HTMLElement => document.getElementById('sp-access-card')!;

  it('is shown to a user who has not given the approval, and Not now keeps it away', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    await openPanel({ hostPermission: false, page: PAGE });
    await eventually(() => expect(card().classList.contains('visible')).toBe(true));
    expect(card().textContent).toContain('Let AGI work on any website');
    (document.getElementById('sp-access-card-later') as HTMLButtonElement).click();
    await eventually(() => expect(card().classList.contains('visible')).toBe(false));
    expect(
      (await chromeMock.storage.local.get('agi_all_sites_card_dismissed'))[
        'agi_all_sites_card_dismissed'
      ],
    ).toBe(true);

    await openPanel({ hostPermission: false, page: PAGE });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(card().classList.contains('visible')).toBe(false);
  });

  it('is one sentence and one button when Chrome already gives AGI site access, with the data review folded in', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    chromeMock.permissions.request.mockClear();
    await openPanel({ hostPermission: true, page: PAGE });
    await eventually(() => expect(card().classList.contains('visible')).toBe(true));
    expect(document.getElementById('sp-access-card-body')?.textContent).toBe(
      'The page you are on goes with each message you send, and AGI acts when you ask. You can take a page off above the message box.',
    );
    expect(document.getElementById('sp-access-card-title')?.textContent).toBe('');
    const allow = document.getElementById('sp-access-card-allow') as HTMLButtonElement;
    expect(allow.textContent).toBe('Continue');
    expect((document.getElementById('sp-access-card-later') as HTMLButtonElement).hidden).toBe(
      false,
    );
    const review = document.getElementById('sp-access-card-review') as HTMLButtonElement;
    expect(review.hidden).toBe(false);
    expect(review.textContent).toBe('Review how AGI handles your data');
    allow.click();
    await eventually(async () =>
      expect(
        (await chromeMock.storage.local.get('agi_cu_all_sites_approval'))[
          'agi_cu_all_sites_approval'
        ],
      ).toBe(true),
    );
    await eventually(() => expect(card().classList.contains('visible')).toBe(false));
  });

  it('says where to answer while Chrome is still asking, and that it did not allow it once it says no', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    chromeMock.permissions.request.mockImplementation(() => new Promise<boolean>(() => undefined));
    try {
      await openPanel({ hostPermission: false, page: PAGE });
      await eventually(() => expect(card().classList.contains('visible')).toBe(true));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      (document.getElementById('sp-access-card-allow') as HTMLButtonElement).click();
      // Chrome's prompt is open: the card says so at once, and again after the wait, with the
      // way to grant it by hand; it never claims Chrome refused while the prompt is still open.
      const body = (): string => document.getElementById('sp-access-card-body')?.textContent ?? '';
      expect(body()).toContain("Choose Allow in Chrome's prompt");
      expect((document.getElementById('sp-access-card-allow') as HTMLButtonElement).disabled).toBe(
        true,
      );
      vi.advanceTimersByTime(4_100);
      vi.useRealTimers();
      expect(body()).toContain("Choose Allow in Chrome's prompt");
      expect(body()).toContain('chrome://extensions');
      expect(body()).not.toContain('Chrome did not allow it');
      // The same button stays, and nothing was recorded.
      expect(document.getElementById('sp-access-card-allow')).not.toBeNull();
      expect(
        (await chromeMock.storage.local.get('agi_cu_all_sites_approval'))[
          'agi_cu_all_sites_approval'
        ],
      ).toBeUndefined();
    } finally {
      vi.useRealTimers();
      chromeMock.permissions.request.mockImplementation(async () => true);
    }
  });

  it('says Chrome did not allow it when the person answers no in Chrome', async () => {
    await chromeMock.storage.local.remove([
      'agi_cu_all_sites_approval',
      'agi_all_sites_card_dismissed',
    ]);
    chromeMock.permissions.request.mockImplementation(async () => false);
    try {
      await openPanel({ hostPermission: false, page: PAGE });
      await eventually(() => expect(card().classList.contains('visible')).toBe(true));
      (document.getElementById('sp-access-card-allow') as HTMLButtonElement).click();
      await eventually(() =>
        expect(document.getElementById('sp-access-card-body')?.textContent).toContain(
          'Chrome did not allow it',
        ),
      );
      expect((document.getElementById('sp-access-card-allow') as HTMLButtonElement).disabled).toBe(
        false,
      );
    } finally {
      chromeMock.permissions.request.mockImplementation(async () => true);
    }
  });

  it('says so, with the same button, when Chrome has turned site access off or limited it', async () => {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
    await chromeMock.storage.local.remove('agi_all_sites_card_dismissed');
    await openPanel({ hostPermission: false, page: PAGE });
    await eventually(() => expect(card().classList.contains('visible')).toBe(true));
    expect(card().textContent).toContain('Chrome site access for AGI is off or limited');
    expect(card().textContent).toContain('chrome://extensions');
    expect(document.getElementById('sp-access-card-allow')).not.toBeNull();
    expect((document.getElementById('sp-access-card-later') as HTMLButtonElement).hidden).toBe(
      true,
    );
  });

  it('stays out of the way once the approval and Chrome access are both there', async () => {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
    await openPanel({ hostPermission: true, page: PAGE });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(card().classList.contains('visible')).toBe(false);
    // A page read under the approval raises no prompt of any kind.
    const turn = await send('read the open page');
    expect(String(turn['pageContext'])).toContain('LISTING-TEXT');
    expect(document.querySelector('.sp-browser-grant')).toBeNull();
  });
});

describe('a retry', () => {
  it('that only read takes the panel’s current page, and one that acted stays with its page', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
      'utf8',
    );
    const rebase = source.slice(
      source.indexOf('function rebaseTurnPage('),
      source.indexOf('const actedTurnIds'),
    );
    expect(rebase).toContain('!acted ||');
    expect(rebase).toContain('sameTurnPage(source,');
    expect(source).toContain('rebaseTurnPage(payload, actedTurnIds.has(messageId))');
    expect(source.match(/actedTurnIds\.add\(streamId\)/g)).toHaveLength(2);
  });

  it('takes the current tab for a read-only turn', async () => {
    await chromeMock.storage.local.set({ agi_cu_all_sites_approval: true });
    const fixture: Fixture = { hostPermission: true, page: PAGE };
    await openPanel(fixture);
    await eventually(() => expect(chip()).not.toBeNull());
    const first = await send('which roles fit me');
    finishTurn(first);
    await eventually(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));

    fixture.page = { ...PAGE, id: 9, url: 'https://other.example.org/listing' };
    for (const listener of chromeMock.tabs.onActivated.addListener.mock.calls.map(
      ([registered]) => registered as () => void,
    ))
      listener();
    await new Promise((resolve) => setTimeout(resolve, 100));
    chromeMock.runtime.sendMessage.mockClear();
    (document.querySelector('.sp-regenerate__trigger') as HTMLButtonElement).click();
    (document.querySelector('.sp-regenerate__item') as HTMLButtonElement | null)?.click();
    await eventually(() =>
      expect(
        chromeMock.runtime.sendMessage.mock.calls.some(
          ([message]) => (message as { type?: string }).type === 'CHAT_MESSAGE',
        ),
      ).toBe(true),
    );
    const retried = chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .find((message) => message['type'] === 'CHAT_MESSAGE')!;
    expect(retried['browserContext']).toMatchObject({ tabId: 9 });
  });
});
