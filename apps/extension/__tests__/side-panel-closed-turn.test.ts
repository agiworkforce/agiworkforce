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
import {
  AGENT_EVENT_SCHEMA_VERSION,
  getRoutingSlotModel,
  parseManagedUsageSummaryResponse,
} from '@agiworkforce/types';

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

describe('reopening the side panel during a turn that kept running', () => {
  it('shows the still-running reply and keeps receiving it until it finishes', async () => {
    await saveActiveConversation(OWNER, [
      { role: 'user', content: 'Summarize the report', timestamp: 1_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: 'The report',
        timestamp: 1_001,
        runtime: 'managed-cloud',
        streaming: true,
      },
    ]);
    chromeMock.adoptReply = () =>
      Promise.resolve({
        success: true,
        adopted: { id: 'stream-closed-panel', text: 'The report shows' },
      });

    await import('../src/side_panel');

    await vi.waitFor(() => expect(adoptRequests()).toHaveLength(1));
    const request = adoptRequests()[0]!;
    expect(request).toMatchObject({ owner: OWNER, historyConversationId: expect.any(String) });
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('stop'));
    expect(transcriptText()).toContain('The report shows');

    chunk(request['clientInstanceId'], { text: ' growth.' });
    chunk(request['clientInstanceId'], { text: '', done: true });

    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    expect(transcriptText()).toContain('The report shows growth.');
    await vi.waitFor(async () => {
      const entry = await getConversation(OWNER, request['historyConversationId'] as string);
      const last = entry?.messages[entry.messages.length - 1];
      expect(last).toMatchObject({ role: 'assistant', content: 'The report shows growth.' });
      expect(last?.streaming).toBeUndefined();
    });
  });
});

describe('reopening the side panel after a closed-panel turn finished', () => {
  it('shows the reply the extension saved instead of an interrupted turn', async () => {
    document.getElementById('sp-new-chat-btn')!.click();
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    await saveActiveConversation(OWNER, [
      { role: 'user', content: 'Draft the email', timestamp: 2_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: 'Dear',
        timestamp: 2_001,
        runtime: 'managed-cloud',
        streaming: true,
      },
    ]);
    chromeMock.runtime.sendMessage.mockClear();
    chromeMock.adoptReply = async (message) => {
      await settleDetachedAssistantTurn(
        message['owner'] as typeof OWNER,
        message['historyConversationId'] as string,
        {
          content: 'Dear team, the launch moved to Friday.',
        },
      );
      return { success: true };
    };

    account.owner = { ...OWNER, authIncarnation: 'session-reopened' };
    account.onChange!();
    await vi.waitFor(() => expect(adoptRequests()).toHaveLength(1));

    await vi.waitFor(() =>
      expect(transcriptText()).toContain('Dear team, the launch moved to Friday.'),
    );
    expect(sendButton().getAttribute('data-mode')).toBe('send');
  });
});

