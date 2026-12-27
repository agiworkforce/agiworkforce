import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getModels, listManagedRoutesForModel } from '@agiworkforce/types';
import { getProviderModeForModel } from '@shared/lib/provider-mode-for-model';

type ManagedUsageModule = typeof import('@/lib/services/managed-usage-request-service');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type CorsModule = typeof import('@/lib/cors');
type AdmissionModule = typeof import('@/lib/server/managed-cloud-routing/admission');
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type TierQuotaModule = typeof import('@/lib/services/tier-unit-quota-service');
type CompactionModule = typeof import('@/app/api/llm/v1/chat/completions/lib/context-compaction');
type ConversationIdHolderModule = typeof import('@/lib/server/conversation-id-holder');
type ContinuationModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/conversation-continuation');

const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  requireCsrf: vi.fn(),
  summarize: vi.fn(),
  completed: vi.fn(),
  absorb: vi.fn(),
  schemaReady: vi.fn(),
  planTier: vi.fn(),
  freeDaily: vi.fn(),
  query: vi.fn(),
  holdsId: vi.fn(),
  foreignHoldsId: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: (...args: unknown[]) => mocks.getUserScopedDb(...args),
}));
vi.mock('@/lib/server/conversation-id-holder', async (importOriginal) => ({
  ...(await importOriginal<ConversationIdHolderModule>()),
  accountHoldsConversationId: (...args: unknown[]) => mocks.holdsId(...args),
  anotherAccountHoldsConversationId: (...args: unknown[]) => mocks.foreignHoldsId(...args),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: (...args: unknown[]) => mocks.requireCsrf(...args),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/server/managed-cloud-routing/admission', async (importOriginal) => ({
  ...(await importOriginal<AdmissionModule>()),
  admitManagedCloudRoute: vi.fn(),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitledPlanTier: (...args: unknown[]) => mocks.planTier(...args),
}));
vi.mock('@/lib/services/tier-unit-quota-service', async (importOriginal) => ({
  ...(await importOriginal<TierQuotaModule>()),
  assertFreeDailyAllowance: (...args: unknown[]) => mocks.freeDaily(...args),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/context-compaction', async (importOriginal) => ({
  ...(await importOriginal<CompactionModule>()),
  summarizeConversationForContinuation: (...args: unknown[]) => mocks.summarize(...args),
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/conversation-continuation',
  async (importOriginal) => ({
    ...(await importOriginal<ContinuationModule>()),
    conversationContinuationSchemaReady: (...args: unknown[]) => mocks.schemaReady(...args),
  }),
);

const { ManagedUsageRequestError } = await vi.importActual<ManagedUsageModule>(
  '@/lib/services/managed-usage-request-service',
);
const { POST } = await import('./route');

const SOURCE_ID = '0190a000-0000-7000-8000-0000000000aa';
const NEW_ID = '0190a000-0000-7000-8000-0000000000cc';
const OTHER_SOURCE_ID = '0190a000-0000-7000-8000-0000000000dd';
const context = { params: Promise.resolve({ id: SOURCE_ID }) };

const SOURCE = {
  id: SOURCE_ID,
  organization_id: null,
  title: 'Trip planning',
  model: 'auto',
  selected_route_id: null,
  project_id: null,
  is_temporary: false,
  active_leaf_message_id: null as string | null,
  instructions: 'Answer briefly.',
  google_user_data_at: null,
  continuation_summary: null,
};

const MESSAGES_NEWEST_FIRST: Array<Record<string, unknown>> = [
  { id: 'm2', parent_id: null, role: 'assistant', content: 'Lisbon in May works.' },
  { id: 'm1', parent_id: null, role: 'user', content: 'Where should we go?' },
];

const isSourceRead = (sql: string) => sql.includes('from web_conversations conversation');
const isOriginRead = (sql: string) => sql.includes('as provider_mode');
const isPathRead = (sql: string) => sql.includes("metadata->>'errorCode' as error_code");
/** Asks for a later end than the recorded one; no rows leaves the recorded one. */
const isEndRead = (sql: string) => /^\s*with recursive/i.test(sql);
const isContinuationRead = (sql: string) => sql.includes('continued_from_conversation_id = $4');

function written(summary = 'They picked Lisbon in May.') {
  return { summary, completed: mocks.completed, absorb: mocks.absorb };
}

function insertedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: NEW_ID,
    organization_id: null,
    title: 'New Chat',
    model: 'auto',
    selected_route_id: null,
    project_id: null,
    pinned: false,
    starred: false,
    archived: false,
    is_temporary: false,
    active_leaf_message_id: null,
    draft: 'and hotels?',
    draft_updated_at: new Date('2026-12-04T00:00:00.000Z'),
    instructions: 'Answer briefly.',
    continuation_summary: 'They picked Lisbon in May.',
    continued_from_conversation_id: SOURCE_ID,
    created_at: new Date('2026-12-04T00:00:00.000Z'),
    updated_at: new Date('2026-12-04T00:00:00.000Z'),
    ...overrides,
  };
}

