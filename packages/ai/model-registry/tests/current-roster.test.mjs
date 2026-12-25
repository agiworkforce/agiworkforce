import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..', '..');
const registry = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'generated', 'registry.json'), 'utf8'),
);
const curation = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'catalog', 'models.curation.json'), 'utf8'),
);
const retiredModels = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'catalog', 'retired-models.json'), 'utf8'),
);
const compatibility = JSON.parse(
  fs.readFileSync(
    path.join(REPO_ROOT, 'packages', 'contracts', 'types', 'src', 'models.json'),
    'utf8',
  ),
);
const skillSpectorOpenAIRegistry = fs.readFileSync(
  path.join(
    REPO_ROOT,
    'tools',
    'skill-vetting',
    'src',
    'skillspector',
    'providers',
    'openai',
    'model_registry.yaml',
  ),
  'utf8',
);

const openAIProvider = compatibility.providers.openai;
const currentOpenAI = {
  frontier: {
    modelKey: openAIProvider.defaultModel,
  },
  balanced: {
    modelKey: openAIProvider.taskRouting.chat,
  },
  economy: {
    modelKey: openAIProvider.taskRouting.fast_completion,
  },
};
const currentOpenAIKeys = new Set(Object.values(currentOpenAI).map(({ modelKey }) => modelKey));

const anthropicProvider = compatibility.providers.anthropic;
const anthropicStandardModelKey = anthropicProvider.defaultModel;
const anthropicComplexModelKey = anthropicProvider.taskRouting.complex_reasoning;
const anthropicPremiumModelKey = registry.policies.auto.slots.flagship_coding.modelKey;
const currentAnthropic = {
  [anthropicComplexModelKey]: {
    input: 8,
    cacheRead: curation.models[anthropicComplexModelKey].costOverride.cached_input,
    cacheWrite5m: 10,
    cacheWrite1h: 16,
    output: 40,
    context: 1_000_000,
    maxOutput: 128_000,
  },
  [anthropicPremiumModelKey]: {
    input: 4,
    cacheRead: 0.2,
    cacheWrite5m: 5,
    cacheWrite1h: 8,
    output: 20,
    context: 1_000_000,
    maxOutput: 128_000,
  },
  [anthropicStandardModelKey]: {
    input: 2,
    cacheRead: 0.1,
    cacheWrite5m: 2.5,
    cacheWrite1h: 4,
    output: 10,
    context: 1_000_000,
    maxOutput: 128_000,
  },
};

test('generates the optional skill analyzer OpenAI registry from canonical routing', () => {
  const provider = compatibility.providers.openai;
  const routedModelIds = [
    ...new Set([provider.defaultModel, ...Object.values(provider.taskRouting)]),
  ];
  assert.match(
    skillSpectorOpenAIRegistry,
    new RegExp(`^default_model: '${provider.defaultModel}'$`, 'm'),
  );
  for (const modelId of routedModelIds) {
    assert.match(skillSpectorOpenAIRegistry, new RegExp(`^  '${modelId}':$`, 'm'));
  }
});

