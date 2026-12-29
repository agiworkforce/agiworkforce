import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..', '..');
const REGISTRY_JSON = path.join(PACKAGE_ROOT, 'generated', 'registry.json');
const REGISTRY_TS = path.join(PACKAGE_ROOT, 'generated', 'registry.ts');
const ROUTING_POLICIES = path.join(PACKAGE_ROOT, 'catalog', 'routing-policies.json');
const COMPATIBILITY_CATALOG = path.join(
  REPO_ROOT,
  'packages',
  'contracts',
  'types',
  'src',
  'models.json',
);
const RUST_JSON = path.join(
  REPO_ROOT,
  'crates',
  'agiworkforce-protocol',
  'src',
  'generated',
  'model_registry.json',
);
const RUST_MODULE = path.join(
  REPO_ROOT,
  'crates',
  'agiworkforce-protocol',
  'src',
  'generated',
  'model_registry.rs',
);

test('emits separated registry records and cross-language artifacts', () => {
  assert.ok(fs.existsSync(REGISTRY_JSON), 'normalized registry.json must be generated');
  assert.ok(fs.existsSync(REGISTRY_TS), 'TypeScript registry module must be generated');
  assert.ok(fs.existsSync(RUST_JSON), 'Rust registry JSON must be generated');
  assert.ok(fs.existsSync(RUST_MODULE), 'Rust registry module must be generated');

  const registry = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(COMPATIBILITY_CATALOG, 'utf8'));
  const authoredRoutingPolicies = JSON.parse(fs.readFileSync(ROUTING_POLICIES, 'utf8'));
  assert.equal(registry.schemaVersion, 1);

  const key = catalog.providers.openai.taskRouting.fast_completion;
  const compatibilityModel = catalog.models[key];
  assert.equal(registry.models[key].identity.provider, 'openai');
  assert.equal(
    registry.models[key].identity.providerModelId,
    compatibilityModel.apiModelId ?? compatibilityModel.id,
  );
  assert.equal(registry.models[key].lifecycle.availability, 'live');
  assert.ok(
    registry.providerModelKeys.openai.includes(key),
    'provider indexes must be generated from canonical model identities',
  );
  const indexedModelKeys = Object.values(registry.providerModelKeys).flat();
  assert.equal(
    indexedModelKeys.length,
    new Set(indexedModelKeys).size,
    'a canonical model must belong to exactly one provider index',
  );
  assert.deepEqual(
    [...indexedModelKeys].sort(),
    Object.keys(registry.models).sort(),
    'provider indexes must cover every canonical model exactly once',
  );
  for (const [provider, modelKeys] of Object.entries(registry.providerModelKeys)) {
    for (const modelKey of modelKeys) {
      assert.equal(
        registry.models[modelKey].identity.provider,
        provider,
        `${modelKey} must be indexed under its canonical provider`,
      );
    }
  }
  const providerTaskSlots = Object.entries(authoredRoutingPolicies.auto.slots).filter(
    ([, slot]) => slot.providerTask,
  );
  assert.ok(providerTaskSlots.length > 0, 'provider-owned routing slots must be exercised');
  for (const [slotId, slot] of providerTaskSlots) {
    const { provider, task } = slot.providerTask;
    assert.equal(
      registry.policies.auto.slots[slotId].modelKey,
      catalog.providers[provider].taskRouting[task],
      `${slotId} must follow the canonical ${provider}.${task} route`,
    );
  }
  assert.equal(registry.pricing[key].inputPerMillion, compatibilityModel.inputCost);
  assert.equal(registry.pricing[key].cacheReadPerMillion, compatibilityModel.cached_input);
  assert.equal(registry.pricing[key].cacheWritePerMillion, compatibilityModel.cached_write);
  assert.equal(registry.limits[key].contextTokens, compatibilityModel.contextWindow);
  assert.equal(registry.limits[key].maxOutputTokens, compatibilityModel.maxOutputTokens);
  assert.equal(registry.capabilities[key].imageInput, true);
  assert.equal(registry.capabilityClasses.intrinsic.includes('webSearch'), false);
  assert.equal(registry.capabilityClasses.routeDependent.includes('webSearch'), true);
  assert.deepEqual(
    Object.keys(registry.capabilities[key]).sort(),
    [...registry.capabilityClasses.intrinsic, ...registry.capabilityClasses.routeDependent].sort(),
    'every model must carry the whole capability vocabulary',
  );

  const imageModelKey = registry.policies.auto.slots.image_generation.modelKey;
  const videoModelKey = registry.providerModelKeys.google.find(
    (modelKey) => registry.capabilities[modelKey].videoOutput,
  );
  const transcriptionModelKey = registry.policies.auto.slots.voice_transcription.modelKey;
  const speechModelKey = Object.keys(registry.models).find(
    (modelKey) => catalog.models[modelKey]?.modelType === 'tts',
  );
  assert.ok(videoModelKey, 'the Google video route must exist');
  assert.ok(speechModelKey, 'a speech model must exist');
  assert.equal(registry.capabilities[imageModelKey].imageOutput, true);
  assert.equal(registry.capabilities[imageModelKey].textOutput, false);
  assert.equal(registry.capabilities[videoModelKey].videoOutput, true);
  assert.equal(registry.capabilities[transcriptionModelKey].audioInput, true);
  assert.equal(registry.capabilities[transcriptionModelKey].textOutput, true);
  assert.equal(registry.capabilities[speechModelKey].textInput, true);
  assert.equal(registry.capabilities[speechModelKey].audioOutput, true);

  const route = registry.routes[`openai/${key}`];
  assert.equal(route.modelKey, key);
  assert.equal(route.harnessId, 'openai/responses');
  assert.equal(registry.harnesses['openai/responses'].features.webSearch.providerSupport, 'native');
  assert.equal(
    registry.harnesses['openai/responses'].features.webSearch.implementation,
    'implemented',
  );
  assert.deepEqual(registry.harnesses['openai/responses'].features.webSearchInjection, {
    providerSupport: 'native',
    implementation: 'implemented',
  });
  for (const feature of [
    'toolDiscovery',
    'fileSearch',
    'hostedShell',
    'applyPatch',
    'skills',
    'computerUse',
  ]) {
    assert.deepEqual(registry.harnesses['openai/responses'].features[feature], {
      providerSupport: 'native',
      implementation: 'unwired',
    });
  }
  assert.deepEqual(
    registry.harnesses['anthropic/messages'].features.webSearch,
    { providerSupport: 'native', implementation: 'implemented' },
    'Anthropic native search execution must be registry-owned',
  );
  assert.deepEqual(
    registry.harnesses['anthropic/messages'].features.webSearchInjection,
    { providerSupport: 'native', implementation: 'implemented' },
    'Anthropic route injection must be distinct from general search support',
  );
  assert.deepEqual(
    registry.harnesses['google/generate-content'].features.webSearchInjection,
    { providerSupport: 'native', implementation: 'implemented' },
    'Google route injection must be registry-owned',
  );
  assert.deepEqual(
    registry.harnesses['perplexity/chat-completions'].features.webSearch,
    { providerSupport: 'native', implementation: 'implemented' },
    'Perplexity native search must not require tool injection',
  );
  assert.equal(
    registry.harnesses['perplexity/chat-completions'].features.webSearchInjection,
    undefined,
  );
  assert.deepEqual(
    registry.harnesses['managed-cloud/gateway'].features.webSearch,
    { providerSupport: 'agi', implementation: 'implemented' },
    'managed-cloud resolution support must be registry-owned',
  );
  assert.deepEqual(registry.harnesses['ollama/chat'].trustModes, ['local']);
  assert.equal(registry.harnesses['ollama/chat'].adapter, '@agiworkforce/providers-ollama');

  assert.equal(registry.models.auto, undefined, 'Auto must be a policy, never a model');
  assert.equal(registry.policies.auto.defaultAlias, 'auto');
  assert.equal(registry.policies.auto.aliases.auto.profile, 'balanced');
  assert.equal(registry.policies.auto.aliases['auto-economy'].profile, 'economy');
  assert.deepEqual(registry.policies.auto.tierAllowedSlots.free, [
    'free_workhorse',
    'free_workhorse_fast',
    'fast_anthropic',
    'fast_qwen',
  ]);
  assert.equal(
    registry.policies.auto.slots.fast_anthropic.modelKey,
    Object.values(registry.families).find(
      (family) => family.provider === 'anthropic' && family.tier === 'fast',
    )?.activeModelKey,
  );
  for (const [tier, slots] of Object.entries(registry.policies.auto.tierAllowedSlots)) {
    assert.ok(
      slots.includes('fast_anthropic'),
      `${tier} must admit an explicit pick of the fast Anthropic model`,
    );
  }
  assert.equal(
    JSON.stringify(
      Object.values(registry.policies.auto.tasks).map((task) => task.preferredSlots),
    ).includes('"fast_anthropic"'),
    false,
    'no task may prefer the fast Anthropic slot; Auto reaches it only as a plan fallback',
  );
  assert.deepEqual(
    registry.policies.auto.tierFallbackSlots,
    Object.fromEntries(
      ['free', 'premium', 'max', 'enterprise'].map((tier) => [tier, ['fast_anthropic']]),
    ),
    'every managed plan ends its Auto ladder on the fast Anthropic slot (D-2026-12-01-08, D-2026-12-29-03)',
  );
  // Owner decisions of 2026-12-01: Free may pick Qwen Flash and Premium Qwen Plus
  // through slots declared pick-only, so no Auto path may name them and the
  // compiler refuses one that does.
  assert.deepEqual(registry.policies.auto.pickOnlySlots, ['fast_qwen', 'advanced_qwen']);
  const autoNamedSlots = JSON.stringify([
    Object.values(registry.policies.auto.tasks).map((task) => task.preferredSlots),
    registry.policies.auto.slotBackups,
    registry.policies.auto.jurisdictionFallbackSlots,
    registry.policies.auto.tierFallbackSlots,
    registry.policies.auto.fallbackSlot,
  ]);
  for (const slotId of registry.policies.auto.pickOnlySlots) {
    assert.equal(
      autoNamedSlots.includes(`"${slotId}"`),
      false,
      `${slotId} serves explicit picks only; Auto must never place a turn on it`,
    );
  }
  for (const slotId of ['advanced_qwen']) {
    assert.ok(
      registry.policies.auto.tierAllowedSlots.premium.includes(slotId),
      `premium must admit an explicit pick through ${slotId}`,
    );
    const modelKey = registry.policies.auto.slots[slotId].modelKey;
    assert.equal(
      catalog.models[modelKey].tierPolicy?.minTier,
      'premium',
      `${slotId} carries ${modelKey}, which must be a Premium-floor model`,
    );
  }
  for (const slotId of registry.policies.auto.tierAllowedSlots.free) {
    const modelKey = registry.policies.auto.slots[slotId].modelKey;
    assert.equal(
      catalog.models[modelKey].tierPolicy?.minTier,
      'free',
      `free routing slot ${slotId} carries ${modelKey}, a model the free plan may not reach`,
    );
  }
  assert.equal(
    registry.policies.auto.aliases.auto.tierPolicy?.minTier,
    'premium',
    'Auto is a paid offering and must declare the plan that may select it',
  );
  for (const tier of Object.keys(registry.policies.auto.tierAllowedSlots)) {
    if (tier === 'free') continue;
    assert.deepEqual(
      registry.policies.auto.tierAllowedSlots[tier].filter((slotId) => slotId.startsWith('free_')),
      [],
      `${tier} must not admit a free-lane slot`,
    );
  }
  assert.ok(registry.policies.auto.providerPolicies.usOnly.excludedProviders.includes('moonshot'));
  assert.deepEqual(registry.policies.auto.providerPolicies.usOnly.allowedTiers, [
    'max',
    'enterprise',
  ]);
  assert.equal(
    registry.policies.auto.tasks.image_generation.requiredCapabilities[0],
    'imageOutput',
  );
  assert.equal(registry.policies.auto.slots.image_generation.modelKey, imageModelKey);
  const flagshipCodingModelKey = registry.policies.auto.slots.flagship_coding.modelKey;
  assert.equal(registry.models[flagshipCodingModelKey].identity.provider, 'anthropic');
  assert.equal(catalog.models[flagshipCodingModelKey].tierPolicy.minTier, 'max');
  for (const [slotId, slot] of Object.entries(registry.policies.auto.slots)) {
    assert.ok(slot.label?.trim(), `${slotId} must expose a generated presentation label`);
    assert.ok(
      slot.description?.trim(),
      `${slotId} must expose a generated model-agnostic description`,
    );
    assert.doesNotMatch(
      slot.description,
      new RegExp(slot.modelKey.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'iu'),
      `${slotId} presentation must not go stale when its model assignment changes`,
    );
  }
  assert.equal(registry.policies.auto.continuity.preferCurrentRouteForCache, true);
  assert.deepEqual(
    registry.runtimeProfiles['cli/byok-chat'].allowedHarnessIds,
    registry.runtimeProfiles['desktop/byok-chat'].allowedHarnessIds,
    'CLI and Desktop BYOK chat must consume one generated developer-harness admission set',
  );
  assert.equal(registry.runtimeProfiles['cli/byok-chat'].status, 'implemented');
  assert.equal(registry.runtimeProfiles['desktop/cloud-chat'].status, 'implemented');
  assert.equal(
    registry.runtimeProfiles['web/cloud-chat'].features.toolDiscovery.implementation,
    'implemented',
    'Managed Web loads operator MCP and per-user connector tools into the platform tool loop',
  );
  assert.equal(
    registry.runtimeProfiles['desktop/cloud-chat'].features.webSearch.implementation,
    'implemented',
    'Desktop Cloud forwards managed search through the shared cloud endpoint',
  );
  assert.ok(
    registry.runtimeProfiles['desktop/cloud-chat'].allowedHarnessIds.includes('openai/media'),
    'Desktop Cloud consumes generated media/files from the shared cloud endpoint',
  );
  assert.equal(registry.runtimeProfiles['mobile/local-chat'].trustMode, 'on_device');
  assert.equal(
    registry.runtimeProfiles['mobile/cloud-chat'].features.imageGeneration.implementation,
    'implemented',
    'Mobile Cloud ships the managed image endpoint and must admit it honestly',
  );
  assert.equal(
    registry.runtimeProfiles['mobile/cloud-chat'].features.webSearch.implementation,
    'implemented',
    'Mobile Cloud sends server-side search requests and consumes streamed search results',
  );
  assert.ok(
    registry.runtimeProfiles['mobile/cloud-chat'].allowedHarnessIds.includes('openai/media'),
    'Mobile Cloud must admit registry-selected media routes instead of app-local model logic',
  );
  assert.deepEqual(
    registry.runtimeProfiles['chrome/browser-task'].allowedHarnessIds,
    [],
    'Chrome browser actions must not inherit provider execution merely because chat is managed',
  );
  assert.equal(
    registry.runtimeProfiles['chrome/managed-chat'].trustMode,
    'managed_cloud',
    'Chrome inference is Managed Cloud only',
  );
  assert.equal(registry.runtimeProfiles['chrome/managed-chat'].status, 'implemented');
  assert.ok(
    registry.runtimeProfiles['chrome/managed-chat'].allowedHarnessIds.length > 0,
    'Chrome Managed chat must admit registry-owned managed text routes',
  );
  assert.equal(
    registry.runtimeProfiles['chrome/managed-chat'].features.webSearch.implementation,
    'implemented',
    'Chrome uses the shared Managed Cloud route that implements web search',
  );
  assert.ok(Array.isArray(registry.evidence));
  assert.ok(registry.evidence.length > 0);

  assert.deepEqual(
    JSON.parse(fs.readFileSync(RUST_JSON, 'utf8')),
    registry,
    'TypeScript and Rust JSON artifacts must be identical',
  );
  assert.match(fs.readFileSync(REGISTRY_TS, 'utf8'), /export type ModelKey = keyof/u);
  assert.match(fs.readFileSync(REGISTRY_TS, 'utf8'), /export type ProviderId = keyof/u);
  assert.match(fs.readFileSync(REGISTRY_TS, 'utf8'), /export type HarnessId = keyof/u);
  assert.match(fs.readFileSync(RUST_MODULE, 'utf8'), /include_str!\("model_registry\.json"\)/u);
});

