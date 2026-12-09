import 'server-only';

import {
  EXPERIMENT_DEFINITIONS,
  experimentAssignment,
  experimentBlockers,
  type ExperimentDefinition,
} from '@agiworkforce/types';

import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import { evaluateFlagsForSubject } from '@/lib/feature-flags/flag-evaluation-service';
import { logger } from '@/lib/logger';

import type { AdArm } from './constants';
import { ADS_HOLDOUT_ADS_VARIANT, ADS_HOLDOUT_EXPERIMENT_ID, ADS_HOLDOUT_FLAG_KEY } from './flags';

/** `none` means no running experiment put this person in an arm, which means no ads. */
export type AdsHoldoutArm = AdArm | 'none';

export interface AdsHoldoutDeps {
  /** The experiment's registry entry, or null when none is registered. */
  definition: (id: string) => ExperimentDefinition | null;
  /** The variant the experiment's flag serves this subject, or null when the flag does not exist. */
  variant: (subject: FlagSubject, flagKey: string, nowMs: number) => Promise<string | null>;
}

export const defaultHoldoutDeps: AdsHoldoutDeps = {
  definition: (id) => EXPERIMENT_DEFINITIONS[id] ?? null,
  variant: async (subject, flagKey, nowMs) => {
    const evaluations = await evaluateFlagsForSubject(
      subject,
      { keyPrefix: flagKey, failClosed: true },
      nowMs,
    );
    return evaluations[flagKey]?.variant ?? null;
  },
};

/**
 * Which arm of the holdout this person is in. No registered, running
 * experiment means nobody is in the `ads` arm, so nobody gets an ad: the
 * registry is empty in this build and the entry is written at switch-on.
 * A failure to read anything reads as `none`.
 */
export async function resolveAdsHoldoutArm(
  subject: FlagSubject,
  nowMs: number = Date.now(),
  deps: AdsHoldoutDeps = defaultHoldoutDeps,
): Promise<AdsHoldoutArm> {
  try {
    const definition = deps.definition(ADS_HOLDOUT_EXPERIMENT_ID);
    if (definition === null) return 'none';
    const blockers = experimentBlockers(ADS_HOLDOUT_EXPERIMENT_ID, definition, {
      policyAllows: true,
      nowMs,
    });
    if (blockers.length > 0) return 'none';
    const variant = await deps.variant(subject, ADS_HOLDOUT_FLAG_KEY, nowMs);
    if (variant === null) return 'none';
    const assignment = experimentAssignment(ADS_HOLDOUT_EXPERIMENT_ID, definition, variant);
    return assignment.variant === ADS_HOLDOUT_ADS_VARIANT ? 'ads' : 'control';
  } catch (error) {
    logger.error({ error }, '[ads] holdout unreadable; nobody is in the ads arm');
    return 'none';
  }
}