interface OriginSignals {
  model: string | null;
  metadata_model: string | null;
  privacy_mode: string | null;
  provider_mode: string | null;
}

interface DbState {
  source: typeof SOURCE | null;
  existing: (ReturnType<typeof insertedRow> & { deleted_at?: Date | null }) | null;
  signals: OriginSignals[];
  insert: () => unknown[];
}

const MANAGED_SIGNALS: OriginSignals = {
  model: 'auto',
  metadata_model: null,
  privacy_mode: 'managed',
  provider_mode: 'ManagedGateway',
};

let state: DbState;

/** The scoped replay read: only the live chat made from this source in this workspace. */
function continuationRows(params: unknown[] = []): unknown[] {
  const row = state.existing;
  const [, , organizationId, sourceId] = params;
  if (!row || (row.deleted_at ?? null) !== null) return [];
  if ((row.organization_id ?? null) !== organizationId) return [];
  return row.continued_from_conversation_id === sourceId ? [row] : [];
}

function route(sql: string, params?: unknown[]): unknown[] {
  if (/^\s*insert into web_conversations/i.test(sql)) return state.insert();
  if (isSourceRead(sql)) return state.source ? [state.source] : [];
  if (isOriginRead(sql)) return state.signals;
  if (isPathRead(sql)) return MESSAGES_NEWEST_FIRST;
  if (isEndRead(sql)) return [];
  if (isContinuationRead(sql)) return continuationRows(params);
  throw new Error(`unexpected statement: ${sql}`);
}

function request(body: unknown): NextRequest {
  return new NextRequest(
    `https://agiworkforce.com/api/chat/conversations/${SOURCE_ID}/continuations`,
    { method: 'POST', body: JSON.stringify(body) },
  );
}

