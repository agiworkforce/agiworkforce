import {
  exhaustedPlanCount,
  getPlanFeatureCountLimits,
  planCountLimitMessage,
  planCountWindowStart,
  type PlanCountedFeature,
  type PlanCountWindow,
} from '@agiworkforce/types';

export interface PlanCountRefusalDetail {
  feature: PlanCountedFeature;
  window: PlanCountWindow;
  limit: number;
  used: number;
  /** ISO timestamp the refusing window starts again. */
  resetsAt: string;
  /** Complete on its own: what the plan includes, that it is used, and when it starts again. */
  message: string;
}

/**
 * Whether one more use (or `adding` uses) fits every window the plan counts
 * the feature over, reading each window's use from its owner's records. A
 * plan that does not count the feature is never refused here; a count that
 * cannot be read throws, so the caller refuses rather than admits uncounted.
 */
export async function findPlanCountRefusal(input: {
  plan: string | null | undefined;
  feature: PlanCountedFeature;
  countSince: (since: Date) => Promise<number>;
  adding?: number;
  now?: Date;
}): Promise<PlanCountRefusalDetail | null> {
  const limits = getPlanFeatureCountLimits(input.plan, input.feature);
  if (limits.length === 0) return null;
  const now = input.now ?? new Date();
  const used = new Map<PlanCountWindow, number>();
  for (const { window } of limits) {
    const count = await input.countSince(planCountWindowStart(window, now));
    if (!Number.isFinite(count) || count < 0) {
      throw new Error(`The ${input.feature} count for this ${window} could not be read.`);
    }
    used.set(window, count);
  }
  const refusal = exhaustedPlanCount(limits, (window) => used.get(window) ?? 0, now, input.adding);
  if (!refusal) return null;
  return {
    feature: input.feature,
    window: refusal.window,
    limit: refusal.limit,
    used: refusal.used,
    resetsAt: refusal.resetsAt.toISOString(),
    message: planCountLimitMessage(input.plan, input.feature, refusal),
  };
}
