import {
  higherRisk,
  riskIsWithin,
  type ImprovementRiskClass,
} from '@agiworkforce/cloud-contracts/improvement-risk';

export interface DeployPolicyInput {
  /** The merged fixes that would go live with this commit and are not live yet. */
  readonly fixes: readonly { readonly riskClass: ImprovementRiskClass }[];
  /** Nothing but the engine's own merges lies between what production serves and this commit. */
  readonly onlyEngineChanges: boolean;
  readonly autoDeploy: 'none' | 'low';
  readonly pausedAreas: readonly string[];
  /** What an earlier attempt at this same commit came to, when it did not end well. */
  readonly earlierAttempt: string | null;
}

export interface DeployDecision {
  readonly allowed: boolean;
  readonly riskClass: ImprovementRiskClass;
  readonly refusals: string[];
}

/**
 * Whether a commit may go live with nobody approving it. Everything that would go live is
 * judged, not only the newest fix, and one doubt is enough to ask the CEO.
 */
export function decideDeploy(input: DeployPolicyInput): DeployDecision {
  const refusals: string[] = [];
  let riskClass: ImprovementRiskClass = input.onlyEngineChanges ? 'low' : 'high';
  for (const fix of input.fixes) riskClass = higherRisk(riskClass, fix.riskClass);

  if (!input.onlyEngineChanges) refusals.push('changes made by other people would go live with it');
  if (input.fixes.length === 0) refusals.push('no fix of ours is waiting for this commit');
  if (input.autoDeploy === 'none') {
    refusals.push('every deployment needs approval');
  } else if (!riskIsWithin(riskClass, input.autoDeploy)) {
    refusals.push(`the changes are ${riskClass} risk and the limit is ${input.autoDeploy}`);
  }
  if (input.pausedAreas.length > 0) {
    refusals.push(`autonomous work is stopped in ${input.pausedAreas.join(', ')}`);
  }
  if (input.earlierAttempt) {
    refusals.push(`an earlier attempt at this commit ended as ${input.earlierAttempt}`);
  }
  return { allowed: refusals.length === 0, riskClass, refusals };
}
