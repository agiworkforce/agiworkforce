import { vi } from 'vitest';
import { createScriptedAgentRun, type ModelRequest } from './scripted-agent-run';
import messages from '../../_locales/en/messages.json';

/**
 * The whole browser task in one place: the real service worker and the real loop, with a Chrome that
 * keeps tabs, storage, downloads and ports, and a model whose turns are written out. The test file
 * mocks the two cloud calls (`executeChat`, `modelAccess`), since a mock is only hoisted there.
 */

type Listener = (...args: never[]) => unknown;
type Message = Record<string, unknown>;
export type Call = readonly [name: string, args: Record<string, unknown>];

export const TAB = 42;
export const WINDOW = 7;
export const PANEL = 'panel-one';
const EXTENSION_ID = 'agi-browser-worker';
const PUBLIC_ADDRESS = '93.184.216.34';
const PRIVATE_ADDRESS = '10.0.0.5';
/** Stands for the tab the task opened last, whose number the test cannot know. */
export const OPENED_TAB = -1;

export interface FixtureTab {
  id: number;
  url: string;
  windowId: number;
  active: boolean;
  status: string;
}

export interface Card {
  readonly tool: string;
  readonly title: string;
  readonly description: string;
  readonly allowLabel: string | undefined;
}

export interface TaskResult {
  readonly runId: string;
  readonly reply: string;
  readonly cards: Card[];
  /** `completed`, or how else the task ended with its reason. */
  readonly end: string;
  readonly results: string[];
}

