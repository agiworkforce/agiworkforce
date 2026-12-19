import { describe, expect, it } from 'vitest';

import {
  CLOUD_COMPUTER_FLAG_KEY,
  cloudComputerAllowed,
  cloudComputerFlagDefinition,
} from '../cloud-computer';
import type { FlagEvaluation } from '../evaluate-flags';
import { FlagDefinitionInputSchema } from '../flag-definition';

function evaluation(
  variant: string,
  reason: FlagEvaluation['reason'],
): Record<string, FlagEvaluation> {
  return {
    [CLOUD_COMPUTER_FLAG_KEY]: {
      key: CLOUD_COMPUTER_FLAG_KEY,
      variant,
      enabled: variant !== 'off',
      reason,
      ruleId: null,
      version: 1,
    },
  };
}

describe('the cloud computer flag', () => {
  it('is off by default for everyone', () => {
    const definition = cloudComputerFlagDefinition();
    expect(definition.defaultVariant).toBe('off');
    expect(definition.rules).toEqual([]);
    expect(FlagDefinitionInputSchema.safeParse(definition).success).toBe(true);
  });

  it('admits only a user override of on, on Max or Ultra', () => {
    expect(
      cloudComputerAllowed({ evaluations: evaluation('on', 'user_override'), planTier: 'max' }),
    ).toBe(true);
    expect(
      cloudComputerAllowed({ evaluations: evaluation('on', 'user_override'), planTier: 'ultra' }),
    ).toBe(true);
    expect(cloudComputerAllowed({ evaluations: evaluation('on', 'rule'), planTier: 'max' })).toBe(
      false,
    );
    expect(
      cloudComputerAllowed({
        evaluations: evaluation('on', 'workspace_override'),
        planTier: 'max',
      }),
    ).toBe(false);
    expect(cloudComputerAllowed({ evaluations: {}, planTier: 'max' })).toBe(false);
  });

  it('never admits a Free, Premium, Local or BYOK plan, even with the override', () => {
    for (const plan of ['free', 'premium', 'basic', 'local-only', 'byok', null]) {
      expect(
        cloudComputerAllowed({ evaluations: evaluation('on', 'user_override'), planTier: plan }),
        String(plan),
      ).toBe(false);
    }
  });
});
