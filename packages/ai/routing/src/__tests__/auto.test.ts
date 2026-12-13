import { describe, expect, it } from 'vitest';
import {
  buildEffectiveCapabilityDocument,
  getAllowedModelsForTier,
  getModelMetadataById,
  getRoutingSlotModel,
  getTaskModelForProvider,
  listManagedRoutesForModel,
  requireProviderDefaultModel,
  resolveEffectiveModelPricingForInputTokens,
  type PlatformCapability,
} from '@agiworkforce/types';
import { explainRouteAdmission, resolveAutoRoute, runtimeProfileImplementsTask } from '../auto';
import { modelRegistry } from '@agiworkforce/model-registry';

const FAST_MODEL_ID = getRoutingSlotModel('workhorse_general');
const FLAGSHIP_CODING_MODEL_ID = getRoutingSlotModel('flagship_coding');
const FLAGSHIP_GENERAL_MODEL_ID = getRoutingSlotModel('flagship_general');
const FLAGSHIP_MODEL_IDS = [FLAGSHIP_CODING_MODEL_ID, FLAGSHIP_GENERAL_MODEL_ID];
const CODING_BALANCED_MODEL_ID = getRoutingSlotModel('coding_balanced');
const CODING_ESCALATION_MODEL_ID = getRoutingSlotModel('escalation_coding');
const SEARCH_PREMIUM_MODEL_ID = getRoutingSlotModel('search_premium');
const REASONING_ECONOMY_MODEL_ID = getRoutingSlotModel('reasoning_economy');
const FREE_MODEL_ID = getRoutingSlotModel('free_workhorse');
const REASONING_BALANCED_MODEL_ID = getRoutingSlotModel('reasoning_balanced');
const IMAGE_MODEL_ID = getRoutingSlotModel('image_generation');
const OPENAI_DEFAULT_MODEL_ID = requireProviderDefaultModel('openai');
const OPENAI_FAST_MODEL_ID = getTaskModelForProvider('openai', 'fast_completion');
const OPENAI_CHAT_MODEL_ID = getTaskModelForProvider('openai', 'chat');

if (!OPENAI_FAST_MODEL_ID || !OPENAI_CHAT_MODEL_ID) {
  throw new Error('Canonical OpenAI fast and chat routes must exist');
}

const US_ONLY_EXCLUDED_PROVIDERS: readonly string[] = (
  modelRegistry as unknown as {
    policies: { auto: { providerPolicies: { usOnly: { excludedProviders: string[] } } } };
  }
).policies.auto.providerPolicies.usOnly.excludedProviders;

type AutoTaskType = Parameters<typeof resolveAutoRoute>[0]['taskType'];

const AUTO_TASK_TYPES = Object.keys(
  (modelRegistry as unknown as { policies: { auto: { tasks: Record<string, unknown> } } }).policies
    .auto.tasks,
) as AutoTaskType[];

