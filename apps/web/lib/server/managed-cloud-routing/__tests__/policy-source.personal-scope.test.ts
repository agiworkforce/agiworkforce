import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type OriginalModule1 = typeof import('@/lib/server/neon-db');

const entitlement = vi.hoisted(() => ({ subscription: vi.fn() }));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEffectiveSubscription: entitlement.subscription,
}));

// The member's inference layers are read on the service connection; this fake
// answers it too, with no organisation policy row.
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getNeonDb: () => db,
}));

const { productionPolicySource } = await import('../policy-source');

const FUNDING_ORG = '22222222-2222-4222-8222-222222222222';
const queries: unknown[][] = vi.hoisted(() => []);
const db = vi.hoisted(() => ({
  query: async (sql: string, params: unknown[]) => {
    queries.push([sql, params]);
    return sql.includes('organization_model_policies')
      ? [
          {
            organization_id: FUNDING_ORG,
            allowed_providers: [],
            blocked_providers: ['open_router'],
            allowed_models: [],
            blocked_models: [],
            updated_by_user_id: 'admin-1',
            updated_at: '2026-11-29T00:00:00Z',
          },
        ]
      : [];
  },
})) as unknown as DatabaseAdapter;
const PERSONAL = { db, userId: 'user-1', organizationId: null, conversationId: null };

beforeEach(() => {
  queries.length = 0;
  entitlement.subscription.mockReset();
});

describe('personal scope under the production policy source (W5)', () => {
  it('binds the model policy of the organization whose seat funds the account', async () => {
    entitlement.subscription.mockResolvedValue({
      plan_tier: 'team',
      seat_source: { organizationId: FUNDING_ORG, ownerUserId: 'owner-1' },
    });

    const policy = await productionPolicySource.workspaceModelPolicy(PERSONAL);

    expect(policy?.blockedProviders).toEqual(['open_router']);
    expect(queries.some(([, params]) => (params as unknown[])[0] === FUNDING_ORG)).toBe(true);
  });

  it('leaves an account on its own paid plan ungoverned', async () => {
    entitlement.subscription.mockResolvedValue({ plan_tier: 'premium' });

    await expect(productionPolicySource.workspaceModelPolicy(PERSONAL)).resolves.toBeNull();
    expect(queries).toHaveLength(0);
  });
});
