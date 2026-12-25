import { describe, expect, it } from 'vitest';
import { canUseBillingPlanCapability } from '../billing-catalog';
import { modelRegistry } from '@agiworkforce/model-registry';
import {
  TIER_POLICIES,
  findRoutingSlotModel,
  getModelMetadataById,
  getRoutingSlotModel,
  getTierPolicy,
  getVoiceLiveBackendModel,
  type TierCapBehavior,
  type TierPolicy,
} from '../model-catalog';

describe('TIER_POLICIES, Free chat tier', () => {
  const policy = getTierPolicy('free');

  it('does not publish the private dynamic usage ceiling', () => {
    expect(policy.tokenCapPerMonth).toBeNull();
    expect(policy.messagesPerDayCap).toBeNull();
    expect(policy.capBehavior).toBeUndefined();
  });

  it('exposes the workhorse and voice slots, no escalation/reasoning/image', () => {
    expect(policy.allowedSlots).toEqual([
      'workhorse_general',
      'voice_transcription',
      'voice_live',
      'voice_live_backend_free',
      'voice_rewrite',
    ]);
  });

  it('blocks all media generation', () => {
    expect(policy.allowMediaGeneration).toBe(false);
    expect(policy.allowImageGeneration).toBe(false);
    expect(policy.allowVideoGeneration).toBe(false);
  });

  it('allows free chat tools, but not dev-level computer use', () => {
    expect(policy.allowToolUse).toBe(true);
    expect(policy.allowSearch).toBe(true);
    expect(policy.allowComputerUse).toBe(false);
    expect(policy.allowManualSelection).toBe(false);
    expect(policy.manualModelSelection).toBe(false);
  });

  it('delegates free live voice to the cheaper backend and paid plans to the balanced one', () => {
    const free = getModelMetadataById(getVoiceLiveBackendModel('free'));
    const paid = getModelMetadataById(getVoiceLiveBackendModel('premium'));
    expect(getVoiceLiveBackendModel('free')).toBe(getRoutingSlotModel('voice_live_backend_free'));
    expect(getVoiceLiveBackendModel('basic')).toBe(getRoutingSlotModel('voice_live_backend'));
    expect(getVoiceLiveBackendModel('premium')).toBe(getRoutingSlotModel('voice_live_backend'));
    expect(getVoiceLiveBackendModel('max')).toBe(getRoutingSlotModel('voice_live_backend'));
    expect(getVoiceLiveBackendModel('enterprise')).toBe(getRoutingSlotModel('voice_live_backend'));
    expect(free?.provider).toBe('openai');
    expect(free?.endpoints).toContain('v1/responses');
    expect(free!.inputCost).toBeLessThan(paid!.inputCost);
    expect(free!.outputCost).toBeLessThan(paid!.outputCost);
  });

  it('allows voice while keeping Deep Research paid', () => {
    expect(policy.allowVoice).toBe(true);
    expect(policy.allowedSlots).toContain('voice_transcription');
    expect(policy.allowedSlots).toContain('voice_rewrite');
    expect(canUseBillingPlanCapability('free', 'deep_research')).toBe(false);
  });
});