describe('POST /api/chat/conversations/[id]/continuations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state = {
      source: { ...SOURCE },
      existing: null,
      signals: [MANAGED_SIGNALS],
      insert: () => [insertedRow()],
    };
    mocks.query.mockImplementation(async (sql: string, params?: unknown[]) => route(sql, params));
    // The account-wide probe sees every chat of the caller's, deleted or in
    // another workspace.
    mocks.holdsId.mockImplementation(async () => state.existing !== null);
    // No other account holds the id unless a case says so.
    mocks.foreignHoldsId.mockResolvedValue(false);
    mocks.getUserScopedDb.mockResolvedValue({
      db: { query: mocks.query },
      userId: 'user-1',
      organizationId: null,
    });
    mocks.requireCsrf.mockResolvedValue(null);
    mocks.schemaReady.mockResolvedValue(true);
    mocks.planTier.mockResolvedValue('free');
    mocks.freeDaily.mockResolvedValue(undefined);
    mocks.summarize.mockResolvedValue(written());
    mocks.completed.mockResolvedValue(undefined);
    mocks.absorb.mockResolvedValue(undefined);
  });

  it('creates one chat that links back, carries the summary and the draft, and inherits the source', async () => {
    const response = await POST(request({ id: NEW_ID, draft: 'and hotels?' }), context);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.conversation).toMatchObject({
      id: NEW_ID,
      draft: 'and hotels?',
      continuation_summary: 'They picked Lisbon in May.',
      continued_from: { conversation_id: SOURCE_ID, title: 'Trip planning' },
    });
    expect(body.conversation).not.toHaveProperty('continued_from_conversation_id');
    expect(mocks.summarize).toHaveBeenCalledOnce();
    expect(mocks.summarize.mock.calls[0]?.[0]).toMatchObject({
      sourceConversationId: SOURCE_ID,
      continuationId: NEW_ID,
      planTier: 'free',
      priorSummary: null,
      spanMessages: [
        { role: 'user', content: 'Where should we go?' },
        { role: 'assistant', content: 'Lisbon in May works.' },
      ],
    });
    const insert = mocks.query.mock.calls.find(([sql]) => /insert into/i.test(String(sql)));
    expect(insert?.[1]).toEqual([
      NEW_ID,
      'user-1',
      null,
      'auto',
      null,
      null,
      'Answer briefly.',
      null,
      'and hotels?',
      SOURCE_ID,
      'They picked Lisbon in May.',
    ]);
    expect(mocks.freeDaily).toHaveBeenCalledWith(
      expect.objectContaining({ requested: { conversation_creates: 1 } }),
    );
    // Charged once, and only after the chat exists.
    expect(mocks.completed).toHaveBeenCalledOnce();
    expect(mocks.absorb).not.toHaveBeenCalled();
    const insertOrder = mocks.query.mock.invocationCallOrder[
      mocks.query.mock.calls.findIndex(([sql]) => /insert into/i.test(String(sql)))
    ] as number;
    expect(mocks.completed.mock.invocationCallOrder[0]).toBeGreaterThan(insertOrder);
  });

  it('leaves out turns refused as full, as web stores them, and their error replies', async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      isPathRead(sql)
        ? [
            {
              id: 'm6',
              parent_id: 'm5',
              role: 'assistant',
              content: 'This chat is full.',
              error_code: 'context_window_full',
            },
            { id: 'm5', parent_id: 'm4', role: 'user', content: 'and hotels?' },
            {
              id: 'm4',
              parent_id: 'm3',
              role: 'assistant',
              content: 'This chat is full.',
              error_code: 'context_window_full',
            },
            { id: 'm3', parent_id: 'm2', role: 'user', content: 'and flights?' },
            { id: 'm2', parent_id: 'm1', role: 'assistant', content: 'Lisbon in May works.' },
            { id: 'm1', parent_id: null, role: 'user', content: 'Where should we go?' },
          ]
        : route(sql),
    );
    state.source = { ...SOURCE, active_leaf_message_id: 'm6' };

    const response = await POST(request({ id: NEW_ID, draft: 'and hotels?' }), context);

    expect(response.status).toBe(201);
    const span = (mocks.summarize.mock.calls[0]?.[0] as { spanMessages: { content: string }[] })
      .spanMessages;
    expect(span.map((message) => message.content)).toEqual([
      'Where should we go?',
      'Lisbon in May works.',
    ]);
  });

  const unlabeled: OriginSignals = {
    model: null,
    metadata_model: null,
    privacy_mode: null,
    provider_mode: null,
  };

  it.each([
    ['privacyMode byok', { ...unlabeled, privacy_mode: 'byok' }],
    ['privacyMode local', { ...unlabeled, privacy_mode: 'local' }],
    ['only providerMode DirectByok', { ...unlabeled, provider_mode: 'DirectByok' }],
    ['only providerMode Local', { ...unlabeled, provider_mode: 'Local' }],
    ['a local model on the row', { ...unlabeled, model: 'local:ollama/fixture-local-model' }],
    [
      'a local model only in metadata',
      { ...unlabeled, metadata_model: 'local:ollama/fixture-local-model' },
    ],
    [
      'a local runtime model id in metadata',
      { ...unlabeled, metadata_model: 'ollama/fixture-local-model' },
    ],
  ])(
    'refuses a source holding a Local or BYOK turn labelled by %s before anything is summarised',
    async (_label, signal) => {
      state.signals = [MANAGED_SIGNALS, signal];

      const response = await POST(request({ id: NEW_ID }), context);

      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe('continuation_unavailable');
      expect(mocks.summarize).not.toHaveBeenCalled();
      expect(mocks.freeDaily).not.toHaveBeenCalled();
    },
  );

  it('refuses a source whose own model is a local one', async () => {
    state.source = { ...SOURCE, model: 'local:ollama/fixture-local-model' };
    state.signals = [];

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(400);
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('never reads a managed route model id as a Local or BYOK one', () => {
    // A managed turn stores the catalog id or the route's provider id; one that
    // resolved to Local or BYOK would refuse every continuation of its chat.
    const ids = getModels().flatMap((model) => {
      const routes = listManagedRoutesForModel(model.id);
      return routes.length === 0
        ? []
        : [model.id, ...routes.map((managedRoute) => managedRoute.providerModelId)];
    });

    expect(ids.length).toBeGreaterThan(0);
    const misread = ids.filter((id) => {
      const mode = getProviderModeForModel(id);
      return mode === 'Local' || mode === 'DirectByok';
    });
    expect(misread).toEqual([]);
  });

  it('summarises a managed chat whose turns carry no boundary label', async () => {
    state.signals = [unlabeled, MANAGED_SIGNALS];

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(201);
    expect(mocks.summarize).toHaveBeenCalledOnce();
  });

  it('does not summarise the refused message that travels as the draft', async () => {
    mocks.query.mockImplementation(async (sql: string) =>
      isPathRead(sql)
        ? [
            { id: 'm3', parent_id: null, role: 'user', content: 'and hotels?' },
            ...MESSAGES_NEWEST_FIRST,
          ]
        : route(sql),
    );

    const response = await POST(request({ id: NEW_ID, draft: 'and hotels?' }), context);

    expect(response.status).toBe(201);
    const span = (mocks.summarize.mock.calls[0]?.[0] as { spanMessages: { content: string }[] })
      .spanMessages;
    expect(span.map((message) => message.content)).toEqual([
      'Where should we go?',
      'Lisbon in May works.',
    ]);
    const insert = mocks.query.mock.calls.find(([sql]) => /insert into/i.test(String(sql)));
    expect(String(insert?.[0])).toMatch(/activated_at\)\s+values[\s\S]*now\(\)\)/);
  });

  it('answers a resend of the same id with the chat it already made, and pays nothing again', async () => {
    state.existing = insertedRow();

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(200);
    expect((await response.json()).conversation.id).toBe(NEW_ID);
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('refuses an id the caller already used for a chat since deleted, before anything is summarised', async () => {
    state.existing = { ...insertedRow(), deleted_at: new Date('2026-12-04T01:00:00.000Z') };

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('idempotency_conflict');
    expect(mocks.summarize).not.toHaveBeenCalled();
    expect(mocks.freeDaily).not.toHaveBeenCalled();
    expect(mocks.holdsId).toHaveBeenCalledWith('user-1', NEW_ID);
  });

  it('reads the replay on the scoped handle and asks the account-wide probe only for a flag', async () => {
    state.existing = insertedRow();

    await POST(request({ id: NEW_ID }), context);

    const read = mocks.query.mock.calls.find(([sql]) => isContinuationRead(String(sql)));
    expect(String(read?.[0])).toMatch(/organization_id is not distinct from \$3/);
    expect(String(read?.[0])).toMatch(/deleted_at is null/);
    expect(read?.[1]).toEqual([NEW_ID, 'user-1', null, SOURCE_ID]);
    // A replay found in the active workspace needs no account-wide probe.
    expect(mocks.holdsId).not.toHaveBeenCalled();
  });

  it('refuses an id the caller already used in another workspace', async () => {
    state.existing = insertedRow({ organization_id: '0190a000-0000-7000-8000-0000000000ee' });

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('charges the summary when the first insert committed and then threw', async () => {
    let attempts = 0;
    state.insert = () => {
      attempts += 1;
      if (attempts === 1) {
        state.existing = insertedRow();
        throw new Error('connection reset after commit');
      }
      return [];
    };

    const response = await POST(request({ id: NEW_ID }), context);

    expect(attempts).toBe(2);
    expect(response.status).toBe(201);
    expect((await response.json()).conversation.id).toBe(NEW_ID);
    expect(mocks.completed).toHaveBeenCalledOnce();
    expect(mocks.absorb).not.toHaveBeenCalled();
  });

  it('refuses the same id for another source as a conflict', async () => {
    state.existing = insertedRow({ continued_from_conversation_id: OTHER_SOURCE_ID });

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('idempotency_conflict');
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('answers a ledger replay whose chat exists with that chat, and one without with continuation_not_created', async () => {
    mocks.planTier.mockResolvedValue('premium');
    mocks.summarize.mockImplementationOnce(async () => {
      state.existing = insertedRow();
      throw new ManagedUsageRequestError('replay', 409, 'idempotency_replay');
    });
    const raced = await POST(request({ id: NEW_ID }), context);
    expect(raced.status).toBe(200);

    state.existing = null;
    mocks.summarize.mockRejectedValueOnce(
      new ManagedUsageRequestError('replay', 409, 'idempotency_replay'),
    );
    const lost = await POST(request({ id: NEW_ID }), context);
    expect(lost.status).toBe(409);
    expect((await lost.json()).error.code).toBe('continuation_not_created');
  });

  it('maps an in-progress key to continuation_in_progress', async () => {
    mocks.summarize.mockRejectedValueOnce(
      new ManagedUsageRequestError('busy', 409, 'idempotency_in_progress'),
    );

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('continuation_in_progress');
  });

  it('passes a Free usage refusal through unchanged and creates nothing', async () => {
    mocks.summarize.mockRejectedValueOnce(
      new ManagedUsageRequestError('limit', 429, 'free_trial_token_budget_reached'),
    );

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe('free_trial_token_budget_reached');
    expect(mocks.query.mock.calls.some(([sql]) => /insert into/i.test(String(sql)))).toBe(false);
  });

  it('creates nothing when the summary fails', async () => {
    mocks.summarize.mockRejectedValueOnce(new Error('provider down'));

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('continuation_summary_failed');
    expect(mocks.query.mock.calls.some(([sql]) => /insert into/i.test(String(sql)))).toBe(false);
  });

  it('retries the insert once after the summary, then answers 503', async () => {
    let attempts = 0;
    state.insert = () => {
      attempts += 1;
      throw new Error('connection reset');
    };

    const response = await POST(request({ id: NEW_ID }), context);

    expect(attempts).toBe(2);
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('continuation_summary_failed');
    // The summary ran but its chat was not created: nothing is charged.
    expect(mocks.absorb).toHaveBeenCalledWith('continuation_insert_failed');
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('charges the summary when a chat of the caller took the id while it was written', async () => {
    // The pre-check saw no row; the caller's sync push then claimed the id.
    state.insert = () => {
      state.existing = insertedRow({ continued_from_conversation_id: null });
      return [];
    };

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('idempotency_conflict');
    expect(mocks.completed).toHaveBeenCalledOnce();
    expect(mocks.absorb).not.toHaveBeenCalled();
  });

  it('refuses an id another account holds before anything is summarised', async () => {
    mocks.foreignHoldsId.mockResolvedValue(true);

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('idempotency_conflict');
    expect(mocks.foreignHoldsId).toHaveBeenCalledWith('user-1', NEW_ID);
    expect(mocks.summarize).not.toHaveBeenCalled();
    expect(mocks.absorb).not.toHaveBeenCalled();
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('charges nothing when a row the caller cannot read takes the id while the summary is written', async () => {
    // Another account's chat: no read here is keyed to it.
    state.insert = () => [];

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(409);
    expect(mocks.absorb).toHaveBeenCalledWith('continuation_id_taken');
    expect(mocks.completed).not.toHaveBeenCalled();
  });

  it('refuses a temporary source and stores nothing derived from it', async () => {
    state.source = { ...SOURCE, is_temporary: true };

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('continuation_unavailable');
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('answers 404 for a source the caller cannot read', async () => {
    state.source = null;

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(404);
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it('answers 503 on a database without 0464 and reads nothing else', async () => {
    mocks.schemaReady.mockResolvedValue(false);

    const response = await POST(request({ id: NEW_ID }), context);

    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe('continuation_unavailable');
    expect(mocks.query).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a uuid', async () => {
    const response = await POST(request({ id: 'not-a-uuid' }), context);

    expect(response.status).toBe(400);
  });
});
