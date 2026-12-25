import { beforeEach, describe, expect, it, vi } from 'vitest';
type ModuleEntitlement = typeof import('@/lib/services/entitlement-resolution');
type ModuleNeonDb = typeof import('@/lib/server/neon-db');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ resolveEntitledPlanTier: vi.fn() }));

vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ModuleEntitlement>()),
  resolveEntitledPlanTier: mocks.resolveEntitledPlanTier,
}));

import { clearEntitledPlanCache, entitledPlanLabels } from '../customer-plans';

describe('the plan the desk shows for each customer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearEntitledPlanCache();
    mocks.resolveEntitledPlanTier.mockImplementation(async (_db: unknown, userId: string) =>
      userId === 'user_seat_member' ? 'team' : userId === 'user_owner' ? 'premium' : 'free',
    );
  });

  it('shows a Team seat member as Team, not Free, through the entitlement owner', async () => {
    const plans = await entitledPlanLabels(['user_seat_member', 'user_owner']);
    expect(plans.get('user_seat_member')).toBe('Team');
    expect(plans.get('user_owner')).toBe('Premium');
  });

  it('asks once per customer however many cases they have, and never for a visitor', async () => {
    await entitledPlanLabels(['user_owner', null, 'user_owner', 'user_seat_member', null]);
    expect(mocks.resolveEntitledPlanTier).toHaveBeenCalledTimes(2);
  });

  it('leaves the plan unknown for one account whose lookup fails, and shows the rest', async () => {
    mocks.resolveEntitledPlanTier.mockImplementation(async (_db: unknown, userId: string) => {
      if (userId === 'user_broken') throw new Error('entitlement lookup failed');
      return 'premium';
    });
    const plans = await entitledPlanLabels(['user_broken', 'user_owner']);
    expect(plans.get('user_broken')).toBeNull();
    expect(plans.get('user_owner')).toBe('Premium');
  });

  it('reuses a plan read in the last minute while the inbox polls', async () => {
    await entitledPlanLabels(['user_owner']);
    await entitledPlanLabels(['user_owner']);
    expect(mocks.resolveEntitledPlanTier).toHaveBeenCalledTimes(1);
  });
});