describe('TIER_POLICIES, Premium tier compatibility policy', () => {
  const policy = getTierPolicy('premium');

  it('caps monthly text tokens at 40M', () => {
    expect(policy.tokenCapPerMonth).toBe(40_000_000);
  });

  it('exposes Auto + manual via Advanced-mode toggle (auto_plus_manual)', () => {
    expect(policy.surfacedUx).toBe('auto_plus_manual');
  });

  it('flips manualModelSelection true on both legacy and aliased fields', () => {
    expect(policy.manualModelSelection).toBe(true);
    expect(policy.allowManualSelection).toBe(true);
  });

  it('exposes Pool B workhorse + Premium `*_pro` slots + image_generation', () => {
    expect(policy.allowedSlots).toContain('workhorse_general');
    expect(policy.allowedSlots).toContain('general_balanced_pro');
    expect(policy.allowedSlots).toContain('coding_premium_pro');
    expect(policy.allowedSlots).toContain('reasoning_premium_pro');
    expect(policy.allowedSlots).toContain('multimodal_pro');
    expect(policy.allowedSlots).toContain('long_context_pro');
    expect(policy.allowedSlots).toContain('image_generation');
  });

  it('exposes browser_dom + computer_use (light) + search slots', () => {
    expect(policy.allowedSlots).toContain('browser_dom');
    expect(policy.allowedSlots).toContain('computer_use');
    expect(policy.allowedSlots).toContain('search_fast');
    expect(policy.allowedSlots).toContain('search_premium');
  });

  it('does NOT expose Hobby-pool or pre-spec slots that moved away in Task #16', () => {
    expect(policy.allowedSlots).not.toContain('general_fast');
    expect(policy.allowedSlots).not.toContain('general_balanced');
    expect(policy.allowedSlots).not.toContain('coding_fast');
    expect(policy.allowedSlots).not.toContain('coding_premium');
    expect(policy.allowedSlots).not.toContain('reasoning_premium');
    expect(policy.allowedSlots).not.toContain('creative_writing');
    expect(policy.allowedSlots).not.toContain('creative_writing_premium');
    expect(policy.allowedSlots).not.toContain('vision_fast');
    expect(policy.allowedSlots).not.toContain('vision_premium');
    expect(policy.allowedSlots).not.toContain('computer_use_premium');
  });

  it('blocks video generation (Premium+ unlock per spec §3)', () => {
    expect(policy.allowVideoGeneration).toBe(false);
  });

  it('permits image generation (no per-image cap; debits 10M-token bucket)', () => {
    expect(policy.allowMediaGeneration).toBe(true);
    expect(policy.allowImageGeneration).toBe(true);
    expect(policy.imageQuotaPerMonth).toBeNull();
    expect(policy.imageSyntheticTokenCost).toBe(50_000);
  });

  it('elevates tool use to unlimited per Round 16 tool-tier ladder', () => {
    expect(policy.allowToolUse).toBe('unlimited');
  });

  it('warns at 80% and hard-caps at 100% with no grace overage', () => {
    const cap = policy.capBehavior as TierCapBehavior;
    expect(cap.warnAt).toBe(0.8);
    expect(cap.downgradeAt).toBe(1.0);
    expect(cap.hardCapAt).toBe(1.0);
  });

  it('exposes managed_cloud + BYOK provider surfaces (no local at Premium)', () => {
    expect(policy.allowedProviderSurfaces).toEqual(['managed_cloud', 'byok']);
  });

  it('permits browser DOM, computer use, and search at the policy-flag level', () => {
    expect(policy.allowBrowserDom).toBe(true);
    expect(policy.allowComputerUse).toBe(true);
    expect(policy.allowSearch).toBe(true);
  });

  it('freezes the Premium policy object (Vercel server-no-shared-module-state)', () => {
    expect(Object.isFrozen(policy)).toBe(true);
    expect(Object.isFrozen(policy.allowedSlots)).toBe(true);
    expect(Object.isFrozen(policy.allowedProviderSurfaces)).toBe(true);
    expect(Object.isFrozen(policy.capBehavior)).toBe(true);
  });

  it('throws when a caller tries to mutate the Premium policy in strict mode', () => {
    'use strict';
    expect(() => {
      (policy as { tokenCapPerMonth: number }).tokenCapPerMonth = 1;
    }).toThrow();
  });

  it('throws when a caller tries to mutate the Premium allowedSlots array', () => {
    'use strict';
    expect(() => {
      (policy.allowedSlots as string[]).push('rogue_slot');
    }).toThrow();
  });
});

describe('TIER_POLICIES, freeze guarantees (Vercel server-no-shared-module-state)', () => {
  it('freezes the registry root', () => {
    expect(Object.isFrozen(TIER_POLICIES)).toBe(true);
  });

  it('freezes each tier policy object', () => {
    for (const policy of Object.values(TIER_POLICIES)) {
      expect(Object.isFrozen(policy)).toBe(true);
    }
  });

  it('freezes each tier capBehavior object', () => {
    const free = TIER_POLICIES.free;
    const pro = TIER_POLICIES.premium;
    expect(free.capBehavior).toBeUndefined();
    expect(Object.isFrozen(pro.capBehavior)).toBe(true);
  });

  it('freezes the allowedSlots array on every tier so concurrent renders cannot mutate it', () => {
    for (const policy of Object.values(TIER_POLICIES)) {
      expect(Object.isFrozen(policy.allowedSlots)).toBe(true);
    }
  });

  it('throws when a caller tries to mutate a tier policy in strict mode', () => {
    'use strict';
    const free = TIER_POLICIES.free;
    expect(() => {
      (free as { tokenCapPerMonth: number }).tokenCapPerMonth = 999_999;
    }).toThrow();
  });

  it('throws when a caller tries to mutate the allowedSlots array', () => {
    'use strict';
    const pro = TIER_POLICIES.premium;
    expect(() => {
      (pro.allowedSlots as string[]).push('rogue_slot');
    }).toThrow();
  });
});

