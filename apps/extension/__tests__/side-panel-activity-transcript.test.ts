// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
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
          keys: string | string[] | null,
          callback?: (result: Record<string, unknown>) => void,
        ) => {
          const names =
            keys === null ? Object.keys(values) : typeof keys === 'string' ? [keys] : keys;
          const result = Object.fromEntries(
            names.filter((key) => key in values).map((key) => [key, structuredClone(values[key])]),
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
    permissions: { contains: vi.fn(async () => true) },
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
      allowedAutoModes: [],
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

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

function envelope(sequence: number, event: Record<string, unknown>): Record<string, unknown> {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'session-fixture',
    turnId: 'turn-fixture',
    sequence,
    emittedAtMs: Date.now(),
    event,
  };
}

function askSiteAccess(patch: Record<string, unknown>): unknown[] {
  const replies: unknown[] = [];
  for (const listener of chromeMock.messageListeners) {
    (
      listener as unknown as (
        message: unknown,
        sender: unknown,
        sendResponse: (value: unknown) => void,
      ) => unknown
    )(
      {
        type: 'REQUEST_CALLER_SITE_ACCESS',
        owner: OWNER,
        id: 'stream-closed-panel',
        tabId: 7,
        url: 'https://careers.example.com/jobs',
        scope: 'read',
        ...patch,
      },
      { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
      (value: unknown) => replies.push(value),
    );
  }
  return replies;
}

describe('a turn with narration and many searches', () => {
  it('draws one message, one narration and one grouped search row that names the queries', async () => {
    await saveActiveConversation(OWNER, [
      { role: 'user', content: 'find jobs', timestamp: 1_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: '',
        timestamp: 1_001,
        runtime: 'managed-cloud',
        streaming: true,
      },
    ]);
    chromeMock.adoptReply = () =>
      Promise.resolve({ success: true, adopted: { id: 'stream-closed-panel', text: '' } });
    await import('../src/side_panel');
    await vi.waitFor(() => expect(adoptRequests()).toHaveLength(1));
    const cid = adoptRequests()[0]!['clientInstanceId'];
    chunk(cid, { text: 'NARRATION-ONE ' });

    // While the turn runs, the worker's site access requests are answered with a status
    // and a reason, never a bare yes or no.
    expect(askSiteAccess({ clientInstanceId: 'another-panel' })).toEqual([]);
    const gone = askSiteAccess({ clientInstanceId: cid, id: 'a-finished-stream' });
    expect(gone).toHaveLength(1);
    expect(gone[0]).toMatchObject({ status: 'dismissed' });
    expect((gone[0] as { reason: string }).reason).toMatch(/closed before you answered/);
    const moved = askSiteAccess({ clientInstanceId: cid });
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({ status: 'unavailable' });
    expect((moved[0] as { reason: string }).reason).toMatch(/active page changed/);
    let sequence = 1;
    for (let index = 0; index < 4; index += 1) {
      chunk(cid, {
        agentEvent: envelope(sequence++, {
          type: 'tool-execution-start',
          toolCallId: `call-${index}`,
          name: 'web_search',
          category: 'web-search',
          summary: 'Searching the web',
          input: { query: `bay area data jobs ${index}` },
        }),
      });
      chunk(cid, {
        agentEvent: envelope(sequence++, {
          type: 'tool-execution-end',
          toolCallId: `call-${index}`,
          name: 'web_search',
          output: { ok: true },
          isError: false,
          elapsedMs: 1_000,
        }),
      });
    }
    chunk(cid, { text: 'FINAL-ANSWER' });
    chunk(cid, { text: '', done: true });
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));

    const assistants = document.querySelectorAll('#sp-messages > .sp-msg-assistant');
    expect(assistants).toHaveLength(1);
    const text = assistants[0]!.textContent ?? '';
    expect(text.split('NARRATION-ONE')).toHaveLength(2);
    expect(text.split('FINAL-ANSWER')).toHaveLength(2);

    const steps = [...document.querySelectorAll('.sp-agent-step')];
    expect(steps).toHaveLength(1);
    expect(steps[0]!.textContent).toContain('Searched the web · 4 searches');
    expect(steps[0]!.textContent).toContain('bay area data jobs 0');
    expect(steps[0]!.textContent).toContain('bay area data jobs 3');
  });
});

