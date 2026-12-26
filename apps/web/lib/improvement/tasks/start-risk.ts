import {
  assessChangeRisk,
  higherRisk,
  type ImprovementRiskAssessment,
  type ImprovementRiskClass,
} from '@agiworkforce/cloud-contracts/improvement-risk';

export interface StartRiskInput {
  readonly kind: string;
  readonly surfaces: readonly string[];
  readonly likelyFiles: readonly string[];
  readonly riskClass: ImprovementRiskClass | null;
}

/**
 * How risky a fix looks before it is written: from the files the investigation named and
 * the kind of problem, and never lower than what is already stored for it.
 */
export function assessStart(input: StartRiskInput): ImprovementRiskAssessment {
  const assessed = assessChangeRisk({
    files: input.likelyFiles,
    issueKind: input.kind,
    surfaces: input.surfaces,
  });
  return {
    ...assessed,
    riskClass: input.riskClass
      ? higherRisk(assessed.riskClass, input.riskClass)
      : assessed.riskClass,
  };
}
