// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { labelPageContext } from '../src/features/side-panel/tabContext';
type ClerkAuthModule = typeof import('../src/features/cloud-bridge/clerkAuth');
type FreeTrialClientModule = typeof import('../src/features/cloud-bridge/freeTrialClient');
type CapabilityDocumentModule = typeof import('../src/features/cloud-bridge/capabilityDocument');

const chromeMock = vi.hoisted(() => {
  Object.defineProperty(document, 'adoptedStyleSheets', {
    configurable: true,
    writable: true,
    value: [],
  });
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
  const messageListeners: Array<(message: unknown, sender: { id: string; url: string }) => void> =
    [];
  const mock = {
    messageListeners,
    // Serves the tab from a private address, as an intranet site with a public name is.
    servedPrivately: false,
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
      sendMessage: vi.fn(
        (message: { type?: string; tabId?: number }, callback?: (response: unknown) => void) => {
          // The worker reports where the page asked about was served from, as the real one does: the
          // tab is found by id, a loopback host is 'local' and any other host 'public', and a 'public'
          // answer is backed by a probe record in the session ledger that the all-sites approval reads.
          if (message.type === 'CHECK_TASK_SITE_ADDRESS') {
            const answer = Promise.resolve(
              (mock.tabs.query as (query: object) => Promise<unknown>)({}),
            ).then(async (tabs) => {
              const tab = (Array.isArray(tabs) ? tabs : []).find(
                (candidate: { id?: number }) => candidate.id === message.tabId,
              ) as { url?: string } | undefined;
              if (!tab?.url) return { success: false };
              const { hostname, origin } = new URL(tab.url);
              const local =
                mock.servedPrivately ||
                hostname === 'localhost' ||
                hostname === '127.0.0.1' ||
                hostname === '[::1]' ||
                hostname.endsWith('.localhost');
              if (!local)
                await mock.storage.session.set({
                  agi_served_addresses_v1: {
                    probes: [
                      { tabId: -1, frameId: 0, origin, ip: '93.184.216.34', time: Date.now() },
                    ],
                  },
                });
              return { success: true, address: local ? 'local' : 'public', url: tab.url };
            });
            void answer.then((response) => callback?.(response));
            return answer;
          }
          const response =
            message.type === 'LIST_SCHEDULED_TASKS'
              ? { success: true, tasks: [] }
              : { success: true };
          callback?.(response);
          return Promise.resolve(response);
        },
      ),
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
      get: vi.fn(async () => ({})),
      sendMessage: vi.fn(),
      create: vi.fn(async () => ({})),
      onActivated: event(),
      onUpdated: event(),
    },
    scripting: {
      executeScript: vi.fn(async (): Promise<unknown[]> => []),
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
  tier: 'premium',
  sessionUsedPercent: 0,
  hasUsageRemaining: true,
  onChange: undefined as (() => void) | undefined,
  owner: { accountId: 'account-fixture', authIncarnation: 'session-fixture' },
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', async (importOriginal) => ({
  ...(await importOriginal<ClerkAuthModule>()),
  isClerkExtensionAuthConfigured: () => true,
  getFreshClerkAuthContext: async () => ({ token: 'fixture-session', owner: account.owner }),
  getFreshClerkToken: async () => 'fixture-session',
  observeClerkAuth: async (onChange: () => void) => {
    account.onChange = onChange;
    return () => undefined;
  },
}));

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => {
  const actual = await importOriginal<FreeTrialClientModule>();
  return {
    ...actual,
    getManagedModelAccess: async (): Promise<
      import('../src/features/cloud-bridge/freeTrialClient').ManagedModelAccess
    > => ({
      subscriptionTier: account.tier,
      subscriptionStatus: 'active',
      modelIds: [actual.FREE_TRIAL_MODEL],
      allowedAutoModes: [],
      usage: parseManagedUsageSummaryResponse({
        plan_tier: account.tier,
        usage_percentage: 0,
        usage_reset_at: null,
        period_start: null,
        period_end: null,
        session_usage_percentage: account.sessionUsedPercent,
        session_reset_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
        weekly_usage_percentage: 0,
        weekly_reset_at: null,
        flagship_weekly_usage_percentage: 0,
        flagship_weekly_reset_at: null,
        has_usage_remaining: account.hasUsageRemaining,
        usage_allocation: 'provisioned',
        subscription_status: 'active',
      }),
    }),
  };
});
vi.mock('../src/features/cloud-bridge/capabilityDocument', async (importOriginal) => ({
  ...(await importOriginal<CapabilityDocumentModule>()),
  fetchAccountSummary: async () => ({
    displayName: 'Fixture',
    email: null,
    capabilityDocument: {
      granted: [],
      deniedBy: {},
      sources: {
        model: 'fixture-model',
        tier: 'fixture-tier',
        surface: 'fixture-surface',
        settings: 'fixture-settings',
      },
    },
  }),
}));
import { parseManagedUsageSummaryResponse } from '@agiworkforce/types';

