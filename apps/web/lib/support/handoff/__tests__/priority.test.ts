import { describe, expect, it, vi } from 'vitest';
type ModuleLibServerNeonDb = typeof import('@/lib/server/neon-db');
type ModuleLibServicesEntitlementResolution =
  typeof import('@/lib/services/entitlement-resolution');
type ModuleLibLogger = typeof import('@/lib/logger');

vi.mock('server-only', () => ({}));
const entitlement = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServerNeonDb>()),
  getNeonDb: () => ({}),
}));
vi.mock('@/lib/services/entitlement-resolution', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibServicesEntitlementResolution>()),
  resolveEntitlementBundle: entitlement.resolve,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ModuleLibLogger>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  DEFAULT_HANDOFF_PRIORITY,
  HANDOFF_PRIORITIES,
  priorityFloorForCategory,
  priorityFloorForPlan,
  priorityForSupportTier,
  priorityRank,
  resolveSupportPriority,
  withCategoryFloor,
} from '../priority';

function db(rows: Array<{ support_tier: string | null }>) {
  return {
    query: vi.fn(async (_sql: string, _params?: readonly unknown[]) => rows as never),
  };
}

describe('priorityForSupportTier', () => {
  it('lifts a contracted tier above the default', () => {
    expect(priorityForSupportTier('platinum')).toBe('urgent');
    expect(priorityForSupportTier('enterprise')).toBe('high');
  });

  it('is case and whitespace insensitive, because the value comes from a metadata field', () => {
    expect(priorityForSupportTier('  Platinum ')).toBe('urgent');
  });

  /**
   * A value nobody recognises in a Stripe metadata field is a typo far more
   * often than it is a promise, so it must not resolve to the front of the
   * queue.
   */
  it('falls back to normal for a tier nobody recognises, never to the top', () => {
    expect(priorityForSupportTier('diamond-plus')).toBe(DEFAULT_HANDOFF_PRIORITY);
    expect(priorityForSupportTier('')).toBe(DEFAULT_HANDOFF_PRIORITY);
    expect(priorityForSupportTier(null)).toBe(DEFAULT_HANDOFF_PRIORITY);
  });
});

describe('priorityRank', () => {
  it('sorts urgent first and low last', () => {
    const sorted = [...HANDOFF_PRIORITIES].sort((a, b) => priorityRank(a) - priorityRank(b));
    expect(sorted).toEqual(['urgent', 'high', 'normal', 'low']);
  });
});

describe('resolveSupportPriority', () => {
  it('queues an anonymous visitor normally without touching the database', async () => {
    const adapter = db([]);
    const result = await resolveSupportPriority(adapter, null);

    expect(result).toEqual({ priority: DEFAULT_HANDOFF_PRIORITY, supportTier: null });
    expect(adapter.query).not.toHaveBeenCalled();
  });

  it('takes the strongest tier when someone belongs to more than one workspace', async () => {
    const result = await resolveSupportPriority(
      db([{ support_tier: 'standard' }, { support_tier: 'platinum' }]),
      'user_1',
    );

    expect(result).toEqual({ priority: 'urgent', supportTier: 'platinum' });
  });

  it('keeps the raw tier beside the priority, so a fallback is distinguishable', async () => {
    const result = await resolveSupportPriority(db([{ support_tier: 'diamond-plus' }]), 'user_1');

    expect(result.priority).toBe('normal');
    expect(result.supportTier).toBe('diamond-plus');
  });

  /**
   * Being answered in ordinary order is a far smaller harm than not being
   * answered at all, so a database failure must not stop the escalation.
   */
  it('fails open to normal when the contract table cannot be read', async () => {
    const adapter = {
      query: vi.fn(async (): Promise<never> => {
        throw new Error('connection refused');
      }),
    };

    const result = await resolveSupportPriority(adapter, 'user_1');

    expect(result).toEqual({ priority: DEFAULT_HANDOFF_PRIORITY, supportTier: null });
  });

  it('ignores a contract that has ended, by not selecting it at all', async () => {
    const adapter = db([]);
    await resolveSupportPriority(adapter, 'user_1');

    const sql = String(adapter.query.mock.calls[0]?.[0] ?? '');
    expect(sql).toContain('c.ended_at is null');
    expect(sql).toContain('c.support_tier is not null');
  });
});

describe('the plan floor', () => {
  function onPlan(plan: string | null, entitled = true) {
    entitlement.resolve.mockResolvedValue({ plan, entitled });
  }

  it('never queues a Team or Enterprise plan below high, the /sla one-business-day target', async () => {
    expect(priorityFloorForPlan('team')).toBe('high');
    expect(priorityFloorForPlan('enterprise')).toBe('high');
    expect(priorityFloorForPlan('premium')).toBeNull();
    expect(priorityFloorForPlan(null)).toBeNull();
    onPlan('team');
    expect(await resolveSupportPriority(db([]), 'user_1')).toEqual({
      priority: 'high',
      supportTier: null,
    });
  });

  it('reads the plan from the entitlement owner, so a Team seat in another workspace counts', async () => {
    onPlan('team');
    await resolveSupportPriority(db([]), 'seat_member');
    expect(entitlement.resolve).toHaveBeenCalledWith(expect.anything(), 'seat_member');
  });

  it('applies no floor to a plan the account is no longer entitled to', async () => {
    onPlan('team', false);
    expect((await resolveSupportPriority(db([]), 'user_1')).priority).toBe('normal');
  });

  it('keeps a stronger contracted tier above the plan floor', async () => {
    onPlan('team');
    expect(await resolveSupportPriority(db([{ support_tier: 'platinum' }]), 'user_1')).toEqual({
      priority: 'urgent',
      supportTier: 'platinum',
    });
  });

  it('leaves an individual plan at normal, and fails open when the plan cannot be read', async () => {
    onPlan('premium');
    expect((await resolveSupportPriority(db([]), 'user_1')).priority).toBe('normal');
    entitlement.resolve.mockRejectedValue(new Error('down'));
    expect((await resolveSupportPriority(db([]), 'user_1')).priority).toBe('normal');
  });
});

describe('the category floor', () => {
  it('puts an accessibility barrier at the top, as the accessibility statement promises', () => {
    expect(priorityFloorForCategory('accessibility')).toBe('urgent');
    expect(withCategoryFloor('low', 'accessibility')).toBe('urgent');
    expect(withCategoryFloor('normal', 'accessibility')).toBe('urgent');
  });

  it('leaves every other category at the priority the account earned', () => {
    expect(priorityFloorForCategory('billing')).toBeNull();
    expect(priorityFloorForCategory(null)).toBeNull();
    expect(withCategoryFloor('high', 'billing')).toBe('high');
    expect(withCategoryFloor('normal', undefined)).toBe('normal');
  });
});
