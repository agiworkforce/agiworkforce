/**
 * The panel chrome: a compact top bar, a conversation title row with an
 * actions menu, and a small More popover that replaced the full-height drawer.
 * These tests mount the real `buildUI()` and drive the real listeners.
 *
 * @vitest-environment jsdom
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('../src/features/cloud-bridge/clerkAuth');
type ScanModule1 = typeof import('../src/features/cloud-bridge/freeTrialClient');
type ScanModule2 = typeof import('../src/features/cloud-bridge/capabilityDocument');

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
  const mock = {
    sent: [] as Array<{ type?: string } & Record<string, unknown>>,
    runtime: {
      id: 'test-extension',
      onMessage: event(),
      onConnect: event(),
      connect: vi.fn(() => ({
        onMessage: event(),
        onDisconnect: event(),
        postMessage: vi.fn(),
        disconnect: vi.fn(),
      })),
      sendMessage: vi.fn(
        (message: { type?: string } & Record<string, unknown>, callback?: (r: unknown) => void) => {
          mock.sent.push(message);
          const response = { success: true };
          callback?.(response);
          return Promise.resolve(response);
        },
      ),
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      getManifest: vi.fn(() => ({ version: '1.2.0' })),
      openOptionsPage: vi.fn(),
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
  owner: { accountId: 'account-fixture', authIncarnation: 'session-fixture' },
}));

vi.mock('../src/features/cloud-bridge/clerkAuth', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isClerkExtensionAuthConfigured: () => true,
  getFreshClerkAuthContext: async () => ({ token: 'fixture-session', owner: account.owner }),
  getFreshClerkToken: async () => 'fixture-session',
  observeClerkAuth: async () => () => undefined,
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
        usage_allocation: 'provisioned',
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
    planName: 'Pro',
    planTier: 'premium',
    greetingName: 'Ada Lovelace',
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
import { MANAGED_CLOUD_ORGANIZATION_HEADER } from '@agiworkforce/cloud-contracts';
import { BROWSER_PAIRING_LABELS, parseManagedUsageSummaryResponse } from '@agiworkforce/types';
import {
  deleteConversation,
  getConversation,
  recordCloudSyncState,
  saveConversation,
} from '../src/features/background/conversation-history';
import { optionsDestinations } from '../src/features/options/destinations';
import catalog from '../_locales/en/messages.json';
import '../src/side_panel';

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

const byId = (id: string): HTMLElement | null => document.getElementById(id);

function moreMenu(): HTMLElement {
  const menu = byId('sp-more-menu');
  if (!menu) throw new Error('the More popover was never built');
  return menu;
}

function menuLabels(menu: HTMLElement): string[] {
  return Array.from(menu.querySelectorAll('[role="menuitem"]')).map(
    (item) => item.textContent?.trim() ?? '',
  );
}

function accountMenuLabels(): string[] {
  return ['spAccountSettings', 'spAccountMemory', 'spAccountUpgrade', 'spAccountLogOut'].map(
    (key) => catalogMessage(key, []),
  );
}

function panelMenuLabels(menu: HTMLElement): string[] {
  const logOut = catalogMessage('spAccountLogOut', []);
  return Array.from(menu.querySelectorAll('[role="menuitem"]'))
    .filter((item) => !item.closest('.sp-more-account'))
    .map((item) => item.textContent?.trim() ?? '')
    .filter((label) => label !== logOut);
}

async function openSavedConversation(
  content: string,
  cloudSync?: Parameters<typeof recordCloudSyncState>[2],
): Promise<string> {
  const conversationId = await saveConversation(account.owner, [
    { role: 'user', content, timestamp: Date.now(), runtime: 'managed-cloud' },
  ]);
  if (cloudSync) await recordCloudSyncState(account.owner, conversationId, cloudSync);
  byId('sp-history-btn')!.click();
  let restore!: HTMLButtonElement;
  await vi.waitFor(() => {
    restore = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore="true"]'),
    ).find((button) => button.textContent?.includes(content))!;
    expect(restore).toBeDefined();
  });
  restore.click();
  await vi.waitFor(() => expect(byId('sp-messages')!.textContent).toContain(content));
  return conversationId;
}

function openTitleMenu(): HTMLElement {
  const trigger = byId('sp-title-menu-btn');
  if (!trigger) throw new Error('the title menu trigger was never built');
  trigger.click();
  const menu = byId('sp-title-menu');
  if (!menu) throw new Error('the title menu was never built');
  return menu;
}

function titleMenuItem(label: string): HTMLButtonElement {
  const item = Array.from(
    byId('sp-title-menu')!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
  ).find((candidate) => candidate.textContent?.trim() === label);
  if (!item) throw new Error(`title menu has no "${label}" item`);
  return item;
}

beforeEach(async () => {
  byId('sp-new-chat-btn')!.click();
  chromeMock.sent.length = 0;
  chromeMock.tabs.create.mockClear();
  chromeMock.runtime.openOptionsPage.mockClear();
  byId('sp-title-menu')?.setAttribute('hidden', '');
  document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  await vi.waitFor(() => expect((byId('sp-input') as HTMLTextAreaElement).disabled).toBe(false));
});

describe('top bar', () => {
  it('shows History, New chat and More with no plan badge, drawer or view tabs', () => {
    const right = byId('sp-header-right')!;
    const buttons = Array.from(right.querySelectorAll('button')).map((button) => button.id);
    expect(buttons).toEqual(
      expect.arrayContaining(['sp-history-btn', 'sp-new-chat-btn', 'sp-menu-btn']),
    );
    expect(byId('sp-quota-badge')).toBeNull();
    expect(byId('sp-quota-badge-slot')).toBeNull();
    expect(byId('sp-drawer')).toBeNull();
    expect(byId('sp-drawer-overlay')).toBeNull();
    expect(byId('sp-workflows')).toBeNull();
    expect(byId('sp-tab-workflows')).toBeNull();
    expect(byId('sp-tab-cloud-runs')).toBeNull();
    expect(byId('sp-tab-page')).toBeNull();
  });
});

/** The window for the in-page launcher, and the id that says whose permissions end with the port. */
const PANEL_ANNOUNCED = { windowId: 1, clientInstanceId: expect.stringMatching(/^[0-9a-f-]{36}$/) };

