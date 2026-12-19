import { describe, expect, it } from 'vitest';

import {
  canUseBillingPlanCapability,
  describePlanCountReset,
  exhaustedPlanCount,
  getBillingPlanProductLimits,
  getPlanFeatureCountLimits,
  PLATFORM_SCHEDULE_RUNS_PER_SWEEP,
  planCountLimitMessage,
  planCountWindowResetsAt,
  planCountWindowStart,
  type PlanCountedFeature,
} from '../billing-catalog';

const GIB = 1024 ** 3;

/** Owner decision 2026-12-01, column by column. */
const OWNER_COUNTS = {
  free: {
    image_generation: [0, 0],
    web_search: [50, 250],
    file_upload: [5, 25],
    deep_research: [0, 0],
  },
  basic: {
    image_generation: [10, 50],
    web_search: [100, 500],
    file_upload: [25, 125],
    deep_research: [5, 10],
  },
  premium: {
    image_generation: [40, 200],
    web_search: [400, 2_000],
    file_upload: [100, 500],
    deep_research: [20, 40],
  },
  max: {
    image_generation: [200, 1_000],
    web_search: [2_000, 10_000],
    file_upload: [500, 2_500],
    deep_research: [100, 200],
  },
  ultra: {
    image_generation: [400, 2_000],
    web_search: [4_000, 20_000],
    file_upload: [1_000, 5_000],
    deep_research: [200, 400],
  },
} as const satisfies Record<string, Record<PlanCountedFeature, readonly [number, number]>>;

const FEATURES: PlanCountedFeature[] = [
  'image_generation',
  'web_search',
  'file_upload',
  'deep_research',
];

function limitsOf(plan: string, feature: PlanCountedFeature): number[] {
  return getPlanFeatureCountLimits(plan, feature).map((entry) => entry.limit);
}

describe('per-plan feature counts', () => {
  it.each(Object.keys(OWNER_COUNTS) as (keyof typeof OWNER_COUNTS)[])(
    'gives %s the approved counts',
    (plan) => {
      for (const feature of FEATURES) {
        expect(limitsOf(plan, feature), `${plan} ${feature}`).toEqual([
          ...OWNER_COUNTS[plan][feature],
        ]);
      }
    },
  );

  it('counts images, searches and uploads a day and a week, Deep Research a week and a month', () => {
    expect(getPlanFeatureCountLimits('premium', 'image_generation').map((e) => e.window)).toEqual([
      'day',
      'week',
    ]);
    expect(getPlanFeatureCountLimits('premium', 'web_search').map((e) => e.window)).toEqual([
      'day',
      'week',
    ]);
    expect(getPlanFeatureCountLimits('premium', 'file_upload').map((e) => e.window)).toEqual([
      'day',
      'week',
    ]);
    expect(getPlanFeatureCountLimits('premium', 'deep_research').map((e) => e.window)).toEqual([
      'week',
      'month',
    ]);
  });

  it('gives a Team seat the Premium column and a Team Premium seat and Enterprise the Max column', () => {
    for (const feature of FEATURES) {
      expect(limitsOf('team', feature)).toEqual(limitsOf('premium', feature));
      expect(limitsOf('team_premium', feature)).toEqual(limitsOf('max', feature));
      expect(limitsOf('enterprise', feature)).toEqual(limitsOf('team_premium', feature));
    }
  });

  it('counts nothing on plans that never reach the cloud, and refuses an unknown plan', () => {
    for (const feature of FEATURES) {
      expect(getPlanFeatureCountLimits('local-only', feature)).toEqual([]);
      expect(getPlanFeatureCountLimits('byok', feature)).toEqual([]);
      expect(limitsOf('not-a-plan', feature).every((limit) => limit === 0)).toBe(true);
    }
  });

  it('opens images and Deep Research from Basic up, and keeps Free out of both', () => {
    for (const capability of ['image_generation', 'deep_research'] as const) {
      expect(canUseBillingPlanCapability('free', capability)).toBe(false);
      for (const plan of [
        'basic',
        'premium',
        'max',
        'ultra',
        'team',
        'team_premium',
        'enterprise',
      ]) {
        expect(canUseBillingPlanCapability(plan, capability), `${plan} ${capability}`).toBe(true);
      }
    }
  });

  it('sets chats at once, scheduled tasks and the storage the price share allows', () => {
    const row = (plan: string) => {
      const limits = getBillingPlanProductLimits(plan)!;
      return [limits.maxConcurrentTurns, limits.maxScheduledTasks, limits.knowledgeStorageBytes];
    };
    expect(row('free')).toEqual([1, 0, 500 * 1024 ** 2]);
    expect(row('basic')).toEqual([1, 0, 5 * GIB]);
    expect(row('premium')).toEqual([4, 10, 20 * GIB]);
    // Storage stays at what STORAGE_COST_SHARE_OF_PRICE funds: 100 and 200 GB
    // would exceed the share Max and Ultra prices pay for.
    expect(row('max')).toEqual([20, 50, 50 * GIB]);
    // 100 scheduled tasks were approved for Ultra; the schedule sweep runs at most
    // PLATFORM_SCHEDULE_RUNS_PER_SWEEP per user, so Ultra holds at that ceiling.
    expect(row('ultra')).toEqual([40, PLATFORM_SCHEDULE_RUNS_PER_SWEEP, 100 * GIB]);
    expect(row('team').slice(0, 2)).toEqual([4, 10]);
  });
});

