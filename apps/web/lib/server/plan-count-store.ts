import 'server-only';

import {
  exhaustedPlanCount,
  getPlanFeatureCountLimits,
  planCountWindowStart,
  type PlanCountedFeature,
  type PlanCountRefusal,
  type PlanCountWindow,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';

const SECONDS_PER_DAY = 24 * 60 * 60;

/** Each key outlives its window by a day, so a count is never dropped while it still applies. */
const WINDOW_KEYS: Readonly<Record<PlanCountWindow, { name: string; ttlSeconds: number }>> =
  Object.freeze({
    day: { name: 'daily', ttlSeconds: 2 * SECONDS_PER_DAY },
    week: { name: 'weekly', ttlSeconds: 8 * SECONDS_PER_DAY },
    month: { name: 'monthly', ttlSeconds: 32 * SECONDS_PER_DAY },
  });

export type CountedUseAdmission =
  | { outcome: 'admitted'; release: () => Promise<void> }
  | { outcome: 'refused'; refusal: PlanCountRefusal }
  | { outcome: 'unavailable' };

/**
 * Counts one use of a feature that has no record of its own to count from
 * (an upload, a Deep Research run) in the key-value store, one key per window
 * the plan counts it over. Every window is incremented before any is
 * compared, and all are given back on a refusal, so a refused use spends
 * nothing and two racing uses cannot both pass a window's last slot. A count
 * that cannot be kept is `unavailable`: the caller refuses rather than admits
 * uncounted. `release` gives the use back when the work it admitted never
 * started.
 */
export async function admitCountedUse(input: {
  plan: string | null | undefined;
  feature: PlanCountedFeature;
  /** The key family, as in `agi:<keyPrefix>:daily:<userId>:<window start>`. */
  keyPrefix: string;
  userId: string;
  now?: Date;
}): Promise<CountedUseAdmission> {
  const limits = getPlanFeatureCountLimits(input.plan, input.feature);
  if (limits.length === 0) return { outcome: 'admitted', release: async () => undefined };
  const now = input.now ?? new Date();
  const none = exhaustedPlanCount(limits, () => 0, now);
  if (none) return { outcome: 'refused', refusal: none };
  const store = getKeyValueStore();
  if (!store) return { outcome: 'unavailable' };

  const counted: { key: string; window: PlanCountWindow; count: number }[] = [];
  const release = async () => {
    await Promise.all(counted.map(({ key }) => store.increment(key, -1).catch(() => undefined)));
  };
  for (const { window } of limits) {
    const { name, ttlSeconds } = WINDOW_KEYS[window];
    const start = planCountWindowStart(window, now).toISOString().slice(0, 10);
    const key = `agi:${input.keyPrefix}:${name}:${input.userId}:${start}`;
    try {
      const count = await store.increment(key, 1);
      counted.push({ key, window, count });
      await store.expire(key, ttlSeconds);
    } catch (error) {
      logger.error(
        { error, userId: input.userId, feature: input.feature, window },
        '[plan-count] a feature count could not be kept',
      );
      await release();
      return { outcome: 'unavailable' };
    }
  }
  const before = new Map(counted.map(({ window, count }) => [window, count - 1]));
  const refusal = exhaustedPlanCount(limits, (window) => before.get(window) ?? 0, now);
  if (refusal) {
    await release();
    return { outcome: 'refused', refusal };
  }
  return { outcome: 'admitted', release };
}
