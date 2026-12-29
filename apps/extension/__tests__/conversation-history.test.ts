/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
import {
  activateConversation as activateOwnedConversation,
  createBrowserConversationId,
  getActiveConversation as getOwnedActiveConversation,
  saveConversation as saveOwnedConversation,
  saveActiveConversation as saveOwnedActiveConversation,
  upsertConversation as upsertOwnedConversation,
  startNewConversation as startNewOwnedConversation,
  listConversations as listOwnedConversations,
  getConversation as getOwnedConversation,
  deleteConversation as deleteOwnedConversation,
  filterConversations,
  conversationAwaitsProjectBinding,
  persistConversationSeed as persistOwnedConversationSeed,
  settleStoredVideoStart,
  replaceStoredBrowserTurn,
  MAX_CONVERSATION_STORE_BYTES,
  type HistoryMessage,
  type ConversationEntry,
  type ConversationRoutingState,
} from '../src/features/background/conversation-history';
import type { ManagedCloudOwner } from '../src/features/cloud-bridge/managedCloudAuthority';
import { AGENT_EVENT_SCHEMA_VERSION } from '@agiworkforce/types';

const _store: Record<string, unknown> = {};
const OWNER: ManagedCloudOwner = { accountId: 'account-a', authIncarnation: 'session-a' };
const OTHER_OWNER: ManagedCloudOwner = { accountId: 'account-b', authIncarnation: 'session-b' };
const FIXTURE_MODEL_A = 'fixture-provider-a/model-alpha';
const FIXTURE_MODEL_B = 'fixture-provider-b/model-beta';

const activateConversation = (id: string) => activateOwnedConversation(OWNER, id);
const getActiveConversation = () => getOwnedActiveConversation(OWNER);
const saveConversation = (messages: HistoryMessage[], routing?: ConversationRoutingState) =>
  saveOwnedConversation(OWNER, messages, routing);
const saveActiveConversation = (messages: HistoryMessage[], routing?: ConversationRoutingState) =>
  saveOwnedActiveConversation(OWNER, messages, routing);
const upsertConversation = (
  id: string,
  messages: HistoryMessage[],
  routing?: ConversationRoutingState,
) => upsertOwnedConversation(OWNER, id, messages, routing);
const startNewConversation = () => startNewOwnedConversation(OWNER);
const listConversations = () => listOwnedConversations(OWNER);
const getConversation = (id: string) => getOwnedConversation(OWNER, id);
const deleteConversation = (id: string) => deleteOwnedConversation(OWNER, id);
const persistConversationSeed = (id: string, seed: ConversationEntry) =>
  persistOwnedConversationSeed(OWNER, id, seed);

function selectedValues(key: string | string[]): Record<string, unknown> {
  const keys = Array.isArray(key) ? key : [key];
  return Object.fromEntries(keys.map((entry) => [entry, _store[entry]]));
}

const chromeMock = {
  i18n: {
    getMessage: vi.fn((key: string) => (key === 'spBrowserStepTyping' ? 'Typing' : '')),
  },
  storage: {
    local: {
      get: vi.fn((key: string | string[], cb: (res: Record<string, unknown>) => void) => {
        cb(selectedValues(key));
      }),
      set: vi.fn((items: Record<string, unknown>, cb?: () => void) => {
        for (const [k, v] of Object.entries(items)) _store[k] = v;
        cb?.();
      }),
      remove: vi.fn((keys: string | string[], cb?: () => void) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete _store[key];
        cb?.();
      }),
    },
  },
  runtime: {
    lastError: undefined as chrome.runtime.LastError | undefined,
  },
};

(globalThis as unknown as Record<string, unknown>).chrome = chromeMock;

function msgs(count: number): HistoryMessage[] {
  return Array.from({ length: count }, (_, i) => ({
    role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
    content: `message ${i}`,
    timestamp: Date.now() + i,
  }));
}

const HISTORY_KEY = 'agi_conversation_history';
const ACTIVE_MESSAGES_KEY = 'agi_side_panel_messages';
const LEGACY_BROWSER_STORE_KEY = 'agi_browser_conversations_v1';
const BROWSER_STORE_KEY = 'agi_browser_conversations_v2';
const RUN_ID = '11111111-1111-4111-8111-111111111111';

function agentEvent(sequence = 0): AgentEventEnvelope {
  return {
    schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
    sessionId: 'chrome-session',
    turnId: 'chrome-turn',
    sequence,
    emittedAtMs: 1_000 + sequence,
    event: {
      type: 'progress-update',
      progressId: 'research',
      summary: 'Searching current sources',
      status: 'running',
    },
  };
}

