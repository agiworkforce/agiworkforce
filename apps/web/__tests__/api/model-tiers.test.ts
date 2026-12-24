import { describe, expect, it } from 'vitest';
import {
  getAllowedModelsForTier,
  getDefaultModelFor,
  getMinimumRequiredTier,
  getRoutingSlotModel,
  resolveModelFamilySlot,
} from '@agiworkforce/types';

import { canAccessModel } from '@/lib/model-tiers';
import { FREE_TRIAL_MODELS } from '@/lib/free-trial-config';

const ECONOMY_MODELS = getAllowedModelsForTier('economy');
const PREMIUM_MODELS = getAllowedModelsForTier('premium_additions');
const MAX_MODELS = getAllowedModelsForTier('flagship_additions');

describe('shared subscription model gate', () => {
  it('grants Free exactly the FREE_TRIAL_MODELS roster and nothing above it', () => {
    expect(FREE_TRIAL_MODELS.length).toBeGreaterThan(0);

    const freeRoster = new Set(FREE_TRIAL_MODELS);
    for (const model of FREE_TRIAL_MODELS) {
      expect(canAccessModel(model, 'free')).toBe(true);
    }
    for (const model of [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS]) {
      if (freeRoster.has(model)) continue;
      expect(canAccessModel(model, 'free')).toBe(false);
    }
  });

  // Owner decision 2026-12-01: Free is the fast OpenAI, fast Anthropic and fast
  // Qwen models; the last two are picks only.
  it('gives Free the fast OpenAI, Anthropic and Qwen models, with Auto still on the fast OpenAI one', () => {
    const fastOpenAI = resolveModelFamilySlot('openai/gpt-fast');
    const fastAnthropic = getRoutingSlotModel('fast_anthropic');
    const fastQwen = getRoutingSlotModel('fast_qwen');
    expect([...FREE_TRIAL_MODELS].sort()).toEqual([fastOpenAI, fastAnthropic, fastQwen].sort());
    for (const model of [fastOpenAI, fastAnthropic, fastQwen]) {
      expect(canAccessModel(model, 'free')).toBe(true);
      expect(getMinimumRequiredTier(model)).toBe('free');
    }
    expect(getDefaultModelFor('free', 'chat')).toBe(fastOpenAI);
  });

  it('fails closed for local-only, BYOK and no tier, and refuses an unrecognized one loudly', () => {
    for (const tier of ['local-only', 'byok', '']) {
      for (const model of [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS]) {
        expect(canAccessModel(model, tier)).toBe(false);
      }
    }
    for (const tier of ['unknown-tier', 'hobby', 'max_plus']) {
      expect(() => canAccessModel(ECONOMY_MODELS[0]!, tier), tier).toThrow(
        /not in the billing catalog/,
      );
    }
  });

  it('still recognizes Free through case and whitespace normalization', () => {
    for (const tier of ['FREE', ' free ', 'Free']) {
      expect(canAccessModel(FREE_TRIAL_MODELS[0]!, tier)).toBe(true);
    }
  });

  it('gives an account still on the removed Basic plan exactly what Free may use', () => {
    for (const model of [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS]) {
      expect(canAccessModel(model, 'basic'), model).toBe(canAccessModel(model, 'free'));
    }
    expect(canAccessModel('auto-economy', 'basic')).toBe(false);
  });

  it('gives Premium the inherited economy and Premium rosters, but not Max', () => {
    for (const model of [...ECONOMY_MODELS, ...PREMIUM_MODELS]) {
      expect(canAccessModel(model, 'premium')).toBe(true);
    }
    for (const model of MAX_MODELS) {
      expect(canAccessModel(model, 'premium')).toBe(false);
    }
  });

  it('gives Max, Ultra, and Enterprise the same full model roster', () => {
    for (const model of [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS]) {
      expect(canAccessModel(model, 'max')).toBe(true);
      expect(canAccessModel(model, 'ultra')).toBe(true);
      expect(canAccessModel(model, 'enterprise')).toBe(true);
    }
  });

  it('accepts Auto routing only for paid tiers', () => {
    expect(canAccessModel('auto-economy', 'premium')).toBe(true);
    expect(canAccessModel('auto-balanced', 'premium')).toBe(true);
    expect(canAccessModel('auto-premium', 'max')).toBe(true);
    expect(canAccessModel('auto-economy', 'free')).toBe(false);
  });

  it('normalizes case and denies unknown model IDs', () => {
    const economyModel = ECONOMY_MODELS[0]!;
    expect(canAccessModel(economyModel.toUpperCase(), 'PREMIUM')).toBe(true);
    expect(canAccessModel('nonexistent-model-xyz', 'max')).toBe(false);
  });
});

/**
 * The plan strings above are not all of them. `team` and `ultra` are real
 * plans a customer can buy and are what the billing tables actually store, and
 * neither had ever been asserted here: the suite covered `max_plus` but not
 * `ultra`, and never named `team` at all.
 *
 * That matters because the gate reaches them by folding, `team` onto Premium and
 * `ultra` onto Max, and a fold is exactly the kind of thing that is correct
 * until someone edits the normalizer. These assert the plans as the strings
 * they are stored as, so a change to the fold has to be deliberate.
 */
describe('every plan a customer can actually buy', () => {
  const PAID_ROSTER: Readonly<Record<string, readonly string[]>> = {
    premium: [...ECONOMY_MODELS, ...PREMIUM_MODELS],
    team: [...ECONOMY_MODELS, ...PREMIUM_MODELS],
    max: [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS],
    ultra: [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS],
    enterprise: [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS],
  };
  const EVERY_MODEL = [...ECONOMY_MODELS, ...PREMIUM_MODELS, ...MAX_MODELS];

  it.each(Object.keys(PAID_ROSTER))('gives %s exactly its roster', (plan) => {
    const allowed = new Set(PAID_ROSTER[plan]!);
    for (const model of EVERY_MODEL) {
      expect({ plan, model, allowed: canAccessModel(model, plan) }).toEqual({
        plan,
        model,
        allowed: allowed.has(model),
      });
    }
  });

  it('gives Team what Premium has, and no flagship model', () => {
    expect(PREMIUM_MODELS.length).toBeGreaterThan(0);
    expect(MAX_MODELS.length).toBeGreaterThan(0);
    for (const model of PREMIUM_MODELS) expect(canAccessModel(model, 'team')).toBe(true);
    for (const model of MAX_MODELS) expect(canAccessModel(model, 'team')).toBe(false);
  });

  it('gives Ultra everything Max has, under the name billing stores', () => {
    for (const model of EVERY_MODEL) {
      expect(canAccessModel(model, 'ultra')).toBe(canAccessModel(model, 'max'));
    }
  });

  it('never grants a paid plan a model Free cannot reach without naming it', () => {
    // Absence from the tables must not be broader than presence in them, the
    // inversion that once made unnamed models selectable on Free.
    for (const model of FREE_TRIAL_MODELS) {
      expect(canAccessModel(model, 'premium')).toBe(true);
    }
  });
});