import catalog from '../_locales/en/messages.json';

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

const byId = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

const TAB = {
  id: 7,
  windowId: 1,
  url: 'https://example.com/guide',
  title: 'Guide',
  status: 'complete',
};

function offerSelection(text: string | null, inFormField = false): void {
  chromeMock.tabs.query.mockImplementation(async () => [TAB] as never[]);
  chromeMock.tabs.get.mockImplementation(async () => TAB as never);
  chromeMock.scripting.executeScript.mockImplementation(async () => [
    {
      result: inFormField ? 'form-field' : text === null ? null : { text, truncated: false },
    },
  ]);
}

const selectionChip = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('.sp-attachment-selection');

function chatMessages(): Array<Record<string, unknown>> {
  return chromeMock.runtime.sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .filter((message) => message['type'] === 'CHAT_MESSAGE');
}

const selectionItem = (): HTMLButtonElement =>
  document.getElementById('sp-attach-selection-item') as HTMLButtonElement;

// Adding a selection reads part of the page, so it is held to the page-read gate: the one approval
// to work on websites, given in the panel, covers an ordinary site; no per-site settings entry.
async function approveWebsites(approved: boolean): Promise<void> {
  await chromeMock.storage.local.set({ agi_cu_all_sites_approval: approved });
}

vi.setConfig({ testTimeout: 30_000 });