describe('resolveAutoRoute', () => {
  it.each(['auto', FAST_MODEL_ID])('refuses %s when the account offered no models', (selection) => {
    expect(
      resolveAutoRoute({
        selection,
        taskType: 'simple_chat',
        subscriptionTier: 'max',
        trustMode: 'managed_cloud',
        admittedModelKeys: new Set(),
      }),
    ).toMatchObject({ status: 'unavailable' });
  });

  it('honors the requested economy profile even when the tier allows premium', () => {
    const result = resolveAutoRoute({
      selection: 'auto-economy',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FAST_MODEL_ID,
      requestedProfile: 'economy',
      effectiveProfile: 'economy',
      reason: 'preferred_slot',
    });
  });

  it('single Auto routes a trivial chat to the economy band even on a premium tier', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'simple_chat',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FAST_MODEL_ID,
      requestedProfile: 'economy',
      effectiveProfile: 'economy',
    });
  });

  it('single Auto steps a hard coding task up to the premium band, never a flagship, on max', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      requestedProfile: 'premium',
      effectiveProfile: 'premium',
    });
    expect(FLAGSHIP_MODEL_IDS).not.toContain(CODING_BALANCED_MODEL_ID);
  });

  it('single Auto clamps its computed premium band to the free tier maximum', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'free',
      trustMode: 'managed_cloud',
    });

    // The band is clamped to economy, and the model is the free tier's own
    // slot: `coding_fast` leads the economy band, and the free tier is not
    // granted it.
    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FREE_MODEL_ID,
      requestedProfile: 'premium',
      effectiveProfile: 'economy',
    });
  });

  it('single Auto falls back to the static balanced band for an unmapped task', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'multimodal',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      requestedProfile: 'balanced',
      effectiveProfile: 'balanced',
    });
  });

  it('affordability: a budget that covers the balanced coding slot keeps it', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      budgetRemainingCents: 2.0,
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 1000,
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      effectiveProfile: 'premium',
    });
  });

  it('affordability: keeps falling to a cheaper slot as the budget tightens', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      budgetRemainingCents: 1.0, // premium and balanced routes are unaffordable; escalation fits
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 1000,
    });

    expect(result).toMatchObject({ status: 'selected', modelKey: CODING_ESCALATION_MODEL_ID });
  });

  it('affordability: a nearly-exhausted budget still reaches the workhorse fallback (reservation is the hard gate)', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      budgetRemainingCents: 0.1, // nothing in the premium coding band fits
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 1000,
    });

    expect(result).toMatchObject({ status: 'selected', modelKey: FAST_MODEL_ID });
  });

  it('affordability: no budget signal leaves routing unchanged (bias is a no-op off web)', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      estimatedInputTokens: 1000,
      estimatedOutputTokens: 1000,
    });

    expect(result).toMatchObject({ status: 'selected', modelKey: CODING_BALANCED_MODEL_ID });
  });

  it('affordability: rejects a long request when only its short-context estimate fits', () => {
    const tieredPick = AUTO_TASK_TYPES.flatMap((taskType) => {
      const request = {
        selection: 'auto',
        taskType,
        subscriptionTier: 'premium',
        trustMode: 'managed_cloud',
      } as const;
      const route = resolveAutoRoute(request);
      if (route.status !== 'selected') return [];
      const metadata = getModelMetadataById(route.modelKey);
      const [firstTier] = metadata?.inputTokenPricingTiers ?? [];
      return metadata && firstTier ? [{ request, withoutBudget: route, metadata, firstTier }] : [];
    })[0];
    expect(tieredPick).toBeDefined();
    if (!tieredPick) return;
    const { request, withoutBudget, metadata, firstTier } = tieredPick;

    const inputTokens = firstTier.thresholdTokens + 1;
    const outputTokens = 1_000;
    const shortEstimateCents =
      ((inputTokens * metadata.inputCost + outputTokens * metadata.outputCost) / 1_000_000) * 100;
    const tiered = resolveEffectiveModelPricingForInputTokens(
      metadata,
      new Date('2030-01-01T00:00:00Z'),
      inputTokens,
    );
    const longEstimateCents =
      ((inputTokens * tiered.inputCost + outputTokens * tiered.outputCost) / 1_000_000) * 100;
    expect(longEstimateCents).toBeGreaterThan(shortEstimateCents);

    const withMidpointBudget = resolveAutoRoute({
      ...request,
      estimatedInputTokens: inputTokens,
      estimatedOutputTokens: outputTokens,
      budgetRemainingCents: (shortEstimateCents + longEstimateCents) / 2,
    });
    if (withMidpointBudget.status === 'selected') {
      expect(withMidpointBudget.modelKey).not.toBe(withoutBudget.modelKey);
    } else {
      expect(withMidpointBudget.code).toBe('no_admitted_route');
    }
  });

  it('clamps premium Auto to the tier maximum profile', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'free',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FREE_MODEL_ID,
      requestedProfile: 'premium',
      effectiveProfile: 'economy',
      reason: 'fallback_slot',
    });
  });

  it('never reaches a flagship from the premium coding band, as a pick or a fallback', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      effectiveProfile: 'premium',
    });
    const fallbacks = result.status === 'selected' ? result.fallbacks : [];
    expect(fallbacks.map((entry) => entry.modelKey)).not.toEqual(
      expect.arrayContaining([FLAGSHIP_CODING_MODEL_ID]),
    );
    expect(fallbacks.map((entry) => entry.modelKey)).not.toEqual(
      expect.arrayContaining([FLAGSHIP_GENERAL_MODEL_ID]),
    );
    const sameModel = fallbacks.filter((entry) => entry.modelKey === CODING_BALANCED_MODEL_ID);
    const substitutes = fallbacks.filter((entry) => entry.modelKey !== CODING_BALANCED_MODEL_ID);
    expect(fallbacks.indexOf(substitutes[0]!)).toBe(sameModel.length);
    // A fallback never repeats a provider, so a preferred substitute is offered
    // only when an admitted managed route serves it through a provider neither
    // the selected route nor the model's own fallbacks already use.
    const usedProviders = new Set([
      ...(result.status === 'selected' ? [result.provider] : []),
      ...sameModel.map((entry) => entry.provider),
    ]);
    const request = {
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    } as const;
    const reachableSubstitutes = [CODING_ESCALATION_MODEL_ID].filter((modelKey) =>
      listManagedRoutesForModel(modelKey).some(
        (route) =>
          !usedProviders.has(route.provider) &&
          explainRouteAdmission(route.routeId, { ...request, selection: modelKey }).length === 0,
      ),
    );
    expect(
      substitutes.slice(0, reachableSubstitutes.length).map((entry) => entry.modelKey),
    ).toEqual(reachableSubstitutes);
    expect(new Set(fallbacks.map((entry) => entry.provider)).size).toBe(fallbacks.length);
  });

  it('uses the provider-native premium research route without a duplicate fallback', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'research',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: SEARCH_PREMIUM_MODEL_ID,
    });
    const providers =
      result.status === 'selected'
        ? [result.provider, ...result.fallbacks.map((fallback) => fallback.provider)]
        : [];
    expect(new Set(providers).size).toBe(providers.length);
  });

  it('applies provider-exclusion overlays without hardcoded model substitutions', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'reasoning',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      usOnly: true,
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: getRoutingSlotModel('general_balanced'),
    });
    expect(FLAGSHIP_MODEL_IDS).not.toContain(getRoutingSlotModel('general_balanced'));
    expect(US_ONLY_EXCLUDED_PROVIDERS).not.toContain(
      result.status === 'selected' ? result.provider : '',
    );
  });

  it('gives basic the priced economy pool its subscription buys, not the free pool', () => {
    const args = {
      selection: 'auto-balanced',
      taskType: 'reasoning',
      trustMode: 'managed_cloud',
    } as const;
    const asBasic = resolveAutoRoute({ ...args, subscriptionTier: 'basic' });
    const asFree = resolveAutoRoute({ ...args, subscriptionTier: 'free' });

    expect(asBasic.status).toBe('selected');
    expect(asFree.status).toBe('selected');
    if (asBasic.status !== 'selected' || asFree.status !== 'selected') return;
    expect(asBasic.modelKey).toBe(REASONING_ECONOMY_MODEL_ID);
    expect(asFree.modelKey).toBe(FREE_MODEL_ID);
  });

  it('refuses a retired plan spelling instead of routing it as any tier', () => {
    const args = {
      selection: 'auto-balanced',
      taskType: 'reasoning',
      trustMode: 'managed_cloud',
    } as const;
    for (const subscriptionTier of ['hobby', 'pro_plus', 'max15x']) {
      expect(() => resolveAutoRoute({ ...args, subscriptionTier })).toThrow(
        /not in the billing catalog/,
      );
    }
  });

  it('admits Max 20x exactly like Max for Auto routing', () => {
    const args = {
      selection: 'auto',
      taskType: 'coding',
      trustMode: 'managed_cloud',
    } as const;

    expect(resolveAutoRoute({ ...args, subscriptionTier: 'ultra' })).toEqual(
      resolveAutoRoute({ ...args, subscriptionTier: 'max' }),
    );
  });

  it('routes free-tier reasoning to the free slot, not the economy reasoning slot', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'reasoning',
      subscriptionTier: 'free',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FREE_MODEL_ID,
      effectiveProfile: 'economy',
    });
    expect(FREE_MODEL_ID).not.toBe(REASONING_ECONOMY_MODEL_ID);
  });

  it('never resolves a flagship model for pro or basic (flagship is max/enterprise only)', () => {
    const flagship = new Set(
      getAllowedModelsForTier('flagship_additions').map((id) => id.toLowerCase()),
    );
    expect(flagship.size).toBeGreaterThan(0);
    for (const subscriptionTier of ['premium', 'basic'] as const) {
      for (const selection of ['auto', 'auto-balanced', 'auto-max'] as const) {
        for (const taskType of ['reasoning', 'coding', 'chat'] as const) {
          const result = resolveAutoRoute({
            selection,
            taskType,
            subscriptionTier,
            trustMode: 'managed_cloud',
          });
          if (result.status === 'selected') {
            expect(flagship.has(result.modelKey.toLowerCase())).toBe(false);
            for (const fallback of result.fallbacks ?? []) {
              expect(flagship.has(fallback.modelKey.toLowerCase())).toBe(false);
            }
          }
        }
      }
    }

    const denied = resolveAutoRoute({
      selection: 'auto-max',
      taskType: 'reasoning',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
    });
    expect(denied.status).toBe('unavailable');
  });

  it('ignores a provider overlay when the subscription tier does not permit it', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'reasoning',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      usOnly: true,
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: REASONING_BALANCED_MODEL_ID,
    });
    expect(getModelMetadataById(REASONING_BALANCED_MODEL_ID)?.provider).toBe('qwen');
  });

  it('routes image generation by intrinsic output capability', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'image_generation',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: IMAGE_MODEL_ID,
      harnessId: 'google/media',
    });
  });

  it('falls back from an explicit text model to Auto for a specialist capability when authorized', () => {
    const result = resolveAutoRoute({
      selection: OPENAI_FAST_MODEL_ID,
      taskType: 'image_generation',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'mobile/cloud-chat',
      fallbackToAutoForCapabilityMismatch: true,
    });

    expect(result).toMatchObject({
      status: 'selected',
      requestedSelection: OPENAI_FAST_MODEL_ID,
      modelKey: IMAGE_MODEL_ID,
      harnessId: 'google/media',
      reason: 'capability_fallback',
    });
  });

  it('does not silently replace an explicit model unless capability fallback is authorized', () => {
    const result = resolveAutoRoute({
      selection: OPENAI_FAST_MODEL_ID,
      taskType: 'image_generation',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'mobile/cloud-chat',
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'explicit_model_ineligible',
    });
  });

  it('preserves an explicit eligible model instead of silently switching providers', () => {
    const result = resolveAutoRoute({
      selection: OPENAI_FAST_MODEL_ID,
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: OPENAI_FAST_MODEL_ID,
      reason: 'explicit',
    });
    const fallbacks = result.status === 'selected' ? result.fallbacks : [];
    expect(fallbacks.every((entry) => entry.modelKey === OPENAI_FAST_MODEL_ID)).toBe(true);
  });

  it('fails closed rather than crossing into cloud from a local trust boundary', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'general',
      subscriptionTier: 'premium',
      trustMode: 'local',
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'no_eligible_route',
    });
  });

  it('selects the catalog native-search route when its web-search harness is implemented', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'research',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: SEARCH_PREMIUM_MODEL_ID,
      harnessId: 'google/generate-content',
      reason: 'preferred_slot',
    });
  });

  it('accepts GA models when the calling runtime supports their harness', () => {
    const result = resolveAutoRoute({
      selection: OPENAI_DEFAULT_MODEL_ID,
      taskType: 'reasoning',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: OPENAI_DEFAULT_MODEL_ID,
      reason: 'explicit',
    });
  });

  it('rejects routes whose harness is not executable on the calling runtime', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'image_generation',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      allowedHarnessIds: ['openai/responses', 'anthropic/messages'],
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'no_eligible_route',
    });
    if (result.status === 'unavailable') {
      expect(result.reasons.some((reason) => reason.includes('google/media'))).toBe(true);
    }
  });

  it('does not apply managed subscription clamps to BYOK routing', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'byok',
      trustMode: 'byok',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      effectiveProfile: 'premium',
    });
  });

  it('derives executable harnesses from the calling runtime profile', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'byok',
      trustMode: 'byok',
      runtimeProfileId: 'cli/byok-chat',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      harnessId: 'anthropic/messages',
    });
  });

  it('admits Desktop managed Cloud after the DCL-4 runtime cutover', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'general',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'desktop/cloud-chat',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: OPENAI_CHAT_MODEL_ID,
    });
    const desktopHarnesses = (
      modelRegistry as unknown as {
        runtimeProfiles: Record<string, { allowedHarnessIds: string[] }>;
      }
    ).runtimeProfiles['desktop/cloud-chat']!.allowedHarnessIds;
    expect(desktopHarnesses).toContain(result.status === 'selected' ? result.harnessId : '');
  });

  it('fails closed when the runtime profile trust mode differs from the request', () => {
    const result = resolveAutoRoute({
      selection: 'auto-balanced',
      taskType: 'general',
      subscriptionTier: 'premium',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'cli/byok-chat',
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'runtime_profile_mismatch',
    });
  });

  it('admits server-side web search only for a runtime profile that implements it', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'research',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'web/cloud-chat',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: SEARCH_PREMIUM_MODEL_ID,
      harnessId: 'google/generate-content',
    });
  });

  // Not MiniMax's own endpoint: the legal exclusion refuses it for every managed request.
  it('admits AGI Work when the Web runtime executes platform tool discovery', () => {
    const result = resolveAutoRoute({
      selection: OPENAI_DEFAULT_MODEL_ID,
      taskType: 'agentic',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'web/cloud-chat',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: OPENAI_DEFAULT_MODEL_ID,
    });
  });

  it('admits Mobile research through its verified server-side search path', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'research',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      runtimeProfileId: 'mobile/cloud-chat',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: SEARCH_PREMIUM_MODEL_ID,
      harnessId: 'google/generate-content',
    });
  });

  it('preserves the current route across a task pivot when it remains a preferred slot', () => {
    const result = resolveAutoRoute({
      selection: 'auto-economy',
      taskType: 'coding',
      previousTaskType: 'simple_chat',
      currentModelKey: FAST_MODEL_ID,
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FAST_MODEL_ID,
      reason: 'continuity',
    });
  });

  it('reroutes on a task pivot when the current model is not preferred for the new task', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'research',
      previousTaskType: 'general',
      currentModelKey: OPENAI_CHAT_MODEL_ID,
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: SEARCH_PREMIUM_MODEL_ID,
      reason: 'preferred_slot',
    });
  });
});

