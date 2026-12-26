/**
 * The account writes a council's question and answer. What this device keeps of them
 * must never be sent back over the account's copy, and must survive a reload.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilMessageReference } from '@agiworkforce/cloud-contracts';

type FreeTrialClientModule = typeof import('../src/features/cloud-bridge/freeTrialClient');
type ClerkAuthModule = typeof import('../src/features/cloud-bridge/clerkAuth');

const fixture = vi.hoisted(() => {
  const values: Record<string, unknown> = {};
  const pick = (keys: string | string[]) =>
    Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, values[key]]));
  vi.stubGlobal('chrome', {
    i18n: { getMessage: (key: string) => key, getUILanguage: () => 'en' },
    runtime: { id: 'test-extension', lastError: undefined },
    storage: {
      local: {
        get: (keys: string | string[], done?: (found: Record<string, unknown>) => void) =>
          done ? done(pick(keys)) : Promise.resolve(pick(keys)),
        set: (items: Record<string, unknown>, done?: () => void) => {
          Object.assign(values, structuredClone(items));
          return done ? done() : Promise.resolve();
        },
        remove: (_keys: string | string[], done?: () => void) =>
          done ? done() : Promise.resolve(),
      },
      session: {},
      onChanged: { addListener: () => undefined },
    },
  });
  return { values, owner: { accountId: 'account-a', authIncarnation: 'session-a' } };
});

vi.mock('../src/features/cloud-bridge/clerkAuth', async (importOriginal) => ({
  ...(await importOriginal<ClerkAuthModule>()),
  getFreshClerkAuthContext: async () => ({ token: 'token', owner: fixture.owner }),
}));
vi.mock('../src/features/cloud-bridge/freeTrialClient', async (importOriginal) => ({
  ...(await importOriginal<FreeTrialClientModule>()),
  getManagedCloudAuthContext: async () => ({ token: 'token', owner: fixture.owner }),
}));

import {
  getConversation,
  pendingCloudMessages,
  settleStoredCouncilStart,
  upsertConversation,
  type HistoryMessage,
} from '../src/features/background/conversation-history';
import {
  CloudHistoryTrustBoundaryError,
  refreshManagedCloudConversationHistory,
} from '../src/features/cloud-bridge/conversationHistoryPull';
import { ensureCloudConversation } from '../src/features/cloud-bridge/conversationSync';
import { hydrateStoredChatMessage } from '../src/features/side-panel/chat-state';
import { RUN_ID } from './fixtures/council';

const OWNER = fixture.owner;
const CHAT = 'conv-council';
const QUESTION_ID = '0190a000-0000-4000-8000-00000000e001';
const START_ID = '0190a000-0000-4000-8000-00000000e002';
const reference: CouncilMessageReference = {
  runId: RUN_ID,
  status: 'running',
  agents: 9,
  startedAt: '2026-12-26T10:00:00.000Z',
};
const now = Date.now();

function turn(answer: Partial<HistoryMessage>, question: Partial<HistoryMessage> = {}) {
  return [
    {
      role: 'user',
      content: 'Compare these',
      timestamp: now,
      runtime: 'managed-cloud',
      cloudMessageId: QUESTION_ID,
      ...question,
    },
    {
      role: 'assistant',
      content: '',
      timestamp: now + 1,
      runtime: 'managed-cloud',
      cloudMessageId: START_ID,
      ...answer,
    },
  ] satisfies HistoryMessage[];
}

interface Request {
  path: string;
  method: string;
  body: Record<string, unknown>;
}
let requests: Request[] = [];
let account: { messages: Array<Record<string, unknown>>; model: string | null; total?: number };

const conversationWire = (id: string) => ({
  id,
  organization_id: null,
  title: 'Compare these',
  model: account.model,
  project_id: null,
  pinned: false,
  starred: false,
  archived: false,
  is_temporary: false,
  created_at: '2026-12-26T10:00:00.000Z',
  updated_at: '2026-12-26T10:00:00.000Z',
});

beforeEach(() => {
  for (const key of Object.keys(fixture.values)) delete fixture.values[key];
  requests = [];
  account = { messages: [], model: null };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      requests.push({ path: url.pathname, method, body });
      if (url.pathname === '/api/settings/workspaces')
        return Response.json({
          workspaces: [],
          activeWorkspaceId: null,
          activeOrganizationId: null,
          scope: 'personal',
        });
      if (method !== 'GET')
        return Response.json({
          conversation: conversationWire(String(body['id'] ?? url.pathname.split('/').at(-1))),
          message: { id: body['id'] },
        });
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 50);
      return Response.json({
        conversation: conversationWire(url.pathname.split('/').at(-1)!),
        messages: account.messages.slice(offset, offset + limit),
        total: account.messages.length,
        hasMore: false,
      });
    }),
  );
});

function wire(role: string, id: string, content: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    role,
    content,
    model: null,
    provider: null,
    input_tokens: 0,
    output_tokens: 0,
    created_at: '2026-12-26T10:00:00.000Z',
    metadata: {},
    ...extra,
  };
}

async function bound() {
  await ensureCloudConversation(OWNER, CHAT);
  return (await getConversation(OWNER, CHAT))!;
}

const pull = async () =>
  refreshManagedCloudConversationHistory(OWNER, (await getConversation(OWNER, CHAT))!, {
    isCurrent: () => true,
    protectsConversation: () => false,
  });

describe('a council in the chat store', () => {
  it('creates the chat in the account without sending the question or the answer', async () => {
    await upsertConversation(OWNER, CHAT, turn({ councilStart: { id: START_ID } }));

    const cloudId = await ensureCloudConversation(OWNER, CHAT);

    expect(cloudId).toMatch(/^[0-9a-f-]{36}$/);
    expect(requests.filter(({ path }) => path.endsWith('/messages'))).toEqual([]);
    expect(
      requests.filter(({ path, method }) => method === 'POST' && path.endsWith('/conversations')),
    ).toHaveLength(1);
  });

  it('never owes the account a copy while a council holds the turn or after it', async () => {
    for (const answer of [
      { councilStart: { id: START_ID } },
      { council: reference },
      { council: { ...reference, status: 'completed' as const }, content: 'Take option A.' },
    ]) {
      const entry = await upsertConversation(OWNER, CHAT, turn(answer));
      expect(pendingCloudMessages(entry!)).toEqual([]);
    }
  });

  it('sends the question of a refused council like that of any turn that failed', async () => {
    await upsertConversation(OWNER, CHAT, turn({ councilStart: { id: START_ID } }));
    await settleStoredCouncilStart(OWNER, CHAT, START_ID, { errorText: 'Not now.', refused: true });

    const entry = (await getConversation(OWNER, CHAT))!;

    expect(entry.messages[1]).toMatchObject({ error: true, errorText: 'Not now.' });
    expect(pendingCloudMessages(entry).map(({ content }) => content)).toEqual(['Compare these']);
  });

  it('remembers the council of a turn across a reload, and drops one it cannot trust', async () => {
    await upsertConversation(OWNER, CHAT, turn({ councilStart: { id: START_ID } }));
    await settleStoredCouncilStart(OWNER, CHAT, START_ID, { council: reference });

    const [, answer] = (await getConversation(OWNER, CHAT))!.messages;
    expect(answer).toMatchObject({ council: reference });
    expect(answer!.councilStart).toBeUndefined();
    expect(hydrateStoredChatMessage(answer!, 'h-1').council).toEqual(reference);

    const forged = { ...reference, runId: '../../admin' };
    const entry = await upsertConversation(OWNER, CHAT, turn({ council: forged }));
    expect(entry!.messages[1]!.council).toBeUndefined();
  });
});

describe('a council in the account copy of the chat', () => {
  it('opens as a council, with the pages as the person attached them and no placeholder text', async () => {
    const pages = [{ url: 'https://example.com/guide', title: 'Guide' }];
    await upsertConversation(OWNER, CHAT, turn({ council: reference }, { pages }));
    await bound();
    account.messages = [
      wire('user', QUESTION_ID, 'Compare these\n\n<page_context_1>Page text</page_context_1>'),
      wire('assistant', START_ID, 'The council is working on this.', {
        parent_id: QUESTION_ID,
        metadata: { council: reference },
      }),
    ];

    const entry = (await pull())!;

    expect(entry.messages).toMatchObject([
      { role: 'user', content: 'Compare these', pages },
      { role: 'assistant', content: '', council: reference },
    ]);
    expect(entry.messages[1]!.model).toBeUndefined();
    expect(pendingCloudMessages(entry)).toEqual([]);
  });

  it('keeps the earlier answer on screen while another council goes on from it', async () => {
    await upsertConversation(OWNER, CHAT, turn({ council: reference }));
    await bound();
    account.messages = [
      wire('user', QUESTION_ID, 'Compare these'),
      wire('assistant', START_ID, 'Take option A.', {
        parent_id: QUESTION_ID,
        metadata: { council: reference },
      }),
    ];
    await expect(pull()).resolves.toMatchObject({ messages: [{}, { content: 'Take option A.' }] });
  });

  it('is not taken for a chat of another privacy mode for want of a model name', async () => {
    await upsertConversation(OWNER, CHAT, turn({ council: reference }));
    await bound();
    const council = [
      wire('user', QUESTION_ID, 'Compare these'),
      wire('assistant', START_ID, 'Take option A.', {
        parent_id: QUESTION_ID,
        metadata: { council: { ...reference, status: 'completed' } },
      }),
    ];
    const later = Array.from({ length: 120 }, (_, index) =>
      wire('user', `0190a000-0000-4000-8000-0000000f${String(index).padStart(4, '0')}`, 'Next', {
        metadata: { runtime: 'managed-cloud' },
      }),
    );
    account.messages = council;
    await expect(pull()).resolves.toMatchObject({ messages: [{}, { content: 'Take option A.' }] });

    account.messages = [...council, ...later];
    await expect(pull()).resolves.toBeDefined();

    account.messages = [wire('user', QUESTION_ID, 'Compare these')];
    await expect(pull()).rejects.toBeInstanceOf(CloudHistoryTrustBoundaryError);
  });

  it('keeps a question the account never received, as a turn that failed', async () => {
    const earlier = '0190a000-0000-4000-8000-00000000e009';
    await upsertConversation(OWNER, CHAT, [
      {
        role: 'user',
        content: 'Hello',
        timestamp: now - 10,
        runtime: 'managed-cloud',
        cloudMessageId: earlier,
      },
      ...turn({ councilStart: { id: START_ID } }),
    ]);
    await bound();
    account.messages = [wire('user', earlier, 'Hello', { metadata: { runtime: 'managed-cloud' } })];

    const entry = (await pull())!;

    expect(entry.messages.map(({ content }) => content)).toEqual(['Hello', 'Compare these', '']);
    expect(entry.messages[2]).toMatchObject({
      error: true,
      councilStart: { id: START_ID, refused: true },
    });
  });
});