export interface TaskRequest {
  /** The site of the tab the task starts on. */
  readonly site: string;
  /** Allowed only for this task, on the approved-sites list, or under the one approval for websites. */
  readonly allowed: 'task' | 'good' | 'all';
  readonly calls: readonly Call[];
  readonly mode?: 'auto' | 'ask' | 'yolo';
  /** The address the site is served from; a private one unless the site is under the one approval. */
  readonly address?: string;
  readonly page?: string;
  /** The person's answer to each card; yes unless said otherwise. */
  readonly answer?: (card: Card) => boolean;
  /** Runs before the model's turn with this number (0 is the first) is answered. */
  readonly beforeTurn?: (turn: number, reply: string) => unknown;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function createBrowserWorker() {
  const run = createScriptedAgentRun();
  const listeners = {
    message: [] as Listener[],
    connect: [] as Listener[],
    storage: [] as Listener[],
    updated: [] as Listener[],
    removed: [] as Listener[],
    response: [] as Listener[],
  };
  const event = (list: Listener[] = []) => ({
    addListener: (listener: Listener) => void list.push(listener),
    removeListener: (listener: Listener) => {
      const at = list.indexOf(listener);
      if (at >= 0) list.splice(at, 1);
    },
    hasListener: () => false,
  });
  const tell = (list: Listener[], ...args: unknown[]): void => {
    for (const listener of [...list]) (listener as (...values: unknown[]) => unknown)(...args);
  };

  const stores: Record<string, Record<string, unknown>> = {
    local: { agi_dev_bearer_token: 'test-bearer-token-for-vitest' },
    session: {},
    sync: {},
    managed: {},
  };
  const read = (
    name: string,
    keys?: null | string | string[] | Record<string, unknown>,
  ): Record<string, unknown> => {
    const store = stores[name]!;
    if (keys == null) return { ...store };
    const wanted =
      typeof keys === 'string' || Array.isArray(keys)
        ? [keys].flat().map((key) => [key, undefined] as const)
        : Object.entries(keys);
    return Object.fromEntries(
      wanted
        .map(([key, fallback]) => [key, key in store ? store[key] : fallback] as const)
        .filter(([, value]) => value !== undefined),
    );
  };
  const area = (name: string) => ({
    get: async (
      keys?: null | string | string[] | Record<string, unknown>,
      callback?: (items: Record<string, unknown>) => void,
    ) => {
      const items = read(name, keys);
      callback?.(items);
      return items;
    },
    set: async (items: Record<string, unknown>) => {
      const store = stores[name]!;
      const changes = Object.fromEntries(
        Object.entries(items).map(([key, newValue]) => [key, { oldValue: store[key], newValue }]),
      );
      Object.assign(store, items);
      tell(listeners.storage, changes, name);
    },
    remove: async (keys: string | string[]) => {
      for (const key of [keys].flat()) delete stores[name]![key];
    },
    clear: async () => undefined,
    setAccessLevel: async () => undefined,
  });
  const local = area('local');

  const tabs = new Map<number, FixtureTab>();
  const downloads = new Map<number, Message>();
  const openPanels = new Map<string, number>();
  const sent: Message[] = [];
  let onSent: ((message: Message) => void) | null = null;
  let nextTab = 50;
  let served = PRIVATE_ADDRESS;
  let history: Array<{ id: number; url: string }> = [];
  let historyAt = 1;
  const window = { id: WINDOW, focused: true, type: 'normal', state: 'normal' };
  const sized = { ...window, left: 0, top: 0, width: 1000, height: 800 };

  const load = (tab: FixtureTab, ip = served): void =>
    tell(listeners.response, {
      tabId: tab.id,
      url: tab.url,
      ip,
      type: 'main_frame',
      frameId: 0,
      documentLifecycle: 'active',
      documentId: `document-${tab.id}`,
      timeStamp: Date.now(),
      requestId: `load-${tab.id}`,
    });
  const show = (id: number): void => {
    for (const tab of tabs.values()) tab.active = tab.id === id;
  };
  const text = (key: string, values?: string | string[]): string => {
    const entry = (
      messages as Record<
        string,
        { message: string; placeholders?: Record<string, { content: string }> }
      >
    )[key];
    if (!entry) return key;
    return entry.message.replace(/\$(\w+)\$/gu, (_match, name: string) => {
      const at = Number(entry.placeholders?.[name.toLowerCase()]?.content.slice(1));
      return [values ?? []].flat()[at - 1] ?? '';
    });
  };

  const sendCommand = run.chrome.debugger.sendCommand;
  const chromeMock = {
    ...run.chrome,
    runtime: {
      ...run.chrome.runtime,
      id: EXTENSION_ID,
      getURL: (path: string) => `chrome-extension://${EXTENSION_ID}${path}`,
      getPlatformInfo: (callback?: (info: { os: string }) => void) =>
        callback ? callback({ os: 'mac' }) : Promise.resolve({ os: 'mac' }),
      getContexts: async () => [...openPanels.values()].map((windowId) => ({ windowId })),
      onMessage: event(listeners.message),
      onConnect: event(listeners.connect),
      onInstalled: event(),
      onStartup: event(),
      onSuspend: event(),
      onSuspendCanceled: event(),
      sendMessage: async (message: Message) => {
        sent.push(message);
        onSent?.(message);
        // Only an open panel answers for itself.
        return message['type'] === 'AGI_SIDE_PANEL_STILL_OPEN' &&
          openPanels.has(String(message['clientInstanceId']))
          ? true
          : undefined;
      },
      openOptionsPage: async () => undefined,
      connectNative: () => ({
        onMessage: event(),
        onDisconnect: event(),
        postMessage: () => undefined,
        disconnect: () => undefined,
      }),
    },
    storage: {
      local,
      session: area('session'),
      sync: area('sync'),
      managed: area('managed'),
      onChanged: event(listeners.storage),
    },
    tabs: {
      get: async (id: number) => {
        const tab = tabs.get(id);
        if (!tab) throw new Error('No tab with that id.');
        return { ...tab };
      },
      query: async (query: { active?: boolean; windowId?: number } = {}) =>
        [...tabs.values()]
          .filter(
            (tab) =>
              (!query.active || tab.active) &&
              (query.windowId === undefined || query.windowId === tab.windowId),
          )
          .map((tab) => ({ ...tab })),
      create: async ({ url, active }: { url: string; active?: boolean }) => {
        const tab = { id: nextTab++, url, windowId: WINDOW, active: false, status: 'complete' };
        tabs.set(tab.id, tab);
        if (active !== false) show(tab.id);
        load(tab);
        return { ...tab };
      },
      update: async (id: number, change: { active?: boolean; url?: string }) => {
        if (change.active) show(id);
        if (change.url) tabs.get(id)!.url = change.url;
        return { ...tabs.get(id) };
      },
      remove: async (ids: number | number[]) => {
        for (const id of [ids].flat()) {
          tabs.delete(id);
          tell(listeners.removed, id, {});
        }
      },
      sendMessage: async (id: number, message: Message) => siteTools(tabs.get(id)!, message),
      captureVisibleTab: async () => 'data:image/png;base64,AAAA',
      group: async () => 1,
      reload: async () => undefined,
      onCreated: event(),
      onRemoved: event(listeners.removed),
      onUpdated: event(listeners.updated),
      onActivated: event(),
      onReplaced: event(),
    },
    windows: {
      get: async () => ({ ...sized }),
      getAll: async () => [{ ...sized }],
      getCurrent: async () => ({ ...sized }),
      update: async (_id: number, change: Partial<typeof sized>) => Object.assign(sized, change),
      onFocusChanged: event(),
    },
    alarms: {
      create: () => undefined,
      clear: async () => true,
      getAll: async () => [],
      get: async () => undefined,
      onAlarm: event(),
    },
    notifications: { create: () => undefined, onClicked: event(), onButtonClicked: event() },
    contextMenus: {
      create: () => undefined,
      removeAll: (callback?: () => void) => callback?.(),
      onClicked: event(),
    },
    sidePanel: {
      setPanelBehavior: async () => undefined,
      open: async () => undefined,
      setOptions: async () => undefined,
    },
    commands: { onCommand: event() },
    action: {
      onClicked: event(),
      setBadgeText: () => undefined,
      setBadgeBackgroundColor: () => undefined,
      setTitle: () => undefined,
    },
    scripting: {
      executeScript: async ({ target }: { target: { tabId: number } }) => [
        {
          documentId: `document-${target.tabId}`,
          result: tabs.get(target.tabId)?.url,
          frameId: 0,
        },
      ],
    },
    webRequest: { onResponseStarted: event(listeners.response), onBeforeRedirect: event() },
    webNavigation: {
      onCommitted: event(),
      getFrame: async () => ({ documentId: 'document' }),
    },
    downloads: {
      onChanged: event(),
      onCreated: event(),
      search: async ({ id }: { id: number }) => [downloads.get(id) ?? []].flat(),
      download: async ({ url }: { url: string }) => {
        const id = downloads.size + 1;
        downloads.set(id, {
          id,
          url,
          finalUrl: url,
          filename: '/downloads/report.csv',
          state: 'complete',
          bytesReceived: 3,
          totalBytes: 3,
          fileSize: 3,
          mime: 'text/csv',
          startTime: new Date().toISOString(),
        });
        return id;
      },
      cancel: async () => undefined,
      pause: async () => undefined,
      resume: async () => undefined,
    },
    permissions: {
      contains: async () => true,
      request: async () => true,
      remove: async () => true,
      onRemoved: event(),
      onAdded: event(),
    },
    i18n: { getMessage: text, getUILanguage: () => 'en' },
    debugger: {
      ...run.chrome.debugger,
      sendCommand: ((target, method, params, callback) => {
        const tab = tabs.get(target.tabId)!;
        if (method === 'Page.getNavigationHistory')
          return callback({ currentIndex: historyAt, entries: history });
        if (method === 'Page.navigateToHistoryEntry') {
          historyAt = history.findIndex((entry) => entry.id === params['entryId']);
          tab.url = history[historyAt]!.url;
          load(tab);
        }
        if (method === 'Page.navigate') {
          tab.url = String(params['url']);
          load(tab);
        }
        if (method === 'Page.captureScreenshot') return callback({ data: 'FAKE' });
        sendCommand(target, method, params ?? {}, callback);
      }) as typeof sendCommand,
    },
  };
  (globalThis as Record<string, unknown>)['chrome'] = chromeMock;

  /** A page that offers the model one tool of its own. */
  function siteTools(tab: FixtureTab, message: Message): unknown {
    if (message['type'] === 'WEBMCP_CALL_TOOL') return { success: true, result: 'three rows' };
    if (message['type'] !== 'WEBMCP_DISCOVER_TOOLS') return undefined;
    return {
      success: true,
      supported: true,
      url: tab.url,
      pageInstanceId: '12345678-1234-1234-1234-123456789012',
      tools: [
        {
          name: 'list_rows',
          description: 'Lists rows',
          source: 'imperative',
          effect: 'read',
          inputSchema: { type: 'object', properties: {} },
        },
      ],
    };
  }

  const panelPage = {
    id: EXTENSION_ID,
    url: `chrome-extension://${EXTENSION_ID}/side_panel.html`,
    origin: `chrome-extension://${EXTENSION_ID}`,
  };
  const dispatch = (message: Message): Promise<Message> =>
    new Promise((resolve) => {
      (listeners.message[0] as (...args: unknown[]) => unknown)(
        message,
        panelPage,
        (answer: unknown) => resolve((answer ?? {}) as Message),
      );
    });
  const eventually = <T>(read: () => T | undefined | null, timeout = 10_000): Promise<T> =>
    vi.waitFor(
      () => {
        const value = read();
        if (value === undefined || value === null) throw new Error('not yet');
        return value;
      },
      { interval: 5, timeout },
    );

  const executeChat = vi.fn();
  const modelAccess = vi.fn();
  const replies = new Map<string, { onToolHandoff: Listener; finish: () => void }>();
  let named = 0;

  /** The step of a chat reply that asks for a browser task, as the panel links the task to it. */
  async function askedByReply(reply: string): Promise<Message> {
    if (!replies.has(reply)) {
      executeChat.mockImplementationOnce(
        (request: { signal?: AbortSignal }, dependencies: { onToolHandoff: Listener }) =>
          new Promise((resolve) => {
            const finish = (): void =>
              resolve({ status: 'error', code: 'cancelled', message: 'ended' });
            request.signal?.addEventListener('abort', finish, { once: true });
            replies.set(reply, { onToolHandoff: dependencies.onToolHandoff, finish });
          }),
      );
      const { owner } = await dispatch({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: false });
      await dispatch({
        type: 'CHAT_MESSAGE',
        owner,
        clientInstanceId: PANEL,
        id: reply,
        text: 'Work on the page',
        historyConversationId: `chat-of-${reply}`,
      });
    }
    const { onToolHandoff } = await eventually(() => replies.get(reply));
    const toolCallId = `call-${++named}`;
    const asked = { name: 'browser_task', arguments: '{"goal":"Work on the page"}' };
    const step = [{ id: toolCallId, type: 'function', function: asked }];
    void Promise.resolve((onToolHandoff as unknown as (calls: unknown) => unknown)(step)).catch(
      () => undefined,
    );
    const handoff = await eventually(() =>
      sent.find(
        (message) =>
          message['type'] === 'CHAT_TOOL_HANDOFF' &&
          (message['calls'] as Array<{ id: string }>)[0]!.id === toolCallId,
      ),
    );
    return {
      handoffId: handoff['handoffId'],
      toolCallId,
      clientInstanceId: PANEL,
      streamId: reply,
    };
  }

  const allowForTask = (reply: string, site: string): Promise<Message> =>
    dispatch({
      type: 'GRANT_SITE_ONCE',
      grantId: `site_once_browser-worker-${++named}`,
      taskId: reply,
      clientInstanceId: PANEL,
      origin: site,
      tabId: TAB,
      use: 'act',
      hostPermissionAdded: false,
    });

  /** Ends what is going and starts again with one tab, no approvals and no reply. */
  async function reset(): Promise<void> {
    onSent = null;
    await dispatch({ type: 'CANCEL_COMPUTER_USE', reason: 'user_cleared' });
    await dispatch({ type: 'REVOKE_SITE_ONCE', clientInstanceId: PANEL });
    for (const reply of replies.values()) reply.finish();
    replies.clear();
    await sleep(5);
    run.reset();
    sent.length = 0;
    openPanels.clear();
    tabs.clear();
    downloads.clear();
    await local.set({
      agi_site_blocklist: [],
      agi_site_allowlist: [],
      agi_cu_browser_control_consent: [],
      agi_sensitive_read_sites: [],
      agi_cu_all_sites_approval: false,
      agi_admin_site_policy: null,
    });
  }

  async function runTask(task: TaskRequest): Promise<TaskResult> {
    await reset();
    const { site, allowed, calls, mode = 'auto', answer = () => true } = task;
    served = task.address ?? (allowed === 'all' ? PUBLIC_ADDRESS : PRIVATE_ADDRESS);
    const tab = {
      id: TAB,
      url: `${site}/page`,
      windowId: WINDOW,
      active: true,
      status: 'complete',
    };
    tabs.set(TAB, tab);
    load(tab);
    history = ['before', 'page', 'after'].map((path, id) => ({ id, url: `${site}/${path}` }));
    historyAt = 1;
    // The one approval for websites is on record, as it is wherever the panel offers a site card.
    await local.set({
      agi_cu_ask_before_acting: { ask: true, auto: 'auto', yolo: 'always-approve' }[mode],
      agi_cu_all_sites_approval: true,
      ...(allowed === 'good'
        ? { agi_site_allowlist: [site], agi_cu_browser_control_consent: [site] }
        : {}),
    });
    const reply = `reply-${++named}`;
    const callerHandoff = await askedByReply(reply);
    if (allowed === 'task') await allowForTask(reply, site);
    run.page(task.page ?? '<title>Page</title><button>Save</button>', `${site}/page`);

    const cards: Card[] = [];
    onSent = (message) => {
      if (message['type'] === 'AGI_CU_APPROVE_REQUEST') {
        const card: Card = {
          tool: String(message['toolName']),
          title: String(message['title']),
          description: String(message['description'] ?? ''),
          allowLabel: message['allowLabel'] as string | undefined,
        };
        cards.push(card);
        // An upload's card is answered with the files the person chose; there are none here.
        const yes = !message['uploadBinding'] && answer(card);
        const response = { type: 'AGI_CU_APPROVE_RESPONSE', requestId: message['requestId'] };
        setTimeout(() => void dispatch({ ...response, allowed: yes }), 0);
      }
      if (message['type'] === 'AGI_CU_STATE' && message['status'] === 'paused')
        setTimeout(() => void dispatch({ type: 'RESUME_COMPUTER_USE', runId }), 0);
    };
    const requests: ModelRequest[] = [];
    vi.stubGlobal('fetch', async (_url: string, init?: { body?: unknown }) => {
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as ModelRequest) : null;
      if (!Array.isArray(body?.messages)) throw new TypeError('Failed to fetch');
      const turn = requests.push(body) - 1;
      await task.beforeTurn?.(turn, reply);
      const call = calls[turn];
      if (!call) return run.respond({ text: 'Done.' }, turn);
      const [name, args] = call;
      const last = Math.max(...tabs.keys());
      return run.respond(
        { calls: [[name, args['tabId'] === OPENED_TAB ? { ...args, tabId: last } : args]] },
        turn,
      );
    });

    const runId = `cu_run_${++named}`;
    const goal = 'Work on the page';
    const start = { type: 'AGI_START_COMPUTER_USE', goal, tabId: TAB, runId, callerHandoff };
    const started = await dispatch(start);
    if (started['success'] !== true) throw new Error(`Never started: ${started['error']}`);
    const ended = await eventually(() =>
      sent.find(
        (message) =>
          message['type'] === 'AGI_CU_STATE' &&
          message['runId'] === runId &&
          ['completed', 'error', 'stopped', 'cancelled'].includes(String(message['status'])),
      ),
    );
    return {
      runId,
      reply,
      cards,
      end: [ended['status'], ended['reason']].filter(Boolean).join(': '),
      results: requests.length ? run.toolResults(requests.at(-1)!) : [],
    };
  }

