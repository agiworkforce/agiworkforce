import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const { mockQuery, mockGetClerkAuthUser } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockGetClerkAuthUser: vi.fn(),
}));

vi.mock('@/lib/error-handler', async (importOriginal) => ({
  ...(await importOriginal<ErrorHandlerModule>()),
  withErrorHandler:
    (handler: (request: NextRequest) => Promise<Response>) => (request: NextRequest) =>
      handler(request),
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: (handler: (request: NextRequest) => Promise<Response>) => handler,
  handleCorsPreflightRequest: () => null,
  getCorsHeaders: () => ({}),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: (...args: unknown[]) => mockGetClerkAuthUser(...args),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/lib/services/billing-invoice-service', () => ({
  BILLING_INVOICE_PAGE_LIMIT: 24,
  listUserBillingInvoices: vi.fn(async () => []),
  readUserBillingInvoicePage: vi.fn(async () => ({
    invoices: [],
    available: true,
    hasMore: false,
    truncatedLineItems: [],
  })),
}));
vi.mock('@/lib/services/managed-usage-summary-service', () => ({
  getManagedUsageSummary: vi.fn(async () => ({})),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => ({
    query: (...args: unknown[]) => mockQuery(...args),
    execute: vi.fn(),
    transaction: async (run: (tx: unknown) => Promise<unknown>) =>
      run({ query: (...args: unknown[]) => mockQuery(...args), execute: vi.fn() }),
  }),
}));

import { GET } from '../route';

type ErrorHandlerModule = typeof import('@/lib/error-handler');
type CorsModule = typeof import('@/lib/cors');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type NeonDbModule = typeof import('@/lib/server/neon-db');

const STAMP = '2026-11-01T00:00:00.000Z';

describe('GET /api/user/export memories', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetClerkAuthUser.mockResolvedValue({ userId: 'user_export', email: 'user@example.com' });
    mockQuery.mockReset().mockImplementation(async (sql: unknown) =>
      String(sql).includes('from user_memories')
        ? [
            {
              id: 'm1',
              content: 'Account fact',
              category: null,
              source: 'web',
              is_deleted: false,
              agent_id: null,
              agent_name: null,
              created_at: STAMP,
              updated_at: STAMP,
            },
            {
              id: 'm2',
              content: 'I prefer metric units',
              category: null,
              source: 'web',
              is_deleted: false,
              agent_id: '0190a000-0000-7000-8000-0000000000a1',
              agent_name: 'Assistant',
              created_at: STAMP,
              updated_at: STAMP,
            },
          ]
        : [],
    );
  });

  it('labels each agent memory with its agent and leaves account memory unlabelled', async () => {
    const body = await (
      await GET(new NextRequest('https://agiworkforce.com/api/user/export'))
    ).json();

    expect(body.data.memories).toEqual([
      expect.objectContaining({ id: 'm1', agent_id: null, agent_name: null }),
      expect.objectContaining({
        id: 'm2',
        agent_id: '0190a000-0000-7000-8000-0000000000a1',
        agent_name: 'Assistant',
      }),
    ]);
  });

  it('reads the agent’s name beside every memory row', async () => {
    await GET(new NextRequest('https://agiworkforce.com/api/user/export'));

    const memorySql = mockQuery.mock.calls
      .map(([sql]) => String(sql))
      .find((sql) => sql.includes('from user_memories'));
    expect(memorySql).toMatch(/agent_id::text as agent_id/);
    expect(memorySql).toMatch(/left join user_agents/);
  });
});