describe('resolveAutoRoute session capability admission (capability-handshake integration)', () => {
  function sessionDocument() {
    return buildEffectiveCapabilityDocument({
      sessionId: 'sess_routing',
      version: 'v1#test',
      computedAt: '2026-07-17T00:00:00.000Z',
      layers: {
        model: {
          layer: 'model',
          sourceId: 'models.json@test',
          granted: new Set<PlatformCapability>(['canUseWebSearch', 'canUseDeepResearch']),
        },
        tier: {
          layer: 'tier',
          sourceId: 'tier:pro',
          granted: new Set<PlatformCapability>(['canUseWebSearch']),
        },
        surface: {
          layer: 'surface',
          sourceId: 'surface:web',
          granted: new Set<PlatformCapability>(['canUseWebSearch', 'canUseDeepResearch']),
        },
        settings: {
          layer: 'settings',
          sourceId: 'settings:none-configured',
          granted: new Set<PlatformCapability>(['canUseWebSearch', 'canUseDeepResearch']),
        },
      },
    });
  }

  it('selects normally when the session document grants every mandatory requirement', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      capabilityDocument: sessionDocument(),
      capabilityRequirements: [{ capabilityId: 'canUseWebSearch', strength: 'mandatory' }],
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
      effectiveProfile: 'premium',
    });
  });

  it('refuses the whole resolution when a tier-admissible slot exists but a mandatory capability is session-denied (tier+capability compose)', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      capabilityDocument: sessionDocument(),
      capabilityRequirements: [
        {
          capabilityId: 'canUseDeepResearch',
          strength: 'mandatory',
          reason: 'task requires deep research',
        },
      ],
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'mandatory_capability_unavailable',
      taskType: 'coding',
    });
    if (result.status !== 'unavailable') throw new Error('expected unavailable');
    expect(result.reasons[0]).toContain('canUseDeepResearch');
    expect(result.reasons[0]).toContain('tier');
    expect(result.reasons[0]).toContain('task requires deep research');
  });

  it('fails closed when mandatory requirements are declared without a session document', () => {
    const result = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      capabilityRequirements: [{ capabilityId: 'canUseWebSearch', strength: 'mandatory' }],
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'mandatory_capability_unavailable',
    });
    if (result.status !== 'unavailable') throw new Error('expected unavailable');
    expect(result.reasons[0]).toContain('no session capability document');
  });

  it('never blocks on optional requirements, denied-or-undocumented optionals still select', () => {
    const deniedOptional = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      capabilityDocument: sessionDocument(),
      capabilityRequirements: [{ capabilityId: 'canUseDeepResearch', strength: 'optional' }],
    });
    expect(deniedOptional).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
    });

    const optionalWithoutDocument = resolveAutoRoute({
      selection: 'auto-premium',
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
      capabilityRequirements: [{ capabilityId: 'canUseWebSearch', strength: 'optional' }],
    });
    expect(optionalWithoutDocument).toMatchObject({
      status: 'selected',
      modelKey: CODING_BALANCED_MODEL_ID,
    });
  });
});