describe('conversation-history', () => {
  it('preserves stopped partial output, cancellation state and error text through storage normalization', async () => {
    const warning =
      'AGI Cloud cancellation could not be confirmed. Use Retry to retry Stop, or start a new chat.';
    const conversationId = await saveConversation([
      {
        role: 'assistant',
        content: 'The partial reply stays visible.',
        timestamp: Date.now(),
        error: true,
        errorText: warning,
        streamCancellation: 'unconfirmed',
        cloudAgentRun: {
          runId: RUN_ID,
          runPath: `/api/llm/v1/chat/completions/runs/${RUN_ID}`,
          lastSequence: 1,
          state: 'running',
        },
      },
    ]);
    const restored = await getConversation(conversationId);
    expect(restored?.messages[0]).toMatchObject({
      content: 'The partial reply stays visible.',
      error: true,
      errorText: warning,
      streamCancellation: 'unconfirmed',
      cloudAgentRun: { runId: RUN_ID, state: 'running' },
    });
  });

  it('keeps a video turn task id through storage so polling can resume, and drops a malformed one', async () => {
    const conversationId = await saveConversation([
      { role: 'user', content: 'a lighthouse at dusk', timestamp: 1 },
      { role: 'assistant', content: '', timestamp: 2, videoTaskId: 'vid_123' },
      { role: 'assistant', content: 'other', timestamp: 3, videoTaskId: '../files' },
    ]);
    const restored = await getConversation(conversationId);
    expect(restored?.messages[1]).toMatchObject({ content: '', videoTaskId: 'vid_123' });
    expect(restored?.messages[2]?.videoTaskId).toBeUndefined();
  });

  it('settles a video on the original history message without activating that conversation', async () => {
    const operationId = '0190a000-0000-7000-8000-000000000001';
    const original = await saveConversation([
      { role: 'user', content: 'a lighthouse', timestamp: 1 },
      { role: 'assistant', content: '', timestamp: 2, videoStartId: operationId },
      { role: 'user', content: 'follow-up', timestamp: 3 },
    ]);
    await startNewConversation();
    const active = await getActiveConversation();

    await expect(
      settleStoredVideoStart(OTHER_OWNER, original, operationId, { taskId: 'vid_other' }),
    ).resolves.toBe(false);
    await expect(
      settleStoredVideoStart(OWNER, original, operationId, { taskId: 'vid_123' }),
    ).resolves.toBe(true);
    expect((await getConversation(original))?.messages[1]).toMatchObject({
      videoStartId: operationId,
      videoTaskId: 'vid_123',
    });
    expect((await getConversation(original))?.messages[2]).toMatchObject({ content: 'follow-up' });
    expect(await getActiveConversation()).toEqual(active);
    await expect(
      settleStoredVideoStart(OWNER, original, operationId, { taskId: 'vid_late' }),
    ).resolves.toBe(false);
  });

  it('writes a background task into its own turn of a closed conversation without opening it', async () => {
    const original = await saveConversation([
      { role: 'user', content: 'compare the shops', timestamp: 1 },
      { role: 'assistant', content: 'working', timestamp: 2, browserEvents: [agentEvent()] },
      { role: 'user', content: 'follow-up', timestamp: 3 },
    ]);
    await startNewConversation();
    const active = await getActiveConversation();
    const finished: HistoryMessage = {
      role: 'assistant',
      content: 'Shop A is cheaper.',
      timestamp: 2,
      browserEvents: [agentEvent(), agentEvent(1)],
    };

    await expect(
      replaceStoredBrowserTurn(OTHER_OWNER, original, 'chrome-turn', finished),
    ).resolves.toBe(false);
    await expect(replaceStoredBrowserTurn(OWNER, original, 'other-turn', finished)).resolves.toBe(
      false,
    );
    await expect(replaceStoredBrowserTurn(OWNER, original, 'chrome-turn', finished)).resolves.toBe(
      true,
    );
    const saved = await getConversation(original);
    expect(saved?.messages[1]).toMatchObject({ content: 'Shop A is cheaper.' });
    expect(saved?.messages[1]?.browserEvents).toHaveLength(2);
    expect(saved?.messages[2]).toMatchObject({ content: 'follow-up' });
    expect(await getActiveConversation()).toEqual(active);
  });

  beforeEach(() => {
    for (const key of Object.keys(_store)) delete _store[key];
    chromeMock.runtime.lastError = undefined;
    vi.clearAllMocks();
    chromeMock.storage.local.get.mockImplementation(
      (key: string | string[], cb: (res: Record<string, unknown>) => void) => {
        cb(selectedValues(key));
      },
    );
    chromeMock.storage.local.set.mockImplementation(
      (items: Record<string, unknown>, cb?: () => void) => {
        for (const [k, v] of Object.entries(items)) _store[k] = v;
        cb?.();
      },
    );
    chromeMock.storage.local.remove.mockImplementation(
      (keys: string | string[], cb?: () => void) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete _store[key];
        cb?.();
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saveConversation returns empty string for empty messages', async () => {
    const id = await saveConversation([]);
    expect(id).toBe('');
  });

  it('saveConversation persists and listConversations returns it', async () => {
    const id = await saveConversation(msgs(2));
    expect(id).toMatch(/^conv-/);
    const list = await listConversations();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(id);
  });

  it('partitions identical conversation ids by account and auth incarnation', async () => {
    await upsertOwnedConversation(OWNER, 'conv-shared-id', [
      { role: 'user', content: 'account A transcript', timestamp: 1 },
    ]);
    await upsertOwnedConversation(OTHER_OWNER, 'conv-shared-id', [
      { role: 'user', content: 'account B transcript', timestamp: 2 },
    ]);

    expect((await getOwnedConversation(OWNER, 'conv-shared-id'))?.messages[0]?.content).toBe(
      'account A transcript',
    );
    expect((await getOwnedConversation(OTHER_OWNER, 'conv-shared-id'))?.messages[0]?.content).toBe(
      'account B transcript',
    );
    expect(await listOwnedConversations(OWNER)).toHaveLength(1);
    expect(await listOwnedConversations(OTHER_OWNER)).toHaveLength(1);
  });

  it('does not resolve an active conversation id through another account owner', async () => {
    await upsertOwnedConversation(OWNER, 'conv-shared-id', [
      { role: 'user', content: 'account A transcript', timestamp: 1 },
    ]);
    await upsertOwnedConversation(OTHER_OWNER, 'conv-shared-id', [
      { role: 'user', content: 'account B transcript', timestamp: 2 },
    ]);

    expect(await getOwnedActiveConversation(OWNER)).toBeUndefined();
    expect((await getOwnedActiveConversation(OTHER_OWNER))?.messages[0]?.content).toBe(
      'account B transcript',
    );

    await activateOwnedConversation(OWNER, 'conv-shared-id');
    expect((await getOwnedActiveConversation(OWNER))?.messages[0]?.content).toBe(
      'account A transcript',
    );
    expect(await getOwnedActiveConversation(OTHER_OWNER)).toBeUndefined();
  });

  it('durably seeds a collision branch without changing the active conversation', async () => {
    const source = await saveActiveConversation(msgs(4), {
      selectedModel: 'auto',
      currentModelKey: FIXTURE_MODEL_A,
      previousTaskType: 'reasoning',
      effort: 'medium',
    });
    expect(source).toBeDefined();

    const seeded = await persistConversationSeed('conv-window-branch', source!);

    expect(seeded).toMatchObject({
      id: 'conv-window-branch',
      messages: source!.messages,
      routing: source!.routing,
    });
    expect((await getActiveConversation())?.id).toBe(source!.id);
    expect((await getConversation('conv-window-branch'))?.messages).toEqual(source!.messages);
  });

  it('deriveTitle uses first user message (truncated at 60 chars)', async () => {
    const longContent = 'A'.repeat(80);
    await saveConversation([{ role: 'user', content: longContent, timestamp: Date.now() }]);
    const list = await listConversations();
    expect(list[0].title).toHaveLength(60);
    expect(list[0].title.endsWith('...')).toBe(true);
  });

  it('deriveTitle uses first user message verbatim when short', async () => {
    await saveConversation([{ role: 'user', content: 'Hello world', timestamp: Date.now() }]);
    const list = await listConversations();
    expect(list[0].title).toBe('Hello world');
  });

  it('getConversation returns the entry by id', async () => {
    const id = await saveConversation(msgs(4));
    const entry = await getConversation(id);
    expect(entry).toBeDefined();
    expect(entry?.id).toBe(id);
    expect(entry?.messages).toHaveLength(4);
  });

  it('getConversation returns undefined for unknown id', async () => {
    const entry = await getConversation('non-existent');
    expect(entry).toBeUndefined();
  });

  it('deleteConversation removes the entry', async () => {
    const id = await saveConversation(msgs(2));
    await deleteConversation(id);
    const list = await listConversations();
    expect(list).toHaveLength(0);
  });

  it('deleteConversation is a no-op for unknown id', async () => {
    await saveConversation(msgs(2));
    await deleteConversation('non-existent');
    const list = await listConversations();
    expect(list).toHaveLength(1);
  });

  it('pruneExpired removes entries older than 30 days', async () => {
    const THIRTY_ONE_DAYS = 31 * 24 * 60 * 60 * 1000;
    const old: import('../src/features/background/conversation-history').ConversationEntry = {
      id: 'old-conv',
      owner: OWNER,
      title: 'Old',
      messages: msgs(2),
      savedAt: Date.now() - THIRTY_ONE_DAYS,
      routing: { selectedModel: 'auto' },
    };
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: old.id,
      activeOwner: OWNER,
      conversations: [old],
    };
    const list = await listConversations();
    expect(list).toHaveLength(0);
  });

  it('caps at MAX_CONVERSATIONS (100) dropping the last entry', async () => {
    const entries: import('../src/features/background/conversation-history').ConversationEntry[] =
      Array.from({ length: 100 }, (_, i) => ({
        id: `conv-old-${i}`,
        owner: OWNER,
        title: `Old ${i}`,
        messages: msgs(2),
        savedAt: Date.now() - (100 - i) * 1000,
        routing: { selectedModel: 'auto' },
      }));
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: null,
      activeOwner: null,
      conversations: entries,
    };
    const newId = await saveConversation(msgs(2));
    const list = await listConversations();
    expect(list).toHaveLength(100);
    expect(list[0].id).toBe(newId);
    expect(list.find((e) => e.id === 'conv-old-99')).toBeUndefined();
    expect(list.find((e) => e.id === 'conv-old-0')).toBeDefined();
  });

  it('save/list/get/delete full cycle', async () => {
    const id1 = await saveConversation(msgs(2));
    const id2 = await saveConversation(msgs(4));
    let list = await listConversations();
    expect(list).toHaveLength(2);
    await deleteConversation(id1);
    list = await listConversations();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(id2);
    const entry = await getConversation(id2);
    expect(entry?.messages).toHaveLength(4);
  });

  it('persists one active browser conversation instead of duplicating each turn', async () => {
    const first = await saveActiveConversation(msgs(2));
    const second = await saveActiveConversation(msgs(4));

    expect(first?.id).toBe(second?.id);
    expect(await listConversations()).toHaveLength(1);
    expect((await getActiveConversation())?.messages).toHaveLength(4);
  });

  it('keeps local image previews only on their owned browser activity', async () => {
    const frame = { dataUrl: 'data:image/jpeg;base64,AAAA', toolCallId: 'click-1' };
    const entry = await saveActiveConversation([
      {
        role: 'assistant',
        content: 'Done',
        timestamp: 42,
        browserEvents: [agentEvent()],
        browserReviewFrames: [frame, { dataUrl: 'https://untrusted.test/tracker.png' }],
      },
      { role: 'user', content: 'Continue', timestamp: 43, browserReviewFrames: [frame] },
    ]);
    expect((await getActiveConversation())?.messages[0]?.browserReviewFrames).toEqual([frame]);
    expect(entry?.messages[1]?.browserReviewFrames).toBeUndefined();
    expect(await getOwnedConversation(OTHER_OWNER, entry!.id)).toBeUndefined();
  });

  it('keeps an in-chat browser task activity with its assistant turn', async () => {
    const saved = await saveActiveConversation([
      { role: 'user', content: 'Fill the form', timestamp: 1 },
      {
        role: 'assistant',
        content: 'Filled it.',
        timestamp: 2,
        browserEvents: [agentEvent(), { ...agentEvent(), sequence: -1 }],
      },
    ]);
    expect(saved?.messages[1]?.browserEvents).toEqual([expect.objectContaining({ sequence: 0 })]);
    expect(saved?.messages[0]?.browserEvents).toBeUndefined();
  });

  it('removes private data from previously saved typing activity', async () => {
    const secret = 'synthetic-field-code-482913';
    const browserEvents: AgentEventEnvelope[] = [
      {
        ...agentEvent(),
        event: {
          type: 'tool-execution-start',
          toolCallId: 'type-1',
          name: 'type',
          category: 'computer-use',
          summary: secret,
          input: { text: secret },
        },
      },
      {
        ...agentEvent(1),
        event: {
          type: 'tool-execution-end',
          toolCallId: 'type-1',
          name: 'type',
          output: secret,
          isError: true,
        },
      },
      agentEvent(2),
    ];
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'legacy-typing',
      activeOwner: OWNER,
      conversations: [
        {
          id: 'legacy-typing',
          owner: OWNER,
          title: 'Form task',
          messages: [{ role: 'assistant', content: 'Done', timestamp: 2, browserEvents }],
          savedAt: Date.now(),
          routing: { selectedModel: 'auto' },
        },
      ],
    };

    const restored = (await getActiveConversation())?.messages[0]?.browserEvents;
    expect(restored?.map(({ event }) => event)).toEqual([
      expect.objectContaining({ name: 'type', input: null, summary: 'Typing' }),
      expect.objectContaining({ name: 'type', output: null, isError: true }),
      browserEvents[2]?.event,
    ]);
  });

  it('persists validated canonical activity and the durable run cursor with an assistant turn', async () => {
    const messages: HistoryMessage[] = [
      { role: 'user', content: 'Research this', timestamp: 1 },
      {
        role: 'assistant',
        content: 'Working result',
        timestamp: 2,
        agentEvents: [agentEvent()],
        cloudAgentRun: {
          runId: RUN_ID,
          runPath: `/api/llm/v1/chat/completions/runs/${RUN_ID}`,
          lastSequence: 0,
          state: 'running',
        },
        cloudApprovalDecisions: { 'call-1': 'approved' },
        cloudApprovalActions: { 'call-1': 'a'.repeat(64), 'call-2': 'not a hash' },
        cloudApprovalError: 'Approval continuation was interrupted.',
      },
    ];

    const saved = await saveActiveConversation(messages);
    expect(saved?.messages[1]).toMatchObject({
      agentEvents: [expect.objectContaining({ sequence: 0 })],
      cloudAgentRun: expect.objectContaining({ runId: RUN_ID, lastSequence: 0 }),
      cloudApprovalDecisions: { 'call-1': 'approved' },
      cloudApprovalError: 'Approval continuation was interrupted.',
    });
    expect(saved?.messages[1]?.cloudApprovalActions).toEqual({ 'call-1': 'a'.repeat(64) });
    expect((await getActiveConversation())?.messages[1]).toMatchObject(saved?.messages[1] ?? {});
  });

  it('carries streaming:true through so a reload mid-stream can find the interrupted turn', async () => {
    const messages: HistoryMessage[] = [
      { role: 'user', content: 'Count to a hundred', timestamp: 1 },
      { role: 'assistant', content: 'one, two, three', timestamp: 2, streaming: true },
    ];

    const saved = await saveActiveConversation(messages);
    expect(saved?.messages[1]).toMatchObject({ streaming: true, content: 'one, two, three' });
    expect((await getActiveConversation())?.messages[1]?.streaming).toBe(true);
  });

  it('does not mark a normally finished assistant turn as streaming', async () => {
    const messages: HistoryMessage[] = [
      { role: 'user', content: 'Say hi', timestamp: 1 },
      { role: 'assistant', content: 'hi there', timestamp: 2 },
    ];

    const saved = await saveActiveConversation(messages);
    expect(saved?.messages[1]?.streaming).toBeUndefined();
  });

  it('drops malformed stored activity and foreign run paths without discarding answer text', async () => {
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'unsafe-activity',
      activeOwner: OWNER,
      conversations: [
        {
          id: 'unsafe-activity',
          owner: OWNER,
          title: 'Keep answer',
          messages: [
            {
              role: 'assistant',
              content: 'Safe public answer',
              timestamp: 2,
              agentEvents: [{ ...agentEvent(), sequence: -1 }],
              cloudAgentRun: {
                runId: RUN_ID,
                runPath: 'https://attacker.example/run',
                lastSequence: 0,
              },
              cloudApprovalDecisions: { ['x'.repeat(129)]: 'approved' },
              cloudApprovalError: 'x'.repeat(501),
            },
          ],
          savedAt: Date.now(),
          routing: { selectedModel: 'auto' },
        },
      ],
    };

    const message = (await getActiveConversation())?.messages[0];
    expect(message?.content).toBe('Safe public answer');
    expect(message?.agentEvents).toBeUndefined();
    expect(message?.cloudAgentRun).toBeUndefined();
    expect(message?.cloudApprovalDecisions).toBeUndefined();
    expect(message?.cloudApprovalError).toBeUndefined();
  });

  it('writes to the explicit conversation owner even when another panel changes the active chat', async () => {
    const panelAConversationId = createBrowserConversationId();
    const panelBConversationId = createBrowserConversationId();

    await upsertConversation(panelAConversationId, msgs(2));
    await upsertConversation(panelBConversationId, msgs(4));
    await activateConversation(panelAConversationId);

    await upsertConversation(panelBConversationId, msgs(6));

    expect((await getConversation(panelAConversationId))?.messages).toHaveLength(2);
    expect((await getConversation(panelBConversationId))?.messages).toHaveLength(6);
  });

  it('rejects malformed explicit conversation owners instead of creating ambiguous records', async () => {
    await expect(upsertConversation('bad\u0000owner', msgs(2))).rejects.toThrow(
      'Invalid browser conversation id',
    );
    expect(await listConversations()).toHaveLength(0);
  });

  it('starts a separate browser conversation without syncing or deleting the prior one', async () => {
    const first = await saveActiveConversation(msgs(2));
    await startNewConversation();
    expect(await getActiveConversation()).toBeUndefined();

    const second = await saveActiveConversation(msgs(4));
    expect(second?.id).not.toBe(first?.id);
    expect(await listConversations()).toHaveLength(2);
  });

  it('restores a saved browser conversation as the active conversation', async () => {
    const first = await saveActiveConversation(msgs(2), {
      selectedModel: 'auto',
      currentModelKey: FIXTURE_MODEL_B,
      previousTaskType: 'coding',
      effort: 'high',
    });
    await startNewConversation();
    await saveActiveConversation(msgs(4), {
      selectedModel: FIXTURE_MODEL_A,
      currentModelKey: FIXTURE_MODEL_A,
      previousTaskType: 'reasoning',
      effort: 'medium',
    });

    const restored = await activateConversation(first!.id);
    expect(restored?.id).toBe(first?.id);
    expect(restored?.routing).toEqual({
      selectedModel: 'auto',
      currentModelKey: FIXTURE_MODEL_B,
      previousTaskType: 'coding',
      effort: 'high',
    });
    expect((await getActiveConversation())?.id).toBe(first?.id);
  });

  it('discards a version-one browser store that predates account ownership', async () => {
    _store[LEGACY_BROWSER_STORE_KEY] = {
      version: 1,
      activeConversationId: 'legacy-v1',
      conversations: [
        {
          id: 'legacy-v1',
          title: 'Version one',
          messages: msgs(2),
          savedAt: Date.now(),
        },
      ],
    };

    const active = await getActiveConversation();

    expect(active).toBeUndefined();
    expect(await listConversations()).toEqual([]);
    expect(_store[BROWSER_STORE_KEY]).toMatchObject({
      version: 2,
      activeConversationId: null,
      activeOwner: null,
      conversations: [],
    });
    expect(_store[LEGACY_BROWSER_STORE_KEY]).toBeUndefined();
  });

  it('drops malformed route continuity without discarding valid messages', async () => {
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'corrupt-route',
      activeOwner: OWNER,
      conversations: [
        {
          id: 'corrupt-route',
          owner: OWNER,
          title: 'Keep my messages',
          messages: msgs(2),
          savedAt: Date.now(),
          routing: {
            selectedModel: 42,
            currentModelKey: { injected: true },
            previousTaskType: 'not-a-routing-task',
            effort: 'invented-ultra',
          },
        },
      ],
    };

    const active = await getActiveConversation();

    expect(active?.messages).toHaveLength(2);
    expect(active?.routing).toEqual({ selectedModel: 'auto' });
  });

  it('bounds malformed stored history without dropping valid neighboring conversations', async () => {
    const now = Date.now();
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'valid-a',
      activeOwner: OWNER,
      conversations: [
        {
          id: 'valid-a',
          owner: OWNER,
          title: 'First valid chat',
          messages: [{ role: 'user', content: 'alpha needle', timestamp: now }],
          savedAt: now,
          routing: { selectedModel: 'auto' },
        },
        {
          id: 'valid-a',
          owner: OWNER,
          title: 'Duplicate must not replace the first entry',
          messages: [{ role: 'user', content: 'duplicate needle', timestamp: now + 1 }],
          savedAt: now + 1,
          routing: { selectedModel: 'auto' },
        },
        {
          id: `bad\u0000id`,
          owner: OWNER,
          title: 'Malformed owner',
          messages: [{ role: 'user', content: 'x'.repeat(64_001), timestamp: now }],
          savedAt: now,
          routing: { selectedModel: 'auto' },
        },
        {
          id: 'valid-b',
          owner: OWNER,
          title: 'Second valid chat',
          messages: Array.from({ length: 150 }, (_, index) => ({
            role: index % 2 === 0 ? 'user' : 'assistant',
            content: `bounded ${index}`,
            timestamp: now + index,
          })),
          savedAt: now,
          routing: { selectedModel: 'auto' },
        },
        {
          id: 'oversized-title',
          owner: OWNER,
          title: 'x'.repeat(501),
          messages: [{ role: 'user', content: 'discard me', timestamp: now }],
          savedAt: now,
          routing: { selectedModel: 'auto' },
        },
      ],
    };

    const entries = await listConversations();
    expect(entries.map((entry) => entry.id)).toEqual(['valid-a', 'valid-b']);
    expect(entries[1]?.messages).toHaveLength(100);
    expect(filterConversations(entries, 'alpha needle').map((entry) => entry.id)).toEqual([
      'valid-a',
    ]);
    expect(filterConversations(entries, 'duplicate needle')).toEqual([]);
  });

  it('caps aggregate activity normalization across otherwise valid messages', async () => {
    const now = Date.now();
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'event-heavy',
      activeOwner: OWNER,
      conversations: [
        {
          id: 'event-heavy',
          owner: OWNER,
          title: 'Bounded events',
          messages: Array.from({ length: 6 }, (_, messageIndex) => ({
            role: 'assistant',
            content: `event batch ${messageIndex}`,
            timestamp: now + messageIndex,
            agentEvents: Array.from({ length: 200 }, (_, eventIndex) =>
              agentEvent(messageIndex * 200 + eventIndex),
            ),
          })),
          savedAt: now,
          routing: { selectedModel: 'auto' },
        },
      ],
    };

    const entry = (await listConversations())[0];
    expect(entry?.messages).toHaveLength(6);
    const totalEvents =
      entry?.messages.reduce((total, message) => total + (message.agentEvents?.length ?? 0), 0) ??
      0;
    expect(totalEvents).toBe(1_000);
  });

  it('evicts oldest aggregate history before exceeding the storage budget', async () => {
    const now = Date.now();
    _store[BROWSER_STORE_KEY] = {
      version: 2,
      activeConversationId: 'large-0',
      activeOwner: OWNER,
      conversations: Array.from({ length: 8 }, (_, conversationIndex) => ({
        id: `large-${conversationIndex}`,
        owner: OWNER,
        title: `Large ${conversationIndex}`,
        messages: Array.from({ length: 20 }, (_, messageIndex) => ({
          role: messageIndex % 2 === 0 ? 'user' : 'assistant',
          content: `${conversationIndex}-${messageIndex}-${'x'.repeat(39_980)}`,
          timestamp: now + messageIndex,
        })),
        savedAt: now - conversationIndex,
        routing: { selectedModel: 'auto' },
      })),
    };

    await saveConversation(msgs(2));

    const persisted = _store[BROWSER_STORE_KEY];
    expect(new TextEncoder().encode(JSON.stringify(persisted)).byteLength).toBeLessThanOrEqual(
      MAX_CONVERSATION_STORE_BYTES,
    );
    expect((persisted as { conversations: unknown[] }).conversations.length).toBeGreaterThan(0);
  });

  it('searches titles and transcript content locally with case-insensitive terms', () => {
    const now = Date.now();
    const entries = [
      {
        id: 'release-notes',
        owner: OWNER,
        title: 'Launch review',
        messages: [
          { role: 'user' as const, content: 'Find the Chrome permission notes', timestamp: now },
        ],
        savedAt: now,
        routing: { selectedModel: 'auto' },
      },
      {
        id: 'other',
        owner: OWNER,
        title: 'Dinner ideas',
        messages: [{ role: 'user' as const, content: 'Vegetarian pasta', timestamp: now }],
        savedAt: now,
        routing: { selectedModel: 'auto' },
      },
    ];

    expect(filterConversations(entries, 'CHROME notes').map((entry) => entry.id)).toEqual([
      'release-notes',
    ]);
    expect(filterConversations(entries, 'launch')).toHaveLength(1);
    expect(filterConversations(entries, '   ')).toEqual(entries);
    expect(filterConversations(entries, 'missing')).toEqual([]);
  });

  it('keeps route continuity isolated across new, restored, and deleted conversations', async () => {
    const first = await saveActiveConversation(msgs(2), {
      selectedModel: 'auto',
      currentModelKey: FIXTURE_MODEL_B,
      previousTaskType: 'coding',
    });
    await startNewConversation();
    expect(await getActiveConversation()).toBeUndefined();

    const second = await saveActiveConversation(msgs(4), {
      selectedModel: FIXTURE_MODEL_A,
      currentModelKey: FIXTURE_MODEL_A,
      previousTaskType: 'general',
    });
    expect(second?.routing.currentModelKey).toBe(FIXTURE_MODEL_A);

    expect((await activateConversation(first!.id))?.routing.currentModelKey).toBe(FIXTURE_MODEL_B);
    await deleteConversation(first!.id);
    expect(await getActiveConversation()).toBeUndefined();

    expect((await activateConversation(second!.id))?.routing.currentModelKey).toBe(FIXTURE_MODEL_A);
  });

  it('discards legacy live and archive records that have no account owner', async () => {
    _store[HISTORY_KEY] = [
      {
        id: 'legacy-archive',
        title: 'Archived browser chat',
        messages: msgs(2),
        savedAt: Date.now() - 1_000,
      },
    ];
    _store[ACTIVE_MESSAGES_KEY] = msgs(4);

    const active = await getActiveConversation();
    const all = await listConversations();

    expect(active).toBeUndefined();
    expect(all).toEqual([]);
    expect(_store[BROWSER_STORE_KEY]).toMatchObject({
      version: 2,
      activeConversationId: null,
      activeOwner: null,
      conversations: [],
    });
    expect(_store[HISTORY_KEY]).toBeUndefined();
    expect(_store[ACTIVE_MESSAGES_KEY]).toBeUndefined();
  });

  it('serializes overlapping active saves so the newest turn cannot be lost', async () => {
    const writes: Array<() => void> = [];
    chromeMock.storage.local.set.mockImplementation(
      (items: Record<string, unknown>, cb?: () => void) => {
        writes.push(() => {
          for (const [key, value] of Object.entries(items)) _store[key] = value;
          cb?.();
        });
      },
    );

    const firstSave = saveActiveConversation(msgs(2));
    await vi.waitFor(() => expect(writes).toHaveLength(1));
    writes.shift()!();
    await firstSave;

    const secondSave = saveActiveConversation(msgs(3));
    const finalSave = saveActiveConversation(msgs(4));
    await vi.waitFor(() => expect(writes).toHaveLength(1));
    writes.shift()!();
    await vi.waitFor(() => expect(writes).toHaveLength(1));
    writes.shift()!();
    await Promise.all([secondSave, finalSave]);

    const active = await getActiveConversation();
    expect(active?.messages).toHaveLength(4);
    expect(active?.messages.map((message) => message.content)).toEqual([
      'message 0',
      'message 1',
      'message 2',
      'message 3',
    ]);
    expect(await listConversations()).toHaveLength(1);
  });

  it('uses a cross-document Web Lock before browser-store read-modify-write', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'locks');
    const request = vi.fn(async (_name: string, callback: () => Promise<unknown>) => callback());
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request },
    });

    try {
      await saveActiveConversation(msgs(2));
      expect(request).toHaveBeenCalledWith(
        'agi-browser-conversation-store-v2',
        expect.any(Function),
      );
    } finally {
      if (original) Object.defineProperty(navigator, 'locks', original);
      else delete (navigator as Navigator & { locks?: LockManager }).locks;
    }
  });

  it('waits for selected, changed and cleared project bindings without delaying ordinary chats', async () => {
    const entry = await upsertOwnedConversation(OWNER, 'project-admission', msgs(2));
    if (!entry) throw new Error('Expected owned conversation');
    entry.cloudSync = {
      state: 'idle',
      conversationId: '00000000-0000-4000-8000-000000000000',
      createAcknowledged: true,
      syncedProjectId: null,
    };
    expect(conversationAwaitsProjectBinding(undefined, undefined)).toBe(false);
    expect(conversationAwaitsProjectBinding(undefined, 'project')).toBe(true);
    expect(conversationAwaitsProjectBinding(entry, undefined)).toBe(false);
    entry.projectId = 'project';
    expect(conversationAwaitsProjectBinding(entry, undefined)).toBe(true);
    entry.cloudSync.syncedProjectId = 'project';
    expect(conversationAwaitsProjectBinding(entry, undefined)).toBe(false);
    delete entry.projectId;
    expect(conversationAwaitsProjectBinding(entry, undefined)).toBe(true);
    expect(conversationAwaitsProjectBinding(entry, null)).toBe(true);
  });

  it('fails closed on a storage read error instead of overwriting durable history', async () => {
    chromeMock.runtime.lastError = { message: 'storage unavailable' };

    await expect(saveActiveConversation(msgs(2))).rejects.toThrow('storage unavailable');
    expect(chromeMock.storage.local.set).not.toHaveBeenCalled();
  });
});