describe('a highlighted passage on the active tab', () => {
  it('is never read or attached just because the panel gains focus', async () => {
    await import('../src/side_panel');
    await vi.waitFor(() => expect((byId('sp-input') as HTMLTextAreaElement).disabled).toBe(false));
    await approveWebsites(true);
    offerSelection('Revenue grew 12% in the third quarter.');
    chromeMock.scripting.executeScript.mockClear();

    window.dispatchEvent(new Event('focus'));
    byId('sp-input').dispatchEvent(new Event('focus'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(chromeMock.scripting.executeScript).not.toHaveBeenCalled();
    expect(selectionChip()).toBeNull();
  });

  it('is attached from the plus menu, and only that passage is sent with the message', async () => {
    offerSelection('Revenue grew 12% in the third quarter.');
    selectionItem().click();
    await vi.waitFor(() => expect(selectionChip()).not.toBeNull());
    expect(selectionChip()!.textContent).toContain('Selected text from example.com');
    expect(selectionChip()!.textContent).toContain('Revenue grew 12% in the third quarter.');
    expect(chromeMock.scripting.executeScript).toHaveBeenCalledWith(
      expect.objectContaining({ target: { tabId: 7 } }),
    );

    const input = byId('sp-input') as HTMLTextAreaElement;
    input.value = 'Summarize this';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    byId('sp-send-btn').click();

    await vi.waitFor(() => expect(chatMessages()).toHaveLength(1));
    expect(chatMessages()[0]!['pageContext']).toBe(
      labelPageContext('Revenue grew 12% in the third quarter.', { url: TAB.url }, 'selection'),
    );
    expect(selectionChip()).toBeNull();
    await vi.waitFor(() =>
      expect(byId('sp-messages').textContent).toContain('Selected text from example.com'),
    );
  });

  it('can be dismissed', async () => {
    document.getElementById('sp-new-chat-btn')!.click();
    offerSelection('A different passage.');
    selectionItem().click();
    await vi.waitFor(() => expect(selectionChip()).not.toBeNull());

    selectionChip()!.querySelector<HTMLButtonElement>('.sp-attachment-remove')!.click();
    expect(selectionChip()).toBeNull();
  });

  it('is not read before the one approval to work on websites; the panel asks for it and then reads', async () => {
    document.getElementById('sp-new-chat-btn')!.click();
    await approveWebsites(false);
    chromeMock.scripting.executeScript.mockClear();
    offerSelection('The reef hosts many species.');
    selectionItem().click();
    // The approval is asked in the panel itself, in one step: no trip to Extension settings.
    await vi.waitFor(() => expect(byId('sp-access-card').classList.contains('visible')).toBe(true));
    expect(byId('sp-attachment-bar').textContent).not.toContain('Extension settings');
    expect(chromeMock.scripting.executeScript).not.toHaveBeenCalled();
    expect(selectionChip()).toBeNull();
    await approveWebsites(true);
    await vi.waitFor(() => expect(selectionChip()).not.toBeNull(), { timeout: 3_000 });
    expect(selectionChip()!.textContent).toContain('The reef hosts many species.');
    selectionChip()!.querySelector<HTMLButtonElement>('.sp-attachment-remove')!.click();
  });

  it('asks in the panel about a page on a private address, once, and reads only when allowed', async () => {
    document.getElementById('sp-new-chat-btn')!.click();
    chromeMock.servedPrivately = true;
    try {
      chromeMock.scripting.executeScript.mockClear();
      offerSelection('Payroll closes on Friday.');
      const cards = (): NodeListOf<HTMLElement> => document.querySelectorAll('.sp-browser-grant');
      selectionItem().click();
      await vi.waitFor(() => expect(cards()).toHaveLength(1));
      const first = cards()[0];
      selectionItem().click();
      await vi.waitFor(() => expect(cards()[0]).not.toBe(first));
      expect(cards()).toHaveLength(1);
      expect(chromeMock.scripting.executeScript).not.toHaveBeenCalled();
      expect(selectionChip()).toBeNull();
      const allow = [...cards()[0]!.querySelectorAll('button')].find(
        (button) => button.textContent === 'Allow for this task',
      )!;
      await vi.waitFor(() => expect(allow.disabled).toBe(false));
      allow.click();
      await vi.waitFor(() => expect(selectionChip()).not.toBeNull());
      expect(selectionChip()!.textContent).toContain('Payroll closes on Friday.');
      expect(cards()).toHaveLength(0);
      selectionChip()!.querySelector<HTMLButtonElement>('.sp-attachment-remove')!.click();
    } finally {
      chromeMock.servedPrivately = false;
    }
  });

  it('says so when the page has no readable selection', async () => {
    offerSelection(null);
    selectionItem().click();
    await vi.waitFor(() =>
      expect(byId('sp-attachment-bar').textContent).toContain(
        'Select some text on the page first.',
      ),
    );
    expect(selectionChip()).toBeNull();
  });

  it('says text in a form field cannot be added, instead of asking the user to select some', async () => {
    document.getElementById('sp-new-chat-btn')!.click();
    offerSelection(null, true);
    selectionItem().click();
    await vi.waitFor(() =>
      expect(byId('sp-attachment-bar').textContent).toContain(
        "Text in a form field can't be added. Select text on the page itself.",
      ),
    );
    expect(byId('sp-attachment-bar').textContent).not.toContain(
      'Select some text on the page first.',
    );
    expect(selectionChip()).toBeNull();
  });
});
