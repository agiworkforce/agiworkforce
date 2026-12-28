import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryKeyValueStore, type KeyValueStore } from '@agiworkforce/key-value';

type KeyValueModule = typeof import('@/lib/server/key-value');

vi.mock('server-only', () => ({}));

const { mockQuery, mockExecute, mockTransaction, mockTeamAccess } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockExecute: vi.fn(),
  mockTransaction: vi.fn(),
  mockTeamAccess: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', () => ({
  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({
  getClerkAuthUser: vi.fn(async () => ({ userId: 'team-owner' })),
}));

vi.mock('@/app/api/settings/team/team-admin-access', () => ({
  getTeamAdminAccess: (...args: unknown[]) => mockTeamAccess(...args),
  requireTeamAdminAccess: (...args: unknown[]) => mockTeamAccess(...args),
}));

vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockQuery(...args),
    execute: (...args: unknown[]) => mockExecute(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  })),
}));

const cache = vi.hoisted(() => ({ store: null as KeyValueStore | null }));
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => cache.store,
}));

import { getCachedActiveOrganizationId } from '@/lib/server/request-context-cache';

import { GET, POST } from '../route';

const organizationId = '11111111-1111-4111-8111-111111111111';
const organization = {
  id: organizationId,
  name: 'Demo Team',
  slug: 'demo-team',
  created_by: 'team-owner',
  created_at: '2026-07-25T00:00:00.000Z',
  updated_at: '2026-07-25T00:00:00.000Z',
};

function createRequest(body: unknown) {
  return new Request('http://localhost:3000/api/settings/organization', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }) as never;
}

describe('organization creation and plan response', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cache.store = createMemoryKeyValueStore();
    mockTeamAccess.mockResolvedValue({
      plan: 'team',
      canManageTeam: true,
      maxMembers: null,
    });
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => mockQuery(...args),
        execute: (...args: unknown[]) => mockExecute(...args),
      }),
    );
  });

  it('creates one organization and its owner membership in the same transaction', async () => {
    mockQuery
      // Membership pre-check, then the purchased-seat read-back, both before the
      // transaction: no existing organization, no per-seat purchase.
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([organization]);
    mockExecute.mockResolvedValueOnce(1);
    mockTransaction.mockImplementationOnce(async (run: (tx: unknown) => Promise<unknown>) => {
      const created = await run({ query: mockQuery, execute: mockExecute });
      await expect(getCachedActiveOrganizationId('team-owner')).resolves.toBeUndefined();
      return created;
    });

    const response = await POST(createRequest({ name: 'Demo Team', slug: 'demo-team' }));

    expect(response.status).toBe(201);
    await expect(getCachedActiveOrganizationId('team-owner')).resolves.toBe(organizationId);
    expect(mockTransaction).toHaveBeenCalledOnce();
    expect(mockQuery.mock.calls[2]?.[0]).toContain('pg_advisory_xact_lock');
    expect(mockQuery.mock.calls[3]?.[0]).toContain('organization_members');
    expect(mockQuery.mock.calls[4]?.[0]).toContain('insert into public.organizations');
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('insert into public.organization_members'),
      [organizationId, 'team-owner', 'owner'],
    );

    const body = (await response.json()) as {
      organization: { plan: string; maxMembers: number | null; currentUserRole: string };
    };
    expect(body.organization).toMatchObject({
      id: organizationId,
      plan: 'team',
      maxMembers: null,
      currentUserRole: 'owner',
    });
  });

  it('refuses a second organization after the serialized membership check finds one', async () => {
    mockQuery
      // Pre-check misses (a membership created between the two reads is exactly
      // what the serialized in-transaction check exists to catch), then the
      // purchased-seat read-back, then the advisory lock.
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          organization_id: organizationId,
          user_id: 'team-owner',
          role: 'owner',
        },
      ]);

    const response = await POST(createRequest({ name: 'Second Team', slug: 'second-team' }));

    expect(response.status).toBe(409);
    expect(mockQuery.mock.calls.some(([sql]) => String(sql).includes('insert into'))).toBe(false);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  function installOwnerWorkspace(membershipStatus: string) {
    mockQuery.mockImplementation(async (sql: unknown) => {
      const text = String(sql);
      if (text.includes('from public.user_settings')) {
        return [{ organization_id: organizationId }];
      }
      if (text.includes('join public.organizations')) {
        return [
          {
            id: organizationId,
            name: organization.name,
            slug: organization.slug,
            role: 'owner',
            joined_at: '2026-07-25T00:00:00.000Z',
          },
        ];
      }
      if (text.includes('from public.organization_members')) {
        if (text.includes("status = 'active'") && membershipStatus !== 'active') return [];
        return [
          {
            organization_id: organizationId,
            user_id: 'team-owner',
            role: 'owner',
            status: membershipStatus,
            provisioning_source: 'manual',
            provisioned_at: null,
            joined_at: '2026-07-25T00:00:00.000Z',
          },
        ];
      }
      if (text.includes('from public.organizations')) {
        return [{ ...organization, member_count: '1' }];
      }
      if (text.includes('from public.organization_billing_contracts')) {
        return [];
      }
      if (text.includes('organization_member_permissions')) {
        return [{ permissions: [] }];
      }
      throw new Error(`Unexpected query: ${text}`);
    });
  }

  it('returns the status-gated subscription plan without inventing a member limit', async () => {
    installOwnerWorkspace('active');

    const response = await GET(
      new Request('http://localhost:3000/api/settings/organization') as never,
    );
    const body = (await response.json()) as {
      organization: { plan: string; maxMembers: number | null };
      access: { plan: string; canManageTeam: boolean; maxMembers: number | null };
      collectionState: { stage: string; readOnly: boolean } | null;
      opensConsole: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.organization).toMatchObject({ plan: 'team', maxMembers: null });
    expect(body.access).toEqual({
      plan: 'team',
      canManageTeam: true,
      maxMembers: null,
    });
    expect(body.collectionState).toMatchObject({ stage: 'current', readOnly: false });
    expect(body.opensConsole).toBe(true);
  });

  it('shows no organization to a member whose membership is suspended', async () => {
    installOwnerWorkspace('suspended');

    const response = await GET(
      new Request('http://localhost:3000/api/settings/organization') as never,
    );
    const body = (await response.json()) as {
      organization: unknown;
      activeOrganizationId: string | null;
    };

    expect(response.status).toBe(200);
    expect(body.organization).toBeNull();
    expect(body.activeOrganizationId).toBeNull();
  });
});
