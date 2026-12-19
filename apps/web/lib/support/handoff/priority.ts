import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportCaseCategory } from '@agiworkforce/cloud-contracts/support';

import { isEnterprisePlanTier, isTeamPlanTier } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';

/**
 * Where an escalation sits in the queue.
 *
 * `support_tier` was already negotiated per enterprise contract and stored on
 * `organization_billing_contracts`, but nothing read it, so an enterprise
 * customer waited behind a free-tier visitor. This is the one place that
 * translates a contracted tier into queue order.
 *
 * The mapping is deliberately coarse. A tier nobody recognises resolves to
 * `normal` rather than to the top, because an unrecognised value in a Stripe
 * metadata field is a typo far more often than it is a promise.
 */

export const HANDOFF_PRIORITIES = ['urgent', 'high', 'normal', 'low'] as const;

export type HandoffPriority = (typeof HANDOFF_PRIORITIES)[number];

export const DEFAULT_HANDOFF_PRIORITY: HandoffPriority = 'normal';

const TIER_PRIORITY: Readonly<Record<string, HandoffPriority>> = Object.freeze({
  platinum: 'urgent',
  premier: 'urgent',
  enterprise: 'high',
  gold: 'high',
  priority: 'high',
  business: 'high',
  standard: 'normal',
  silver: 'normal',
  basic: 'low',
});

export function priorityForSupportTier(tier: string | null | undefined): HandoffPriority {
  if (!tier) return DEFAULT_HANDOFF_PRIORITY;
  return TIER_PRIORITY[tier.trim().toLowerCase()] ?? DEFAULT_HANDOFF_PRIORITY;
}

/** Lower sorts first. Used by the queue reader's `order by`. */
export function priorityRank(priority: HandoffPriority): number {
  return HANDOFF_PRIORITIES.indexOf(priority);
}

export interface ResolvedSupportPriority {
  priority: HandoffPriority;
  supportTier: string | null;
}

const ANONYMOUS: ResolvedSupportPriority = {
  priority: DEFAULT_HANDOFF_PRIORITY,
  supportTier: null,
};

/**
 * The published response targets (`/sla`) give the Team and Enterprise plans a first
 * response within one business day, so an account on either is never queued below
 * high, contract or not.
 */
export function priorityFloorForPlan(planTier: string | null | undefined): HandoffPriority | null {
  return isTeamPlanTier(planTier) || isEnterprisePlanTier(planTier) ? 'high' : null;
}

/**
 * The accessibility statement (/accessibility) promises that a reported barrier is
 * treated as a top priority, whoever reports it, so the category sets the floor and
 * the case is never queued below urgent.
 */
const CATEGORY_FLOOR: Readonly<Partial<Record<SupportCaseCategory, HandoffPriority>>> =
  Object.freeze({ accessibility: 'urgent' });

export function priorityFloorForCategory(
  category: SupportCaseCategory | null | undefined,
): HandoffPriority | null {
  return category ? (CATEGORY_FLOOR[category] ?? null) : null;
}

/** The priority raised to the category's floor, never lowered by it. */
export function withCategoryFloor(
  priority: HandoffPriority,
  category: SupportCaseCategory | null | undefined,
): HandoffPriority {
  const floor = priorityFloorForCategory(category);
  return floor && priorityRank(floor) < priorityRank(priority) ? floor : priority;
}

/**
 * The plan the account is entitled to now, from the entitlement owner, so a Team seat
 * held in someone else's workspace counts as Team.
 */
async function planFloor(userId: string): Promise<HandoffPriority | null> {
  try {
    const bundle = await resolveEntitlementBundle(getNeonDb(), userId);
    return bundle.entitled ? priorityFloorForPlan(bundle.plan) : null;
  } catch (error) {
    logger.warn({ error, userId }, '[support-handoff] plan unreadable; no plan floor applied');
    return null;
  }
}

/**
 * Resolves where someone's case sits: the strongest contracted support tier across
 * their workspaces, raised to their plan's floor.
 *
 * Fails open to normal: a database hiccup must never stop an escalation, and
 * being answered in ordinary order is a far smaller harm than not being
 * answered at all.
 */
export async function resolveSupportPriority(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string | null,
): Promise<ResolvedSupportPriority> {
  if (!userId) return ANONYMOUS;

  const [best, floor] = await Promise.all([contractedPriority(db, userId), planFloor(userId)]);
  if (floor && priorityRank(floor) < priorityRank(best.priority)) {
    return { priority: floor, supportTier: best.supportTier };
  }
  return best;
}

async function contractedPriority(
  db: Pick<DatabaseAdapter, 'query'>,
  userId: string,
): Promise<ResolvedSupportPriority> {
  try {
    const rows = await db.query<{ support_tier: string | null }>(
      `select c.support_tier
         from public.organization_billing_contracts c
         join public.organization_members m
           on m.organization_id = c.organization_id
        where m.user_id = $1
          and c.support_tier is not null
          and c.ended_at is null`,
      [userId],
    );

    let best = ANONYMOUS;
    for (const row of rows) {
      const candidate = priorityForSupportTier(row.support_tier);
      if (best.supportTier === null || priorityRank(candidate) < priorityRank(best.priority)) {
        best = { priority: candidate, supportTier: row.support_tier };
      }
    }
    return best;
  } catch (error) {
    logger.warn({ error, userId }, '[support-handoff] support tier unreadable; queueing as normal');
    return ANONYMOUS;
  }
}
