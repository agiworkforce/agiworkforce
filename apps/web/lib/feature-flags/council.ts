import type { FlagEvaluation } from './evaluate-flags';
import { FLAG_OFF_VARIANT, FLAG_ON_VARIANT, type FlagDefinitionInput } from './flag-definition';

export const COUNCIL_RELEASE_FLAG_KEY = 'council.release';

export const COUNCIL_RELEASE_DESCRIPTION =
  'Council is on without this flag. Rules, a percentage or an override of off narrow who may start one; a default of off closes it to everyone no rule or override admits. Archiving the flag opens Council again to every plan that includes it.';

const COUNCIL_OWNER = 'agents';

// Council ships on, so an absent flag is released. A flag that exists admits
// only the subjects it serves `on`.
export function councilReleased(evaluations: Readonly<Record<string, FlagEvaluation>>): boolean {
  const evaluation = evaluations[COUNCIL_RELEASE_FLAG_KEY];
  return evaluation === undefined || evaluation.variant === FLAG_ON_VARIANT;
}

/** Created on, so narrowing one account does not close Council for the rest. */
export function councilReleaseDefinition(): FlagDefinitionInput {
  return {
    key: COUNCIL_RELEASE_FLAG_KEY,
    description: COUNCIL_RELEASE_DESCRIPTION,
    killSwitch: false,
    variants: [FLAG_ON_VARIANT, FLAG_OFF_VARIANT],
    defaultVariant: FLAG_ON_VARIANT,
    rules: [],
    expiresAt: null,
    maturity: 'general_availability',
    owner: COUNCIL_OWNER,
  };
}
