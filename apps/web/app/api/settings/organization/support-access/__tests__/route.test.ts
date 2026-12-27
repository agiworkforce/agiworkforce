import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  WORKSPACE_SUPPORT_ACCESS_PATH,
  WorkspaceSupportAccessPageSchema,
} from '@agiworkforce/cloud-contracts';

type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const ORG = '11111111-1111-4111-8111-111111111111';
const OPERATOR = 'user_operator_1';
const MEMBER = 'user_member_1';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  role: 'owner' as string | null,
  organizationId: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: { query: mocks.query },
    userId: 'user_reader',
    organizationId: mocks.organizationId,
  })),
}));

import { GET } from '../route';

const trailReads = () =>
  mocks.query.mock.calls.filter(([sql]) => String(sql).includes('support_access_events'));

const read = (query = '') =>
  GET(new NextRequest(`https://app.test${WORKSPACE_SUPPORT_ACCESS_PATH}${query}`));

beforeEach(() => {
  mocks.role = 'owner';
  mocks.organizationId = ORG;
  mocks.query.mockReset();
  mocks.query.mockImplementation(async (sql: string) => {
    if (sql.includes('from public.organization_members')) {
      return mocks.role ? [{ organization_id: ORG, role: mocks.role }] : [];
    }
    return [
      {
        id: '42',
        event: 'requested',
        actor_user_id: OPERATOR,
        detail: { consentFrom: MEMBER },
        resource_type: null,
        row_count: null,
        occurred_at: '2026-12-27T09:00:00.000Z',
        purpose: 'customer_consent',
        reason: 'The member asked us to look at a failed import.',
        scopes: ['background_jobs'],
        approved: false,
        expires_at: null,
        revoked_at: null,
        end_logged: false,
        read_at: '2026-12-27T09:05:00.000Z',
      },
    ];
  });
});

describe('the support access of a workspace', () => {
  it.each(['owner', 'admin'])('is read by its %s, who learns no name and no id', async (role) => {
    mocks.role = role;
    const response = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const text = await response.text();
    expect(WorkspaceSupportAccessPageSchema.parse(JSON.parse(text)).entries).toHaveLength(1);
    expect(text).not.toContain(OPERATOR);
    expect(text).not.toContain(MEMBER);
    expect(trailReads()[0]?.[1]).toEqual([ORG, null, expect.any(Number)]);
  });

  it.each(['member', 'viewer', null])(
    'is refused to a %s before the trail is read',
    async (role) => {
      mocks.role = role;
      expect((await read()).status).toBe(403);
      expect(trailReads()).toEqual([]);
    },
  );

  it('is refused in the personal space, which has no owners to answer to', async () => {
    mocks.organizationId = null;
    expect((await read()).status).toBe(403);
    expect(trailReads()).toEqual([]);
  });

  it('answers a page it never offered as a bad request', async () => {
    expect((await read('?cursor=nonsense')).status).toBe(400);
    expect(trailReads()).toEqual([]);
  });
});
