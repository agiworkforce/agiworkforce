import type { FreeUsageFeature } from './free-usage-constants';

/**
 * The Free program fields the console writes. The provisional allowance and
 * what accounts outside the cohort get are spending decisions still open with
 * the owner (free-usage-program.ts), so they are read here and never written.
 */
export interface FreeProgramSettings {
  cohortEnabled: boolean;
  cohortMaxAccounts: number;
  cohortEndsAt: string;
  disabledProviders: string[];
  disabledFeatures: FreeUsageFeature[];
}

/**
 * A change that refuses Free requests: pausing the cohort (every member loses
 * early-access usage, not only new accounts), ending it now, or switching a
 * provider or feature off. Admission (0440) reads each on the next request.
 */
export function refusesFreeRequests(
  before: FreeProgramSettings,
  patch: Partial<FreeProgramSettings>,
  nowMs: number = Date.now(),
): boolean {
  if (before.cohortEnabled && patch.cohortEnabled === false) return true;
  if (
    patch.cohortEndsAt !== undefined &&
    patch.cohortEndsAt !== before.cohortEndsAt &&
    Date.parse(patch.cohortEndsAt) <= nowMs
  )
    return true;
  const added = <T>(next: readonly T[] | undefined, prev: readonly T[]) =>
    (next ?? []).some((value) => !prev.includes(value));
  return (
    added(patch.disabledProviders, before.disabledProviders) ||
    added(patch.disabledFeatures, before.disabledFeatures)
  );
}