test('compiles the routed OpenAI reasoning family from one canonical curation record', () => {
  assert.equal(
    currentOpenAIKeys.size,
    Object.keys(currentOpenAI).length,
    'frontier, balanced, and economy must resolve to three distinct canonical models',
  );
  for (const { modelKey } of Object.values(currentOpenAI)) {
    const curated = curation.models[modelKey];
    assert.ok(curated, `${modelKey} must resolve in canonical curation`);
    assert.equal(
      registry.models[modelKey].identity.providerModelId,
      curated.apiModelId ?? curated.id ?? modelKey,
    );
    assert.equal(registry.models[modelKey].lifecycle.availability, 'live');
    assert.equal(registry.models[modelKey].lifecycle.unavailableReason, undefined);
    assert.equal(registry.routes[`openai/${modelKey}`].selectable, true);
    assert.equal(registry.limits[modelKey].contextTokens, curated.contextOverride);
    assert.equal(registry.limits[modelKey].maxInputTokens, curated.maxInputTokens);
    assert.equal(registry.limits[modelKey].maxOutputTokens, curated.maxOutputTokens);
    assert.equal(registry.limits[modelKey].knowledgeCutoff, curated.knowledgeCutoff);
    assert.equal(registry.capabilities[modelKey].textInput, true);
    assert.equal(registry.capabilities[modelKey].imageInput, true);
    assert.equal(registry.capabilities[modelKey].textOutput, true);
    assert.deepEqual(compatibility.models[modelKey].imageInput, curated.imageInput);
    assert.equal(registry.pricing[modelKey].inputPerMillion, curated.costOverride.inputCost);
    assert.equal(registry.pricing[modelKey].cacheReadPerMillion, curated.costOverride.cached_input);
    assert.equal(
      registry.pricing[modelKey].cacheWritePerMillion,
      curated.costOverride.cached_write,
    );
    assert.equal(
      registry.pricing[modelKey].cacheWrite12hPerMillion,
      curated.costOverride.cached_write_12h,
    );
    assert.equal(registry.pricing[modelKey].outputPerMillion, curated.costOverride.outputCost);
    assert.equal(compatibility.models[modelKey].longContext, undefined);
    assert.deepEqual(
      compatibility.models[modelKey].inputTokenPricingTiers,
      curated.inputTokenPricingTiers,
    );
    assert.equal(registry.pricing[modelKey].longContext, undefined);
    assert.deepEqual(
      registry.pricing[modelKey].inputTokenPricingTiers,
      curated.inputTokenPricingTiers.map((tier) => ({
        thresholdTokens: tier.thresholdTokens,
        inputPerMillion: tier.inputCost,
        cacheReadPerMillion: tier.cached_input,
        cacheWritePerMillion: tier.cached_write,
        cacheWrite12hPerMillion: tier.cached_write_12h,
        outputPerMillion: tier.outputCost,
      })),
    );
  }

  assert.equal(
    registry.harnesses['openai/responses'].features.webSearch.implementation,
    'implemented',
    'native search must stay unavailable until the AGI harness is implemented',
  );
  for (const modelKey of currentOpenAIKeys) {
    assert.equal(compatibility.models[modelKey].capabilities.search, true);
  }
});

