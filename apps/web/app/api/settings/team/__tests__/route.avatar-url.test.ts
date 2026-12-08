import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OrganizationPermission } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

const permissionRole = vi.hoisted(() => ({
  value: 'admin' as string | null,
  grants: [] as readonly OrganizationPermission[],
}));
vi.mock('@/lib/services/organization-permission-service', async () =>
  (
    await import('@/lib/services/__tests__/organization-permission-service-mock')
  ).organizationPermissionServiceMock(permissionRole),
);

const mockNeonQuery = vi.hoisted(() => vi.fn());

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: 'viewer' })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
    execute: vi.fn(),
    transaction: vi.fn(),
  })),
}));
vi.mock('@/lib/server/object-storage-runtime', () => ({
  getObjectStore: vi.fn(),
  objectStorageConfig: () => ({ publicBaseUrl: 'https://media.example.test' }),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => ({
    middleware: {
      contentSecurityPolicyOrigins: () => ({
        script: ['https://*.identity.example.test'],
        connect: ['https://telemetry.example.test'],
      }),
    },
  }),
}));

import { GET } from '../route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type IdentityModule = typeof import('@/lib/server/identity');

const ORG = '11111111-1111-4111-8111-111111111111';

function member(userId: string, avatarUrl: string | null) {
  return {
    organization_id: ORG,
    user_id: userId,
    role: 'member',
    provisioning_source: 'manual',
    provisioned_at: null,
    joined_at: '2026-07-23T00:00:00.000Z',
    seat_type: null,
    premium_paid_through: null,
    premium_paid_through_active: false,
    email: `${userId}@example.com`,
    display_name: userId,
    avatar_url: avatarUrl,
  };
}

describe('GET /api/settings/team avatars', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNeonQuery.mockImplementation(async (sql: string) => {
      const text = String(sql);
      if (text.includes('left join public.profiles')) {
        return [
          member('viewer', 'https://media.example.test/avatars/viewer/a.png'),
          member('tracker', 'https://tracker.example.net/pixel.png'),
          member('borrower', 'https://media.example.test/avatars/viewer/a.png'),
          member('provider', 'https://img.identity.example.test/abc'),
          member('telemetry', 'https://telemetry.example.test/x.png'),
        ];
      }
      if (text.includes('from public.organization_members')) return [{ organization_id: ORG }];
      return [];
    });
  });

  it('returns no untrusted avatar to co-members', async () => {
    const response = await GET(
      new Request(`http://localhost:3000/api/settings/team?organizationId=${ORG}`) as never,
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      members: Array<{ userId: string; avatarUrl: string | null }>;
    };
    expect(Object.fromEntries(body.members.map((m) => [m.userId, m.avatarUrl]))).toEqual({
      viewer: 'https://media.example.test/avatars/viewer/a.png',
      tracker: null,
      borrower: null,
      provider: 'https://img.identity.example.test/abc',
      telemetry: null,
    });
  });
});