describe('resolveAutoRoute tier slot admission', () => {
  it('refuses an explicit flagship selection on tiers whose allowed slots exclude it', () => {
    for (const subscriptionTier of ['free', 'basic', 'premium'] as const) {
      const result = resolveAutoRoute({
        selection: FLAGSHIP_CODING_MODEL_ID,
        taskType: 'coding',
        subscriptionTier,
        trustMode: 'managed_cloud',
      });

      expect(result).toMatchObject({
        status: 'unavailable',
        code: 'explicit_model_ineligible',
      });
    }
  });

  it('still admits the same explicit flagship selection on a tier that allows its slot', () => {
    const result = resolveAutoRoute({
      selection: FLAGSHIP_CODING_MODEL_ID,
      taskType: 'coding',
      subscriptionTier: 'max',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'selected',
      modelKey: FLAGSHIP_CODING_MODEL_ID,
      reason: 'explicit',
    });
  });

  it('refuses an explicit paid-slot selection for a free tier', () => {
    const result = resolveAutoRoute({
      selection: CODING_BALANCED_MODEL_ID,
      taskType: 'coding',
      subscriptionTier: 'free',
      trustMode: 'managed_cloud',
    });

    expect(result).toMatchObject({
      status: 'unavailable',
      code: 'explicit_model_ineligible',
    });
  });

  it('does not carry a tier-ineligible current model through continuity', () => {
    const result = resolveAutoRoute({
      selection: 'auto',
      taskType: 'coding',
      subscriptionTier: 'free',
      trustMode: 'managed_cloud',
      currentModelKey: FLAGSHIP_CODING_MODEL_ID,
      previousTaskType: 'coding',
    });

    expect(result).toMatchObject({ status: 'selected' });
    expect(result).not.toMatchObject({ modelKey: FLAGSHIP_CODING_MODEL_ID });
    expect(result).not.toMatchObject({ reason: 'continuity' });
  });
});

