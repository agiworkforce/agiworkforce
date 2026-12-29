// @vitest-environment jsdom

import { beforeAll, describe, expect, it, vi } from 'vitest';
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
  endSession: () => account.signOut(),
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

const RUN_ID = '11111111-1111-4111-8111-111111111111';
const HASH = 'a'.repeat(64);
const NEWER_HASH = 'b'.repeat(64);

function sentApprovals(): unknown[] {
  return chromeMock.runtime.sendMessage.mock.calls
    .map(([message]) => message as Record<string, unknown>)
    .filter((message) => message['type'] === 'RESOLVE_CHAT_APPROVAL')
    .map((message) => message['toolApprovals']);
}

function answerCard(index: number, allow: boolean): void {
  const buttons = [
    ...document
      .querySelectorAll('.sp-agent-approval')
      [index]!.querySelectorAll<HTMLButtonElement>('button'),
  ];
  const button = buttons.find(
    (candidate) => candidate.textContent === (allow ? 'Approve' : 'Decline'),
  );
  if (!button) throw new Error(`No such answer among ${buttons.map((b) => b.textContent).join()}`);
  button.click();
}

let clientInstanceId: unknown;
let sequence = 0;

/** The run asks about these steps of one tool and pauses, as the server sends it. */
function pauseOn(
  toolCallIds: string[],
  actions: Array<Array<[id: string, hash: string, ofChat?: true]>>,
): void {
  const run = (state: string) =>
    chunk(clientInstanceId, {
      text: '',
      cloudRun: {
        runId: RUN_ID,
        runPath: `/api/llm/v1/chat/completions/runs/${RUN_ID}`,
        lastSequence: sequence,
        state,
      },
    });
  const event = (value: Record<string, unknown>) =>
    chunk(clientInstanceId, { text: '', agentEvent: envelope((sequence += 1), value) });
  run('running');
  for (const named of actions)
    chunk(clientInstanceId, {
      text: '',
      approvalActions: named.map(([toolCallId, actionHash, ofChat]) => ({
        toolCallId,
        actionHash,
        ofChat,
      })),
    });
  for (const toolCallId of toolCallIds)
    event({
      type: 'approval-requested',
      approvalId: `approval-${toolCallId}`,
      toolCallId,
      name: 'write_file',
      category: 'other',
      summary: `Write file ${toolCallId}`,
      input: { path: `notes-${toolCallId}.txt` },
    });
  event({
    type: 'task-state-changed',
    taskId: 'task-fixture',
    previousState: 'running',
    state: 'awaiting_input',
  });
  event({ type: 'lifecycle', phase: 'paused' });
  run('awaiting_input');
  chunk(clientInstanceId, { text: '', done: true });
}

const allowInChat = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>('.sp-agent-approval button')].filter(
    (button) => button.textContent === 'Allow in this chat',
  );

// WEB-AGENT-APPROVAL-LEVEL-WIRING-01: the server refuses an Allow of an agent's step that does not
// name the action it approves.
describe('an answer to a step an agent asks about', () => {
  beforeAll(async () => {
    await saveActiveConversation(OWNER, [
      { role: 'user', content: 'save my notes', timestamp: 1_000, runtime: 'managed-cloud' },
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
    clientInstanceId = adoptRequests()[0]!['clientInstanceId'];
  });

  const resolved = (toolCallId: string) =>
    chunk(clientInstanceId, {
      text: '',
      agentEvent: envelope((sequence += 1), {
        type: 'approval-resolved',
        approvalId: `approval-${toolCallId}`,
        toolCallId,
        decision: 'approved',
      }),
    });

  it('takes a yes for the whole chat for a tool of the chat itself, and answers it again', async () => {
    pauseOn(['call-chat'], [[['call-chat', HASH, true]]]);
    await vi.waitFor(() => expect(allowInChat()).toHaveLength(1));
    allowInChat()[0]!.click();
    await vi.waitFor(() => expect(sentApprovals()).toHaveLength(1));
    resolved('call-chat');
    pauseOn(['call-more'], [[['call-more', NEWER_HASH, true]]]);
    await vi.waitFor(() => expect(sentApprovals()).toHaveLength(2));
    expect(sentApprovals()).toEqual([
      [{ tool_call_id: 'call-chat', decision: 'approved', action_hash: HASH }],
      [{ tool_call_id: 'call-more', decision: 'approved', action_hash: NEWER_HASH }],
    ]);
    resolved('call-more');
  });

  it('takes an Allow of an agent’s step for that step alone, by the newest name it was given', async () => {
    pauseOn(
      ['call-0', 'call-1'],
      [
        [
          ['call-0', HASH],
          ['call-1', HASH],
        ],
        [['call-0', NEWER_HASH]],
      ],
    );
    await vi.waitFor(() => expect(document.querySelectorAll('.sp-agent-approval')).toHaveLength(2));
    // The same tool was allowed for the chat above: that yes answers neither of these.
    expect(sentApprovals()).toHaveLength(2);
    expect(allowInChat()).toEqual([]);

    answerCard(0, true);
    answerCard(1, false);

    await vi.waitFor(() => expect(sentApprovals()).toHaveLength(3));
    expect(sentApprovals()[2]).toEqual([
      { tool_call_id: 'call-0', decision: 'approved', action_hash: NEWER_HASH },
      { tool_call_id: 'call-1', decision: 'rejected' },
    ]);
  });
});