describe('getTierPolicy, public getter', () => {
  it('returns the same Free policy reference on repeated calls (no per-call allocation)', () => {
    expect(getTierPolicy('free')).toBe(TIER_POLICIES.free);
    expect(getTierPolicy('free')).toBe(getTierPolicy('free'));
  });

  it('returns the same Premium policy reference on repeated calls', () => {
    expect(getTierPolicy('premium')).toBe(TIER_POLICIES.premium);
  });

  it('maps both Max subscription products to the capped Max policy', () => {
    expect(getTierPolicy('max')).toBe(TIER_POLICIES.max);
    expect(getTierPolicy('ultra')).toBe(TIER_POLICIES.max);
  });

  it('falls back to Free when there is no tier, and refuses one it does not know', () => {
    expect(() => getTierPolicy('unknown-tier')).toThrow(/not in the billing catalog/);
    expect(getTierPolicy(null)).toBe(TIER_POLICIES.free);
    expect(getTierPolicy(undefined)).toBe(TIER_POLICIES.free);
    expect(getTierPolicy('')).toBe(TIER_POLICIES.free);
  });

  it('matches the documented Free tier shape', () => {
    expect(getTierPolicy('free')).toMatchObject<Partial<TierPolicy>>({
      tier: 'free',
      tokenCapPerMonth: null,
      messagesPerDayCap: null,
      allowedSlots: [
        'workhorse_general',
        'voice_transcription',
        'voice_live',
        'voice_live_backend_free',
        'voice_rewrite',
      ],
      allowMediaGeneration: false,
      allowImageGeneration: false,
      allowVideoGeneration: false,
      allowToolUse: true,
      allowSearch: true,
      allowVoice: true,
      allowComputerUse: false,
      allowManualSelection: false,
      manualModelSelection: false,
      surfacedUx: 'auto_only',
    });
  });

  it('an absent tier gets the Free tier shape', () => {
    expect(getTierPolicy(undefined)).toMatchObject<Partial<TierPolicy>>({
      tier: 'free',
      tokenCapPerMonth: null,
      allowedSlots: [
        'workhorse_general',
        'voice_transcription',
        'voice_live',
        'voice_live_backend_free',
        'voice_rewrite',
      ],
      allowMediaGeneration: false,
      allowManualSelection: false,
      manualModelSelection: false,
      surfacedUx: 'auto_only',
    });
  });
});

describe('Task #26, TierPolicy declaration consolidation', () => {
  it('exposes the Advanced-mode manual picker for Premium on both legacy and aliased fields', () => {
    expect(getTierPolicy('premium').manualModelSelection).toBe(true);
    expect(getTierPolicy('premium').allowManualSelection).toBe(true);
  });

  it('keeps Free Auto-only while basic gets the pro policy (2026-07-16 ladder)', () => {
    expect(getTierPolicy('free').manualModelSelection).toBe(false);
    expect(getTierPolicy('free').allowManualSelection).toBe(false);
    for (const alias of ['basic']) {
      expect(getTierPolicy(alias).tier).toBe('premium');
      expect(getTierPolicy(alias).manualModelSelection).toBe(true);
      expect(getTierPolicy(alias).allowManualSelection).toBe(true);
    }
  });
});

describe('routing slots nothing serves', () => {
  const unavailable = Object.keys(modelRegistry.policies.auto.unavailableSlots) as Array<
    keyof typeof modelRegistry.policies.auto.unavailableSlots
  >;

  it('answers null for an empty slot and the model for a served one', () => {
    for (const slot of unavailable) expect(findRoutingSlotModel(slot)).toBeNull();
    expect(findRoutingSlotModel('image_generation')).toBe(getRoutingSlotModel('image_generation'));
  });

  it('never lists an empty slot in a plan', () => {
    for (const policy of Object.values(TIER_POLICIES)) {
      for (const slot of unavailable) expect(policy.allowedSlots).not.toContain(slot);
    }
  });
});