describe('count windows', () => {
  const wednesday = new Date('2026-12-02T15:30:00.000Z');

  it('starts each window at 00:00 UTC on its first day', () => {
    expect(planCountWindowStart('day', wednesday).toISOString()).toBe('2026-12-02T00:00:00.000Z');
    expect(planCountWindowStart('week', wednesday).toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(planCountWindowStart('month', wednesday).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('starts a week on Monday even on a Sunday', () => {
    const sunday = new Date('2026-12-06T23:59:59.000Z');
    expect(planCountWindowStart('week', sunday).toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(planCountWindowResetsAt('week', sunday).toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });

  it('resets at the next window, across a year end', () => {
    const lastDay = new Date('2026-12-31T08:00:00.000Z');
    expect(planCountWindowResetsAt('day', lastDay).toISOString()).toBe('2027-01-01T00:00:00.000Z');
    expect(planCountWindowResetsAt('month', lastDay).toISOString()).toBe(
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('describes a reset the same way everywhere', () => {
    expect(describePlanCountReset(new Date('2026-12-07T00:00:00.000Z'))).toBe(
      'Monday, 7 December at 00:00 UTC',
    );
  });
});

describe('exhaustedPlanCount', () => {
  const now = new Date('2026-12-02T15:30:00.000Z');
  const limits = getPlanFeatureCountLimits('basic', 'image_generation');

  it('admits while every window has room', () => {
    expect(exhaustedPlanCount(limits, () => 9, now)).toBeNull();
  });

  it('refuses the use that would pass a window, counting what it adds', () => {
    expect(exhaustedPlanCount(limits, () => 8, now, 3)).toMatchObject({
      window: 'day',
      limit: 10,
      used: 8,
    });
  });

  it('names the window that reopens last when several are full', () => {
    const refusal = exhaustedPlanCount(limits, (window) => (window === 'day' ? 10 : 50), now);
    expect(refusal).toMatchObject({ window: 'week', limit: 50 });
    expect(refusal?.resetsAt.toISOString()).toBe('2026-12-07T00:00:00.000Z');
  });
});

describe('planCountLimitMessage', () => {
  it('says what the plan includes, that it is used, and when it starts again, without an upgrade', () => {
    const message = planCountLimitMessage('basic', 'image_generation', {
      window: 'day',
      limit: 10,
      resetsAt: new Date('2026-12-03T00:00:00.000Z'),
    });
    expect(message).toBe(
      'Basic plans include 10 images a day, and today’s are used. More are available on Thursday, 3 December at 00:00 UTC.',
    );
    expect(message.toLowerCase()).not.toContain('upgrade');
  });

  it('names a plan that has none of a feature plainly', () => {
    expect(
      planCountLimitMessage('free', 'deep_research', {
        window: 'week',
        limit: 0,
        resetsAt: new Date('2026-12-07T00:00:00.000Z'),
      }),
    ).toBe('Free plans do not include Deep Research runs.');
  });
});
