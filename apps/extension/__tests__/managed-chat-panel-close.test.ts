import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagedCloudAgentRunReference } from '@agiworkforce/cloud-contracts';
import type {
  ChromeManagedChatDependencies,
  ChromeManagedChatRequest,
  ChromeManagedChatResult,
} from '../src/features/cloud-bridge/managedChatHandler';
import type {
  ChromeManagedRunCancellationResult,
  ChromeManagedRunControlResult,
} from '../src/features/cloud-bridge/managedRunControl';

type FreeTrialClientModule = typeof import('../src/features/cloud-bridge/freeTrialClient');
type ManagedChatHandlerModule = typeof import('../src/features/cloud-bridge/managedChatHandler');
type ManagedRunControlModule = typeof import('../src/features/cloud-bridge/managedRunControl');

const harness = vi.hoisted(() => {
  const extensionId = 'agi-panel-close-test';
  const messageListeners: Array<
    (message: unknown, sender: unknown, sendResponse: (response?: unknown) => void) => unknown
  > = [];
  const connectListeners: Array<(port: unknown) => void> = [];
  const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
  // The user's one approval to work on websites is on record: no page tool reaches a page without it.
  const localStore: Record<string, unknown> = { agi_cu_all_sites_approval: true };
  const area = (store: Record<string, unknown>) => ({
    QUOTA_BYTES: 10 * 1024 * 1024,
    get: vi.fn(
      (
        keys?: string | string[] | Record<string, unknown> | null,
        callback?: (result: Record<string, unknown>) => void,
      ) => {
        const names =
          typeof keys === 'string'
            ? [keys]
            : Array.isArray(keys)
              ? keys
              : Object.keys(keys ?? store);
        const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
        const result = structuredClone({
          ...defaults,
          ...Object.fromEntries(
            names.filter((key) => key in store).map((key) => [key, store[key]]),
          ),
        });
        callback?.(result);
        return Promise.resolve(result);
      },
    ),
    set: vi.fn((items: Record<string, unknown>, callback?: () => void) => {
      Object.assign(store, structuredClone(items));
      callback?.();
      return Promise.resolve();
    }),
    remove: vi.fn((keys: string | string[], callback?: () => void) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
      callback?.();
      return Promise.resolve();
    }),
  });
  const chromeMock = {
    runtime: {
      id: extensionId,
      lastError: undefined,
      getURL: (path: string) => `chrome-extension://${extensionId}${path}`,
      getManifest: () => ({ version: '0.0.0-test' }),
      getPlatformInfo: vi.fn((callback?: () => void) => callback?.()),
      onMessage: { addListener: vi.fn((listener) => messageListeners.push(listener)) },
      onConnect: { addListener: vi.fn((listener) => connectListeners.push(listener)) },
      onInstalled: event(),
      onStartup: event(),
      onSuspend: event(),
      onSuspendCanceled: event(),
      sendMessage: vi.fn(() => Promise.resolve()),
    },
    storage: { local: area(localStore), sync: area({}), session: area({}), onChanged: event() },
    tabs: {
      query: vi.fn(() => Promise.resolve([])),
      onCreated: event(),
      onRemoved: event(),
      onUpdated: event(),
      onActivated: event(),
    },
    windows: { onFocusChanged: event() },
    alarms: {
      get: vi.fn(async () => undefined),
      clear: vi.fn(() => Promise.resolve(true)),
      getAll: vi.fn(() => Promise.resolve([])),
      create: vi.fn(),
      onAlarm: event(),
    },
    notifications: { create: vi.fn(), onClicked: event(), onButtonClicked: event() },
    contextMenus: {
      create: vi.fn(),
      removeAll: vi.fn(() => Promise.resolve()),
      onClicked: event(),
    },
    sidePanel: { setPanelBehavior: vi.fn(() => Promise.resolve()) },
    commands: { onCommand: event() },
    action: {
      onClicked: event(),
      setBadgeText: vi.fn(),
      setBadgeBackgroundColor: vi.fn(),
      setTitle: vi.fn(),
    },
    debugger: { onDetach: event() },
    i18n: { getMessage: (key: string) => key },
  };
  (globalThis as Record<string, unknown>).chrome = chromeMock;
  (globalThis as Record<string, unknown>).fetch = vi.fn(() =>
    Promise.reject(new Error('offline in panel-close tests')),
  );
  return {
    extensionId,
    chromeMock,
    messageListeners,
    connectListeners,
    getAuthContext: vi.fn(),
    executeChat: vi.fn(),
    executeApproval: vi.fn(),
    cancelRun: vi.fn<(...args: unknown[]) => Promise<ChromeManagedRunCancellationResult>>(),
    resumeRun: vi.fn<(...args: unknown[]) => Promise<ChromeManagedRunControlResult>>(),
  };
});

vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialClientModule>()),
  getManagedCloudAuthContext: harness.getAuthContext,
}));

vi.mock('../src/features/cloud-bridge/managedChatHandler', async (importOriginal) => ({
  ...(await importOriginal<ManagedChatHandlerModule>()),
  executeChromeManagedChat: harness.executeChat,
  executeChromeManagedApproval: harness.executeApproval,
}));

vi.mock('../src/features/cloud-bridge/managedRunControl', async (importOriginal) => ({
  ...(await importOriginal<ManagedRunControlModule>()),
  cancelChromeManagedRun: harness.cancelRun,
  cancelAndConfirmChromeManagedRun: harness.cancelRun,
  resumeChromeManagedRun: harness.resumeRun,
}));

import {
  getConversation,
  upsertConversation,
} from '../src/features/background/conversation-history';

const owner = { accountId: 'user-a', authIncarnation: 'session-a' };
const FIRST_PANEL = 'panel-first';
const REOPENED_PANEL = 'panel-reopened';
const CONVERSATION = 'chat-closed-panel';
const runId = '22222222-2222-4222-8222-222222222222';

function runReference(detachable: boolean): ManagedCloudAgentRunReference {
  return {
    runId,
    runPath: `/api/llm/v1/chat/completions/runs/${runId}`,
    lastSequence: 0,
    state: 'running',
    detachable,
  };
}

interface LiveTurn {
  signal: AbortSignal;
  dependencies: ChromeManagedChatDependencies;
  finish: (result: ChromeManagedChatResult) => void;
}

let live: LiveTurn | undefined;

function dispatch(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  const listener = harness.messageListeners[0];
  if (!listener) throw new Error('background did not register its runtime message handler');
  return new Promise((resolve) => {
    listener(
      message,
      {
        id: harness.extensionId,
        url: `chrome-extension://${harness.extensionId}/side_panel.html`,
        origin: `chrome-extension://${harness.extensionId}`,
      },
      (response) => resolve((response ?? {}) as Record<string, unknown>),
    );
  });
}

function openPanelPort(clientInstanceId: string): () => void {
  const disconnectListeners: Array<() => void> = [];
  const port = {
    name: `agi-managed-chat:${clientInstanceId}`,
    sender: {
      id: harness.extensionId,
      url: `chrome-extension://${harness.extensionId}/side_panel.html`,
      origin: `chrome-extension://${harness.extensionId}`,
    },
    onMessage: { addListener: vi.fn() },
    onDisconnect: { addListener: (listener: () => void) => disconnectListeners.push(listener) },
    disconnect: vi.fn(),
  };
  for (const listener of harness.connectListeners) listener(port);
  return () => {
    for (const listener of disconnectListeners) listener();
  };
}

async function seedStreamingTurn(partial: string): Promise<void> {
  await upsertConversation(owner, CONVERSATION, [
    { role: 'user', content: 'Summarize the report', timestamp: 1_000, runtime: 'managed-cloud' },
    {
      role: 'assistant',
      content: partial,
      timestamp: 1_001,
      runtime: 'managed-cloud',
      streaming: true,
    },
  ]);
}

async function startTurn(id: string, run?: ManagedCloudAgentRunReference): Promise<LiveTurn> {
  live = undefined;
  harness.executeChat.mockImplementationOnce(
    async (request: ChromeManagedChatRequest, dependencies: ChromeManagedChatDependencies) => {
      if (run) await dependencies.onRunReference?.(run);
      return new Promise<ChromeManagedChatResult>((resolve) => {
        live = { signal: request.signal!, dependencies, finish: resolve };
        request.signal?.addEventListener(
          'abort',
          () => resolve({ status: 'error', code: 'cancelled', message: 'Cancelled.' }),
          { once: true },
        );
      });
    },
  );
  const response = await dispatch({
    type: 'CHAT_MESSAGE',
    owner,
    clientInstanceId: FIRST_PANEL,
    id,
    text: 'Summarize the report',
    historyConversationId: CONVERSATION,
  });
  expect(response['success']).toBe(true);
  await vi.waitFor(() => expect(live).toBeDefined());
  return live!;
}

