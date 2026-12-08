import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { FlagEvaluation } from '@/lib/feature-flags/evaluate-flags';
import { FlagDefinitionInputSchema } from '@/lib/feature-flags/flag-definition';
import { clientVisibleFlags } from '@/lib/feature-flags/routing-flags';

import {
  ADS_FLAG_KEYS,
  ADS_HOLDOUT_FLAG_KEY,
  ADS_STANDING_OVERRIDE_KEYS,
  adsFlagDefinition,
  adsFlagOn,
} from '../flags';

function evaluation(key: string, variant: 'on' | 'off'): FlagEvaluation {
  return { key, variant, enabled: variant === 'on', reason: 'rule', ruleId: null, version: 1 };
}

describe('the ads switches', () => {
  it.each(Object.values(ADS_FLAG_KEYS))(
    '%s is created closed, with no rule, and is a valid flag',
    (key) => {
      const definition = adsFlagDefinition(key);

      expect(FlagDefinitionInputSchema.safeParse(definition).success).toBe(true);
      expect(definition.defaultVariant).toBe('off');
      expect(definition.rules).toEqual([]);
      expect(definition.killSwitch).toBe(false);
    },
  );

  it('reads an absent or off switch as closed', () => {
    expect(adsFlagOn({}, ADS_FLAG_KEYS.serving)).toBe(false);
    expect(
      adsFlagOn(
        { [ADS_FLAG_KEYS.serving]: evaluation('ads.serving', 'off') },
        ADS_FLAG_KEYS.serving,
      ),
    ).toBe(false);
    expect(
      adsFlagOn(
        { [ADS_FLAG_KEYS.serving]: evaluation('ads.serving', 'on') },
        ADS_FLAG_KEYS.serving,
      ),
    ).toBe(true);
  });

  it('lets an operator open every switch for one test account', () => {
    expect([...ADS_STANDING_OVERRIDE_KEYS].sort()).toEqual(Object.values(ADS_FLAG_KEYS).sort());
  });

  it('shows a client the master switch and nothing else', () => {
    const everything = Object.fromEntries(
      [...Object.values(ADS_FLAG_KEYS), ADS_HOLDOUT_FLAG_KEY].map((key) => [
        key,
        evaluation(key, 'on'),
      ]),
    );

    const visible = clientVisibleFlags(everything);

    expect(Object.keys(visible.enabled)).toEqual([ADS_FLAG_KEYS.serving]);
    expect(Object.keys(visible.variants)).toEqual([ADS_FLAG_KEYS.serving]);
  });
});
