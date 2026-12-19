import 'server-only';

import { getBillingPlanPricing } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

/**
 * The inbox re-reads every few seconds for every specialist with it open, so a plan
 * read in the last minute is reused: a plan change shows within a minute, and a page of
 * cases costs no entitlement reads while it is being polled.
 */
const PLAN_CACHE_TTL_MS = 60_000;
const PLAN_CACHE_MAX_ENTRIES = 2_000;
const planCache = new Map<string, { label: string; readAt: number }>();

/** Tests start each case with nothing remembered. */
export function clearEntitledPlanCache(): void {
  planCache.clear();
}

function remember(userId: string, label: string, now: number): void {
  if (planCache.size >= PLAN_CACHE_MAX_ENTRIES) {
    const oldest = planCache.keys().next();
    if (!oldest.done) planCache.delete(oldest.value);
  }
  planCache.delete(userId);
  planCache.set(userId, { label, readAt: now });
}

function planLabel(tier: string): string {
  try {
    return getBillingPlanPricing(tier as Parameters<typeof getBillingPlanPricing>[0]).label;
  } catch {
    return tier;
  }
}

/**
 * The plan each customer is entitled to now, as the desk shows it, read from the
 * entitlement owner so a Team or Enterprise seat member shows that plan rather than
 * the Free row they own. One lookup per distinct account on the page, however many
 * of its cases are listed; a visitor has no account and no plan, and an account whose
 * lookup fails shows no plan rather than a guessed one.
 */
export async function entitledPlanLabels(
  userIds: readonly (string | null)[],
): Promise<ReadonlyMap<string, string | null>> {
  const distinct = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
  const db = getNeonDb();
  const now = Date.now();
  const entries = await Promise.all(
    distinct.map(async (userId): Promise<[string, string | null]> => {
      const cached = planCache.get(userId);
      if (cached && now - cached.readAt < PLAN_CACHE_TTL_MS) return [userId, cached.label];
      try {
        const label = planLabel(await resolveEntitledPlanTier(db, userId));
        remember(userId, label, now);
        return [userId, label];
      } catch (error) {
        logger.warn({ error, userId }, 'support desk: entitled plan lookup failed');
        return [userId, null];
      }
    }),
  );
  return new Map(entries);
}