describe('side panel presence', () => {
  it('announces its window to the background so the in-page launcher can hide', async () => {
    const connection = chromeMock.runtime.connect.mock.calls.find(
      ([options]) => (options as { name?: string }).name === 'agi-side-panel',
    );
    expect(connection).toBeDefined();
    const port = chromeMock.runtime.connect.mock.results[
      chromeMock.runtime.connect.mock.calls.indexOf(connection!)
    ]!.value as { postMessage: ReturnType<typeof vi.fn> };
    await vi.waitFor(() => expect(port.postMessage).toHaveBeenCalledWith(PANEL_ANNOUNCED));
  });
});

describe('starting a temporary chat', () => {
  it('says that the chats of the day are used up when the server refuses one for that', async () => {
    const message = 'Today’s conversations are used up. Start more after midnight UTC.';
    const fetchMock = vi.mocked(globalThis.fetch);
    const previousFetch = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) =>
      String(input).includes('/api/chat/conversations')
        ? Response.json(
            {
              error: {
                code: 'RATE_LIMIT_EXCEEDED',
                message,
                details: { code: 'free_daily_conversation_limit_reached' },
              },
            },
            { status: 429 },
          )
        : previousFetch(input, init),
    );
    const transcript = () => byId('sp-messages')!.textContent ?? '';
    try {
      byId('sp-temporary-item')!.click();
      const composer = byId('sp-input') as HTMLTextAreaElement;
      composer.value = 'A question past the limit';
      composer.dispatchEvent(new Event('input', { bubbles: true }));
      composer.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await vi.waitFor(() => expect(transcript()).toContain(message));
      expect(transcript()).not.toContain(catalogMessage('spTemporaryChatUnavailable', []));
    } finally {
      const end = byId('sp-temporary-notice-end')!;
      end.click();
      end.click();
      await vi.waitFor(() => expect(transcript()).not.toContain('A question past the limit'));
      fetchMock.mockImplementation(previousFetch);
    }
  });
});