test('publishes the current Anthropic roster with canonical API IDs, limits, and prompt-cache rates', () => {
  for (const [modelKey, expected] of Object.entries(currentAnthropic)) {
    assert.equal(
      registry.models[modelKey].identity.providerModelId,
      compatibility.models[modelKey].apiModelId,
    );
    assert.equal(registry.models[modelKey].lifecycle.availability, 'live');
    assert.equal(registry.routes[`anthropic/${modelKey}`].selectable, true);
    assert.equal(registry.limits[modelKey].contextTokens, expected.context);
    assert.equal(registry.limits[modelKey].maxOutputTokens, expected.maxOutput);
    assert.equal(registry.capabilities[modelKey].textInput, true);
    assert.equal(registry.capabilities[modelKey].imageInput, true);
    assert.equal(registry.capabilities[modelKey].textOutput, true);
    assert.equal(registry.pricing[modelKey].inputPerMillion, expected.input);
    assert.equal(registry.pricing[modelKey].cacheReadPerMillion, expected.cacheRead);
    assert.ok(
      expected.cacheRead > 0 && expected.cacheRead <= expected.input * 0.1,
      `${modelKey} cache reads must stay at or below a tenth of its input rate`,
    );
    assert.equal(registry.pricing[modelKey].cacheWritePerMillion, expected.cacheWrite5m);
    assert.equal(registry.pricing[modelKey].cacheWrite1hPerMillion, expected.cacheWrite1h);
    assert.equal(registry.pricing[modelKey].outputPerMillion, expected.output);
  }

  const complexReasoning = compatibility.models[anthropicComplexModelKey].reasoning;
  assert.deepEqual(complexReasoning.supportedEfforts, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(complexReasoning.defaultEffort, 'high');
  assert.equal(complexReasoning.canDisableThinking, false);
  assert.equal(complexReasoning.request.effortPath, 'output_config.effort');

  const standardReasoning = compatibility.models[anthropicStandardModelKey].reasoning;
  assert.deepEqual(standardReasoning.supportedEfforts, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(standardReasoning.defaultEffort, 'medium');
  assert.equal(standardReasoning.canDisableThinking, false);
  assert.equal(standardReasoning.request.togglePath, null);

  const premium = compatibility.models[anthropicPremiumModelKey];
  assert.equal(premium.knowledgeCutoff, '2026-10');
  assert.equal(premium.released, 'December 21, 2026');
  assert.equal(premium.tierPolicy.minTier, 'max');
  assert.equal(premium.promptCacheMinimumTokens, 512);
  assert.deepEqual(premium.providerCompatibility, {
    nativeWebFetch: true,
    forcedToolChoice: false,
  });
  assert.deepEqual(premium.reasoning.supportedEfforts, ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(premium.reasoning.defaultEffort, 'medium');
  assert.equal(premium.reasoning.thinkingDefault, 'adaptive');
  assert.equal(premium.reasoning.supportsManualThinking, false);
  assert.equal(premium.reasoning.canDisableThinking, false);
  assert.equal(premium.reasoning.rejectsSamplingParameters, true);

  assert.equal(compatibility.models[anthropicStandardModelKey].promo_expires_at, undefined);
  assert.equal(compatibility.models[anthropicStandardModelKey].post_promo_prices, undefined);
});

test('publishes date-invariant prices, no shipped model carries a pricing schedule', () => {
  const scheduled = Object.entries(registry.pricing)
    .filter(([, pricing]) => pricing.schedule !== undefined)
    .map(([modelKey]) => modelKey);
  assert.deepEqual(
    scheduled,
    [],
    'a shipped pricing schedule is a product price change and needs an explicit founder decision',
  );

  const standard = registry.pricing[anthropicStandardModelKey];
  assert.equal(standard.inputPerMillion, 2);
  assert.equal(standard.outputPerMillion, 10);
  assert.equal(standard.cacheReadPerMillion, 0.1);
  assert.equal(standard.cacheWritePerMillion, 2.5);
  assert.equal(standard.cacheWrite1hPerMillion, 4);
});

test('records only verified openness metadata and leaves the rest unknown', () => {
  const openness = (modelKey) => {
    const { openWeight, license, commercialRestrictions } = registry.models[modelKey].identity;
    return { openWeight, license, commercialRestrictions };
  };

  const authoredOpenness = (modelKey) => {
    const { openWeight, license, commercialRestrictions } = curation.models[modelKey];
    return { openWeight, license, commercialRestrictions };
  };

  for (const modelKey of registry.providerModelKeys.deepseek) {
    assert.deepEqual(openness(modelKey), {
      openWeight: true,
      license: 'MIT',
      commercialRestrictions: undefined,
    });
  }

  const openWeightProviders = ['deepseek', 'zhipu', 'moonshot', 'minimax'];
  for (const providerId of openWeightProviders) {
    for (const modelKey of registry.providerModelKeys[providerId]) {
      const authored = authoredOpenness(modelKey);
      // A provider of open models can sell a newer one closed. Its row says so, and claims no license.
      if (authored.openWeight === false) {
        assert.equal(authored.license, 'proprietary', `${modelKey} must not claim an open license`);
      } else {
        assert.equal(authored.openWeight, true, `${modelKey} must be authored as open weight`);
      }
      assert.equal(authored.commercialRestrictions, undefined);
      assert.deepEqual(
        openness(modelKey),
        authored,
        `${modelKey} must publish exactly the openness the catalog authored, never an inferred one`,
      );
      if (authored.license !== undefined) {
        assert.equal(typeof authored.license, 'string');
        assert.ok(authored.license.length > 0, `${modelKey} license must not be empty`);
      }
    }
  }

  const proprietaryKeys = ['openai', 'anthropic', 'google', 'xai'].map(
    (providerId) => compatibility.providers[providerId].defaultModel,
  );
  for (const modelKey of proprietaryKeys) {
    assert.deepEqual(openness(modelKey), {
      openWeight: false,
      license: 'proprietary',
      commercialRestrictions: undefined,
    });
  }

  // Owner rule of 2026-12-01: a Qwen row carries openness only where Alibaba
  // states it (verificationLog), and no license, since no published repository
  // is tied to an API model name.
  for (const modelKey of registry.providerModelKeys.qwen) {
    const authored = authoredOpenness(modelKey);
    assert.deepEqual(openness(modelKey), authored, `${modelKey} must publish what was authored`);
    assert.equal(authored.license, undefined, `${modelKey} must not claim a license`);
    assert.equal(authored.commercialRestrictions, undefined);
  }
});

test('publishes the canonical multimodal Qwen IDs and limits', () => {
  for (const modelKey of registry.providerModelKeys.qwen) {
    assert.equal(
      registry.models[modelKey].identity.providerModelId,
      compatibility.models[modelKey].apiModelId,
    );
    assert.equal(registry.limits[modelKey].contextTokens, 1_000_000);
    assert.equal(
      registry.limits[modelKey].maxOutputTokens,
      curation.models[modelKey].maxOutputTokens,
      `${modelKey} must publish the max output the catalog authored`,
    );
    assert.ok(
      registry.limits[modelKey].maxOutputTokens >= 64_000,
      `${modelKey} must not drop below the Qwen family output floor`,
    );
    assert.equal(registry.capabilities[modelKey].textInput, true);
    assert.equal(registry.capabilities[modelKey].imageInput, true);
    assert.equal(registry.capabilities[modelKey].videoInput, true);
    assert.equal(registry.capabilities[modelKey].functionCalling, true);
  }
});

test('selects the founder-approved roster and subscription bands', () => {
  assert.equal(
    compatibility.providers.openai.defaultModel,
    compatibility.providers.openai.taskRouting.complex_reasoning,
  );
  assert.equal(compatibility.providers.anthropic.defaultModel, anthropicStandardModelKey);
  const selectableRoster = new Set(Object.values(compatibility.tierAllowedModels).flat());
  for (const modelKey of currentOpenAIKeys) {
    assert.equal(selectableRoster.has(modelKey), true, `${modelKey} must remain selectable`);
  }
  for (const modelKey of Object.keys(currentAnthropic)) {
    assert.equal(selectableRoster.has(modelKey), true, `${modelKey} must remain selectable`);
  }
  const economyRoster = new Set(compatibility.tierAllowedModels.economy);
  assert.equal(economyRoster.has(currentOpenAI.economy.modelKey), true);
  // Placement by plan, 2026-12-01: Google's default (the gemini-flash family)
  // lasts about two hours of a five-hour window only from Premium.
  assert.equal(economyRoster.has(compatibility.providers.google.defaultModel), false);
  assert.equal(
    compatibility.tierAllowedModels.premium_additions.includes(
      compatibility.providers.google.defaultModel,
    ),
    true,
  );
  assert.equal(economyRoster.has(currentOpenAI.balanced.modelKey), false);
  const anthropicModelKeys = new Set(registry.providerModelKeys.anthropic);
  const fastAnthropicFamilies = Object.values(registry.families).filter(
    (family) => family.provider === 'anthropic' && family.tier === 'fast',
  );
  assert.equal(fastAnthropicFamilies.length, 1);
  const fastAnthropicModelKey = fastAnthropicFamilies[0].activeModelKey;
  assert.deepEqual(
    [...economyRoster].filter((modelKey) => anthropicModelKeys.has(modelKey)),
    [fastAnthropicModelKey],
    'economy carries only the fast Anthropic family, the Free plan model the owner chose on 2026-11-16',
  );
  for (const modelKey of [currentOpenAI.economy.modelKey, fastAnthropicModelKey]) {
    assert.equal(economyRoster.has(modelKey), true, `${modelKey} must stay in economy`);
    assert.equal(compatibility.models[modelKey].tierPolicy.minTier, 'free', `${modelKey} is free`);
  }
  // Perplexity's Sonar rows were retired on 2026-12-09 (the Sonar API ended 2026-09-27), so this
  // holds for whatever the provider lists again.
  for (const modelKey of registry.providerModelKeys.perplexity ?? []) {
    assert.equal(economyRoster.has(modelKey), false);
    assert.equal(compatibility.tierAllowedModels.premium_additions.includes(modelKey), false);
    assert.equal(selectableRoster.has(modelKey), false);
  }

  // MiniMax stays out of managed production until its terms are reviewed
  // (D-2026-09-15-08): its own route is customer-key only, its marketplace
  // routes are blocked, and no plan band lists it.
  for (const modelKey of registry.providerModelKeys.minimax) {
    assert.equal(compatibility.tierAllowedModels.premium_additions.includes(modelKey), false);
    assert.equal(economyRoster.has(modelKey), false);
    assert.equal(selectableRoster.has(modelKey), false);
    const routes = Object.entries(registry.routes).filter(
      ([, route]) => route.modelKey === modelKey,
    );
    assert.ok(routes.length > 0, `${modelKey} keeps its routes for customer keys`);
    for (const [routeId, route] of routes) {
      assert.notEqual(
        ['agi_direct', 'authorized_marketplace', 'free_commercial'].includes(
          route.commercialStatus,
        ),
        true,
        `${routeId} must not carry managed traffic before the terms review`,
      );
    }
  }

  const openAIRoutes = Object.values(compatibility.providers.openai.taskRouting);
  assert.equal(
    openAIRoutes.every((modelKey) => currentOpenAIKeys.has(modelKey)),
    true,
  );
  const openAITextModels = Object.values(compatibility.models)
    .filter((model) => model.modelType === 'chat' || model.modelType === 'reasoning')
    .filter((model) => model.provider === 'openai')
    // A coming_soon model is held out of every tier list and slot by the availability invariant,
    // so it cannot be reached yet and is not an orphan.
    .filter((model) => (model.availability ?? 'live') === 'live')
    .map((model) => model.id);
  const openAIOwned = new Set([compatibility.providers.openai.defaultModel, ...openAIRoutes]);
  for (const modelKey of openAIOwned) {
    assert.equal(
      openAITextModels.includes(modelKey),
      true,
      `${modelKey} is routed but absent from the OpenAI text roster`,
    );
  }
  for (const modelKey of openAITextModels) {
    assert.equal(
      openAIOwned.has(modelKey) || selectableRoster.has(modelKey),
      true,
      `${modelKey} is an orphan: no provider route reaches it and no tier band offers it`,
    );
  }
  const openAICanonicalizationTargets = Object.values(
    compatibility.providers.openai.canonicalization,
  );
  // A live voice session opened on the retired live model can outlast a deploy, so its id aliases to
  // the live slot's model and settles at that model's per-minute rate.
  const liveAliasTarget = registry.policies.auto.slots.voice_live.modelKey;
  assert.equal(
    openAICanonicalizationTargets.every(
      (modelKey) => currentOpenAIKeys.has(modelKey) || modelKey === liveAliasTarget,
    ),
    true,
    'OpenAI aliases may target only the current three-model reasoning roster and the live model',
  );
  assert.ok(
    Object.values(compatibility.providers.openai.canonicalization).includes(liveAliasTarget),
    'a retired live model id must still resolve to the live slot model',
  );
  const anthropicRoutes = Object.values(compatibility.providers.anthropic.taskRouting);
  assert.equal(
    anthropicRoutes.every((modelKey) => Object.hasOwn(currentAnthropic, modelKey)),
    true,
  );

  const slotModels = Object.values(registry.policies.auto.slots).map(({ modelKey }) => modelKey);
  for (const retiredModelKey of retiredModels.retiredModelIds) {
    assert.equal(slotModels.includes(retiredModelKey), false);
  }

  const economyCodingModel = registry.policies.auto.slots.coding_fast.modelKey;
  assert.equal(economyRoster.has(economyCodingModel), true);
  assert.equal(
    compatibility.models[economyCodingModel].tierPolicy.minTier,
    'free',
    `${economyCodingModel} must be reachable on Free`,
  );
  assert.equal(compatibility.models[economyCodingModel].capabilities.tools, true);
  assert.equal(compatibility.models[economyCodingModel].capabilities.codeExecution, true);

  for (const retiredModelKey of retiredModels.retiredModelIds) {
    assert.equal(registry.models[retiredModelKey], undefined);
  }
});

test('names a live successor, or none, on every retirement record', () => {
  // A successor that is itself retired leaves its predecessors' chats naming
  // nothing: retiring a model repoints every record that named it.
  const retiredSuccessors = retiredModels.retiredModels
    .filter((record) => record.replacedBy && !registry.models[record.replacedBy])
    .map((record) => `${record.id} -> ${record.replacedBy}`);
  assert.deepEqual(retiredSuccessors, []);
});
