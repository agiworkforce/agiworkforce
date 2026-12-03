import 'server-only';

import { planCountLimitMessage } from '@agiworkforce/types';

import { admitCountedUse } from '@/lib/server/plan-count-store';
import { ManagedUsageRequestError } from '@/lib/services/managed-usage-request-service';

export const DEEP_RESEARCH_LIMIT_REACHED_CODE = 'deep_research_limit_reached';
export const DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE = 'deep_research_count_unavailable';

/**
 * Counts one Deep Research run against the plan's weekly and monthly runs
 * (weeklyDeepResearch, monthlyDeepResearch in the catalog). A run is counted
 * when it starts, not again when it resumes or continues after its plan is
 * approved. A refusal names when runs start again; a count that cannot be
 * kept refuses rather than runs uncounted. `release` gives the run back when
 * the turn never started, such as when its usage could not be reserved.
 */
export async function admitDeepResearchRun(input: {
  userId: string;
  plan: string | null | undefined;
  now?: Date;
}): Promise<{ release: () => Promise<void> }> {
  const admission = await admitCountedUse({
    plan: input.plan,
    feature: 'deep_research',
    keyPrefix: 'research',
    userId: input.userId,
    ...(input.now ? { now: input.now } : {}),
  });
  if (admission.outcome === 'admitted') return { release: admission.release };
  if (admission.outcome === 'unavailable') {
    throw new ManagedUsageRequestError(
      'Deep Research runs can’t be counted right now, so this one did not start. Try again in a moment.',
      503,
      DEEP_RESEARCH_COUNT_UNAVAILABLE_CODE,
    );
  }
  const error = new ManagedUsageRequestError(
    planCountLimitMessage(input.plan, 'deep_research', admission.refusal),
    429,
    DEEP_RESEARCH_LIMIT_REACHED_CODE,
  );
  error.limitContext = {
    resetsAt: admission.refusal.resetsAt.toISOString(),
    alternativeModel: null,
  };
  throw error;
}