it('clears an interrupted Stop after reading the saved run without cancelling it again', async () => {
  document.getElementById('sp-new-chat-btn')!.click();
  const runId = '54cc328e-5bf8-4937-aae7-57afcf5c00c9';
  const runPath = `/api/llm/v1/chat/completions/runs/${runId}`;
  const entry = await saveActiveConversation(account.owner, [
    { role: 'user', content: 'A stopped task', timestamp: 2_001, runtime: 'managed-cloud' },
    {
      role: 'assistant',
      content: 'The partial reply',
      timestamp: 2_002,
      runtime: 'managed-cloud',
      streamCancellation: 'pending',
      cloudAgentRun: { runId, runPath, lastSequence: 0 },
    },
  ]);
  const time = '2026-11-24T15:00:00.000Z';
  const fetchMock = vi.mocked(globalThis.fetch);
  const previousFetch = fetchMock.getMockImplementation()!;
  let statusReads = 0;
  fetchMock.mockImplementation(async (input, init) => {
    if (String(input).includes(`${runPath}?`)) {
      expect(init?.method ?? 'GET').toBe('GET');
      statusReads += 1;
      return new Response(
        JSON.stringify({
          run: {
            id: runId,
            userId: OWNER.accountId,
            requestId: 'stop-1',
            conversationId: null,
            originSurface: 'chrome',
            workMode: 'chat',
            state: 'cancelled',
            provider: 'openai',
            model: 'fixture-model',
            lastEventSequence: 2,
            cancellationRequestedAt: time,
            completedAt: time,
            createdAt: time,
            updatedAt: time,
          },
          events: [],
          nextAfterSequence: 2,
        }),
      );
    }
    return previousFetch(input, init);
  });
  try {
    chromeMock.runtime.sendMessage.mockClear();
    account.owner = { ...OWNER, authIncarnation: 'session-cancellation-reopened' };
    account.onChange!();

    await vi.waitFor(async () => {
      const saved = await getConversation(account.owner, entry!.id);
      expect(saved?.messages.at(-1)?.cloudAgentRun?.state).toBe('cancelled');
      expect(saved?.messages.at(-1)?.streamCancellation).toBeUndefined();
    });
    expect(transcriptText()).toContain('The partial reply');
    expect(transcriptText()).not.toContain('Cancellation was interrupted');
    expect(statusReads).toBe(1);
    expect(chromeMock.runtime.sendMessage.mock.calls).not.toEqual(
      expect.arrayContaining([
        expect.arrayContaining([expect.objectContaining({ type: 'CANCEL_STREAM' })]),
      ]),
    );
  } finally {
    fetchMock.mockImplementation(previousFetch);
  }
});