async function lastStoredMessage() {
  const entry = await getConversation(owner, CONVERSATION);
  return entry?.messages[entry.messages.length - 1];
}

function chunksFor(clientInstanceId: string): Array<Record<string, unknown>> {
  return harness.chromeMock.runtime.sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .filter(
      (message) =>
        message['type'] === 'CHAT_CHUNK' && message['clientInstanceId'] === clientInstanceId,
    );
}

describe('closing the side panel during a managed turn', () => {
  beforeAll(async () => {
    await import('../src/background');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  beforeEach(() => {
    harness.getAuthContext.mockReset();
    harness.getAuthContext.mockResolvedValue({ owner, token: 'account-a-token' });
    harness.cancelRun.mockReset();
    harness.cancelRun.mockResolvedValue({
      status: 'error',
      code: 'server_error',
      message: 'unused',
    });
    harness.resumeRun.mockReset();
    harness.executeChat.mockReset();
    harness.chromeMock.runtime.sendMessage.mockClear();
  });

  afterEach(async () => {
    live?.finish({ status: 'error', code: 'cancelled', message: 'Cancelled.' });
    live = undefined;
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('keeps an AGI Work run going on the server instead of cancelling it', async () => {
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-agi-work', runReference(true));

    closePanel();

    expect(turn.signal.aborted).toBe(false);
    expect(harness.cancelRun).not.toHaveBeenCalled();
  });

  it('saves the reply of a turn that finished after the panel closed', async () => {
    await seedStreamingTurn('The report');
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-finished-closed');
    turn.dependencies.onText('The report');

    closePanel();
    turn.dependencies.onText(' shows growth.');
    turn.finish({
      status: 'success',
      routing: { modelKey: 'fixture-model', taskType: 'general', reason: 'test' },
    } as ChromeManagedChatResult);

    await vi.waitFor(async () =>
      expect(await lastStoredMessage()).toMatchObject({
        role: 'assistant',
        content: 'The report shows growth.',
      }),
    );
    const stored = await lastStoredMessage();
    expect(stored?.streaming).toBeUndefined();
    expect(stored?.error).toBeUndefined();
    expect(harness.cancelRun).not.toHaveBeenCalled();
  });

  it('saves the answer of a durable run that finished after the panel closed', async () => {
    // The reply ran a browser step while the panel was closed and answered on the run's next leg.
    // The stored turn knew the run only up to the step, so resuming it later replays no answer.
    await seedStreamingTurn("I'll open each product page.");
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-durable-finished', runReference(true));
    turn.dependencies.onText("I'll open each product page.");

    closePanel();
    turn.dependencies.onText(' Every product has a two-year warranty.');
    await turn.dependencies.onRunReference?.({
      ...runReference(true),
      lastSequence: 31,
      state: 'ready_for_review',
    });
    turn.finish({
      status: 'success',
      routing: { modelKey: 'fixture-model', taskType: 'general', reason: 'test' },
    } as ChromeManagedChatResult);

    await vi.waitFor(async () =>
      expect(await lastStoredMessage()).toMatchObject({
        role: 'assistant',
        content: "I'll open each product page. Every product has a two-year warranty.",
        cloudAgentRun: expect.objectContaining({ lastSequence: 31, state: 'ready_for_review' }),
      }),
    );
    const stored = await lastStoredMessage();
    expect(stored?.streaming).toBeUndefined();
    expect(stored?.error).toBeUndefined();
    expect(harness.cancelRun).not.toHaveBeenCalled();
  });

  it.each([
    ['quota_exceeded', "You've used this week's share for proprietary models."],
    ['server_error', 'This model is overloaded right now.'],
  ] as const)(
    'saves the %s failure of a durable run whose chat was moved off screen',
    async (code, message) => {
      // The panel shows another chat and the reply fails there. The open panel would have shown
      // that failure, so the stored turn does, instead of a turn left working until it is opened.
      await seedStreamingTurn("I'll run the search for engineer.");
      openPanelPort(FIRST_PANEL);
      const id = `stream-durable-moved-${code}`;
      const turn = await startTurn(id, runReference(true));
      turn.dependencies.onText("I'll run the search for engineer.");
      expect(
        await dispatch({ type: 'DETACH_CHAT_TURN', owner, clientInstanceId: FIRST_PANEL, id }),
      ).toMatchObject({ success: true, detached: true });

      turn.finish({ status: 'error', code, message });

      await vi.waitFor(async () =>
        expect(await lastStoredMessage()).toMatchObject({
          role: 'assistant',
          content: "I'll run the search for engineer.",
          error: true,
          errorText: message,
        }),
      );
      expect((await lastStoredMessage())?.streaming).toBeUndefined();
    },
  );

  it.each([
    ['cancelled', 'Cancelled.'],
    ['timeout', 'AGI Cloud response timed out.'],
  ] as const)(
    'leaves a durable run that ended with %s after the panel closed to the panel that resumes it',
    async (code, message) => {
      await seedStreamingTurn('Working on it');
      const closePanel = openPanelPort(FIRST_PANEL);
      const turn = await startTurn(`stream-durable-${code}`, runReference(true));
      turn.dependencies.onText('Working on it');

      closePanel();
      turn.finish({ status: 'error', code, message });
      await new Promise((resolve) => setTimeout(resolve, 0));

      const stored = await lastStoredMessage();
      expect(stored?.streaming).toBe(true);
      expect(stored?.error).toBeUndefined();
    },
  );

  it("lets a panel that switched chats keep running the reply's steps while the worker saves it", async () => {
    await seedStreamingTurn('The report');
    openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-switched-away');
    turn.dependencies.onText('The report');
    harness.chromeMock.notifications.create.mockClear();
    harness.chromeMock.runtime.sendMessage.mockClear();

    const detached = await dispatch({
      type: 'DETACH_CHAT_TURN',
      owner,
      clientInstanceId: FIRST_PANEL,
      id: 'stream-switched-away',
    });
    expect(detached).toMatchObject({ success: true, detached: true });

    // The panel is still open, so its browser step goes to it and nobody is told to open it.
    const call = {
      id: 'call-switched',
      type: 'function' as const,
      function: { name: 'browser_read_page', arguments: '{}' },
    };
    const outcome = turn.dependencies.onToolHandoff!([call]);
    await vi.waitFor(() =>
      expect(harness.chromeMock.runtime.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CHAT_TOOL_HANDOFF', clientInstanceId: FIRST_PANEL }),
      ),
    );
    const handoffId = (
      harness.chromeMock.runtime.sendMessage.mock.calls
        .map(([message]) => message as Record<string, unknown>)
        .find((message) => message['type'] === 'CHAT_TOOL_HANDOFF') as Record<string, unknown>
    )['handoffId'];
    expect(
      (
        await dispatch({
          type: 'RESOLVE_CHAT_TOOLS',
          owner,
          clientInstanceId: FIRST_PANEL,
          id: 'stream-switched-away',
          handoffId,
          results: [{ toolCallId: 'call-switched', content: 'Revenue grew 12%.' }],
        })
      )['success'],
    ).toBe(true);
    await expect(outcome).resolves.toMatchObject({ status: 'resolved' });
    expect(harness.chromeMock.notifications.create).not.toHaveBeenCalled();

    // The reply ends while its chat is not on screen: the worker writes the final turn.
    turn.dependencies.onText(' grew 12%.');
    turn.finish({
      status: 'success',
      routing: { modelKey: 'fixture-model', taskType: 'general', reason: 'test' },
    } as ChromeManagedChatResult);
    await vi.waitFor(async () =>
      expect(await lastStoredMessage()).toMatchObject({
        role: 'assistant',
        content: 'The report grew 12%.',
      }),
    );
    expect((await lastStoredMessage())?.streaming).toBeUndefined();
  });

  describe('a reply no panel shows, stopped by a sign-out or an account change', () => {
    const cancelledRun = (requestId: string) =>
      ({
        status: 'success',
        run: {
          id: runId,
          userId: owner.accountId,
          requestId,
          conversationId: null,
          originSurface: 'chrome',
          workMode: 'chat',
          state: 'cancelled',
          provider: 'fixture',
          model: 'fixture-model',
          lastEventSequence: 1,
          cancellationRequestedAt: '2026-10-17T00:00:00.000Z',
          completedAt: null,
          createdAt: '2026-10-17T00:00:00.000Z',
          updatedAt: '2026-10-17T00:00:00.000Z',
        },
      }) as ChromeManagedRunCancellationResult;

    async function detachedTurn(id: string) {
      await seedStreamingTurn('Half an answer');
      openPanelPort(FIRST_PANEL);
      const turn = await startTurn(id, runReference(false));
      turn.dependencies.onText('Half an answer');
      await dispatch({ type: 'DETACH_CHAT_TURN', owner, clientInstanceId: FIRST_PANEL, id });
      return turn;
    }

    it('writes the reason the panel gives as the ending of the stored turn', async () => {
      const turn = await detachedTurn('stream-detached-stop');
      harness.cancelRun.mockResolvedValueOnce(cancelledRun('request-detached-stop'));
      const stop = await dispatch({
        type: 'CANCEL_STREAM',
        owner,
        clientInstanceId: FIRST_PANEL,
        id: 'stream-detached-stop',
        endingText: 'Stopped because you were signed out.',
      });
      expect(stop['success']).toBe(true);
      expect(turn.signal.aborted).toBe(true);
      await vi.waitFor(async () =>
        expect(await lastStoredMessage()).toMatchObject({
          content: 'Half an answer',
          error: true,
          errorText: 'Stopped because you were signed out.',
        }),
      );
      expect((await lastStoredMessage())?.streaming).toBeUndefined();
    });
  });

  it('detaches nothing for another account or an unknown reply', async () => {
    openPanelPort(FIRST_PANEL);
    await startTurn('stream-detach-guard');
    await expect(
      dispatch({
        type: 'DETACH_CHAT_TURN',
        owner: { accountId: 'someone-else', authIncarnation: 'other' },
        clientInstanceId: FIRST_PANEL,
        id: 'stream-detach-guard',
      }),
    ).resolves.toMatchObject({ success: true, detached: false });
    await expect(
      dispatch({
        type: 'DETACH_CHAT_TURN',
        owner,
        clientInstanceId: FIRST_PANEL,
        id: 'stream-none',
      }),
    ).resolves.toMatchObject({ success: true, detached: false });
  });

  it('saves a failure after the panel closed so the reopened transcript offers Retry', async () => {
    await seedStreamingTurn('');
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-failed-closed');

    closePanel();
    turn.finish({ status: 'error', code: 'server_error', message: 'AGI Cloud is unavailable.' });

    await vi.waitFor(async () =>
      expect(await lastStoredMessage()).toMatchObject({
        role: 'assistant',
        error: true,
        errorText: 'AGI Cloud is unavailable.',
      }),
    );
    expect((await lastStoredMessage())?.streaming).toBeUndefined();
  });

  it('hands a still-running turn to the reopened panel, which can still stop it', async () => {
    await seedStreamingTurn('The report');
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-adopted', runReference(false));
    turn.dependencies.onText('The report');
    closePanel();

    const adoption = await dispatch({
      type: 'ADOPT_CHAT_TURN',
      owner,
      clientInstanceId: REOPENED_PANEL,
      historyConversationId: CONVERSATION,
    });

    expect(adoption).toMatchObject({
      success: true,
      adopted: { id: 'stream-adopted', text: 'The report' },
    });
    turn.dependencies.onText(' shows growth.');
    expect(chunksFor(REOPENED_PANEL)).toContainEqual(
      expect.objectContaining({ id: 'stream-adopted', text: ' shows growth.' }),
    );

    harness.cancelRun.mockResolvedValue({
      status: 'success',
      run: {
        id: runId,
        userId: owner.accountId,
        requestId: 'request-adopted',
        conversationId: null,
        originSurface: 'chrome',
        workMode: 'chat',
        state: 'cancelled',
        provider: 'fixture',
        model: 'fixture-model',
        lastEventSequence: 1,
        cancellationRequestedAt: '2026-10-17T00:00:00.000Z',
        completedAt: null,
        createdAt: '2026-10-17T00:00:00.000Z',
        updatedAt: '2026-10-17T00:00:00.000Z',
      },
    } as ChromeManagedRunCancellationResult);
    const stop = await dispatch({
      type: 'CANCEL_STREAM',
      owner,
      clientInstanceId: REOPENED_PANEL,
      id: 'stream-adopted',
    });
    expect(stop['success']).toBe(true);
    expect(turn.signal.aborted).toBe(true);
    expect((await lastStoredMessage())?.streaming).toBe(true);
  });

  it('does not notify when the closed panel left no browser step waiting', async () => {
    const closePanel = openPanelPort(FIRST_PANEL);
    await startTurn('stream-no-step', runReference(false));
    harness.chromeMock.notifications.create.mockClear();

    closePanel();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(harness.chromeMock.notifications.create).not.toHaveBeenCalled();
  });

  it('hands a browser step that was waiting on the closed panel to the reopened one', async () => {
    await seedStreamingTurn('');
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-waiting-tool', runReference(false));
    const call = {
      id: 'call-read',
      type: 'function' as const,
      function: { name: 'browser_read_page', arguments: '{}' },
    };
    const outcome = turn.dependencies.onToolHandoff!([call]);
    await vi.waitFor(() =>
      expect(harness.chromeMock.runtime.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CHAT_TOOL_HANDOFF', clientInstanceId: FIRST_PANEL }),
      ),
    );
    const handoffId = (
      harness.chromeMock.runtime.sendMessage.mock.calls
        .map(([message]) => message as Record<string, unknown>)
        .find((message) => message['type'] === 'CHAT_TOOL_HANDOFF') as Record<string, unknown>
    )['handoffId'];
    harness.chromeMock.notifications.create.mockClear();

    closePanel();

    await vi.waitFor(() => expect(harness.chromeMock.notifications.create).toHaveBeenCalledOnce());
    expect(harness.chromeMock.notifications.create.mock.calls[0]![1]).toMatchObject({
      iconUrl: harness.chromeMock.runtime.getURL('icons/icon128.png'),
      title: 'notifyTaskInputTitle',
      message: 'notifyBrowserStepWaiting',
    });

    const adoption = await dispatch({
      type: 'ADOPT_CHAT_TURN',
      owner,
      clientInstanceId: REOPENED_PANEL,
      historyConversationId: CONVERSATION,
    });
    expect(adoption).toMatchObject({
      adopted: { id: 'stream-waiting-tool', toolHandoffs: [{ handoffId, calls: [call] }] },
    });

    const resolve = (clientInstanceId: string) =>
      dispatch({
        type: 'RESOLVE_CHAT_TOOLS',
        owner,
        clientInstanceId,
        id: 'stream-waiting-tool',
        handoffId,
        results: [{ toolCallId: 'call-read', content: 'Owner: Marisol Vance.' }],
      });
    expect((await resolve(FIRST_PANEL))['success']).toBe(false);
    expect((await resolve(REOPENED_PANEL))['success']).toBe(true);
    await expect(outcome).resolves.toMatchObject({
      status: 'resolved',
      results: [{ toolCallId: 'call-read', content: 'Owner: Marisol Vance.' }],
    });
    expect(turn.signal.aborted).toBe(false);
  });

  it('keeps a browser step asked for after the panel closed until a panel reopens, and says so', async () => {
    await seedStreamingTurn('');
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-step-after-close', runReference(false));
    closePanel();
    harness.chromeMock.notifications.create.mockClear();
    harness.chromeMock.action.setBadgeText.mockClear();
    harness.chromeMock.runtime.sendMessage.mockClear();
    const call = {
      id: 'call-after-close',
      type: 'function' as const,
      function: { name: 'browser_read_page', arguments: '{}' },
    };
    let settled = false;
    const outcome = turn.dependencies.onToolHandoff!([call]).then((value) => {
      settled = true;
      return value;
    });

    // Nothing is sent to a panel that is not there, and the step is not failed.
    await vi.waitFor(() => expect(harness.chromeMock.notifications.create).toHaveBeenCalledOnce());
    expect(harness.chromeMock.notifications.create.mock.calls[0]![1]).toMatchObject({
      message: 'notifyBrowserStepWaiting',
    });
    expect(harness.chromeMock.action.setBadgeText).toHaveBeenLastCalledWith({ text: '1' });
    expect(
      harness.chromeMock.runtime.sendMessage.mock.calls.some(
        ([message]) => (message as Record<string, unknown>)['type'] === 'CHAT_TOOL_HANDOFF',
      ),
    ).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    const adoption = await dispatch({
      type: 'ADOPT_CHAT_TURN',
      owner,
      clientInstanceId: REOPENED_PANEL,
      historyConversationId: CONVERSATION,
    });
    const handoffs = (adoption['adopted'] as { toolHandoffs?: Array<{ handoffId: string }> })
      .toolHandoffs;
    expect(handoffs).toHaveLength(1);
    expect(harness.chromeMock.action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
    const resolved = await dispatch({
      type: 'RESOLVE_CHAT_TOOLS',
      owner,
      clientInstanceId: REOPENED_PANEL,
      id: 'stream-step-after-close',
      handoffId: handoffs![0]!.handoffId,
      results: [{ toolCallId: 'call-after-close', content: 'Read after reopening.' }],
    });
    expect(resolved['success']).toBe(true);
    await expect(outcome).resolves.toMatchObject({
      status: 'resolved',
      results: [{ toolCallId: 'call-after-close', content: 'Read after reopening.' }],
    });
  });

  it('hands a reply continuing after an approval to the reopened panel', async () => {
    await seedStreamingTurn('Needs approval. ');
    const closePanel = openPanelPort(FIRST_PANEL);
    let approval: { signal: AbortSignal; finish: () => void } | undefined;
    harness.executeApproval.mockImplementationOnce(
      (request: { signal: AbortSignal }) =>
        new Promise((resolve) => {
          approval = { signal: request.signal, finish: () => resolve({ status: 'success' }) };
        }),
    );
    await dispatch({
      type: 'RESOLVE_CHAT_APPROVAL',
      owner,
      clientInstanceId: FIRST_PANEL,
      id: 'stream-after-approval',
      historyConversationId: CONVERSATION,
      cloudRun: runReference(false),
      alreadyVisibleText: 'Needs approval. ',
      toolApprovals: [{ tool_call_id: 'hosted-call', decision: 'approved' }],
    });
    await vi.waitFor(() => expect(approval).toBeDefined());
    closePanel();

    const adoption = await dispatch({
      type: 'ADOPT_CHAT_TURN',
      owner,
      clientInstanceId: REOPENED_PANEL,
      historyConversationId: CONVERSATION,
    });

    expect(adoption).toMatchObject({ adopted: { id: 'stream-after-approval' } });
    expect(approval!.signal.aborted).toBe(false);
    approval!.finish();
    await vi.waitFor(() =>
      expect(chunksFor(REOPENED_PANEL)).toContainEqual(
        expect.objectContaining({ id: 'stream-after-approval', done: true }),
      ),
    );
  });

  it('reports nothing to adopt for a conversation with no running turn', async () => {
    const response = await dispatch({
      type: 'ADOPT_CHAT_TURN',
      owner,
      clientInstanceId: REOPENED_PANEL,
      historyConversationId: 'chat-without-turn',
    });

    expect(response).toEqual({ success: true });
  });

  it('hands a reply that is still running to the reopened panel that asks to resume its run', async () => {
    // The reply kept going with no panel (it may be waiting on a step only a panel can run).
    // Resuming the run from the server would end it; the reopened panel follows it instead.
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-resumed', runReference(true));
    closePanel();
    harness.resumeRun.mockReturnValue(new Promise(() => {}));

    await dispatch({
      type: 'RESUME_CHAT_RUN',
      historyConversationId: CONVERSATION,
      owner,
      clientInstanceId: REOPENED_PANEL,
      id: 'stream-resumed-again',
      cloudRun: runReference(true),
      alreadyVisibleText: '',
    });

    await vi.waitFor(() =>
      expect(chunksFor(REOPENED_PANEL)).toContainEqual(
        expect.objectContaining({ id: 'stream-resumed-again', continuesAs: 'stream-resumed' }),
      ),
    );
    expect(turn.signal.aborted).toBe(false);
    expect(harness.resumeRun).not.toHaveBeenCalled();
    expect(harness.cancelRun).not.toHaveBeenCalled();
    // Its next text reaches the reopened panel under the reply's own id.
    await turn.dependencies.onText('More text.');
    await vi.waitFor(() =>
      expect(chunksFor(REOPENED_PANEL)).toContainEqual(
        expect.objectContaining({ id: 'stream-resumed', text: 'More text.' }),
      ),
    );
  });

  it('still resumes from the server a run whose reply here has already ended', async () => {
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-ended-here', runReference(true));
    closePanel();
    turn.finish({ status: 'error', code: 'cancelled', message: 'Cancelled.' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    harness.resumeRun.mockReturnValue(new Promise(() => {}));

    await dispatch({
      type: 'RESUME_CHAT_RUN',
      historyConversationId: CONVERSATION,
      owner,
      clientInstanceId: REOPENED_PANEL,
      id: 'stream-ended-here-again',
      cloudRun: runReference(true),
      alreadyVisibleText: '',
    });

    await vi.waitFor(() => expect(harness.resumeRun).toHaveBeenCalledOnce());
  });

  it('still stops a closed-panel run when the account signs out', async () => {
    const closePanel = openPanelPort(FIRST_PANEL);
    const turn = await startTurn('stream-signed-out', runReference(true));
    closePanel();
    harness.cancelRun.mockResolvedValue({
      status: 'success',
      run: {
        id: runId,
        userId: owner.accountId,
        requestId: 'request-signed-out',
        conversationId: null,
        originSurface: 'chrome',
        workMode: 'agiwork',
        state: 'cancelled',
        provider: 'fixture',
        model: 'fixture-model',
        lastEventSequence: 1,
        cancellationRequestedAt: '2026-10-17T00:00:00.000Z',
        completedAt: null,
        createdAt: '2026-10-17T00:00:00.000Z',
        updatedAt: '2026-10-17T00:00:00.000Z',
      },
    } as ChromeManagedRunCancellationResult);

    expect(
      (await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: owner })).success,
    ).toBe(true);

    expect(turn.signal.aborted).toBe(true);
    expect(harness.cancelRun).toHaveBeenCalledWith(
      expect.objectContaining({ runId }),
      expect.anything(),
      expect.anything(),
    );
  });
  it('still ends the stored turn of a reply no panel shows when the account changes before the stop finished', async () => {
    // Its own account, so the sign-out above does not reach it.
    const other = { accountId: 'user-c', authIncarnation: 'session-c' };
    harness.getAuthContext.mockResolvedValue({ owner: other, token: 'account-c-token' });
    await upsertConversation(other, CONVERSATION, [
      { role: 'user', content: 'Summarize the report', timestamp: 1_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: 'Half',
        timestamp: 1_001,
        runtime: 'managed-cloud',
        streaming: true,
      },
    ]);
    openPanelPort(FIRST_PANEL);
    let signal: AbortSignal | undefined;
    harness.executeChat.mockImplementationOnce(
      async (request: ChromeManagedChatRequest, dependencies: ChromeManagedChatDependencies) => {
        await dependencies.onRunReference?.(runReference(false));
        signal = request.signal;
        dependencies.onText('Half');
        return new Promise<ChromeManagedChatResult>((resolve) =>
          request.signal?.addEventListener(
            'abort',
            () => resolve({ status: 'error', code: 'cancelled', message: 'Cancelled.' }),
            { once: true },
          ),
        );
      },
    );
    await dispatch({
      type: 'CHAT_MESSAGE',
      owner: other,
      clientInstanceId: FIRST_PANEL,
      id: 'stream-detached-owner',
      text: 'Summarize the report',
      historyConversationId: CONVERSATION,
    });
    await vi.waitFor(() => expect(signal).toBeDefined());
    await dispatch({
      type: 'DETACH_CHAT_TURN',
      owner: other,
      clientInstanceId: FIRST_PANEL,
      id: 'stream-detached-owner',
    });
    // The stop names its reason, but the service cannot confirm it.
    await dispatch({
      type: 'CANCEL_STREAM',
      owner: other,
      clientInstanceId: FIRST_PANEL,
      id: 'stream-detached-owner',
      endingText: 'Stopped because you were signed out.',
    });
    expect(signal!.aborted).toBe(false);
    await dispatch({ type: 'MANAGED_CLOUD_AUTH_CHANGED', previousOwner: other });
    expect(signal!.aborted).toBe(true);
    await vi.waitFor(async () => {
      const entry = await getConversation(other, CONVERSATION);
      expect(entry?.messages.at(-1)).toMatchObject({
        error: true,
        errorText: 'Stopped because you were signed out.',
      });
    });
  });
});