describe('the transcript draws each message once', () => {
  it('removes an earlier copy of a message before it appends the message again', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
      'utf8',
    );
    const render = source.slice(source.indexOf('function renderMessages(): void {'));
    const removed = render.indexOf('removeRenderedMessage(container, msg.id);');
    expect(removed).toBeGreaterThan(-1);
    expect(removed).toBeLessThan(
      render.indexOf('container.appendChild(\n        buildBubbleWithTools('),
    );
  });
});

describe('YOLO before and after the one approval to work on websites', () => {
  it('shows no per-site prompt, and one card fixes a missing approval for good', async () => {
    const page = {
      id: 7,
      windowId: 1,
      active: true,
      status: 'complete',
      title: 'Careers',
      url: 'https://careers.example.com/en/sites/CX_1',
    };
    chromeMock.tabs.query.mockImplementation(
      async (_query: unknown, callback?: (tabs: unknown[]) => void) => {
        callback?.([page]);
        return [page];
      },
    );
    Object.assign(chromeMock.tabs, { get: vi.fn(async () => page) });
    Object.assign(chromeMock, {
      scripting: {
        executeScript: vi.fn(async () => [{ documentId: 'document-1', result: page.url }]),
      },
    });
    await chromeMock.storage.local.set({ agi_cu_ask_before_acting: 'always-approve' });
    await import('../src/side_panel');
    for (const listener of chromeMock.tabs.onActivated.addListener.mock.calls.map(
      ([registered]) => registered as () => void,
    ))
      listener();
    await new Promise((resolve) => setTimeout(resolve, 50));

    document.getElementById('sp-new-chat-btn')!.click();
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    chromeMock.runtime.sendMessage.mockClear();
    const input = document.getElementById('sp-input') as HTMLTextAreaElement;
    input.value = 'what jobs match me';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    sendButton().click();
    await vi.waitFor(() =>
      expect(
        chromeMock.runtime.sendMessage.mock.calls.some(
          ([message]) => (message as { type?: string }).type === 'CHAT_MESSAGE',
        ),
      ).toBe(true),
    );
    const turn = chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .find((message) => message['type'] === 'CHAT_MESSAGE')!;

    const request = (scope: 'read' | 'act'): unknown[] =>
      askSiteAccess({
        clientInstanceId: turn['clientInstanceId'],
        id: turn['id'],
        tabId: page.id,
        url: page.url,
        scope,
      });

    // Chrome's grant is held from install, so reading also waits for the one approval: no per-site
    // prompt, the same message and the same card.
    const read = request('read');
    await vi.waitFor(() => expect(read).toHaveLength(1));
    expect(read[0]).toMatchObject({ status: 'unavailable' });
    expect(document.querySelector('.sp-browser-grant')).toBeNull();

    // Acting before the one approval to work on websites is given: no per-site prompt, one
    // message in the reply and one card in the panel that fixes it.
    const missing = request('act');
    await vi.waitFor(() => expect(missing).toHaveLength(1));
    expect(missing[0]).toMatchObject({ status: 'unavailable' });
    expect((missing[0] as { reason: string }).reason).toContain(
      'needs your approval to work on websites',
    );
    expect(document.querySelector('.sp-browser-grant')).toBeNull();
    const card = document.getElementById('sp-access-card')!;
    expect(card.classList.contains('visible')).toBe(true);
    expect(card.textContent).toContain('AGI needs your approval to work on websites');

    // One click on the card's button asks Chrome once and records the approval.
    const request_ = vi.fn(async () => true);
    Object.assign(chromeMock.permissions, { request: request_ });
    (document.getElementById('sp-access-card-allow') as HTMLButtonElement).click();
    await vi.waitFor(async () =>
      expect(
        (await chromeMock.storage.local.get('agi_cu_all_sites_approval'))[
          'agi_cu_all_sites_approval'
        ],
      ).toBe(true),
    );
    expect(request_).toHaveBeenCalledOnce();
    expect(request_).toHaveBeenCalledWith({ origins: ['http://*/*', 'https://*/*'] });

    // After that, acting on the same ordinary site needs nothing from anyone, in YOLO as well.
    const granted = request('act');
    await vi.waitFor(() => expect(granted).toHaveLength(1));
    expect(granted[0]).toMatchObject({ status: 'granted' });
    expect(document.querySelector('.sp-browser-grant')).toBeNull();
  });
});