describe('reopening the side panel while a reply waits on a browser step', () => {
  const runId = '33333333-3333-4333-8333-333333333333';
  const cloudAgentRun = {
    runId,
    runPath: `/api/llm/v1/chat/completions/runs/${runId}`,
    lastSequence: 2,
    state: 'running' as const,
  };

  function sentOfType(type: string): Array<Record<string, unknown>> {
    return chromeMock.runtime.sendMessage.mock.calls
      .map(([message]) => message as Record<string, unknown>)
      .filter((message) => message['type'] === type);
  }

  async function reopenWith(
    adoptReply: (typeof chromeMock)['adoptReply'],
    authIncarnation: string,
  ): Promise<void> {
    document.getElementById('sp-new-chat-btn')!.click();
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    await saveActiveConversation(OWNER, [
      { role: 'user', content: 'Read this page', timestamp: 3_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: '',
        timestamp: 3_001,
        runtime: 'managed-cloud',
        streaming: true,
        cloudAgentRun,
      },
    ]);
    chromeMock.runtime.sendMessage.mockClear();
    chromeMock.adoptReply = adoptReply;
    account.owner = { ...OWNER, authIncarnation };
    account.onChange!();
    await vi.waitFor(() => expect(adoptRequests()).toHaveLength(1));
  }

  it('takes the turn back from the extension and answers the waiting browser step', async () => {
    await reopenWith(
      () =>
        Promise.resolve({
          success: true,
          adopted: {
            id: 'stream-waiting-tool',
            text: '',
            cloudRun: cloudAgentRun,
            toolHandoffs: [
              {
                handoffId: 'handoff-waiting',
                calls: [
                  {
                    id: 'call-waiting',
                    type: 'function',
                    function: { name: 'not_a_browser_tool', arguments: '{}' },
                  },
                ],
              },
            ],
          },
        }),
      'session-waiting-tool',
    );

    await vi.waitFor(() => expect(sentOfType('RESOLVE_CHAT_TOOLS')).toHaveLength(1));
    expect(sentOfType('RESOLVE_CHAT_TOOLS')[0]).toMatchObject({
      id: 'stream-waiting-tool',
      handoffId: 'handoff-waiting',
      clientInstanceId: adoptRequests()[0]!['clientInstanceId'],
      results: [{ toolCallId: 'call-waiting', content: 'This browser tool call was malformed.' }],
    });
    expect(sentOfType('RESUME_CHAT_RUN')).toHaveLength(0);
    expect(sendButton().getAttribute('data-mode')).toBe('stop');
  });

  it('follows the durable run when the extension no longer holds the turn', async () => {
    chunk(adoptRequests()[0]!['clientInstanceId'], { id: 'stream-waiting-tool', done: true });
    await reopenWith(() => Promise.resolve({ success: true }), 'session-lost-turn');

    await vi.waitFor(() => expect(sentOfType('RESUME_CHAT_RUN')).toHaveLength(1));
    expect(sentOfType('RESUME_CHAT_RUN')[0]).toMatchObject({
      cloudRun: expect.objectContaining({ runId }),
    });
  });

  it('does not leave a resumed reply that finished marked as cut off', async () => {
    const resume = sentOfType('RESUME_CHAT_RUN')[0]!;
    const send = (patch: Record<string, unknown>): void => {
      for (const listener of chromeMock.messageListeners)
        listener(
          {
            type: 'CHAT_CHUNK',
            owner: resume['owner'],
            clientInstanceId: resume['clientInstanceId'],
            ...patch,
          },
          { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
        );
    };
    send({ id: resume['id'], text: 'The page says two years.', done: false });
    send({
      id: resume['id'],
      text: '',
      done: true,
      cloudRun: { ...cloudAgentRun, state: 'completed', lastSequence: 5 },
    });
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    expect(transcriptText()).toContain('The page says two years.');
    expect(document.querySelector('.sp-bubble-interrupted-footer')).toBeNull();
    // The next case reopens the same waiting turn and resumes it again.
    await reopenWith(() => Promise.resolve({ success: true }), 'session-lost-turn-again');
    await vi.waitFor(() => expect(sentOfType('RESUME_CHAT_RUN')).toHaveLength(1));
  });

  it('follows the reply under its own id when the extension says it is still running it', async () => {
    const resume = sentOfType('RESUME_CHAT_RUN')[0]!;
    const send = (patch: Record<string, unknown>): void => {
      for (const listener of chromeMock.messageListeners)
        listener(
          {
            type: 'CHAT_CHUNK',
            owner: resume['owner'],
            clientInstanceId: resume['clientInstanceId'],
            ...patch,
          },
          { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
        );
    };
    // The worker still runs the reply: it hands it over instead of starting the run again.
    send({ id: resume['id'], text: '', done: false, continuesAs: 'stream-still-running' });
    send({ id: 'stream-still-running', text: 'All five warranties are listed.', done: false });
    await vi.waitFor(() => expect(transcriptText()).toContain('All five warranties are listed.'));
    expect(sendButton().getAttribute('data-mode')).toBe('stop');
    send({
      id: 'stream-still-running',
      text: '',
      done: true,
      cloudRun: { ...cloudAgentRun, state: 'completed', lastSequence: 9 },
    });
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    expect(document.querySelector('.sp-bubble-interrupted-footer')).toBeNull();
  });

  it('ends a resumed reply whose run stopped on an unanswered browser step as failed, saying why', async () => {
    const opening = "I'll open the shop's product pages one at a time.";
    const envelope = (sequence: number, event: Record<string, unknown>) => ({
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: runId,
      turnId: 'turn-waiting-step',
      sequence,
      emittedAtMs: 3_001 + sequence,
      event,
    });
    document.getElementById('sp-new-chat-btn')!.click();
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    const entry = await saveActiveConversation(OWNER, [
      { role: 'user', content: 'List each warranty', timestamp: 3_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: opening,
        timestamp: 3_001,
        runtime: 'managed-cloud',
        streaming: true,
        cloudAgentRun,
        agentEvents: [
          envelope(1, { type: 'task-state-changed', taskId: runId, state: 'running' }),
          envelope(2, { type: 'stop', reason: 'tool-use' }),
        ],
      } as never,
    ]);
    chromeMock.runtime.sendMessage.mockClear();
    chromeMock.adoptReply = () => Promise.resolve({ success: true });
    account.owner = { ...OWNER, authIncarnation: 'session-unanswered-step' };
    account.onChange!();
    await vi.waitFor(() => expect(sentOfType('RESUME_CHAT_RUN')).toHaveLength(1));
    const resume = sentOfType('RESUME_CHAT_RUN')[0]!;

    // AGI Cloud has nothing after the step and reports the run ready for review.
    for (const listener of chromeMock.messageListeners)
      listener(
        {
          type: 'CHAT_CHUNK',
          owner: resume['owner'],
          clientInstanceId: resume['clientInstanceId'],
          id: resume['id'],
          text: '',
          done: true,
          cloudRun: { ...cloudAgentRun, state: 'ready_for_review', lastSequence: 2 },
        },
        { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
      );

    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    expect(transcriptText()).toContain(opening);
    expect(transcriptText()).toContain(catalogMessage('spReplyEndedAwaitingStep', []));
    expect(transcriptText()).not.toMatch(/Worked for/);
    await vi.waitFor(async () => {
      const stored = (await getConversation(account.owner!, entry.id))?.messages.at(-1);
      expect(stored).toMatchObject({
        error: true,
        errorText: catalogMessage('spReplyEndedAwaitingStep', []),
      });
    });
  });

  it('keeps a resumed reply that answered after its browser step as finished', async () => {
    const opening = "I'll open the shop's product pages one at a time.";
    const envelope = (sequence: number, event: Record<string, unknown>) => ({
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: runId,
      turnId: 'turn-waiting-step',
      sequence,
      emittedAtMs: 3_001 + sequence,
      event,
    });
    document.getElementById('sp-new-chat-btn')!.click();
    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    const entry = await saveActiveConversation(OWNER, [
      { role: 'user', content: 'List each warranty', timestamp: 3_000, runtime: 'managed-cloud' },
      {
        role: 'assistant',
        content: opening,
        timestamp: 3_001,
        runtime: 'managed-cloud',
        streaming: true,
        cloudAgentRun,
        agentEvents: [
          envelope(1, { type: 'task-state-changed', taskId: runId, state: 'running' }),
          envelope(2, { type: 'stop', reason: 'tool-use' }),
        ],
      } as never,
    ]);
    chromeMock.runtime.sendMessage.mockClear();
    chromeMock.adoptReply = () => Promise.resolve({ success: true });
    account.owner = { ...OWNER, authIncarnation: 'session-answered-step' };
    account.onChange!();
    await vi.waitFor(() => expect(sentOfType('RESUME_CHAT_RUN')).toHaveLength(1));
    const resume = sentOfType('RESUME_CHAT_RUN')[0]!;

    // The answer arrives without a further activity event.
    for (const patch of [
      { text: ' The keyboard has a two-year warranty.', done: false },
      { text: '', done: true },
    ])
      for (const listener of chromeMock.messageListeners)
        listener(
          {
            type: 'CHAT_CHUNK',
            owner: resume['owner'],
            clientInstanceId: resume['clientInstanceId'],
            id: resume['id'],
            ...patch,
            cloudRun: { ...cloudAgentRun, state: 'ready_for_review', lastSequence: 2 },
          },
          { id: 'test-extension', url: 'chrome-extension://test/side_panel.html' },
        );

    await vi.waitFor(() => expect(sendButton().getAttribute('data-mode')).toBe('send'));
    expect(transcriptText()).toContain('The keyboard has a two-year warranty.');
    expect(transcriptText()).not.toContain(catalogMessage('spReplyEndedAwaitingStep', []));
    await vi.waitFor(async () => {
      const stored = (await getConversation(account.owner!, entry.id))?.messages.at(-1);
      expect(stored?.error).toBeUndefined();
      expect(stored?.content).toContain('The keyboard has a two-year warranty.');
    });
  });
});
