import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getPlanSessionUsageCapMicrousd,
  getPlanWeeklyUsageCapMicrousd,
  type VersionedPlanTier,
} from '@/lib/server/managed-usage-policy';
import { getRollingUsage } from '@/lib/server/rolling-usage';
import type { CapabilityLimitResets } from '@/lib/services/capability-handshake-service';

export const ROLLING_SESSION_WINDOW_HOURS = 5;
export const ROLLING_WEEKLY_WINDOW_HOURS = 7 * 24;

/** When half of what a rolling window counts is free again (`RollingUsage.halfUsedAt`). */
export function rollingResetAt(halfUsedAt: string | null, windowHours: number): string | null {
  if (!halfUsedAt) return null;
  const halfUsedTimestamp = Date.parse(halfUsedAt);
  if (Number.isNaN(halfUsedTimestamp)) return null;
  return new Date(halfUsedTimestamp + windowHours * 60 * 60 * 1000).toISOString();
}

export function toIsoTimestamp(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export async function getCapabilityLimitResets(
  db: DatabaseAdapter,
  userId: string,
  billingPeriodEnd: string | Date | null | undefined,
  allowance: VersionedPlanTier,
): Promise<CapabilityLimitResets> {
  const [session, weekly] = await Promise.all([
    getRollingUsage(
      db,
      userId,
      ROLLING_SESSION_WINDOW_HOURS,
      false,
      getPlanSessionUsageCapMicrousd(allowance),
    ),
    getRollingUsage(
      db,
      userId,
      ROLLING_WEEKLY_WINDOW_HOURS,
      false,
      getPlanWeeklyUsageCapMicrousd(allowance),
    ),
  ]);
  return {
    billingPeriodEndsAt: toIsoTimestamp(billingPeriodEnd),
    rollingFiveHourResetsAt: rollingResetAt(session.halfUsedAt, ROLLING_SESSION_WINDOW_HOURS),
    rollingWeeklyResetsAt: rollingResetAt(weekly.halfUsedAt, ROLLING_WEEKLY_WINDOW_HOURS),
  };
}