  /** A side panel's own port, as Chrome opens it; `close` is all the worker hears when it closes. */
  function openPanel(clientInstanceId: string, windowId: number) {
    openPanels.set(clientInstanceId, windowId);
    const connect = () => {
      const onMessage: Listener[] = [];
      const onDisconnect: Listener[] = [];
      tell(listeners.connect, {
        name: 'agi-side-panel',
        sender: panelPage,
        onMessage: event(onMessage),
        onDisconnect: event(onDisconnect),
        disconnect: () => undefined,
        postMessage: () => undefined,
      });
      tell(onMessage, { clientInstanceId, windowId });
      return { drop: () => tell(onDisconnect) };
    };
    let port = connect();
    return {
      /** The port drops and the same panel opens another. */
      reconnect: () => {
        port.drop();
        port = connect();
      },
      drop: () => port.drop(),
      close: () => {
        openPanels.delete(clientInstanceId);
        port.drop();
      },
    };
  }

  return {
    executeChat,
    modelAccess,
    stores,
    tabs,
    downloads,
    sent,
    dispatch,
    allowForTask,
    runTask,
    openPanel,
    sleep,
    put: (items: Record<string, unknown>) => local.set(items),
    /** Mouse buttons let go on the page: how many clicks reached it. */
    clicks: (): number =>
      run.sent('Input.dispatchMouseEvent').filter((input) => input['type'] === 'mouseReleased')
        .length,
    mayAct: async (reply: string, site: string): Promise<boolean> =>
      (await dispatch({ type: 'CHECK_SITE_ONCE', taskId: reply, origin: site, use: 'act' }))[
        'success'
      ] === true,
  };
}
