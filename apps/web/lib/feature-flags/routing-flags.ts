import { ADS_FLAG_KEYS, ADS_SERVER_ONLY_FLAG_PREFIXES, adsFlagOn } from '@/lib/ads/flags';

import { DECISION_FLAG_PREFIX } from './decision-flags';
import type { FlagEvaluation } from './evaluate-flags';
import {
  PROVIDER_FLAG_PREFIX,
  ROUTING_FLAG_PREFIX,
  TENANT_LOCKDOWN_FLAG_KEY,
} from './kill-switches';
import { PLATFORM_LEVER_PREFIX } from './platform-lever-key';
import { ROLLOUT_FLAG_PREFIX } from './rollout-rings';

export { ROUTING_FLAG_PREFIX };

export const ROUTING_FLAG_KEYS = {
  observedHealth: 'routing.observed_health',
  canary: 'routing.canary',
  shadow: 'routing.shadow',
  responseAssessment: 'routing.response_assessment',
  responseAssessmentApply: 'routing.response_assessment_apply',
} as const;

const CANARY_COHORT_FLAG_PREFIX = `${ROUTING_FLAG_KEYS.canary}.`;

export function canaryCohortFlagKey(slotId: string): string {
  return `${CANARY_COHORT_FLAG_PREFIX}${slotId}`;
}

export interface RoutingFlagInputs {
  enableObservedHealthRanking?: boolean;
  enableCanary?: boolean;
  enableShadow?: boolean;
  enableResponseAssessment?: boolean;
  applyResponseAssessment?: boolean;
  canaryCohorts?: Record<string, boolean>;
  flagVariants: Record<string, string>;
}

/**
 * A routing stage flag only ever narrows: an absent flag leaves the stage at its
 * configured default, so creating no flags changes no routing decision.
 */
export function routingFlagInputs(
  evaluations: Readonly<Record<string, FlagEvaluation>>,
): RoutingFlagInputs {
  const inputs: RoutingFlagInputs = { flagVariants: {} };
  const stage = (key: string): boolean | undefined => evaluations[key]?.enabled;
  const observedHealth = stage(ROUTING_FLAG_KEYS.observedHealth);
  const canary = stage(ROUTING_FLAG_KEYS.canary);
  const shadow = stage(ROUTING_FLAG_KEYS.shadow);
  const responseAssessment = stage(ROUTING_FLAG_KEYS.responseAssessment);
  const responseAssessmentApply = stage(ROUTING_FLAG_KEYS.responseAssessmentApply);
  if (observedHealth !== undefined) inputs.enableObservedHealthRanking = observedHealth;
  if (canary !== undefined) inputs.enableCanary = canary;
  if (shadow !== undefined) inputs.enableShadow = shadow;
  if (responseAssessment !== undefined) inputs.enableResponseAssessment = responseAssessment;
  if (responseAssessmentApply !== undefined) {
    inputs.applyResponseAssessment = responseAssessmentApply;
  }
  for (const [key, evaluation] of Object.entries(evaluations)) {
    inputs.flagVariants[key] = evaluation.variant;
    if (!key.startsWith(CANARY_COHORT_FLAG_PREFIX)) continue;
    inputs.canaryCohorts ??= {};
    inputs.canaryCohorts[key.slice(CANARY_COHORT_FLAG_PREFIX.length)] = evaluation.enabled;
  }
  return inputs;
}

/**
 * Which supplier carries a model, and which workspace an operator has isolated,
 * are ours rather than the client's: both are held back here, while capability
 * switches go out, since every surface has to know what it may still offer.
 *
 * Rollout rings are held back too. They are per surface and per release channel,
 * so the raw evaluation names every other surface's staged builds; the caller
 * reads its own through the ring gate instead.
 *
 * Decision flags are held back for the same reason as the supplier ones: a
 * client that could read the mode could tell a shadow turn from a served one.
 *
 * Of the ads switches only the master reaches a client, as the hint that it may
 * ask for an ad, and only when it is on for that person: a false or absent key
 * is omitted, so one test override for one account does not stamp every other
 * account's response with the key. The surface, region and provider switches
 * and the holdout arm stay on the server, so a client cannot read which arm a
 * person is in.
 */
const SERVER_ONLY_FLAG_PREFIXES: readonly string[] = [
  ROUTING_FLAG_PREFIX,
  PROVIDER_FLAG_PREFIX,
  TENANT_LOCKDOWN_FLAG_KEY,
  ROLLOUT_FLAG_PREFIX,
  DECISION_FLAG_PREFIX,
  PLATFORM_LEVER_PREFIX,
  ...ADS_SERVER_ONLY_FLAG_PREFIXES,
];

export function clientVisibleFlags(evaluations: Readonly<Record<string, FlagEvaluation>>): {
  enabled: Record<string, boolean>;
  variants: Record<string, string>;
} {
  const enabled: Record<string, boolean> = {};
  const variants: Record<string, string> = {};
  for (const [key, evaluation] of Object.entries(evaluations)) {
    if (SERVER_ONLY_FLAG_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
    if (key === ADS_FLAG_KEYS.serving && !adsFlagOn({ [key]: evaluation }, ADS_FLAG_KEYS.serving)) {
      continue;
    }
    enabled[key] = evaluation.enabled;
    variants[key] = evaluation.variant;
  }
  return { enabled, variants };
}
