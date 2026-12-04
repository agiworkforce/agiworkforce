import {
  MANAGED_USAGE_LIMITS,
  shortWindowHoursFor,
  type BillingPlanTier,
} from '@agiworkforce/types';

/**
 * When a plan's usage resets, read from the plan's own windows: Free's short
 * window is a day, the paid plans' five hours, and Ultra has none
 * (D-2026-12-01-02). Never a figure of the allowance itself (D-2026-12-01-09).
 */
export function usageResetLine(plan: BillingPlanTier | null): string {
  if (plan === null)
    return 'Each plan’s usage resets on its own schedule and varies by model and task.';
  const limit = MANAGED_USAGE_LIMITS[plan];
  return limit.fiveHourCredits === null
    ? 'Usage resets every week and month, and varies by model and task.'
    : `Usage resets every ${shortWindowHoursFor(limit)} hours, week and month, and varies by model and task.`;
}