test('keeps Auto routing profiles out of the compatibility model identity map', () => {
  const catalog = JSON.parse(fs.readFileSync(COMPATIBILITY_CATALOG, 'utf8'));
  const registry = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  const autoProfileIds = ['auto', 'auto-economy', 'auto-balanced', 'auto-premium'];

  for (const profileId of autoProfileIds) {
    assert.equal(
      catalog.models[profileId],
      undefined,
      `${profileId} is a routing profile, not a provider model`,
    );
  }

  assert.equal(
    Object.hasOwn(catalog, 'modelPresets'),
    false,
    'compatibility output must not carry a second hand-maintained picker roster',
  );
  assert.deepEqual(
    Object.entries(registry.policies.auto.aliases)
      .filter(([, profile]) => profile.selectable)
      .map(([profileId]) => profileId),
    ['auto'],
    'the managed-cloud picker exposes one self-routing Auto policy independently of model metadata',
  );
});

test('a free-plan router that reasons is never planned less than its whole output cap', () => {
  const registry = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  const catalog = JSON.parse(fs.readFileSync(COMPATIBILITY_CATALOG, 'utf8'));
  const { auto } = JSON.parse(fs.readFileSync(ROUTING_POLICIES, 'utf8'));
  const resolveModelKey = (modelKey) =>
    modelKey.startsWith('family:')
      ? registry.families[modelKey.slice('family:'.length)]?.activeModelKey
      : modelKey;
  const freeModelKeys = new Set(
    auto.tierAllowedSlots.free.map((slot) => resolveModelKey(auto.slots[slot].modelKey)),
  );
  assert.ok(freeModelKeys.size > 0, 'the free plan must route to at least one model');

  for (const modelKey of freeModelKeys) {
    const model = catalog.models[modelKey];
    assert.ok(model, `${modelKey} serves a free slot but is missing from the catalog`);
    if (model.role !== 'router' || model.reasoning?.capable !== true) continue;
    assert.ok(Number.isInteger(model.maxOutputTokens), `${modelKey} must declare maxOutputTokens`);
    assert.ok(
      model.responseBudgetFloorTokens >= model.maxOutputTokens,
      `${modelKey} is a router, so a request cannot cap its reasoning, and it spends reasoning tokens from the same output budget as its answer: a short-answer budget below its ${model.maxOutputTokens}-token cap can end in reasoning with no answer`,
    );
  }
});

