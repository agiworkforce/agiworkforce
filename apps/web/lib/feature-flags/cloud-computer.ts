import { canUseCloudComputer } from '@agiworkforce/types';

import type { FlagEvaluation } from './evaluate-flags';
import { FLAG_OFF_VARIANT, FLAG_ON_VARIANT, type FlagDefinitionInput } from './flag-definition';

export const CLOUD_COMPUTER_FLAG_KEY = 'computer.agent_home';

export const CLOUD_COMPUTER_DESCRIPTION =
  'A user override of on lets that one account run an agent on its own cloud computer. It stays off for everyone else until launch.';

const CLOUD_COMPUTER_OWNER = 'agents';

// Only an override naming the account admits it while the feature is closed: a
// default, a rule or a workspace override that serves `on` admits nobody.
export function cloudComputerFlagOn(
  evaluations: Readonly<Record<string, FlagEvaluation>>,
): boolean {
  const evaluation = evaluations[CLOUD_COMPUTER_FLAG_KEY];
  return evaluation?.variant === FLAG_ON_VARIANT && evaluation.reason === 'user_override';
}

/** The flag and the plan both have to allow it; a Free, Local or BYOK plan never does. */
export function cloudComputerAllowed(input: {
  evaluations: Readonly<Record<string, FlagEvaluation>>;
  planTier: string | null | undefined;
}): boolean {
  return cloudComputerFlagOn(input.evaluations) && canUseCloudComputer(input.planTier);
}

export function cloudComputerFlagDefinition(): FlagDefinitionInput {
  return {
    key: CLOUD_COMPUTER_FLAG_KEY,
    description: CLOUD_COMPUTER_DESCRIPTION,
    killSwitch: false,
    variants: [FLAG_ON_VARIANT, FLAG_OFF_VARIANT],
    defaultVariant: FLAG_OFF_VARIANT,
    rules: [],
    expiresAt: null,
    maturity: 'general_availability',
    owner: CLOUD_COMPUTER_OWNER,
  };
}