describe('ending a temporary chat', () => {
  const temporary = {
    id: '66666666-6666-4666-8666-666666666666',
    organization_id: '88888888-8888-4888-8888-888888888888',
    title: null,
    model: null,
    project_id: null,
    pinned: false,
    starred: false,
    archived: false,
    is_temporary: true,
    created_at: '2026-08-12T00:00:00.000Z',
    updated_at: '2026-08-12T00:00:00.000Z',
  };

  let deletes: RequestInit[];
  let answerDelete: () => Response | Promise<Response>;
  let restoreFetch: () => void;

  const deleteAnswer = (status: number) =>
    new Response(JSON.stringify({ success: true }), { status });
  const transcript = () => byId('sp-messages')!.textContent ?? '';
  const notice = () => byId('sp-temporary-notice-text')!.textContent;
  const end = () => byId('sp-temporary-notice-end')!.click();
  const composer = () => byId('sp-input') as HTMLTextAreaElement;
  const send = (text: string) => {
    composer().value = text;
    composer().dispatchEvent(new Event('input', { bubbles: true }));
    composer().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
  };
  const failed = () =>
    vi.waitFor(() => expect(notice()).toBe(catalogMessage('spTemporaryChatEndFailed', [])));

  beforeEach(async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    const previousFetch = fetchMock.getMockImplementation()!;
    restoreFetch = () => fetchMock.mockImplementation(previousFetch);
    deletes = [];
    answerDelete = () => deleteAnswer(200);
    fetchMock.mockImplementation(async (input, init) => {
      if (!String(input).includes('/api/chat/conversations')) return previousFetch(input, init);
      if (init?.method === 'DELETE') {
        deletes.push(init);
        return answerDelete();
      }
      return new Response(JSON.stringify({ conversation: temporary }), { status: 200 });
    });
    byId('sp-temporary-item')!.click();
    send('A private question');
    await vi.waitFor(() => expect(transcript()).toContain('A private question'));
    await vi.waitFor(() =>
      expect(chromeMock.sent).toContainEqual(
        expect.objectContaining({ conversationId: temporary.id }),
      ),
    );
  });

  afterEach(async () => {
    answerDelete = () => deleteAnswer(200);
    if (transcript().includes('A private question')) end();
    await vi.waitFor(() => expect(transcript()).not.toContain('A private question'));
    restoreFetch();
  });

  it.each([
    ['has deleted it', 200],
    ['no longer has it', 404],
  ])('keeps the chat until the server %s, and says when it could not', async (_case, gone) => {
    answerDelete = () => deleteAnswer(503);
    end();
    end();
    await failed();
    expect(transcript()).toContain('A private question');
    expect(new Headers(deletes[0]!.headers).get(MANAGED_CLOUD_ORGANIZATION_HEADER)).toBe(
      temporary.organization_id,
    );

    answerDelete = () => deleteAnswer(gone);
    end();
    await vi.waitFor(() => expect(transcript()).not.toContain('A private question'));
    expect(deletes).toHaveLength(2);
  });

  it('stops the reply at once, without waiting for the server or sending what is queued', async () => {
    send('A queued question');
    let answer!: (response: Response) => void;
    answerDelete = () => new Promise((settle) => (answer = settle));
    const cancels = () => chromeMock.sent.filter((message) => message.type === 'CANCEL_STREAM');
    const turns = () =>
      chromeMock.sent.filter((message) => message['conversationId'] === temporary.id).length;
    const sentBefore = turns();
    expect(cancels()).toHaveLength(0);

    end();
    end();

    expect(cancels()).toHaveLength(1);
    await vi.waitFor(() => expect(deletes).toHaveLength(1));
    answer(deleteAnswer(503));
    await failed();
    expect(turns()).toBe(sentBefore);
    expect(composer().value).toContain('A queued question');
  });

  it('takes no message, new chat or other chat while the server is deleting it', async () => {
    let answer!: (response: Response) => void;
    answerDelete = () => new Promise((settle) => (answer = settle));
    end();
    end();
    await vi.waitFor(() => expect(deletes).toHaveLength(1));

    send('Sent too late');
    byId('sp-new-chat-btn')!.click();
    expect(transcript()).toContain('A private question');
    expect(transcript()).not.toContain('Sent too late');
    expect(composer().value).toBe('Sent too late');

    answer(deleteAnswer(503));
    await failed();
    expect((byId('sp-new-chat-btn') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('More popover', () => {
  it('has the panel actions, optional web link and version footer', () => {
    byId('sp-menu-btn')!.click();
    const menu = moreMenu();
    expect(menu.hidden).toBe(false);
    expect(menu.getAttribute('role')).toBe('menu');
    expect(byId('sp-menu-btn')!.getAttribute('aria-expanded')).toBe('true');
    const labels = panelMenuLabels(menu);
    expect(labels.filter((label) => label !== catalogMessage('spHistoryOpenInWeb', []))).toEqual(
      ['spCloseTabs', 'spExtensionSettings', 'spMoreShortcuts', 'spMoreHelp'].map((key) =>
        catalogMessage(key, []),
      ),
    );
    const cleanup = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
      (item) => item.textContent?.trim() === catalogMessage('spCloseTabs', []),
    );
    expect(cleanup?.querySelector('.sp-external-mark')).toBeNull();
    expect(menu.querySelector('.sp-more-footer')?.textContent).toContain('v1.2.0');
  });

  it('greets the account by first name in the empty state, like web', async () => {
    await vi.waitFor(() => {
      const greeting = byId('sp-empty-greeting')!;
      expect(greeting.hidden).toBe(false);
      expect(greeting.textContent).toContain('Ada');
      expect(greeting.textContent).not.toContain('Lovelace');
    });
  });

  it('names the signed-in account and plan like the web account menu', async () => {
    await vi.waitFor(() => {
      byId('sp-menu-btn')!.click();
      const header = moreMenu().querySelector('.sp-more-account-header');
      expect(header?.textContent).toContain('Pro');
      expect(header?.textContent).toContain(account.owner.authIncarnation);
    });
    expect(menuLabels(moreMenu())).toEqual(expect.arrayContaining(accountMenuLabels()));
    const usage = moreMenu().querySelector<HTMLButtonElement>('.sp-more-usage')!;
    expect(usage.getAttribute('aria-label')).toBe(catalogMessage('spAccountUsageUsed', ['0']));
    chromeMock.tabs.create.mockClear();
    usage.click();
    expect((chromeMock.tabs.create.mock.calls[0]![0] as { url: string }).url).toContain(
      '/settings/usage?from=chrome-extension',
    );
  });

  it('moves focus with arrow keys, closes on Escape and returns focus to the trigger', () => {
    byId('sp-menu-btn')!.click();
    const menu = moreMenu();
    const items = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    expect(document.activeElement).toBe(items[0]);
    items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[1]);
    items[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(byId('sp-menu-btn'));
  });

  it('closes on an outside pointer press', () => {
    byId('sp-menu-btn')!.click();
    byId('sp-messages')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(moreMenu().hidden).toBe(true);
  });

  it('has the item AGI Desktop names as the way to the pairing', () => {
    byId('sp-menu-btn')!.click();
    expect(panelMenuLabels(moreMenu())).toContain(BROWSER_PAIRING_LABELS.menuItem);
  });

  it('links Extension settings, Shortcuts and Help to Options destinations', async () => {
    const targets = optionsDestinations().map((destination) => destination.target);
    byId('sp-menu-btn')!.click();
    // With no settings tab open, each item opens one; the open looks for an
    // existing settings tab first, so the new tab arrives after that query.
    const open = async (label: string): Promise<string> => {
      chromeMock.tabs.create.mockClear();
      Array.from(moreMenu().querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === label)!
        .click();
      await vi.waitFor(() => expect(chromeMock.tabs.create).toHaveBeenCalled());
      return (chromeMock.tabs.create.mock.calls[0]![0] as { url: string }).url;
    };
    const settings = await open(catalogMessage('spExtensionSettings', []));
    expect(settings).toBe(`chrome-extension://test/src/options.html#opt-permissions`);
    expect(targets).toContain('opt-permissions');
    byId('sp-menu-btn')!.click();
    const shortcuts = await open(catalogMessage('spMoreShortcuts', []));
    expect(shortcuts).toBe(`chrome-extension://test/src/options.html#opt-shortcuts`);
    expect(targets).toContain('opt-shortcuts');
    byId('sp-menu-btn')!.click();
    await open(catalogMessage('spMoreHelp', []));
    expect(chromeMock.tabs.create).toHaveBeenCalledOnce();
    expect(moreMenu().hidden).toBe(true);
  });
});

describe('cached recent chat activation', () => {
  it('keeps the draft notice visible when switching away from an unsent chat', async () => {
    const content = 'Saved chat for the draft guard';
    const conversationId = await openSavedConversation(content);
    byId('sp-new-chat-btn')!.click();
    const input = byId('sp-input') as HTMLTextAreaElement;
    const draft = 'A draft I still need';
    input.value = draft;
    input.dispatchEvent(new Event('input', { bubbles: true }));

    try {
      byId('sp-history-btn')!.click();
      let restore: HTMLButtonElement | undefined;
      await vi.waitFor(() => {
        restore = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore]'),
        ).find((button) => button.textContent?.includes(content));
        expect(restore).toBeDefined();
      });
      restore!.click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(document.querySelector('.sp-drawer-history-error')?.textContent).toBe(
        catalogMessage('spUnstartedDraftKeep', []),
      );
      expect(byId('sp-recents')?.hidden).toBe(false);
      expect(input.value).toBe(draft);
    } finally {
      byId('sp-recents-close')!.click();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('acknowledges a cached row after a new chat while its refresh is pending', async () => {
    const content = 'Cached history generation fixture';
    const conversationId = await openSavedConversation(content);
    byId('sp-history-btn')!.click();
    await vi.waitFor(() =>
      expect(document.querySelector('[data-conversation-restore]')).not.toBeNull(),
    );
    byId('sp-recents-close')!.click();
    byId('sp-new-chat-btn')!.click();
    const original = chromeMock.storage.local.get.getMockImplementation();
    if (!original) throw new Error('Storage fixture has no implementation');
    let blocked = true;
    const waiting: Array<() => Promise<void>> = [];
    chromeMock.storage.local.get.mockImplementation((...args) => {
      if (!blocked) return original(...args);
      return new Promise<Record<string, unknown>>((resolve) => {
        waiting.push(async () => {
          resolve(await original(...args));
        });
      });
    });
    let acknowledged = false;
    try {
      byId('sp-history-btn')!.click();
      const row = Array.from(
        document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore]'),
      ).find((button) => button.textContent?.includes(content));
      expect(row).toBeDefined();
      expect(row!.disabled).toBe(false);
      row!.click();
      expect(document.querySelector('.sp-drawer-history-error')?.textContent).toBe(
        catalogMessage('spHistoryOpening', []),
      );
      expect((document.querySelector('.sp-drawer-history-error') as HTMLElement).hidden).toBe(
        false,
      );
      acknowledged = true;
    } finally {
      blocked = false;
      await Promise.all(waiting.map((release) => release()));
      chromeMock.storage.local.get.mockImplementation(original);
      if (acknowledged)
        await vi.waitFor(() => expect(byId('sp-messages')?.textContent).toContain(content));
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('More popover Open in web', () => {
  it('opens the current account chat on the web and is absent for a device-only chat', async () => {
    const content = 'Open in web fixture question';
    const conversationId = await saveConversation(account.owner, [
      { role: 'user', content, timestamp: Date.now(), runtime: 'managed-cloud' },
    ]);
    const cloudId = '8b1c1f0e-6a42-4c55-9a41-2f3f6f2f6a11';
    await recordCloudSyncState(account.owner, conversationId, {
      conversationId: cloudId,
      organizationId: null,
    });
    try {
      byId('sp-history-btn')!.click();
      await vi.waitFor(() => {
        const restore = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore="true"]'),
        ).find((button) => button.textContent?.includes(content));
        expect(restore).toBeDefined();
        restore!.click();
      });
      await vi.waitFor(() => expect(byId('sp-title-row')!.hidden).toBe(false));
      await vi.waitFor(() =>
        expect(byId('sp-title-menu')?.textContent).toContain(
          catalogMessage('spHistoryArchive', []),
        ),
      );
      byId('sp-menu-btn')!.click();
      const open = Array.from(
        moreMenu().querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
      ).find((item) => item.textContent?.trim() === catalogMessage('spHistoryOpenInWeb', []))!;
      expect(open).toBeDefined();
      expect(panelMenuLabels(moreMenu())).toHaveLength(5);
      expect(panelMenuLabels(moreMenu())).toContain(catalogMessage('spCloseTabs', []));
      open.click();
      expect((chromeMock.tabs.create.mock.calls[0]![0] as { url: string }).url).toContain(
        `/chat/${cloudId}`,
      );
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('Continue on phone', () => {
  it('shows the cross-device chat link for an account chat and is absent for a device-only chat', async () => {
    const deviceOnly = await openSavedConversation('Device only phone fixture');
    try {
      expect(menuLabels(openTitleMenu())).not.toContain(
        catalogMessage('spTitleContinueOnPhone', []),
      );
    } finally {
      await deleteConversation(account.owner, deviceOnly);
    }
    const content = 'Continue on phone fixture question';
    const conversationId = await saveConversation(account.owner, [
      { role: 'user', content, timestamp: Date.now(), runtime: 'managed-cloud' },
    ]);
    const cloudId = '5f0c2e7a-1b3d-4c8e-9a6f-0d2b4e6a8c10';
    await recordCloudSyncState(account.owner, conversationId, {
      conversationId: cloudId,
      organizationId: null,
    });
    try {
      byId('sp-history-btn')!.click();
      await vi.waitFor(() => {
        const restore = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore="true"]'),
        ).find((button) => button.textContent?.includes(content));
        expect(restore).toBeDefined();
        restore!.click();
      });
      await vi.waitFor(() =>
        expect(byId('sp-title-menu')?.textContent).toContain(
          catalogMessage('spTitleContinueOnPhone', []),
        ),
      );
      titleMenuItem(catalogMessage('spTitleContinueOnPhone', [])).click();
      const sheet = byId('sp-phone')!;
      expect(sheet.hidden).toBe(false);
      expect(sheet.querySelector('.sp-phone-link')?.textContent).toMatch(
        new RegExp(`/open/chat/${cloudId}$`),
      );
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('chat favourites', () => {
  it('offers Pin as the one favourite action, like web, in both chat menus', async () => {
    const content = 'Favourite fixture question';
    const conversationId = await openSavedConversation(content);
    try {
      const titleLabels = menuLabels(openTitleMenu());
      expect(titleLabels).toContain(catalogMessage('spHistoryPin', []));
      expect(titleLabels).not.toContain('Star');
      byId('sp-history-btn')!.click();
      let rowMenu!: HTMLElement;
      await vi.waitFor(() => {
        const more = Array.from(
          document.querySelectorAll<HTMLButtonElement>('#sp-recents .sp-drawer-history-more'),
        ).find((button) => button.getAttribute('aria-label')?.includes(content));
        expect(more).toBeDefined();
        more!.click();
        rowMenu = more!.parentElement!.querySelector<HTMLElement>('[role="menu"]')!;
        expect(rowMenu).toBeTruthy();
      });
      const rowLabels = menuLabels(rowMenu);
      expect(rowLabels).toContain(catalogMessage('spHistoryPin', []));
      expect(rowLabels).not.toContain('Star');
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('sharing from recent chats', () => {
  async function rowShareItem(content: string): Promise<HTMLButtonElement> {
    byId('sp-history-btn')!.click();
    let share!: HTMLButtonElement;
    await vi.waitFor(() => {
      const more = Array.from(
        document.querySelectorAll<HTMLButtonElement>('#sp-recents .sp-drawer-history-more'),
      ).find((button) => button.getAttribute('aria-label')?.includes(content));
      expect(more).toBeDefined();
      more!.click();
      const menu = more!.parentElement!.querySelector<HTMLElement>('[role="menu"]')!;
      share = Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).find(
        (item) => item.textContent?.trim() === catalogMessage('spHistoryShare', []),
      )!;
      expect(share).toBeDefined();
    });
    return share;
  }

  it('explains, instead of sharing, a chat kept only in this browser', async () => {
    const content = 'Device only share fixture';
    const conversationId = await openSavedConversation(content);
    try {
      const share = await rowShareItem(content);
      const reason = catalogMessage('spHistoryShareLocalOnly', []);
      expect(share.getAttribute('aria-disabled')).toBe('true');
      expect(share.title).toBe(reason);
      share.click();
      expect(document.querySelector('.sp-drawer-history-share-text')).toBeNull();
      expect(document.querySelector('.sp-drawer-history-error')?.textContent).toBe(reason);
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('offers share for a chat saved to the account', async () => {
    const content = 'Account share fixture';
    const conversationId = await openSavedConversation(content, {
      conversationId: '6a1d3f8b-2c4e-4d9f-8b7a-1e3c5d7f9a20',
      organizationId: null,
      createAcknowledged: true,
      state: 'idle',
    });
    try {
      const share = await rowShareItem(content);
      expect(share.hasAttribute('aria-disabled')).toBe(false);
      share.click();
      expect(document.querySelector('.sp-drawer-history-share-text')?.textContent).toBe(
        catalogMessage('spHistoryShareConfirm', []),
      );
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('saving a chat so it can be shared', () => {
  const differs =
    'This chat has changes that are not saved to your account yet. Wait for them to save, then share again.';

  async function shareRecovery(
    content: string,
    saveAnswer: Record<string, unknown>,
  ): Promise<{ conversationId: string; restore: () => void }> {
    const conversationId = await openSavedConversation(content, {
      conversationId: '7b2e4c9d-3f5a-4e8b-9c1d-2f4a6b8c0e31',
      organizationId: null,
      createAcknowledged: true,
      state: 'error',
      lastError: 'Saving to your account is temporarily unavailable.',
      retryAfter: Date.now() + 300_000,
    });
    const previousFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/api/share')
        ? Response.json({ error: { code: 'CONFLICT', message: differs } }, { status: 409 })
        : previousFetch(input, init),
    ) as typeof fetch;
    const original = chromeMock.runtime.sendMessage.getMockImplementation()!;
    chromeMock.runtime.sendMessage.mockImplementation(
      (message: { type?: string } & Record<string, unknown>, callback?: (r: unknown) => void) => {
        if (message.type !== 'SAVE_CONVERSATION_NOW') return original(message, callback);
        chromeMock.sent.push(message);
        return Promise.resolve(saveAnswer);
      },
    );
    const restore = (): void => {
      globalThis.fetch = previousFetch;
      chromeMock.runtime.sendMessage.mockImplementation(original);
    };
    byId('sp-history-btn')!.click();
    await vi.waitFor(() =>
      expect(byId('sp-recents')?.textContent).toContain(
        catalogMessage('spHistoryRefreshFailed', []),
      ),
    );
    await vi.waitFor(() => {
      const more = Array.from(
        document.querySelectorAll<HTMLButtonElement>('#sp-recents .sp-drawer-history-more'),
      ).find((button) => button.getAttribute('aria-label')?.includes(content));
      expect(more).toBeDefined();
      more!.click();
      const menu = more!.parentElement!.querySelector<HTMLElement>('[role="menu"]')!;
      Array.from(menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === catalogMessage('spHistoryShare', []))!
        .click();
    });
    createLinkButton().click();
    await vi.waitFor(() => expect(recoveryButton()).not.toBeNull());
    expect(recoveryButton()!.textContent).toBe(catalogMessage('spHistoryShareSaveNow', []));
    return { conversationId, restore };
  }

  const createLinkButton = (): HTMLButtonElement =>
    Array.from(
      document.querySelectorAll<HTMLButtonElement>('.sp-drawer-history-confirm button'),
    ).find((button) => button.textContent === catalogMessage('spHistoryShareCreate', []))!;
  const recoveryButton = (): HTMLButtonElement | null =>
    document.querySelector<HTMLButtonElement>('.sp-drawer-history-share-recovery');
  const shareText = (): string | null | undefined =>
    document.querySelector('.sp-drawer-history-share-text')?.textContent;

  it('starts a real save now, despite an earlier failure, and says when the link can be made', async () => {
    const { conversationId, restore } = await shareRecovery('Save now share fixture', {
      success: true,
      status: 'saved',
    });
    try {
      recoveryButton()!.click();
      await vi.waitFor(() => expect(shareText()).toBe(catalogMessage('spHistoryShareSaved', [])));
      expect(chromeMock.sent).toContainEqual({
        type: 'SAVE_CONVERSATION_NOW',
        owner: account.owner,
        conversationId,
      });
      expect(chromeMock.sent.some((message) => message.type === 'SYNC_CONVERSATION')).toBe(false);
      expect(recoveryButton()).toBeNull();
      expect(createLinkButton().disabled).toBe(false);
    } finally {
      restore();
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('keeps Save changes now off until the time the account asked to wait', async () => {
    const { conversationId, restore } = await shareRecovery('Save wait share fixture', {
      success: true,
      status: 'not-saved',
      reason: 'Too many requests.',
      retryAt: Date.now() + 120_000,
    });
    try {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      recoveryButton()!.click();
      await vi.waitFor(() =>
        expect(shareText()).toContain(
          catalogMessage('spHistoryShareSaveAgainAt', ['@']).split('@')[0]!,
        ),
      );
      expect(shareText()).toContain('Too many requests.');
      expect(recoveryButton()!.disabled).toBe(true);
      const sends = chromeMock.sent.filter((m) => m.type === 'SAVE_CONVERSATION_NOW').length;
      recoveryButton()!.click();
      expect(chromeMock.sent.filter((m) => m.type === 'SAVE_CONVERSATION_NOW')).toHaveLength(sends);
      vi.advanceTimersByTime(120_000);
      expect(recoveryButton()!.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
      restore();
      await deleteConversation(account.owner, conversationId);
    }
  });

  it.each([
    [
      'names the day of a wait that ends tomorrow',
      'Save wait tomorrow fixture',
      20 * 60 * 60_000,
      true,
    ],
    [
      'gives only the time of a wait that ends today',
      'Save wait today fixture',
      30 * 60_000,
      false,
    ],
  ])('%s', async (_name, content, waitMs, dated) => {
    const answer: Record<string, unknown> = {
      success: true,
      status: 'not-saved',
      reason: 'Too many requests.',
    };
    const { conversationId, restore } = await shareRecovery(content, answer);
    try {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      vi.setSystemTime(new Date(2026, 10, 12, 16, 0, 0));
      const retryAt = new Date(Date.now() + waitMs);
      answer['retryAt'] = retryAt.getTime();
      recoveryButton()!.click();
      await vi.waitFor(() =>
        expect(shareText()).toContain(
          catalogMessage('spHistoryShareSaveAgainAt', ['@']).split('@')[0]!,
        ),
      );
      const day = retryAt.toLocaleDateString(undefined, { dateStyle: 'medium' });
      const time = retryAt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      expect(shareText()).toContain(time);
      if (dated) expect(shareText()).toContain(day);
      else expect(shareText()).not.toContain(day);
      expect(recoveryButton()!.disabled).toBe(true);
    } finally {
      vi.useRealTimers();
      restore();
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('drops Save changes now when the account refuses for a reason a retry cannot fix', async () => {
    const reason = 'Your workspace administrator has turned off saving chats from the extension.';
    const { conversationId, restore } = await shareRecovery('Save refused share fixture', {
      success: true,
      status: 'refused',
      reason,
    });
    try {
      recoveryButton()!.click();
      await vi.waitFor(() => expect(shareText()).toBe(reason));
      expect(recoveryButton()).toBeNull();
    } finally {
      restore();
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('says why the save failed and lets the user try again', async () => {
    const reason = 'Your workspace administrator has turned off saving chats from the extension.';
    const { conversationId, restore } = await shareRecovery('Save failed share fixture', {
      success: true,
      status: 'not-saved',
      reason,
    });
    try {
      recoveryButton()!.click();
      await vi.waitFor(() => expect(shareText()).toBe(reason));
      expect(recoveryButton()!.disabled).toBe(false);
      expect(createLinkButton().disabled).toBe(false);
    } finally {
      restore();
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('conversation title row', () => {
  it('is hidden until a conversation exists, then names it with an actions menu', async () => {
    expect(byId('sp-title-row')!.hidden).toBe(true);
    const conversationId = await openSavedConversation('Title row fixture question');
    try {
      expect(byId('sp-title-row')!.hidden).toBe(false);
      expect(byId('sp-title-text')!.textContent).toContain('Title row fixture question');
      const menu = openTitleMenu();
      expect(menu.getAttribute('role')).toBe('menu');
      const labels = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((item) =>
        item.textContent?.trim(),
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          catalogMessage('spTitleSchedule', []),
          catalogMessage('spHistoryRename', []),
          catalogMessage('spHistoryPin', []),
          catalogMessage('spTitleAddToProject', []),
          catalogMessage('spHistoryDelete', []),
        ]),
      );
      expect(byId('sp-quota-badge')).toBeNull();
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('renames the open conversation and keeps the new title', async () => {
    const conversationId = await openSavedConversation('Rename fixture question');
    try {
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryRename', [])).click();
      const input = document.querySelector<HTMLInputElement>('#sp-title-row input')!;
      expect(input.value).toContain('Rename fixture question');
      input.value = 'Renamed from the title row';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await vi.waitFor(async () => {
        const stored = await getConversation(account.owner, conversationId);
        expect(stored?.customTitle).toBe('Renamed from the title row');
      });
      await vi.waitFor(() =>
        expect(byId('sp-title-text')!.textContent).toBe('Renamed from the title row'),
      );
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('pins the open conversation', async () => {
    const conversationId = await openSavedConversation('Pin fixture question');
    try {
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryPin', [])).click();
      await vi.waitFor(async () => {
        expect((await getConversation(account.owner, conversationId))?.pinned).toBe(true);
      });
      await vi.waitFor(() => {
        openTitleMenu();
        expect(titleMenuItem(catalogMessage('spHistoryUnpin', []))).toBeDefined();
      });
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('asks before deleting, names the consequence, and deletes only after confirmation', async () => {
    const conversationId = await openSavedConversation('Delete fixture question');
    try {
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryDelete', [])).click();
      const confirm = document.querySelector<HTMLElement>('#sp-title-row [role="alertdialog"]')!;
      expect(confirm.textContent).toContain(catalogMessage('spHistoryDeleteConfirmDevice', []));
      expect(await getConversation(account.owner, conversationId)).toBeDefined();
      Array.from(confirm.querySelectorAll('button'))
        .find((button) => button.textContent === catalogMessage('spHistoryCancel', []))!
        .click();
      expect(await getConversation(account.owner, conversationId)).toBeDefined();
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryDelete', [])).click();
      document.querySelector<HTMLElement>('#sp-title-row [role="alertdialog"] .is-danger')!.click();
      await vi.waitFor(async () => {
        expect(await getConversation(account.owner, conversationId)).toBeUndefined();
      });
      await vi.waitFor(() => expect(byId('sp-title-row')!.hidden).toBe(true));
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('reads the acknowledged workspace before deleting a chat whose title holds an older sync snapshot', async () => {
    const cloudConversationId = '7b933526-16bd-49ef-b804-976bb2c4a725';
    const conversationId = await openSavedConversation('Delete late workspace fixture', {
      conversationId: cloudConversationId,
    });
    try {
      await recordCloudSyncState(account.owner, conversationId, {
        organizationId: null,
        createAcknowledged: true,
      });
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryDelete', [])).click();
      document.querySelector<HTMLElement>('#sp-title-row [role="alertdialog"] .is-danger')!.click();
      await vi.waitFor(() =>
        expect(chromeMock.runtime.sendMessage).toHaveBeenCalledWith({
          type: 'DELETE_CLOUD_CONVERSATION',
          owner: account.owner,
          cloudConversationId,
          organizationId: null,
        }),
      );
      await vi.waitFor(async () =>
        expect(await getConversation(account.owner, conversationId)).toBeUndefined(),
      );
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it.each(['unresolved', 'changed'] as const)(
    'refuses deletion when the fresh account scope is %s',
    async (scope) => {
      const cloudConversationId = 'b1d44962-a86d-4912-a476-9051e384977d';
      const conversationId = await openSavedConversation(`Delete ${scope} workspace fixture`, {
        conversationId: cloudConversationId,
      });
      try {
        openTitleMenu();
        titleMenuItem(catalogMessage('spHistoryDelete', [])).click();
        if (scope === 'changed')
          await recordCloudSyncState(account.owner, conversationId, {
            conversationId: '37804380-6aae-4bbe-9dd0-287f24b30c14',
            organizationId: null,
          });
        const before = chromeMock.runtime.sendMessage.mock.calls.length;
        document
          .querySelector<HTMLElement>('#sp-title-row [role="alertdialog"] .is-danger')!
          .click();
        await vi.waitFor(() =>
          expect(byId('sp-title-status')!.textContent).toBe(
            catalogMessage('spHistoryDeleteFailed', []),
          ),
        );
        expect(
          chromeMock.runtime.sendMessage.mock.calls
            .slice(before)
            .some(([message]) => message.type === 'DELETE_CLOUD_CONVERSATION'),
        ).toBe(false);
        expect(await getConversation(account.owner, conversationId)).toBeDefined();
      } finally {
        await deleteConversation(account.owner, conversationId);
      }
    },
  );

  it('asks before archiving an account chat and archives only after confirmation', async () => {
    const content = 'Archive fixture question';
    const conversationId = await saveConversation(account.owner, [
      { role: 'user', content, timestamp: Date.now(), runtime: 'managed-cloud' },
    ]);
    await recordCloudSyncState(account.owner, conversationId, {
      conversationId: '4d1c1f0e-6a42-4c55-9a41-2f3f6f2f6a10',
      organizationId: null,
    });
    const fetchMock = vi.mocked(globalThis.fetch);
    try {
      byId('sp-history-btn')!.click();
      await vi.waitFor(() => {
        const restore = Array.from(
          document.querySelectorAll<HTMLButtonElement>('[data-conversation-restore="true"]'),
        ).find((button) => button.textContent?.includes(content));
        expect(restore).toBeDefined();
        restore!.click();
      });
      await vi.waitFor(() => expect(byId('sp-title-row')!.hidden).toBe(false));
      await vi.waitFor(() =>
        expect(byId('sp-title-menu')?.textContent).toContain(
          catalogMessage('spHistoryArchive', []),
        ),
      );
      fetchMock.mockClear();
      titleMenuItem(catalogMessage('spHistoryArchive', [])).click();
      const confirm = document.querySelector<HTMLElement>('#sp-title-row [role="alertdialog"]')!;
      expect(confirm.textContent).toContain(catalogMessage('spHistoryArchiveConfirm', []));
      Array.from(confirm.querySelectorAll('button'))
        .find((button) => button.textContent === catalogMessage('spHistoryCancel', []))!
        .click();
      expect(fetchMock).not.toHaveBeenCalled();
      expect((await getConversation(account.owner, conversationId))?.archived).not.toBe(true);
      openTitleMenu();
      titleMenuItem(catalogMessage('spHistoryArchive', [])).click();
      document.querySelector<HTMLElement>('#sp-title-row [role="alertdialog"] button')!.click();
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });

  it('offers Schedule and hands the first prompt to Options shortcuts', async () => {
    const conversationId = await openSavedConversation('Schedule fixture question');
    try {
      openTitleMenu();
      titleMenuItem(catalogMessage('spTitleSchedule', [])).click();
      await vi.waitFor(() => expect(chromeMock.tabs.create).toHaveBeenCalled());
      expect((chromeMock.tabs.create.mock.calls[0]![0] as { url: string }).url).toBe(
        'chrome-extension://test/src/options.html#opt-shortcuts',
      );
      const stored = await chromeMock.storage.session.get('agi_schedule_draft');
      expect(stored['agi_schedule_draft']).toMatchObject({
        prompt: 'Schedule fixture question',
      });
    } finally {
      await deleteConversation(account.owner, conversationId);
    }
  });
});

describe('side panel presence after the worker stops', () => {
  it('does not wake an idle worker again, and reports its own close instead', async () => {
    const presenceCall = chromeMock.runtime.connect.mock.calls.findIndex(
      ([options]) => (options as { name?: string }).name === 'agi-side-panel',
    );
    const port = chromeMock.runtime.connect.mock.results[presenceCall]!.value as {
      onDisconnect: { addListener: ReturnType<typeof vi.fn> };
    };
    await vi.waitFor(() => expect(port.onDisconnect.addListener).toHaveBeenCalled());
    const presenceConnects = (): number =>
      chromeMock.runtime.connect.mock.calls.filter(
        ([options]) => (options as { name?: string }).name === 'agi-side-panel',
      ).length;
    const before = presenceConnects();

    vi.useFakeTimers();
    try {
      for (const [listener] of port.onDisconnect.addListener.mock.calls) (listener as () => void)();
      vi.advanceTimersByTime(60_000);
    } finally {
      vi.useRealTimers();
    }
    expect(presenceConnects()).toBe(before);

    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(chromeMock.sent).toContainEqual({ type: 'SIDE_PANEL_CLOSED', windowId: 1 });
  });

  it('registers again the next time the worker is awake, at most once a second', async () => {
    const presencePorts = () =>
      chromeMock.runtime.connect.mock.calls
        .map((call, index) => ({ call, index }))
        .filter(({ call: [options] }) => (options as { name?: string }).name === 'agi-side-panel')
        .map(
          ({ index }) =>
            chromeMock.runtime.connect.mock.results[index]!.value as {
              onDisconnect: { addListener: ReturnType<typeof vi.fn> };
              postMessage: ReturnType<typeof vi.fn>;
            },
        );
    const workerSpoke = (): void => {
      for (const [listener] of chromeMock.runtime.onMessage.addListener.mock.calls)
        (listener as (message: unknown, sender: unknown) => unknown)(
          { type: 'AGI_FIXTURE_WORKER_AWAKE' },
          { id: 'test-extension' },
        );
    };
    for (const port of presencePorts())
      for (const [listener] of port.onDisconnect.addListener.mock.calls) (listener as () => void)();
    const before = presencePorts().length;

    vi.useFakeTimers({ now: Date.now() + 5_000, toFake: ['Date'] });
    try {
      workerSpoke();
      workerSpoke();
      expect(presencePorts()).toHaveLength(before + 1);
      const fresh = presencePorts().at(-1)!;
      await vi.waitFor(() => expect(fresh.postMessage).toHaveBeenCalledWith(PANEL_ANNOUNCED));

      for (const [listener] of fresh.onDisconnect.addListener.mock.calls)
        (listener as () => void)();
      workerSpoke();
      expect(presencePorts()).toHaveLength(before + 1);
      vi.setSystemTime(Date.now() + 1_000);
      workerSpoke();
      expect(presencePorts()).toHaveLength(before + 2);
    } finally {
      vi.useRealTimers();
    }

    chromeMock.sent.length = 0;
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(chromeMock.sent).not.toContainEqual({ type: 'SIDE_PANEL_CLOSED', windowId: 1 });
  });

  it('says that it is still open, for itself and for no other panel', async () => {
    const connection = chromeMock.runtime.connect.mock.calls.findIndex(
      ([options]) => (options as { name?: string }).name === 'agi-side-panel',
    );
    const port = chromeMock.runtime.connect.mock.results[connection]!.value as {
      postMessage: ReturnType<typeof vi.fn>;
    };
    const { clientInstanceId } = port.postMessage.mock.calls[0]![0] as { clientInstanceId: string };
    const answers = (id: string): unknown[] => {
      const sendResponse = vi.fn();
      for (const [listener] of chromeMock.runtime.onMessage.addListener.mock.calls)
        (listener as (message: unknown, sender: unknown, respond: unknown) => unknown)(
          { type: 'AGI_SIDE_PANEL_STILL_OPEN', clientInstanceId: id },
          { id: 'test-extension' },
          sendResponse,
        );
      return sendResponse.mock.calls.flat();
    };
    expect(answers(clientInstanceId)).toEqual([true]);
    expect(answers('panel-of-another-window')).toEqual([]);
  });
});