test('keeps compatibility quality tiers inside the canonical model taxonomy', () => {
  const catalog = JSON.parse(fs.readFileSync(COMPATIBILITY_CATALOG, 'utf8'));
  const allowedQualityTiers = new Set(['fast', 'balanced', 'best']);

  for (const [modelId, model] of Object.entries(catalog.models)) {
    assert.ok(
      allowedQualityTiers.has(model.qualityTier),
      `${modelId} has invalid qualityTier ${String(model.qualityTier)}`,
    );
  }
});

test('every benchmark score names the source it was read from', () => {
  const registry = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  const scores = Object.entries(registry.benchmarks).flatMap(([modelKey, entries]) =>
    Object.entries(entries).map(([name, score]) => [`${modelKey}.${name}`, score]),
  );
  for (const [label, score] of scores) {
    assert.equal(typeof score.value, 'number', `${label} must carry a numeric value`);
    assert.ok(score.source, `${label} must name a source`);
    assert.ok(
      ['verified', 'aggregated', 'unknown'].includes(score.confidence),
      `${label} confidence ${String(score.confidence)} is not a known value`,
    );
    assert.ok('version' in score && 'date' in score, `${label} must state version and date`);
  }
});

test('the compiler refuses a pick-only slot that an automatic route names', async () => {
  const { validatePickOnlySlots } = await import('../scripts/compile.mjs');
  const { auto } = JSON.parse(fs.readFileSync(ROUTING_POLICIES, 'utf8'));
  assert.doesNotThrow(() => validatePickOnlySlots(auto));
  const [pickOnly] = auto.pickOnlySlots;
  const [taskType] = Object.keys(auto.tasks);
  const named = JSON.parse(JSON.stringify(auto));
  named.tasks[taskType].preferredSlots.economy = [
    ...(named.tasks[taskType].preferredSlots.economy ?? []),
    pickOnly,
  ];
  assert.throws(() => validatePickOnlySlots(named), /is named by task/);
  const backedUp = JSON.parse(JSON.stringify(auto));
  backedUp.slotBackups = { ...backedUp.slotBackups, [backedUp.fallbackSlot]: [pickOnly] };
  assert.throws(() => validatePickOnlySlots(backedUp), /is named by slotBackups/);
  const lastResort = JSON.parse(JSON.stringify(auto));
  lastResort.tierFallbackSlots = { free: [pickOnly] };
  assert.throws(() => validatePickOnlySlots(lastResort), /is named by tierFallbackSlots\.free/);
  const unlisted = JSON.parse(JSON.stringify(auto));
  for (const tier of Object.keys(unlisted.tierAllowedSlots)) {
    unlisted.tierAllowedSlots[tier] = unlisted.tierAllowedSlots[tier].filter(
      (slotId) => slotId !== pickOnly,
    );
  }
  assert.throws(() => validatePickOnlySlots(unlisted), /is allowed for no tier/);
});

test('no model that answers in text reads only text', () => {
  // Owner decision of 2026-12-22. MiniMax's rows are the exception, offered on no plan: the models
  // read images and video at the maker, which the rows leave out until a pinned host is checked.
  const { capabilities, models } = JSON.parse(fs.readFileSync(REGISTRY_JSON, 'utf8'));
  const textOnly = Object.entries(capabilities)
    .filter(([, can]) => can.textInput && can.textOutput)
    .filter(([, can]) => !can.imageInput && !can.audioInput && !can.videoInput)
    .map(([modelKey]) => modelKey)
    .filter((modelKey) => models[modelKey].identity.provider !== 'minimax');
  assert.deepEqual(textOnly, []);
});
