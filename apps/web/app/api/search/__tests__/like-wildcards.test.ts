import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mockQuery } = vi.hoisted(() => ({ mockQuery: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: (...args: unknown[]) => mockQuery(...args) },
    userId: 'user-1',
    organizationId: null,
  })),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ActiveWorkspaceServiceModule>()),
  resolveActiveOrganizationId: vi.fn(async () => null),
  resolveOrganizationMembershipId: vi.fn(async () => null),
}));
vi.mock('@/lib/server/data-region', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readStoredOrganizationRegion: vi.fn(async () => ({
    effective: 'us',
    requested: null,
    requestedAt: null,
    provisioned: true,
    missing: [],
  })),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  buildWorkspaceAccessGateResponse: vi.fn(async () => null),
}));

import { GET } from '@/app/api/search/route';

type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');
type ActiveWorkspaceServiceModule = typeof import('@/lib/services/active-workspace-service');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');

type QueryCall = [string, unknown[]];

const TYPED = '50%_a\\b';
const LITERAL_PATTERN = '%50\\%\\_a\\\\b%';

function search(query: string, extra = ''): NextRequest {
  return new NextRequest(
    `http://localhost/api/search?q=${encodeURIComponent(query)}&mode=lexical${extra}`,
  );
}

function likeCalls(): QueryCall[] {
  return (mockQuery.mock.calls as QueryCall[]).filter(([sql]) => /\bilike\b/i.test(sql));
}

beforeEach(() => {
  mockQuery.mockReset();
  mockQuery.mockResolvedValue([]);
});

describe('GET /api/search treats % _ and \\ as literal text', () => {
  it('escapes the typed text and declares the escape on every ilike', async () => {
    const response = await GET(search(TYPED, '&category=all'));
    expect(response.status).toBe(200);

    const calls = likeCalls();
    const tables = calls.map(([sql]) => sql.match(/from (\w+)/)?.[1]);
    expect(tables).toEqual(
      expect.arrayContaining([
        'web_conversations',
        'user_projects',
        'media_assets',
        'web_messages',
        'scheduled_tasks',
      ]),
    );
    for (const [sql, params] of calls) {
      const ilikes = sql.match(/\bilike \$\d+/gi) ?? [];
      const escaped = sql.match(/\bilike \$\d+ escape '\\'/gi) ?? [];
      expect(ilikes.length).toBeGreaterThan(0);
      expect(escaped).toHaveLength(ilikes.length);
      expect(params).toContain(LITERAL_PATTERN);
      expect(params).not.toContain(`%${TYPED}%`);
    }
  });

  it('passes escaped text to the suggestions function', async () => {
    await GET(search(TYPED, '&type=suggestions'));

    const call = (mockQuery.mock.calls as QueryCall[]).find(([sql]) =>
      sql.includes('get_search_suggestions'),
    );
    expect(call?.[1]).toEqual(['user-1', null, '50\\%\\_a\\\\b', expect.any(Number)]);
  });
});
