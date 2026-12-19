import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('../../lib/generate-follow-ups');

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const MESSAGE_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = 'user-1';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  execute: vi.fn(),
  generate: vi.fn(),
}));

const db = { query: mocks.query, execute: mocks.execute };

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({ db, userId: USER_ID, organizationId: null })),
}));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', () => ({
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: { getSubscription: vi.fn(async () => ({ plan_tier: 'premium' })) },
}));
vi.mock('../../lib/generate-follow-ups', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ...actual,
    generateFollowUpSuggestions: (...args: unknown[]) => mocks.generate(...(args as [])),
  };
});

const { POST } = await import('./route');

const SEARCHED_METADATA = {
  searchResults: {
    query: 'framework laptop 13',
    results: [
      {
        url: 'https://frame.work/laptop13',
        title: 'Framework Laptop 13',
        snippet: 'A repairable laptop.',
      },
    ],
  },
};

function request(): NextRequest {
  return new NextRequest(
    `http://localhost/api/chat/conversations/${CONVERSATION_ID}/messages/${MESSAGE_ID}/follow-ups`,
    { method: 'POST' },
  );
}

function context() {
  return { params: Promise.resolve({ id: CONVERSATION_ID, messageId: MESSAGE_ID }) };
}

function respondWith(metadata: Record<string, unknown> | null) {
  mocks.query.mockImplementation(async (sql: string) => {
    if (sql.includes('web_conversations')) return [{ id: CONVERSATION_ID }];
    if (sql.includes('web_messages')) {
      return [{ content: 'The chassis changed in 2026.', role: 'assistant', metadata }];
    }
    return [];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.execute.mockResolvedValue(1);
  mocks.generate.mockResolvedValue({
    suggestions: ['What changed?', 'Who makes it?', 'Is it repairable?'],
    declined: false,
  });
});

describe('follow-ups route', () => {
  it('generates exactly once for a turn that searched', async () => {
    respondWith(SEARCHED_METADATA);

    const response = await POST(request(), context());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      suggestions: ['What changed?', 'Who makes it?', 'Is it repairable?'],
      cached: false,
    });
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });

  it('generates for a turn that did not search, from the answer alone', async () => {
    respondWith({});

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({
      suggestions: ['What changed?', 'Who makes it?', 'Is it repairable?'],
      cached: false,
    });
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.generate.mock.calls[0]?.[0]).toMatchObject({ sourceTitles: [] });
  });

  it('writes from the question asked and the answer shown, without the step lines', async () => {
    const note = "I'll check the repair guide.";
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('web_conversations')) return [{ id: CONVERSATION_ID }];
      if (sql.includes("role = 'user'"))
        return [{ content: 'Is the laptop repairable?', role: 'user' }];
      if (sql.includes('web_messages')) {
        return [
          {
            content: `${note}The chassis changed in 2026.`,
            role: 'assistant',
            metadata: { toolTextOffsets: [note.length] },
          },
        ];
      }
      return [];
    });

    await POST(request(), context());

    expect(mocks.generate.mock.calls[0]?.[0]).toMatchObject({
      answer: 'The chassis changed in 2026.',
      question: 'Is the laptop repairable?',
    });
  });

  it('serves a cached set without a second generation', async () => {
    respondWith({ ...SEARCHED_METADATA, followUpSuggestions: ['Cached question?'] });

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({ suggestions: ['Cached question?'], cached: true });
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it('caches the generated set on the turn that produced it', async () => {
    respondWith(SEARCHED_METADATA);

    await POST(request(), context());

    expect(mocks.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = mocks.execute.mock.calls[0] ?? [];
    expect(String(sql)).toContain('web_messages');
    expect(JSON.parse(String((params as unknown[])[0]))).toEqual({
      followUpSuggestions: ['What changed?', 'Who makes it?', 'Is it repairable?'],
    });
  });

  it('only writes the set while no other request has saved one', async () => {
    respondWith(SEARCHED_METADATA);

    await POST(request(), context());

    expect(String(mocks.execute.mock.calls[0]?.[0])).toContain("metadata -> 'followUpSuggestions'");
  });

  it('never saves a refused or empty generation over the turn', async () => {
    respondWith(SEARCHED_METADATA);
    mocks.generate.mockResolvedValue({ suggestions: [], declined: false });

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({ suggestions: [], cached: false });
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('tells the client the answer raised nothing to ask, and keeps the decline apart from the set', async () => {
    respondWith({});
    mocks.generate.mockResolvedValue({ suggestions: [], declined: true });

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({ suggestions: [], cached: false, declined: true });
    expect(mocks.execute).toHaveBeenCalledTimes(1);
    const [sql, params] = mocks.execute.mock.calls[0] ?? [];
    expect(String(sql)).not.toContain("metadata -> 'followUpSuggestions'");
    expect(JSON.parse(String((params as unknown[])[0]))).toEqual({
      followUpSuggestionsDeclined: true,
    });
  });

  it('answers a turn already declined from the turn, without generating again', async () => {
    respondWith({ followUpSuggestionsDeclined: true });

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({ suggestions: [], cached: true, declined: true });
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('returns the set another request saved while this one was refused', async () => {
    let messageReads = 0;
    mocks.query.mockImplementation(async (sql: string) => {
      if (sql.includes('web_conversations')) return [{ id: CONVERSATION_ID }];
      messageReads += 1;
      return [
        {
          content: 'The chassis changed in 2026.',
          role: 'assistant',
          metadata: messageReads === 1 ? {} : { followUpSuggestions: ['Saved by the first tab?'] },
        },
      ];
    });
    mocks.generate.mockResolvedValue({ suggestions: [], declined: false });

    const response = await POST(request(), context());

    expect(await response.json()).toEqual({
      suggestions: ['Saved by the first tab?'],
      cached: true,
    });
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it('treats a stored empty set as not cached so it never blocks a real one', async () => {
    respondWith({ followUpSuggestions: [] });

    const response = await POST(request(), context());

    expect(await response.json()).toMatchObject({ cached: false });
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
});