describe('runtimeProfileImplementsTask', () => {
  it('reports computer use as served only by a runtime that implements it', () => {
    expect(runtimeProfileImplementsTask('web/cloud-chat', 'computer-use')).toBe(false);
    expect(runtimeProfileImplementsTask('chrome/managed-browser-task', 'computer-use')).toBe(true);
  });

  it('serves every task whose harness features the runtime implements', () => {
    expect(runtimeProfileImplementsTask('web/cloud-chat', 'general')).toBe(true);
    expect(runtimeProfileImplementsTask('web/cloud-chat', 'agentic')).toBe(true);
  });

  it('serves nothing for an unknown runtime profile', () => {
    expect(runtimeProfileImplementsTask('unknown/profile', 'general')).toBe(false);
  });
});

describe('resolveAutoRoute plan admission for models in no tier-gated slot', () => {
  const autoPolicy = (
    modelRegistry as unknown as {
      policies: {
        auto: {
          tierAllowedSlots: Record<string, readonly string[]>;
          slots: Record<string, { modelKey: string }>;
        };
      };
    }
  ).policies.auto;
  const gatedSlotModels = new Set(
    Object.values(autoPolicy.tierAllowedSlots)
      .flat()
      .map((slotId) => autoPolicy.slots[slotId]?.modelKey),
  );
  const PLANS = ['free', 'basic', 'premium', 'max'] as const;
  const TABLE_FLOORS = [
    { table: 'economy', floor: 'basic' },
    { table: 'premium_additions', floor: 'premium' },
    { table: 'flagship_additions', floor: 'max' },
  ] as const;
  const slotlessNamedModels = TABLE_FLOORS.flatMap(({ table, floor }) =>
    getAllowedModelsForTier(table)
      .filter((modelKey) => !gatedSlotModels.has(modelKey))
      .filter(
        (modelKey) =>
          resolveAutoRoute({
            selection: modelKey,
            taskType: 'general',
            subscriptionTier: 'max',
            trustMode: 'managed_cloud',
          }).status === 'selected',
      )
      .map((modelKey) => ({ modelKey, floor })),
  );

  it('has Max-only and Premium-only models outside every tier-gated slot to judge', () => {
    expect(slotlessNamedModels.some(({ floor }) => floor === 'max')).toBe(true);
    expect(slotlessNamedModels.some(({ floor }) => floor === 'premium')).toBe(true);
  });

  it('refuses a tier-table model in no slot below its plan on managed cloud', () => {
    for (const { modelKey, floor } of slotlessNamedModels) {
      for (const subscriptionTier of PLANS) {
        const result = resolveAutoRoute({
          selection: modelKey,
          taskType: 'general',
          subscriptionTier,
          trustMode: 'managed_cloud',
        });
        if (PLANS.indexOf(subscriptionTier) < PLANS.indexOf(floor)) {
          expect(result, `${modelKey} on ${subscriptionTier}`).toMatchObject({
            status: 'unavailable',
            code: 'explicit_model_ineligible',
          });
          expect(result.status === 'unavailable' && result.reasons).toContain(
            `model ${modelKey} is not included in plan ${subscriptionTier} on managed cloud`,
          );
        } else {
          expect(result, `${modelKey} on ${subscriptionTier}`).toMatchObject({
            status: 'selected',
            modelKey,
            reason: 'explicit',
          });
        }
      }
    }
  });

  it('keeps a tier-table model in no slot open to every plan on a customer key', () => {
    for (const { modelKey } of slotlessNamedModels) {
      const atMax = resolveAutoRoute({
        selection: modelKey,
        taskType: 'general',
        subscriptionTier: 'max',
        trustMode: 'byok',
      });
      if (atMax.status !== 'selected') continue;
      expect(
        resolveAutoRoute({
          selection: modelKey,
          taskType: 'general',
          subscriptionTier: 'free',
          trustMode: 'byok',
        }),
        modelKey,
      ).toMatchObject({ status: 'selected', modelKey, reason: 'explicit' });
    }
  });

  it('does not continue a conversation on a tier-table model in no slot below its plan', () => {
    for (const { modelKey, floor } of slotlessNamedModels) {
      for (const subscriptionTier of PLANS.slice(0, PLANS.indexOf(floor))) {
        const result = resolveAutoRoute({
          selection: 'auto',
          taskType: 'simple_chat',
          subscriptionTier,
          trustMode: 'managed_cloud',
          currentModelKey: modelKey,
          previousTaskType: 'simple_chat',
        });
        expect(result, `${modelKey} on ${subscriptionTier}`).not.toMatchObject({
          modelKey,
          reason: 'continuity',
        });
      }
    }
  });
});
