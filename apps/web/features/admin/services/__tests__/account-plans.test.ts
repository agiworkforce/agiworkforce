import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type EntitlementModule = typeof import('@/lib/services/entitlement-resolution');
type LoggerModule = typeof import('@/lib/logger');

const mocks = vi.hoisted(() => ({ resolveEntitlementBundle: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<EntitlementModule>()),
  resolveEntitlementBundle: mocks.resolveEntitlementBundle,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { filterAccount } from '../operator-field-filters';
import type { FounderAccount } from '../founder-accounts';
import { readAccountPlans } from '../account-plans';
import { readRecentUsers } from '../operator-metrics';

const ORG = '11111111-1111-4111-8111-111111111111';
const query = vi.fn(async () => [{ id: ORG, name: 'Acme' }]);
const db = { query } as unknown as DatabaseAdapter;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolveEntitlementBundle.mockImplementation(async (_db: unknown, userId: string) => {
    if (userId === 'broken') throw new Error('seat lookup failed');
    return userId === 'member'
      ? { plan: 'team', seatSource: { organizationId: ORG, ownerUserId: 'owner' } }
      : { plan: 'free', seatSource: null };
  });
});

describe('the plan of an account in the console', () => {
  it('is the plan of its seat with the workspace that pays, and unknown when unreadable', async () => {
    const plans = await readAccountPlans(db, ['member', 'free', 'broken', 'member']);
    expect(plans.get('member')).toEqual({ tier: 'team', seat: { workspaceName: 'Acme' } });
    expect(plans.get('free')).toEqual({ tier: 'free', seat: null });
    expect(plans.get('broken')).toBeNull();
    expect(mocks.resolveEntitlementBundle).toHaveBeenCalledTimes(3);
  });

  it('asks for a failed seat lookup to fail, so a member is never shown as Free', async () => {
    await readAccountPlans(db, ['member']);
    expect(mocks.resolveEntitlementBundle).toHaveBeenCalledWith(db, 'member', {
      throwOnSeatLookupError: true,
    });
  });

  it('is what the list of newest accounts carries too', async () => {
    const list = vi.fn(async (sql: string) =>
      sql.includes('from public.organizations')
        ? [{ id: ORG, name: 'Acme' }]
        : [{ id: 'member', plan_tier: null, status: null, created_at: '2026-12-01T00:00:00.000Z' }],
    );
    const [user] = await readRecentUsers(50, { query: list } as unknown as DatabaseAdapter);
    expect(user).toMatchObject({
      plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
      planTier: null,
    });
  });

  it('names the workspace only to a role that reads memberships', () => {
    const account = {
      id: 'member',
      plan: { tier: 'team', seat: { workspaceName: 'Acme' } },
    } as FounderAccount;
    expect(filterAccount(account, () => true).plan?.seat?.workspaceName).toBe('Acme');
    expect(filterAccount(account, () => false).plan).toEqual({
      tier: 'team',
      seat: { workspaceName: null },
    });
  });
});
