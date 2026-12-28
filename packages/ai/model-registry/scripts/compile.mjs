#!/usr/bin/env node
/* global AbortSignal, fetch */

import { strict as assert } from 'node:assert';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

import Ajv from 'ajv';
import prettier from 'prettier';

import {
  buildFamilyView,
  collectFamilyRefs,
  loadFamilyCatalog,
  matchFamilyMember,
  parseGeneration,
  resolveFamilyRefsDeep,
  validateFamilyCatalog,
} from './families.mjs';
import {
  LIFECYCLE_STAGE,
  LIFECYCLE_STAGES,
  formatStageCensus,
  isLifecycleStage,
  stageAtOrAfter,
  stageAtOrBefore,
} from './lifecycle-stages.mjs';
import { mergeOpenRouterSyncedCatalog } from './openrouter-synced-catalog.mjs';
import { validateGatewaysCatalog } from './validate-gateways.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REGISTRY_DIR = path.resolve(SCRIPT_DIR, '..');
const ROOT = path.resolve(REGISTRY_DIR, '..', '..', '..');
const TYPES_DIR = path.join(ROOT, 'packages', 'contracts', 'types', 'src');
const MODELS_JSON = path.join(TYPES_DIR, 'models.json');
const CATALOG_DIR = path.join(REGISTRY_DIR, 'catalog');
const CURATION_JSON = path.join(CATALOG_DIR, 'models.curation.json');
const SYNCED_JSON = path.join(CATALOG_DIR, 'models.synced.json');
const HARNESSES_JSON = path.join(CATALOG_DIR, 'harnesses.json');
const MODEL_ROUTES_JSON = path.join(CATALOG_DIR, 'model-routes.json');
const PROVIDER_GOVERNANCE_JSON = path.join(CATALOG_DIR, 'provider-governance.json');
const PROVIDER_COMPUTE_PRICING_JSON = path.join(CATALOG_DIR, 'provider-compute-pricing.json');
const RETIRED_MODELS_JSON = path.join(CATALOG_DIR, 'retired-models.json');
const RETIRED_MODELS_SCHEMA_VERSION = 2;
const PROVIDER_HOSTS_JSON = path.join(CATALOG_DIR, 'provider-hosts.json');
const GATEWAYS_JSON = path.join(CATALOG_DIR, 'gateways.json');
const PROVIDER_DEFAULTS_JSON = path.join(CATALOG_DIR, 'provider-defaults.json');
const DEVELOPERS_JSON = path.join(CATALOG_DIR, 'developers.json');
const ROUTING_POLICIES_JSON = path.join(CATALOG_DIR, 'routing-policies.json');
const REGISTRY_SCHEMA_JSON = path.join(REGISTRY_DIR, 'schema', 'registry.schema.json');
const GENERATED_DIR = path.join(REGISTRY_DIR, 'generated');
const REGISTRY_JSON = path.join(GENERATED_DIR, 'registry.json');
const REGISTRY_TS = path.join(GENERATED_DIR, 'registry.ts');
const RUST_GENERATED_DIR = path.join(ROOT, 'crates', 'agiworkforce-protocol', 'src', 'generated');
const RUST_REGISTRY_JSON = path.join(RUST_GENERATED_DIR, 'model_registry.json');
const RUST_REGISTRY_MODULE = path.join(RUST_GENERATED_DIR, 'model_registry.rs');
const RUST_ROUTING_GENERATED_DIR = path.join(
  ROOT,
  'crates',
  'agiworkforce-model-registry',
  'src',
  'generated',
);
const RUST_ROUTING_REGISTRY_JSON = path.join(RUST_ROUTING_GENERATED_DIR, 'model_registry.json');
const RUST_ROUTING_REGISTRY_MODULE = path.join(RUST_ROUTING_GENERATED_DIR, 'model_registry.rs');
const SKILLSPECTOR_PROVIDER_REGISTRY_YAMLS = Object.fromEntries(
  ['openai', 'anthropic'].map((providerId) => [
    providerId,
    path.join(
      ROOT,
      'tools',
      'skill-vetting',
      'src',
      'skillspector',
      'providers',
      providerId,
      'model_registry.yaml',
    ),
  ]),
);

const MODELS_DEV_URL = 'https://models.dev/api.json';

const SYNCED_FIELDS = [
  'contextWindow',
  'inputCost',
  'outputCost',
  'cached_input',
  'cached_write',
  'cached_write_1h',
  'cached_write_12h',
  'capabilities',
  'benchmarks',
  'speed',
  'released',
];

const OVERRIDE_KEYS = [
  'costOverride', // { inputCost?, outputCost?, cached_input?, cached_write?, cached_write_1h?, cached_write_12h? }
  'contextOverride', // contextWindow
  'capabilitiesOverride', // capabilities
  'benchmarkOverride', // benchmarks
  'speedOverride', // speed
  'releasedOverride', // released
];

const CANONICAL_ORDER = [
  'id',
  'apiModelId',
  'openRouterSlug',
  'name',
  'provider',
  'developer',
  'modelType',
  'inputModalities',
  'outputModalities',
  'variantPartner',
  'contextWindow',
  'contextWindowUnpublished',
  'inputCost',
  'outputCost',
  'cached_input',
  'cached_write',
  'cached_write_1h',
  'cached_write_12h',
  'capabilities',
  'benchmarks',
  'speed',
  'quality',
  'qualityTier',
  'bestFor',
  'description',
  'pickerRecommended',
  'newUntil',
  'released',
  'deprecated',
  'deprecation_date',
  'promo_expires_at',
  'post_promo_prices',
  'pricingSchedule',
  'inputTokenPricingTiers',
  'longContext',
  'supersedes',
  'supersedes_effective_date',
  'supersedes_note',
  'tokenizer_drift_factor',
  'tokenizer_drift_range',
  'tokenizer_drift_warning',
  'imagePerImageCost',
  'sessionPerMinuteCost',
  'audioPerMinuteCost',
  'transcriptionLanguageField',
  'transcriptionKeywordsField',
  'imageApi',
  'imageOutputMimeType',
  'imageAspectRatios',
  'imageGeneration',
  'videoPerSecondCost',
  'videoPerSecondCostByResolution',
  'videoGeneration',
  'embeddingDimensions',
  'pricingNote',
  'openWeight',
  'license',
  'commercialRestrictions',
];

const TOP_LEVEL_ORDER = [
  'version',
  'lastUpdated',
  'verificationLog',
  'providers',
  'developers',
  'models',
  'providerOfferings',
  'tierAllowedModels',
  'providerDefaults',
  'providersInOrder',
];

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const OPENROUTER_LATEST_ALIAS_PREFIX = '~';
const WIRE_ID_AUTHOR_SEPARATOR = '/';
const DEVELOPER_LABEL_SEPARATOR = ':';

function loadDeveloperCatalog() {
  const catalog = readJson(DEVELOPERS_JSON);
  assert.equal(catalog.schemaVersion, 1, 'Unsupported developer catalog schema version');
  const aliasIndex = new Map();
  for (const [developerId, developer] of Object.entries(catalog.developers)) {
    assert.ok(
      typeof developer.label === 'string' && developer.label.length > 0,
      `developer ${developerId} needs a label`,
    );
    assert.ok(
      developer.jurisdiction === null ||
        (typeof developer.jurisdiction === 'string' && /^[A-Z]{2}$/.test(developer.jurisdiction)),
      `developer ${developerId} needs a jurisdiction: an ISO 3166-1 alpha-2 country or null`,
    );
    assert.ok(
      typeof developer.jurisdictionSource === 'string' && developer.jurisdictionSource.length > 0,
      `developer ${developerId} needs the source its jurisdiction was read from`,
    );
    for (const alias of [developerId, ...(developer.aliases ?? [])]) {
      const key = alias.toLowerCase();
      assert.ok(
        !aliasIndex.has(key) || aliasIndex.get(key) === developerId,
        `developer alias ${alias} is claimed by both ${aliasIndex.get(key)} and ${developerId}`,
      );
      aliasIndex.set(key, developerId);
    }
  }
  for (const [providerId, developerId] of Object.entries(catalog.providerDeveloper)) {
    assert.ok(
      catalog.developers[developerId],
      `providerDeveloper ${providerId} names unknown developer ${developerId}`,
    );
  }
  return { catalog, aliasIndex };
}

function wireIdAuthorSegment(model) {
  const wireId = model.apiModelId ?? model.id;
  if (typeof wireId !== 'string') return null;
  const separator = wireId.indexOf(WIRE_ID_AUTHOR_SEPARATOR);
  if (separator <= 0) return null;
  const segment = wireId.slice(0, separator);
  return segment.startsWith(OPENROUTER_LATEST_ALIAS_PREFIX) ? segment.slice(1) : segment;
}

function discoveredDeveloperLabel(model, segment) {
  const name = typeof model.name === 'string' ? model.name : '';
  const separator = name.indexOf(DEVELOPER_LABEL_SEPARATOR);
  return separator > 0 ? name.slice(0, separator).trim() : segment;
}

function resolveModelDeveloper(modelKey, model, developers) {
  const { catalog, aliasIndex } = developers;
  if (typeof model.developer === 'string') {
    const known = aliasIndex.get(model.developer.toLowerCase());
    assert.ok(
      known,
      `${modelKey} names unknown developer ${model.developer}; add it to catalog/developers.json`,
    );
    return { id: known, label: catalog.developers[known].label };
  }
  const inherited = catalog.providerDeveloper[model.provider];
  if (inherited) return { id: inherited, label: catalog.developers[inherited].label };
  const segment = wireIdAuthorSegment(model);
  assert.ok(
    segment,
    `${modelKey} on ${model.provider} needs a developer: providerDeveloper has no entry for that provider and ${String(model.apiModelId ?? model.id)} carries no author segment`,
  );
  const known = aliasIndex.get(segment.toLowerCase());
  if (known) return { id: known, label: catalog.developers[known].label };
  return { id: segment.toLowerCase(), label: discoveredDeveloperLabel(model, segment) };
}

function loadCurationAndSynced() {
  const curation = readJson(CURATION_JSON);
  const synced = readJson(SYNCED_JSON);
  mergeOpenRouterSyncedCatalog(curation, CATALOG_DIR);
  return { curation, synced };
}

async function formatJson(obj, filepath) {
  const cfg = (await prettier.resolveConfig(filepath)) ?? {};
  return prettier.format(JSON.stringify(obj), { ...cfg, parser: 'json', filepath });
}

async function formatTypescript(source, filepath) {
  const cfg = (await prettier.resolveConfig(filepath)) ?? {};
  return prettier.format(source, { ...cfg, parser: 'typescript', filepath });
}

async function writeJson(file, obj) {
  fs.writeFileSync(file, await formatJson(obj, file));
}

function defined(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out;
}

function orderKeys(model) {
  const out = {};
  for (const k of CANONICAL_ORDER) if (k in model && model[k] !== undefined) out[k] = model[k];
  // Safety net: surface any unexpected key (so we never silently drop data).
  for (const k of Object.keys(model)) {
    if (!(k in out) && model[k] !== undefined) out[k] = model[k];
  }
  return out;
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (k in obj) out[k] = obj[k];
  return out;
}

function omit(obj, keys) {
  const drop = new Set(keys);
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (!drop.has(k)) out[k] = v;
  return out;
}

const PROVIDER_MAP = {
  openai: 'openai',
  anthropic: 'anthropic',
  google: 'google',
  xai: 'xai',
  deepseek: 'deepseek',
  qwen: 'alibaba',
  moonshot: 'moonshotai',
  mistral: 'mistral',
  zhipu: 'zhipuai',
  perplexity: 'perplexity',
  groq: 'groq',
  open_router: 'openrouter',
};

function devLookup(dev, model) {
  const apiId = model.apiModelId || model.id;
  if (apiId.endsWith(':free')) return null;
  const providerKey = PROVIDER_MAP[model.provider];
  if (!providerKey) return null;
  const upstream = dev[providerKey]?.models;
  if (!upstream) return null;
  const candidates = [apiId, apiId.split('/').pop()];
  for (const c of candidates) {
    const entry = upstream[c];
    if (entry && entry.cost && entry.cost.input != null) return entry;
  }
  return null;
}

async function loadModelsDev() {
  try {
    const res = await fetch(MODELS_DEV_URL, { signal: AbortSignal.timeout(20000) });
    if (res.ok) return await res.json();
    console.warn(`[sync] models.dev returned HTTP ${res.status}; trying /tmp snapshot`);
  } catch (err) {
    console.warn(`[sync] models.dev fetch failed (${err.message}); trying /tmp snapshot`);
  }
  const snap = '/tmp/modelsdev.json';
  if (fs.existsSync(snap)) return readJson(snap);
  throw new Error('models.dev unreachable and no /tmp snapshot available');
}

async function extract() {
  const current = readJson(MODELS_JSON);
  const dev = await loadModelsDev();

  const curationModels = {};
  const syncedModels = {};
  let upstreamCount = 0;

  for (const [id, model] of Object.entries(current.models)) {
    const curated = omit(model, SYNCED_FIELDS);
    const syncedPart = pick(model, SYNCED_FIELDS);
    const isUpstream = devLookup(dev, model) != null;

    if (isUpstream) {
      upstreamCount += 1;
      curationModels[id] = curated;
      if (Object.keys(syncedPart).length) syncedModels[id] = syncedPart;
    } else {
      const overrides = {};
      const cost = pick(syncedPart, [
        'inputCost',
        'outputCost',
        'cached_input',
        'cached_write',
        'cached_write_1h',
        'cached_write_12h',
      ]);
      if (Object.keys(cost).length) overrides.costOverride = cost;
      if ('contextWindow' in syncedPart) overrides.contextOverride = syncedPart.contextWindow;
      if ('capabilities' in syncedPart) overrides.capabilitiesOverride = syncedPart.capabilities;
      if ('benchmarks' in syncedPart) overrides.benchmarkOverride = syncedPart.benchmarks;
      if ('speed' in syncedPart) overrides.speedOverride = syncedPart.speed;
      if ('released' in syncedPart) overrides.releasedOverride = syncedPart.released;
      curationModels[id] = { ...curated, ...overrides };
    }
  }

  const curation = {
    version: current.version,
    lastUpdated: current.lastUpdated,
    verificationLog: current.verificationLog,
    providers: current.providers,
    models: curationModels,
    tierAllowedModels: current.tierAllowedModels,
    providersInOrder: current.providersInOrder,
  };
  const synced = { source: 'models.dev', models: syncedModels };

  await writeJson(CURATION_JSON, curation);
  await writeJson(SYNCED_JSON, synced);
  console.log(
    `[sync] extract → ${Object.keys(curationModels).length} models ` +
      `(${upstreamCount} upstream / ${Object.keys(syncedModels).length} in synced snapshot)`,
  );
}

function resolveSyncedFields(cur, up) {
  const co = cur.costOverride ?? {};
  const cachedInput = co.cached_input ?? cur.cached_input ?? up.cached_input;
  const baseCapabilities = cur.capabilitiesOverride ?? up.capabilities;
  // it has a cached-read price (cached_input). This avoids string-prefix hacks
  const capabilities =
    baseCapabilities && typeof baseCapabilities === 'object'
      ? { ...baseCapabilities, caching: baseCapabilities.caching ?? cachedInput != null }
      : baseCapabilities;
  return defined({
    contextWindow: cur.contextOverride ?? up.contextWindow,
    inputCost: co.inputCost ?? up.inputCost,
    outputCost: co.outputCost ?? up.outputCost,
    cached_input: cachedInput,
    cached_write: co.cached_write ?? up.cached_write,
    cached_write_1h: co.cached_write_1h ?? up.cached_write_1h,
    cached_write_12h: co.cached_write_12h ?? up.cached_write_12h,
    capabilities,
    benchmarks: cur.benchmarkOverride ?? up.benchmarks,
    speed: cur.speedOverride ?? up.speed,
    released: cur.releasedOverride ?? up.released,
  });
}

const FAMILY_RESOLVED_TOP_LEVEL_KEYS = ['providers', 'tierAllowedModels', 'providerDefaults'];

const PROVIDER_OFFERING_CATEGORIES = ['chat', 'image', 'video', 'audio', 'embedding'];
const PROVIDER_OFFERING_IDENTITY_STATUSES = ['exact', 'unresolved'];
const PROVIDER_OFFERING_BASE_FIELDS = [
  'provider',
  'providerModelId',
  'displayName',
  'category',
  'identityStatus',
  'retiresAt',
  'quotaProbeProtocol',
];
const QUOTA_PROTOCOL_CATEGORIES = {
  chat: 'chat',
  'image-sync': 'image',
  'image-async': 'image',
  'video-async': 'video',
};
const QUOTA_CHAT_PROTOCOLS = ['chat'];
const QUOTA_IMAGE_PROTOCOLS = ['image-sync', 'image-async'];
const QUOTA_VIDEO_PROTOCOLS = ['video-async'];
const QUOTA_MEDIA_PROTOCOLS = [...QUOTA_IMAGE_PROTOCOLS, ...QUOTA_VIDEO_PROTOCOLS];
const QUOTA_VIDEO_RESOLUTIONS = ['480P', '720P', '1080P'];
const QUOTA_VIDEO_SHOT_TYPES = ['single', 'multi'];
const PIXEL_SIZE_PATTERN = /^[1-9]\d*\*[1-9]\d*$/;
const ASPECT_RATIO_PATTERN = /^[1-9]\d*:[1-9]\d*$/;
const UTC_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function isOwnKey(record, value) {
  return typeof value === 'string' && Object.hasOwn(record, value);
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isPixelSize(value) {
  return typeof value === 'string' && PIXEL_SIZE_PATTERN.test(value);
}

function isAspectRatio(value) {
  return typeof value === 'string' && ASPECT_RATIO_PATTERN.test(value);
}

function isUtcInstant(value) {
  if (typeof value !== 'string' || !UTC_INSTANT_PATTERN.test(value)) return false;
  const instant = new Date(value);
  return !Number.isNaN(instant.getTime()) && instant.toISOString() === value;
}

const QUOTA_FIELD_RULES = {
  quotaThinkingRequired: {
    protocols: QUOTA_CHAT_PROTOCOLS,
    accepts: (value) => typeof value === 'boolean',
  },
  quotaChatImageInput: { protocols: QUOTA_CHAT_PROTOCOLS, accepts: (value) => value === true },
  quotaImageSize: { protocols: QUOTA_IMAGE_PROTOCOLS, accepts: isPixelSize },
  quotaPromptExtendUnsupported: {
    protocols: QUOTA_MEDIA_PROTOCOLS,
    accepts: (value) => value === true,
  },
  quotaPromptMaxChars: { protocols: QUOTA_MEDIA_PROTOCOLS, accepts: isPositiveInteger },
  quotaVideoSize: { protocols: QUOTA_VIDEO_PROTOCOLS, accepts: isPixelSize },
  quotaVideoResolution: {
    protocols: QUOTA_VIDEO_PROTOCOLS,
    accepts: (value) => QUOTA_VIDEO_RESOLUTIONS.includes(value),
  },
  quotaVideoRatio: { protocols: QUOTA_VIDEO_PROTOCOLS, accepts: isAspectRatio },
  quotaVideoSeconds: { protocols: QUOTA_VIDEO_PROTOCOLS, accepts: isPositiveInteger },
  quotaVideoDurationFixed: {
    protocols: QUOTA_VIDEO_PROTOCOLS,
    accepts: (value) => value === true,
  },
  quotaVideoShotType: {
    protocols: QUOTA_VIDEO_PROTOCOLS,
    accepts: (value) => QUOTA_VIDEO_SHOT_TYPES.includes(value),
  },
  quotaVideoWatermark: {
    protocols: QUOTA_VIDEO_PROTOCOLS,
    accepts: (value) => typeof value === 'boolean',
  },
};

export function validateProviderOffering(key, offering, providers) {
  assert.ok(isOwnKey(providers, offering.provider), `${key}: unknown offering provider`);
  assert.ok(
    PROVIDER_OFFERING_CATEGORIES.includes(offering.category),
    `${key}: unknown offering category`,
  );
  assert.ok(
    typeof offering.displayName === 'string' && offering.displayName.length > 0,
    `${key}: missing offering label`,
  );
  assert.ok(
    PROVIDER_OFFERING_IDENTITY_STATUSES.includes(offering.identityStatus),
    `${key}: unknown identity status`,
  );
  assert.ok(
    offering.identityStatus === 'unresolved'
      ? offering.providerModelId === null
      : typeof offering.providerModelId === 'string' &&
          /^[a-zA-Z0-9][a-zA-Z0-9./_-]*$/.test(offering.providerModelId) &&
          !offering.providerModelId.includes('..'),
    `${key}: invalid offering identity`,
  );
  if (offering.retiresAt !== undefined) {
    assert.ok(isUtcInstant(offering.retiresAt), `${key}: retiresAt must be an ISO instant in UTC`);
  }

  const protocol = offering.quotaProbeProtocol;
  if (protocol !== undefined) {
    assert.ok(
      isOwnKey(QUOTA_PROTOCOL_CATEGORIES, protocol) && offering.identityStatus === 'exact',
      `${key}: invalid quota probe protocol`,
    );
    assert.ok(
      QUOTA_PROTOCOL_CATEGORIES[protocol] === offering.category,
      `${key}: the ${protocol} protocol serves ${QUOTA_PROTOCOL_CATEGORIES[protocol]} offerings, not ${offering.category}`,
    );
  }
  for (const field of Object.keys(offering)) {
    if (PROVIDER_OFFERING_BASE_FIELDS.includes(field)) continue;
    assert.ok(Object.hasOwn(QUOTA_FIELD_RULES, field), `${key}: unknown offering field ${field}`);
    const rule = QUOTA_FIELD_RULES[field];
    assert.ok(
      rule.protocols.includes(protocol),
      `${key}: ${field} does not belong to ${
        protocol === undefined ? 'an offering without a quota protocol' : `the ${protocol} protocol`
      }`,
    );
    assert.ok(rule.accepts(offering[field]), `${key}: invalid ${field}`);
  }
  assert.ok(
    offering.quotaVideoSize === undefined || offering.quotaVideoResolution === undefined,
    `${key}: a video offering takes quotaVideoSize or quotaVideoResolution, not both`,
  );
  assert.ok(
    offering.quotaVideoRatio === undefined || offering.quotaVideoResolution !== undefined,
    `${key}: quotaVideoRatio requires quotaVideoResolution`,
  );
  if (QUOTA_VIDEO_PROTOCOLS.includes(protocol)) {
    assert.ok(
      offering.quotaVideoSeconds !== undefined,
      `${key}: a ${protocol} offering requires quotaVideoSeconds`,
    );
    assert.ok(
      offering.quotaVideoSize !== undefined || offering.quotaVideoResolution !== undefined,
      `${key}: a ${protocol} offering requires quotaVideoSize or quotaVideoResolution`,
    );
    assert.ok(
      offering.quotaVideoResolution === undefined || offering.quotaVideoRatio !== undefined,
      `${key}: quotaVideoResolution requires quotaVideoRatio`,
    );
  }
  if (QUOTA_IMAGE_PROTOCOLS.includes(protocol)) {
    assert.ok(
      offering.quotaImageSize !== undefined,
      `${key}: an ${protocol} offering requires quotaImageSize`,
    );
  }
}

function buildCatalog(curation, synced, familyCatalog, defaultsCatalog) {
  for (const [key, offering] of Object.entries(curation.providerOfferings ?? {})) {
    validateProviderOffering(key, offering, curation.providers);
  }
  const developers = loadDeveloperCatalog();
  const developerLabels = {};
  const models = {};
  for (const [id, cur] of Object.entries(curation.models)) {
    const up = synced.models[id] ?? {};
    const curatedEmit = omit(cur, OVERRIDE_KEYS);
    const merged = { ...curatedEmit, ...resolveSyncedFields(cur, up) };
    const developer = resolveModelDeveloper(id, merged, developers);
    merged.developer = developer.id;
    developerLabels[developer.id] = {
      label: developer.label,
      jurisdiction: developers.catalog.developers[developer.id]?.jurisdiction ?? null,
    };
    merged.capabilities = projectCompatCapabilities(normalizeCapabilities(merged));
    assert.ok(
      merged.newUntil === undefined ||
        (typeof merged.newUntil === 'string' && ISO_DATE_PATTERN.test(merged.newUntil)),
      `${id} newUntil must be a YYYY-MM-DD date`,
    );
    assert.ok(
      merged.description === undefined ||
        (typeof merged.description === 'string' &&
          merged.description.length <= MODEL_DESCRIPTION_MAX_LENGTH &&
          MODEL_DESCRIPTION_PATTERN.test(merged.description)),
      `${id} description must be one sentence of at most ${MODEL_DESCRIPTION_MAX_LENGTH} characters, starting with a capital and ending with a full stop`,
    );
    assert.ok(
      ['fast', 'balanced', 'best'].includes(merged.qualityTier),
      `${id} has invalid qualityTier ${String(merged.qualityTier)}; expected fast, balanced, or best`,
    );
    models[id] = orderKeys(merged);
  }
  const source = {
    ...curation,
    developers: Object.fromEntries(
      Object.entries(developerLabels).sort(([left], [right]) => left.localeCompare(right)),
    ),
    providerDefaults: compatProviderDefaults(defaultsCatalog),
  };
  const catalog = {};
  for (const key of TOP_LEVEL_ORDER) {
    if (key === 'models') {
      catalog[key] = models;
      continue;
    }
    catalog[key] = FAMILY_RESOLVED_TOP_LEVEL_KEYS.includes(key)
      ? resolveFamilyRefsDeep(source[key], familyCatalog)
      : source[key];
  }
  assert.equal(
    collectFamilyRefs(catalog.models, familyCatalog.policy).size,
    0,
    'Model records must not reference family slots; a family slot resolves to a model record',
  );
  return catalog;
}

const AUTO_POLICY_MODEL_IDS = new Set(['auto', 'auto-economy', 'auto-balanced', 'auto-premium']);
const MEDIA_MODEL_TYPES = new Set(['image', 'video', 'audio', 'tts', 'stt']);
const GENERATED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const IMAGE_ASPECT_RATIO_PATTERN = /^[1-9]\d*:[1-9]\d*$/;

/** The output shapes one image model's provider documents, which the picker and the image route both read. */
function assertImageAspectRatios(modelKey, model) {
  if (model.imageAspectRatios === undefined) return;
  const ratios = model.imageAspectRatios;
  assert.ok(
    model.modelType === 'image' && model.imageApi !== undefined,
    `${modelKey} declares imageAspectRatios but is not an image model with an imageApi`,
  );
  assert.ok(
    Array.isArray(ratios) && ratios.length > 0,
    `${modelKey} imageAspectRatios must be a non-empty array`,
  );
  for (const ratio of ratios) {
    assert.ok(
      typeof ratio === 'string' && IMAGE_ASPECT_RATIO_PATTERN.test(ratio),
      `${modelKey} imageAspectRatios has an invalid ratio ${JSON.stringify(ratio)}`,
    );
  }
  assert.equal(
    new Set(ratios).size,
    ratios.length,
    `${modelKey} imageAspectRatios repeats a ratio`,
  );
}

const CACHE_CLASS = {
  providerImplicitPromptCache: 'provider_implicit_prompt_cache',
  providerExplicitPromptCache: 'provider_explicit_prompt_cache',
  gatewayPromptCache: 'gateway_prompt_cache',
  gatewayResponseCache: 'gateway_response_cache',
  noProviderCache: 'no_provider_cache',
};
const CACHE_CLASSES = new Set(Object.values(CACHE_CLASS));

const COMMERCIAL_STATUS = {
  agiDirect: 'agi_direct',
  customerByok: 'customer_byok',
  authorizedMarketplace: 'authorized_marketplace',
  freeCommercial: 'free_commercial',
  experimentalOnly: 'experimental_only',
  blocked: 'blocked',
};
const COMMERCIAL_STATUSES = new Set(Object.values(COMMERCIAL_STATUS));

const DATA_RETENTION = {
  zeroRetention: 'zero_retention',
  providerDefault: 'provider_default',
  conditional: 'conditional',
  unknown: 'unknown',
};
const DATA_RETENTION_CLASSES = new Set(Object.values(DATA_RETENTION));
const ZERO_DATA_RETENTION_AVAILABILITIES = new Set([
  'default',
  'on_request',
  'per_request_setting',
  'unavailable',
  'unknown',
]);
const TRAINING_POLICIES = new Set(['never', 'opt_in', 'opt_out', 'varies_by_route', 'unknown']);
const CACHE_TOKEN_BILLING_CLASSES = new Set([
  'additional_to_input',
  'included_in_input',
  'unknown',
]);
const REASONING_TOKEN_BILLING_CLASSES = new Set(['included_in_output', 'additional_to_output']);
const UNKNOWN_GOVERNANCE_VALUE = 'unknown';
const GOVERNANCE_FIELDS = [
  'kind',
  'qualification',
  'storageLocations',
  'dataRetentionClass',
  'zeroDataRetentionAvailability',
  'trainsOnInputs',
  'residencyRegions',
  'inferenceLocation',
  'operatorJurisdiction',
  'zeroDataRetention',
  'creditPurchaseFee',
  'source',
  'verifiedOn',
  'note',
  'cacheTokenBillingClass',
  'cacheTokenBillingSource',
  'cacheTokenBillingVerifiedOn',
  'cacheTokenBillingNote',
  'reasoningTokenBillingClass',
  'reasoningTokenBillingSource',
  'reasoningTokenBillingVerifiedOn',
  'reasoningTokenBillingNote',
];
const GOVERNANCE_SOURCE_URL_PREFIX = 'https://';
const REPOSITORY_CONTRACT_SOURCE_PREFIX = 'AGENTS.md#';
const INFERENCE_LOCATION_FIELDS = ['scope', 'regions', 'source', 'verifiedOn', 'note'];
const FIXED_INFERENCE_LOCATION = 'fixed';
const ROUTE_PIN_INFERENCE_LOCATION = 'route_pin';
const UNDOCUMENTED_INFERENCE_LOCATION = 'undocumented';
const INFERENCE_LOCATION_SCOPES = new Set([
  FIXED_INFERENCE_LOCATION,
  ROUTE_PIN_INFERENCE_LOCATION,
  UNDOCUMENTED_INFERENCE_LOCATION,
]);

function validateInferenceLocation(label, location) {
  if (location === undefined) return;
  assert.equal(typeof location, 'object', `${label} inferenceLocation must be an object`);
  const unsupported = Object.keys(location).filter(
    (key) => !INFERENCE_LOCATION_FIELDS.includes(key),
  );
  assert.deepEqual(
    unsupported,
    [],
    `${label} inferenceLocation has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    INFERENCE_LOCATION_SCOPES.has(location.scope),
    `${label} inferenceLocation.scope ${String(location.scope)} is not a known scope`,
  );
  if (location.scope === FIXED_INFERENCE_LOCATION) {
    assert.ok(
      Array.isArray(location.regions) &&
        location.regions.length > 0 &&
        location.regions.every((region) => typeof region === 'string' && region.length > 0),
      `${label} a fixed inferenceLocation must name the regions it runs in`,
    );
  } else if (location.scope === ROUTE_PIN_INFERENCE_LOCATION) {
    assert.ok(
      location.regions === undefined ||
        (Array.isArray(location.regions) &&
          location.regions.length > 0 &&
          location.regions.every((region) => typeof region === 'string' && region.length > 0)),
      `${label} a route_pin inferenceLocation names, when it names any, where an unpinned route runs`,
    );
  } else {
    assert.equal(
      location.regions,
      undefined,
      `${label} an undocumented inferenceLocation names no regions`,
    );
  }
  assert.ok(
    typeof location.source === 'string' && location.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX),
    `${label} inferenceLocation must cite the https page it was read from`,
  );
  assert.ok(
    typeof location.verifiedOn === 'string' && ISO_DATE_PATTERN.test(location.verifiedOn),
    `${label} inferenceLocation must carry the calendar day its source was read`,
  );
}

const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/u;
const OPERATOR_JURISDICTION_FIELDS = ['country', 'source', 'verifiedOn', 'note'];
const ZERO_DATA_RETENTION_FIELDS = ['mode', 'source', 'verifiedOn', 'note'];
const ZERO_DATA_RETENTION_MODES = new Set([
  'default',
  'per_request_sent',
  'per_request_unsent',
  'none',
  'unknown',
]);

function validateSourcedRecord(label, name, record, allowedFields) {
  assert.equal(typeof record, 'object', `${label} ${name} must be an object`);
  const unsupported = Object.keys(record).filter((key) => !allowedFields.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${label} ${name} has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    typeof record.source === 'string' && record.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX),
    `${label} ${name} must cite the https page it was read from`,
  );
  assert.ok(
    typeof record.verifiedOn === 'string' && ISO_DATE_PATTERN.test(record.verifiedOn),
    `${label} ${name} must carry the calendar day its source was read`,
  );
}

function validateOperatorJurisdiction(label, operator) {
  if (operator === undefined) return;
  validateSourcedRecord(label, 'operatorJurisdiction', operator, OPERATOR_JURISDICTION_FIELDS);
  assert.ok(
    typeof operator.country === 'string' && COUNTRY_CODE_PATTERN.test(operator.country),
    `${label} operatorJurisdiction.country must be an upper-case ISO 3166-1 alpha-2 code`,
  );
}

// Whether a transport runs inference itself or resells other operators' endpoints.
const GOVERNANCE_KINDS = new Set(['operator', 'gateway']);
const OPERATOR_KIND = 'operator';
const GATEWAY_KIND = 'gateway';

// Qualification is whether managed traffic may use an operator or a route on
// privacy, legal, security and operational grounds. It is separate from
// commercialStatus, which records commercial terms only. Order is restrictiveness.
const QUALIFICATION_STATUSES = ['qualified', 'restricted', 'unreviewed', 'disabled'];
const QUALIFICATION_REASONS = new Set([
  'terms',
  'retention',
  'training',
  'location',
  'legal_pending',
  'funds',
  'security',
  'quality',
]);
const QUALIFICATION_FIELDS = ['status', 'reasons', 'reviewedOn', 'source', 'note'];
const QUALIFIED = 'qualified';
const UNREVIEWED_QUALIFICATION = Object.freeze({
  status: QUALIFIED,
  reasons: [],
  reviewedOn: null,
  source: null,
});
const STORAGE_LOCATION_FIELDS = ['regions', 'source', 'verifiedOn', 'note'];

const LEGAL_PENDING_REASON = 'legal_pending';

function validateQualification(label, qualification) {
  if (qualification === undefined) return undefined;
  assert.equal(typeof qualification, 'object', `${label} qualification must be an object`);
  const unsupported = Object.keys(qualification).filter(
    (key) => !QUALIFICATION_FIELDS.includes(key),
  );
  assert.deepEqual(
    unsupported,
    [],
    `${label} qualification has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    QUALIFICATION_STATUSES.includes(qualification.status),
    `${label} qualification.status ${String(qualification.status)} is not a known status`,
  );
  assert.ok(
    Array.isArray(qualification.reasons) &&
      qualification.reasons.every((reason) => QUALIFICATION_REASONS.has(reason)),
    `${label} qualification.reasons must list known reason codes`,
  );
  assert.ok(
    qualification.status === QUALIFIED || qualification.reasons.length > 0,
    `${label} a qualification other than qualified must give its reasons`,
  );
  assert.ok(
    typeof qualification.source === 'string' &&
      qualification.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX),
    `${label} qualification must cite the https page its finding rests on`,
  );
  assert.ok(
    typeof qualification.reviewedOn === 'string' && ISO_DATE_PATTERN.test(qualification.reviewedOn),
    `${label} qualification must carry the calendar day it was reviewed`,
  );
  return defined({ ...qualification, reasons: [...qualification.reasons] });
}

function validateStorageLocations(label, storage) {
  if (storage === undefined) return;
  validateSourcedRecord(label, 'storageLocations', storage, STORAGE_LOCATION_FIELDS);
  assert.ok(
    Array.isArray(storage.regions) && storage.regions.length > 0,
    `${label} storageLocations must name the regions content is stored in`,
  );
}

function validateTransportZeroDataRetention(label, retention) {
  if (retention === undefined) return;
  validateSourcedRecord(label, 'zeroDataRetention', retention, ZERO_DATA_RETENTION_FIELDS);
  assert.ok(
    ZERO_DATA_RETENTION_MODES.has(retention.mode),
    `${label} zeroDataRetention.mode ${String(retention.mode)} is not a known mode`,
  );
}

function governanceIsEntirelyUnknown(entry) {
  return (
    entry.dataRetentionClass === UNKNOWN_GOVERNANCE_VALUE &&
    entry.zeroDataRetentionAvailability === UNKNOWN_GOVERNANCE_VALUE &&
    entry.trainsOnInputs === UNKNOWN_GOVERNANCE_VALUE &&
    entry.residencyRegions === null
  );
}

const CREDIT_PURCHASE_FEE_FIELDS = ['rate', 'source', 'verifiedOn', 'note'];
const MAX_CREDIT_PURCHASE_FEE_RATE = 0.5;

function validateCreditPurchaseFee(label, fee) {
  if (fee === undefined) return;
  assert.equal(typeof fee, 'object', `${label} creditPurchaseFee must be an object`);
  const unsupported = Object.keys(fee).filter((key) => !CREDIT_PURCHASE_FEE_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${label} creditPurchaseFee has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    typeof fee.rate === 'number' && fee.rate > 0 && fee.rate <= MAX_CREDIT_PURCHASE_FEE_RATE,
    `${label} creditPurchaseFee.rate must be a share between 0 and ${MAX_CREDIT_PURCHASE_FEE_RATE}`,
  );
  assert.ok(
    typeof fee.source === 'string' && fee.source.startsWith(HTTPS_URL_PREFIX),
    `${label} creditPurchaseFee.source must be the https page that states it`,
  );
  assert.ok(
    typeof fee.verifiedOn === 'string' && ISO_DAY_PATTERN.test(fee.verifiedOn),
    `${label} creditPurchaseFee.verifiedOn must be an ISO day`,
  );
}

const BUYER_SALES_TAX_FIELDS = ['rate', 'providers', 'source', 'verifiedOn', 'note'];

/** The one sales tax rate AGI pays, by the providers that charge it. */
function buyerSalesTaxByProvider(governanceCatalog) {
  const tax = governanceCatalog.buyerSalesTax;
  if (tax === undefined) return {};
  const unsupported = Object.keys(tax).filter((key) => !BUYER_SALES_TAX_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `buyerSalesTax has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    typeof tax.rate === 'number' && tax.rate > 0 && tax.rate <= MAX_CREDIT_PURCHASE_FEE_RATE,
    `buyerSalesTax.rate must be a share between 0 and ${MAX_CREDIT_PURCHASE_FEE_RATE}`,
  );
  assert.ok(
    typeof tax.source === 'string' && tax.source.startsWith(HTTPS_URL_PREFIX),
    'buyerSalesTax.source must be the https page that shows it',
  );
  assert.ok(
    typeof tax.verifiedOn === 'string' && ISO_DAY_PATTERN.test(tax.verifiedOn),
    'buyerSalesTax.verifiedOn must be an ISO day',
  );
  assert.ok(
    Array.isArray(tax.providers) && new Set(tax.providers).size === tax.providers.length,
    'buyerSalesTax.providers must list each provider once',
  );
  for (const providerId of tax.providers) {
    assert.ok(
      Object.hasOwn(governanceCatalog.governance, providerId),
      `buyerSalesTax names ${providerId}, which has no governance record`,
    );
  }
  return Object.fromEntries(tax.providers.map((providerId) => [providerId, tax.rate]));
}

function normalizeProviderGovernance(governanceCatalog) {
  const governance = {};
  const salesTax = buyerSalesTaxByProvider(governanceCatalog);
  for (const [providerId, entry] of Object.entries(governanceCatalog.governance)) {
    const label = `Provider governance ${providerId}`;
    const unsupported = Object.keys(entry).filter((key) => !GOVERNANCE_FIELDS.includes(key));
    assert.deepEqual(unsupported, [], `${label} has unsupported keys: ${unsupported.join(', ')}`);
    assert.ok(
      DATA_RETENTION_CLASSES.has(entry.dataRetentionClass),
      `${label} dataRetentionClass ${String(entry.dataRetentionClass)} is not a known class`,
    );
    assert.ok(
      ZERO_DATA_RETENTION_AVAILABILITIES.has(entry.zeroDataRetentionAvailability),
      `${label} zeroDataRetentionAvailability ${String(entry.zeroDataRetentionAvailability)} is not a known value`,
    );
    assert.ok(
      TRAINING_POLICIES.has(entry.trainsOnInputs),
      `${label} trainsOnInputs ${String(entry.trainsOnInputs)} is not a known value`,
    );
    assert.ok(
      entry.residencyRegions === null ||
        (Array.isArray(entry.residencyRegions) && entry.residencyRegions.length > 0),
      `${label} residencyRegions must be a non-empty array or null for unknown`,
    );
    validateInferenceLocation(label, entry.inferenceLocation);
    validateOperatorJurisdiction(label, entry.operatorJurisdiction);
    validateTransportZeroDataRetention(label, entry.zeroDataRetention);
    validateQualification(label, entry.qualification);
    validateStorageLocations(label, entry.storageLocations);
    validateCreditPurchaseFee(label, entry.creditPurchaseFee);
    assert.ok(
      entry.kind === undefined || GOVERNANCE_KINDS.has(entry.kind),
      `${label} kind ${String(entry.kind)} is not operator or gateway`,
    );
    if (governanceIsEntirelyUnknown(entry)) {
      assert.equal(
        entry.source,
        undefined,
        `${label} records nothing verified, so it must not claim a source`,
      );
    } else {
      assert.ok(
        typeof entry.source === 'string' &&
          (entry.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX) ||
            entry.source.startsWith(REPOSITORY_CONTRACT_SOURCE_PREFIX)),
        `${label} must cite an https source or the repository trust contract`,
      );
      assert.ok(
        typeof entry.verifiedOn === 'string' && ISO_DATE_PATTERN.test(entry.verifiedOn),
        `${label} must carry the calendar day its source was read`,
      );
    }
    assert.ok(
      CACHE_TOKEN_BILLING_CLASSES.has(entry.cacheTokenBillingClass),
      `${label} cacheTokenBillingClass ${String(entry.cacheTokenBillingClass)} is not a known class`,
    );
    if (entry.cacheTokenBillingClass === UNKNOWN_GOVERNANCE_VALUE) {
      assert.equal(
        entry.cacheTokenBillingSource,
        undefined,
        `${label} records nothing verified about cache-token billing, so it must not claim a source`,
      );
    } else {
      assert.ok(
        typeof entry.cacheTokenBillingSource === 'string' &&
          (entry.cacheTokenBillingSource.startsWith(GOVERNANCE_SOURCE_URL_PREFIX) ||
            entry.cacheTokenBillingSource.startsWith(REPOSITORY_CONTRACT_SOURCE_PREFIX)),
        `${label} must cite an https source or the repository trust contract for cacheTokenBillingClass`,
      );
      assert.ok(
        typeof entry.cacheTokenBillingVerifiedOn === 'string' &&
          ISO_DATE_PATTERN.test(entry.cacheTokenBillingVerifiedOn),
        `${label} must carry the calendar day cacheTokenBillingClass was verified`,
      );
    }
    if (entry.reasoningTokenBillingClass !== undefined) {
      assert.ok(
        REASONING_TOKEN_BILLING_CLASSES.has(entry.reasoningTokenBillingClass),
        `${label} reasoningTokenBillingClass ${String(entry.reasoningTokenBillingClass)} is not a known class`,
      );
      assert.ok(
        typeof entry.reasoningTokenBillingSource === 'string' &&
          (entry.reasoningTokenBillingSource.startsWith(GOVERNANCE_SOURCE_URL_PREFIX) ||
            entry.reasoningTokenBillingSource.startsWith(REPOSITORY_CONTRACT_SOURCE_PREFIX)),
        `${label} must cite an https source or the repository trust contract for reasoningTokenBillingClass`,
      );
      assert.ok(
        typeof entry.reasoningTokenBillingVerifiedOn === 'string' &&
          ISO_DATE_PATTERN.test(entry.reasoningTokenBillingVerifiedOn),
        `${label} must carry the calendar day reasoningTokenBillingClass was verified`,
      );
    }
    governance[providerId] = defined({ ...entry, buyerSalesTaxRate: salesTax[providerId] });
  }
  return governance;
}

const COMPUTE_PRICING_UNITS = new Set(['usd_per_vcpu_second']);
const COMPUTE_PRICING_FIELDS = [
  'unit',
  'ratePerUnit',
  'ramRatePerGibSecond',
  'source',
  'verifiedOn',
  'note',
];

function normalizeProviderComputePricing(computePricingCatalog) {
  const computePricing = {};
  for (const [providerId, entry] of Object.entries(computePricingCatalog.computePricing)) {
    const label = `Provider compute pricing ${providerId}`;
    const unsupported = Object.keys(entry).filter((key) => !COMPUTE_PRICING_FIELDS.includes(key));
    assert.deepEqual(unsupported, [], `${label} has unsupported keys: ${unsupported.join(', ')}`);
    assert.ok(
      COMPUTE_PRICING_UNITS.has(entry.unit),
      `${label} unit ${String(entry.unit)} is not a known compute pricing unit`,
    );
    assert.ok(
      typeof entry.ratePerUnit === 'number' && entry.ratePerUnit > 0,
      `${label} ratePerUnit must be a positive number`,
    );
    assert.ok(
      entry.ramRatePerGibSecond === undefined ||
        (typeof entry.ramRatePerGibSecond === 'number' && entry.ramRatePerGibSecond > 0),
      `${label} ramRatePerGibSecond must be a positive number when declared`,
    );
    assert.ok(
      typeof entry.source === 'string' &&
        (entry.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX) ||
          entry.source.startsWith(REPOSITORY_CONTRACT_SOURCE_PREFIX)),
      `${label} must cite an https source or the repository trust contract`,
    );
    assert.ok(
      typeof entry.verifiedOn === 'string' && ISO_DATE_PATTERN.test(entry.verifiedOn),
      `${label} must carry the calendar day its source was read`,
    );
    computePricing[providerId] = defined({ ...entry });
  }
  return computePricing;
}

const HARNESS_PROTOCOL = {
  openaiChat: 'openai_chat',
  openaiResponses: 'openai_responses',
  anthropicMessages: 'anthropic_messages',
  geminiNative: 'gemini_native',
  providerNative: 'provider_native',
};
const HARNESS_PROTOCOLS = new Set(Object.values(HARNESS_PROTOCOL));
const HARNESS_HOST_POLICY = {
  allowlistOnly: 'allowlist_only',
  registryDeclared: 'registry_declared',
};
const HARNESS_HOST_POLICIES = new Set(Object.values(HARNESS_HOST_POLICY));
const HARNESS_FIELDS = [
  'provider',
  'apiFamily',
  'adapter',
  'trustModes',
  'features',
  'protocol',
  'baseUrl',
  'apiKeyEnv',
  'hostPolicy',
  'gatewayId',
  'requestParameters',
  'mediaInput',
  'responseFormats',
];
const RESPONSE_FORMATS = ['json_object', 'json_schema'];
const MEDIA_INPUT_FIELDS = [
  'maxImagesPerRequest',
  'documentMediaTypes',
  'maxDocumentPagesPerRequest',
];
const REQUEST_PARAMETERS = [
  'top_p',
  'stop',
  'seed',
  'frequency_penalty',
  'presence_penalty',
  'logit_bias',
  'user',
];
const GATEWAY_PROTOCOL_HARNESS_PROTOCOL = {
  openai_chat_completions: 'openai_chat',
  anthropic_messages: 'anthropic_messages',
};
const GATEWAY_FIELDS = [
  'id',
  'displayName',
  'protocol',
  'baseUrlEnv',
  'apiKeyEnv',
  'extraHeaderEnvs',
  'host',
  'discount',
];
const GATEWAY_DISCOUNT_FIELDS = ['requestField', 'minPercent', 'source', 'verifiedOn'];
const REQUEST_FIELD_PATTERN = /^[a-z][a-z0-9_]*$/u;
const MIN_DISCOUNT_PERCENT = 0;
const MAX_DISCOUNT_PERCENT = 99.99;
const PERCENT_DENOMINATOR = 100;
const GATEWAY_DISCOUNT_POLICY = 'gateway';
const DISCOUNTABLE_PRICING_FIELDS = [
  'inputPerMillion',
  'outputPerMillion',
  'cacheReadPerMillion',
  'cacheWritePerMillion',
  'cacheWrite1hPerMillion',
  'cacheWrite12hPerMillion',
];
const ISO_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const HTTPS_URL_PREFIX = 'https://';
const HTTPS_URL_PROTOCOL = 'https:';
const API_KEY_ENV_PATTERN = /^[A-Z][A-Z0-9_]*$/u;

const MANAGED_CLOUD_TRUST_MODE = 'managed_cloud';
const ROUTE_PRICING_FIELDS = [
  'inputPerMillion',
  'outputPerMillion',
  'cacheReadPerMillion',
  'cacheWritePerMillion',
  'cacheWrite1hPerMillion',
  'cacheWrite12hPerMillion',
];
const ADDITIONAL_ROUTE_FIELDS = [
  'provider',
  'qualification',
  'harnessId',
  'upstreamModelId',
  'cacheClass',
  'commercialStatus',
  'pricing',
  'pricingNote',
  'discount',
  'responseFormats',
  'upstreamPin',
  'quantization',
  'dataRetention',
  'training',
];
const DEFAULT_ROUTE_FIELDS = [
  'harnessId',
  'cacheClass',
  'commercialStatus',
  'upstreamPin',
  'quantization',
];
const UPSTREAM_PIN_FIELDS = ['region', 'endpoints', 'operatorJurisdiction', 'source', 'verifiedOn'];
// Harness features an adapter declares when it sends a route's pin on the wire
// with fallbacks off. A pin on a harness without the feature would label a
// request with a region it was never held to, so compile refuses it.
const UPSTREAM_REGION_PIN_FEATURE = 'upstreamRegionPin';
const UPSTREAM_ENDPOINT_PIN_FEATURE = 'upstreamEndpointPin';
// OpenRouter's published quantization levels
// (https://openrouter.ai/docs/guides/routing/provider-selection, read 2026-11-29),
// without `unknown`: an undeclared precision is an absent field.
const ROUTE_QUANTIZATIONS = new Set([
  'int4',
  'int8',
  'fp4',
  'mxfp4',
  'nvfp4',
  'fp6',
  'fp8',
  'mxfp8',
  'fp16',
  'bf16',
  'fp32',
]);

function harnessImplementsFeature(harness, feature) {
  return harness.features?.[feature]?.implementation === 'implemented';
}

function normalizeUpstreamPin(label, pin, harness, harnessId) {
  if (pin === undefined) return undefined;
  assert.equal(typeof pin, 'object', `${label}.upstreamPin must be an object`);
  const unsupported = Object.keys(pin).filter((key) => !UPSTREAM_PIN_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${label}.upstreamPin has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    pin.region === undefined || (typeof pin.region === 'string' && pin.region.length > 0),
    `${label}.upstreamPin.region must be a non-empty region when present`,
  );
  // A pin may omit its region only when it names exact endpoints and the
  // country of the company that runs them: a developer's own endpoint publishes
  // no region, so the operator is what the legal rule judges it by.
  assert.ok(
    pin.region !== undefined ||
      (Array.isArray(pin.endpoints) && typeof pin.operatorJurisdiction === 'string'),
    `${label}.upstreamPin without a region must name its endpoints and their operatorJurisdiction`,
  );
  assert.ok(
    pin.endpoints === undefined ||
      (Array.isArray(pin.endpoints) &&
        pin.endpoints.length > 0 &&
        pin.endpoints.every((endpoint) => typeof endpoint === 'string' && endpoint.length > 0) &&
        new Set(pin.endpoints).size === pin.endpoints.length),
    `${label}.upstreamPin.endpoints must be distinct non-empty endpoint slugs`,
  );
  assert.ok(
    pin.operatorJurisdiction === undefined ||
      (typeof pin.operatorJurisdiction === 'string' &&
        COUNTRY_CODE_PATTERN.test(pin.operatorJurisdiction)),
    `${label}.upstreamPin.operatorJurisdiction must be an upper-case ISO 3166-1 alpha-2 code`,
  );
  assert.ok(
    typeof pin.source === 'string' && pin.source.startsWith(HTTPS_URL_PREFIX),
    `${label}.upstreamPin must cite the https page that lists its endpoints`,
  );
  assert.ok(
    typeof pin.verifiedOn === 'string' && ISO_DAY_PATTERN.test(pin.verifiedOn),
    `${label}.upstreamPin must carry the calendar day its source was read`,
  );
  const feature =
    pin.endpoints === undefined ? UPSTREAM_REGION_PIN_FEATURE : UPSTREAM_ENDPOINT_PIN_FEATURE;
  assert.ok(
    harnessImplementsFeature(harness, feature),
    `${label}.upstreamPin needs harness ${harnessId} to implement ${feature}`,
  );
  return defined({
    region: pin.region,
    endpoints: pin.endpoints ? [...pin.endpoints] : undefined,
    operatorJurisdiction: pin.operatorJurisdiction,
    source: pin.source,
    verifiedOn: pin.verifiedOn,
  });
}

// A route may only narrow its transport's retention class. A gateway whose
// zero-retention filter is per request ("conditional") reaches no zero-retention
// endpoint when the route is pinned to an operator that retains, so that route
// declares the operator's own class and admission keeps it from zero-retention
// workspaces instead of sending them a request that cannot be served.
const ROUTE_RETENTION_NARROWING = new Set(['provider_default', 'unknown']);

function routeDataRetention(label, additional, transportClass) {
  if (additional.dataRetention === undefined) return transportClass;
  assert.ok(
    ROUTE_RETENTION_NARROWING.has(additional.dataRetention),
    `${label}.dataRetention may only narrow the transport's class, to provider_default or unknown`,
  );
  assert.ok(
    additional.upstreamPin?.endpoints?.length > 0,
    `${label}.dataRetention narrows retention only for a route pinned to named endpoints`,
  );
  return additional.dataRetention;
}

// A gateway whose training posture depends on the endpoint it reaches
// ("varies_by_route") may record the posture of a route pinned to one
// operator's own endpoints, with fallbacks off, when sources show it: the
// gateway's own terms for the transport and the operator's for the endpoint.
// It may only state a posture that keeps inputs out of training.
const ROUTE_TRAINING_FIELDS = ['trainsOnInputs', 'sources', 'verifiedOn'];
const ROUTE_TRAINING_NARROWING = new Set(['never']);
const ROUTE_TRAINING_MIN_SOURCES = 2;

function normalizeRouteTraining(label, additional, governance) {
  const training = additional.training;
  if (training === undefined) return undefined;
  assert.equal(typeof training, 'object', `${label}.training must be an object`);
  const unsupported = Object.keys(training).filter((key) => !ROUTE_TRAINING_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${label}.training has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.equal(
    governance[additional.provider]?.trainsOnInputs,
    'varies_by_route',
    `${label}.training is recorded only on a gateway whose posture varies by route`,
  );
  assert.ok(
    additional.upstreamPin?.endpoints?.length > 0 &&
      typeof additional.upstreamPin.operatorJurisdiction === 'string',
    `${label}.training is recorded only for a route pinned to one operator's named endpoints`,
  );
  assert.ok(
    ROUTE_TRAINING_NARROWING.has(training.trainsOnInputs),
    `${label}.training.trainsOnInputs may only state never`,
  );
  assert.ok(
    Array.isArray(training.sources) &&
      training.sources.length >= ROUTE_TRAINING_MIN_SOURCES &&
      training.sources.every(
        (source) => typeof source === 'string' && source.startsWith(HTTPS_URL_PREFIX),
      ),
    `${label}.training must cite the gateway's and the operator's https terms`,
  );
  assert.ok(
    typeof training.verifiedOn === 'string' && ISO_DAY_PATTERN.test(training.verifiedOn),
    `${label}.training.verifiedOn must be an ISO day`,
  );
  return {
    trainsOnInputs: training.trainsOnInputs,
    sources: [...training.sources],
    verifiedOn: training.verifiedOn,
  };
}

function normalizeQuantization(label, quantization) {
  if (quantization === undefined) return undefined;
  assert.ok(
    ROUTE_QUANTIZATIONS.has(quantization),
    `${label}.quantization ${String(quantization)} is not a published quantization level`,
  );
  return quantization;
}

const ENDPOINT_HOST_MATCHES = new Set(['host', 'hostSuffix', 'domain', 'baseUrl']);
const ENDPOINT_HOST_FIELDS = [
  'match',
  'pattern',
  'endpointClass',
  'longTtlPromptCache',
  'hostPattern',
];
const ENDPOINT_CLASSES = new Set([
  'anthropic-public',
  'chutes-native',
  'deepseek-native',
  'github-copilot-native',
  'groq-native',
  'mistral-public',
  'moonshot-native',
  'modelstudio-native',
  'openai-public',
  'openai-codex',
  'opencode-native',
  'openrouter',
  'xai-native',
  'zai-native',
  'google-generative-ai',
  'google-vertex',
]);
const BASE_URL_MATCH = 'baseUrl';

const PROVIDER_DEFAULT_FIELDS = ['modelKey', 'source', 'verifiedOn', 'note'];

function compatProviderDefaults(defaultsCatalog) {
  return Object.fromEntries(
    Object.entries(defaultsCatalog.defaults).map(([providerId, byCapability]) => [
      providerId,
      Object.fromEntries(
        Object.entries(byCapability).map(([capability, entry]) => [capability, entry.modelKey]),
      ),
    ]),
  );
}

function normalizeProviderDefaults(defaultsCatalog, catalog, capabilities) {
  const defaults = {};
  for (const [providerId, byCapability] of Object.entries(defaultsCatalog.defaults)) {
    assert.ok(
      catalog.providers[providerId],
      `Provider default ${providerId} is not a catalog provider`,
    );
    defaults[providerId] = {};
    for (const [capability, entry] of Object.entries(byCapability)) {
      const label = `Provider default ${providerId}.${capability}`;
      const unsupported = Object.keys(entry).filter(
        (key) => !PROVIDER_DEFAULT_FIELDS.includes(key),
      );
      assert.deepEqual(unsupported, [], `${label} has unsupported keys: ${unsupported.join(', ')}`);
      assert.ok(
        CAPABILITY_NAMES.includes(capability),
        `${label} names ${capability}, which is not a registry capability`,
      );
      const resolved = catalog.providerDefaults?.[providerId]?.[capability];
      assert.ok(resolved, `${label} did not resolve to a model key`);
      const model = catalog.models[resolved];
      assert.ok(model, `${label} resolves to ${resolved}, which is not a catalog model`);
      assert.equal(
        model.provider,
        providerId,
        `${label} resolves to ${resolved}, which belongs to ${model.provider}`,
      );
      assert.notEqual(model.deprecated, true, `${label} resolves to the deprecated ${resolved}`);
      assert.equal(
        capabilities[resolved]?.[capability],
        true,
        `${label} resolves to ${resolved}, which does not offer ${capability}`,
      );
      assert.ok(
        typeof entry.source === 'string' && entry.source.length > 0,
        `${label} must name what grounds the choice`,
      );
      assert.ok(
        typeof entry.verifiedOn === 'string' && ISO_DATE_PATTERN.test(entry.verifiedOn),
        `${label} must carry the day the choice was made`,
      );
      defaults[providerId][capability] = defined({ ...entry, modelKey: resolved });
    }
  }
  return defaults;
}

function assertAmbiguousCapabilitiesAreResolved(defaultsCatalog, catalog, capabilities, defaults) {
  for (const capability of defaultsCatalog.requiredDefaultCapabilities) {
    const activeByProvider = {};
    for (const [modelKey, model] of Object.entries(catalog.models)) {
      if (capabilities[modelKey]?.[capability] !== true) continue;
      if (model.deprecated === true) continue;
      (activeByProvider[model.provider] ??= []).push(modelKey);
    }
    for (const [providerId, modelKeys] of Object.entries(activeByProvider)) {
      if (modelKeys.length < 2) continue;
      assert.ok(
        defaults[providerId]?.[capability],
        `Provider ${providerId} serves ${modelKeys.length} active ${capability} models (${modelKeys.sort().join(', ')}) and must declare which one is its default`,
      );
    }
  }
}

function normalizeProviderHosts(hostCatalog) {
  const seen = new Set();
  const rules = hostCatalog.hosts.map((rule, index) => {
    const label = `Provider host rule ${index}`;
    const unsupported = Object.keys(rule).filter((key) => !ENDPOINT_HOST_FIELDS.includes(key));
    assert.deepEqual(unsupported, [], `${label} has unsupported keys: ${unsupported.join(', ')}`);
    assert.ok(
      ENDPOINT_HOST_MATCHES.has(rule.match),
      `${label} match ${String(rule.match)} is unknown`,
    );
    assert.ok(
      typeof rule.pattern === 'string' && rule.pattern.length > 0,
      `${label} must carry a pattern`,
    );
    assert.ok(
      ENDPOINT_CLASSES.has(rule.endpointClass),
      `${label} endpointClass ${String(rule.endpointClass)} is unknown`,
    );
    assert.equal(
      typeof rule.longTtlPromptCache,
      'boolean',
      `${label} must state whether the endpoint serves a long time-to-live prompt cache`,
    );
    if (rule.match === BASE_URL_MATCH) {
      assert.equal(
        rule.pattern,
        rule.pattern.toLowerCase().replace(/\/+$/u, ''),
        `${label} base URL must be lowercase and carry no trailing slash`,
      );
    }
    if (rule.hostPattern !== undefined) {
      new RegExp(rule.hostPattern, 'u');
    }
    const key = `${rule.match}:${rule.pattern}`;
    assert.ok(!seen.has(key), `${label} duplicates ${key}`);
    seen.add(key);
    return defined({ ...rule });
  });
  assert.ok(
    Array.isArray(hostCatalog.localHosts) && hostCatalog.localHosts.length > 0,
    'Provider host catalog must list the local endpoint hosts',
  );
  assert.ok(
    Array.isArray(hostCatalog.localHostSuffixes) && hostCatalog.localHostSuffixes.length > 0,
    'Provider host catalog must list the local endpoint host suffixes',
  );
  return {
    rules,
    localHosts: [...hostCatalog.localHosts],
    localHostSuffixes: [...hostCatalog.localHostSuffixes],
  };
}

function declaredDataRetention(governance, provider) {
  const entry = governance[provider];
  assert.ok(entry, `Provider ${provider} has no governance record in provider-governance.json`);
  return entry.dataRetentionClass;
}

function routeId(provider, modelKey) {
  return `${provider}/${modelKey}`;
}

function derivedCacheClass(model) {
  if (model.cached_write !== undefined || model.cached_write_1h !== undefined) {
    return CACHE_CLASS.providerExplicitPromptCache;
  }
  if (model.cached_input !== undefined) return CACHE_CLASS.providerImplicitPromptCache;
  return CACHE_CLASS.noProviderCache;
}

function derivedCommercialStatus(harness) {
  return harness.trustModes.includes(MANAGED_CLOUD_TRUST_MODE)
    ? COMMERCIAL_STATUS.agiDirect
    : COMMERCIAL_STATUS.customerByok;
}

function normalizeRoutePricing(label, pricing, cacheClass) {
  assert.ok(
    pricing && typeof pricing === 'object' && !Array.isArray(pricing),
    `${label} pricing must be an object`,
  );
  const unknown = Object.keys(pricing).filter(
    (key) => !ROUTE_PRICING_FIELDS.includes(key) && !ROUTE_PROMO_PRICING_FIELDS.includes(key),
  );
  assert.deepEqual(unknown, [], `${label} pricing has unsupported keys: ${unknown.join(', ')}`);
  for (const field of ['inputPerMillion', 'outputPerMillion']) {
    assert.ok(
      typeof pricing[field] === 'number' && pricing[field] >= 0,
      `${label} pricing.${field} is required and must be a non-negative number`,
    );
  }
  if (cacheClass !== CACHE_CLASS.noProviderCache) {
    assert.ok(
      typeof pricing.cacheReadPerMillion === 'number' && pricing.cacheReadPerMillion >= 0,
      `${label} pricing.cacheReadPerMillion is required for cache class ${cacheClass}`,
    );
    if (
      cacheClass === CACHE_CLASS.providerExplicitPromptCache ||
      cacheClass === CACHE_CLASS.gatewayPromptCache
    ) {
      assert.ok(
        typeof pricing.cacheWritePerMillion === 'number' && pricing.cacheWritePerMillion >= 0,
        `${label} pricing.cacheWritePerMillion is required for cache class ${cacheClass}`,
      );
    }
  }
  return defined({
    currency: 'USD',
    unit: 'per_million_tokens',
    inputPerMillion: pricing.inputPerMillion,
    outputPerMillion: pricing.outputPerMillion,
    cacheReadPerMillion: pricing.cacheReadPerMillion,
    cacheWritePerMillion:
      pricing.cacheWritePerMillion ??
      (cacheClass === CACHE_CLASS.providerImplicitPromptCache
        ? pricing.inputPerMillion
        : undefined),
    cacheWrite1hPerMillion: pricing.cacheWrite1hPerMillion,
    cacheWrite12hPerMillion: pricing.cacheWrite12hPerMillion,
    ...normalizeRoutePromo(label, pricing),
  });
}

// An introductory price on a route, in the same shape a model's own pricing
// carries it, so both resolvers price the route at the rate in force.
const ROUTE_PROMO_PRICING_FIELDS = ['promoExpiresAt', 'postPromoPrices'];
const POST_PROMO_PRICE_FIELDS = [
  'input',
  'output',
  'cached_input',
  'cached_write',
  'cached_write_1h',
  'cached_write_12h',
];

function normalizeRoutePromo(label, pricing) {
  if (pricing.promoExpiresAt === undefined && pricing.postPromoPrices === undefined) return {};
  assert.ok(
    typeof pricing.promoExpiresAt === 'string' && !Number.isNaN(Date.parse(pricing.promoExpiresAt)),
    `${label} pricing.promoExpiresAt must be an ISO instant when postPromoPrices is set`,
  );
  const post = pricing.postPromoPrices;
  assert.ok(
    post && typeof post === 'object' && !Array.isArray(post),
    `${label} pricing.postPromoPrices must be an object when promoExpiresAt is set`,
  );
  const unknown = Object.keys(post).filter((key) => !POST_PROMO_PRICE_FIELDS.includes(key));
  assert.deepEqual(
    unknown,
    [],
    `${label} pricing.postPromoPrices has unsupported keys: ${unknown}`,
  );
  for (const [field, value] of Object.entries(post)) {
    assert.ok(
      typeof value === 'number' && value >= 0,
      `${label} pricing.postPromoPrices.${field} must be a non-negative number`,
    );
  }
  assert.ok(
    typeof post.input === 'number' && typeof post.output === 'number',
    `${label} pricing.postPromoPrices must carry input and output`,
  );
  return { promoExpiresAt: pricing.promoExpiresAt, postPromoPrices: { ...post } };
}

function discountedPricing(listPricing, minPercent) {
  const factor = (PERCENT_DENOMINATOR - minPercent) / PERCENT_DENOMINATOR;
  return defined({
    ...listPricing,
    ...Object.fromEntries(
      DISCOUNTABLE_PRICING_FIELDS.filter((field) => typeof listPricing[field] === 'number').map(
        (field) => [field, Number((listPricing[field] * factor).toFixed(6))],
      ),
    ),
  });
}

function resolveRouteDiscount(label, additional, harness, gatewayCatalog, modelPricing) {
  if (additional.discount === undefined) {
    return {
      pricing: normalizeRoutePricing(label, additional.pricing, additional.cacheClass),
      discount: undefined,
    };
  }
  assert.equal(
    additional.discount,
    GATEWAY_DISCOUNT_POLICY,
    `${label}.discount must be "${GATEWAY_DISCOUNT_POLICY}", the only discount policy a route can name`,
  );
  assert.equal(
    additional.pricing,
    undefined,
    `${label} takes its price from the gateway discount policy and must not declare pricing`,
  );
  const gateway = harness.gatewayId ? gatewayCatalog.gateways[harness.gatewayId] : undefined;
  assert.ok(
    gateway?.discount,
    `${label} names a gateway discount but harness ${additional.harnessId} has none`,
  );
  assert.equal(
    modelPricing.unit,
    'per_million_tokens',
    `${label} can only discount per-million-token pricing`,
  );
  const listPricing = normalizeRoutePricing(
    label,
    pick(modelPricing, ROUTE_PRICING_FIELDS),
    additional.cacheClass,
  );
  return {
    pricing: discountedPricing(listPricing, gateway.discount.minPercent),
    discount: {
      minPercent: gateway.discount.minPercent,
      requestField: gateway.discount.requestField,
      listPricing,
      source: gateway.discount.source,
      verifiedOn: gateway.discount.verifiedOn,
    },
  };
}

function buildModelRoutes({
  modelKey,
  model,
  harnessCatalog,
  gatewayCatalog,
  routeDeclaration,
  lifecycle,
  modelPricing,
  governance,
}) {
  const declaredDefault = routeDeclaration?.defaultRoute ?? {};
  const unknownDefault = Object.keys(declaredDefault).filter(
    (key) => !DEFAULT_ROUTE_FIELDS.includes(key),
  );
  assert.deepEqual(
    unknownDefault,
    [],
    `${modelKey} defaultRoute has unsupported keys: ${unknownDefault.join(', ')}`,
  );
  const harnessId = declaredDefault.harnessId ?? resolveHarnessId(model);
  const harness = harnessCatalog.harnesses[harnessId];
  if (!harness) {
    throw new Error(`No harness configuration for ${modelKey}: expected ${harnessId}`);
  }
  if (harness.provider !== model.provider) {
    throw new Error(
      `Harness ${harnessId} provider ${harness.provider} does not match ${modelKey} provider ${model.provider}`,
    );
  }

  const selectable = lifecycle.availability === 'live' && lifecycle.deprecated !== true;
  const entries = [
    [
      routeId(model.provider, modelKey),
      {
        modelKey,
        provider: model.provider,
        providerModelId: model.apiModelId ?? model.id ?? modelKey,
        harnessId,
        trustModes: [...harness.trustModes],
        availability: lifecycle.availability,
        selectable,
        isDefault: true,
        cacheClass: declaredDefault.cacheClass ?? derivedCacheClass(model),
        commercialStatus: declaredDefault.commercialStatus ?? derivedCommercialStatus(harness),
        dataRetention: declaredDataRetention(governance, model.provider),
        pricing: modelPricing,
        ...defined({
          upstreamPin: normalizeUpstreamPin(
            `${modelKey} defaultRoute`,
            declaredDefault.upstreamPin,
            harness,
            harnessId,
          ),
          quantization: normalizeQuantization(
            `${modelKey} defaultRoute`,
            declaredDefault.quantization,
          ),
        }),
      },
    ],
  ];

  for (const [index, additional] of (routeDeclaration?.additionalRoutes ?? []).entries()) {
    const label = `${modelKey} additionalRoutes[${index}]`;
    const unknown = Object.keys(additional).filter((key) => !ADDITIONAL_ROUTE_FIELDS.includes(key));
    assert.deepEqual(unknown, [], `${label} has unsupported keys: ${unknown.join(', ')}`);
    assert.ok(typeof additional.provider === 'string', `${label}.provider is required`);
    assert.notEqual(
      additional.provider,
      model.provider,
      `${label} must not repeat the canonical provider of ${modelKey}`,
    );
    assert.ok(
      typeof additional.upstreamModelId === 'string' && additional.upstreamModelId.length > 0,
      `${label}.upstreamModelId is required`,
    );
    assert.ok(CACHE_CLASSES.has(additional.cacheClass), `${label}.cacheClass is not a known class`);
    assert.ok(
      COMMERCIAL_STATUSES.has(additional.commercialStatus),
      `${label}.commercialStatus is not a known status`,
    );
    assert.ok(
      additional.responseFormats === undefined ||
        (Array.isArray(additional.responseFormats) &&
          additional.responseFormats.every((format) => RESPONSE_FORMATS.includes(format)) &&
          new Set(additional.responseFormats).size === additional.responseFormats.length),
      `${label}.responseFormats must be distinct names from ${RESPONSE_FORMATS.join(', ')}`,
    );
    const additionalHarnessId = additional.harnessId ?? resolveHarnessId(additional);
    const additionalHarness = harnessCatalog.harnesses[additionalHarnessId];
    assert.ok(additionalHarness, `${label} references unknown harness ${additionalHarnessId}`);
    assert.equal(
      additionalHarness.provider,
      additional.provider,
      `${label} harness ${additionalHarnessId} does not serve provider ${additional.provider}`,
    );
    const id = routeId(additional.provider, modelKey);
    assert.equal(
      entries.some(([existing]) => existing === id),
      false,
      `${label} duplicates route id ${id}`,
    );
    const priced = resolveRouteDiscount(
      label,
      additional,
      additionalHarness,
      gatewayCatalog,
      modelPricing,
    );
    entries.push([
      id,
      defined({
        modelKey,
        provider: additional.provider,
        providerModelId: additional.upstreamModelId,
        harnessId: additionalHarnessId,
        trustModes: [...additionalHarness.trustModes],
        availability: lifecycle.availability,
        selectable,
        isDefault: false,
        cacheClass: additional.cacheClass,
        commercialStatus: additional.commercialStatus,
        dataRetention: routeDataRetention(
          label,
          additional,
          declaredDataRetention(governance, additional.provider),
        ),
        pricing: priced.pricing,
        discount: priced.discount,
        responseFormats: additional.responseFormats,
        upstreamPin: normalizeUpstreamPin(
          label,
          additional.upstreamPin,
          additionalHarness,
          additionalHarnessId,
        ),
        quantization: normalizeQuantization(label, additional.quantization),
        training: normalizeRouteTraining(label, additional, governance),
        qualification: validateQualification(label, additional.qualification),
      }),
    ]);
  }

  return entries;
}

function mostRestrictiveQualification(records) {
  const present = records.filter(Boolean);
  if (present.length === 0) return { ...UNREVIEWED_QUALIFICATION };
  const rank = (record) => QUALIFICATION_STATUSES.indexOf(record.status);
  const strictest = present.reduce((worst, record) =>
    rank(record) > rank(worst) ? record : worst,
  );
  const reasons = [
    ...new Set(present.filter((record) => record.status !== QUALIFIED).flatMap((r) => r.reasons)),
  ].sort();
  return {
    status: strictest.status,
    reasons,
    reviewedOn: strictest.reviewedOn ?? null,
    source: strictest.source ?? null,
  };
}

function endpointOperator(endpoint, aliases) {
  const prefix = endpoint.split('/')[0];
  return aliases[prefix] ?? aliases[endpoint] ?? prefix.replace(/-/g, '_');
}

/**
 * The separate dimensions an organisation policy and admission judge a route
 * by, which one provider id used to stand for: who developed the model, who
 * operates the inference, which gateway (if any) carries it and which
 * downstream operators the gateway may reach, where it processes and where
 * the operator stores content. A gateway route held to named endpoints with
 * fallbacks off is pinned; any other gateway route is unconstrained. Its
 * qualification is the strictest of the route's own record and those of every
 * operator it can reach.
 */
function decorateRouteDimensions(
  routes,
  models,
  governance,
  harnessCatalog,
  governanceCatalog,
  exemptRoutes,
) {
  const aliases = governanceCatalog.endpointOperators ?? {};
  const legallyExempt = new Set(
    exemptRoutes.filter((exemption) => exemption.legalOnly).map((exemption) => exemption.routeId),
  );
  for (const [id, route] of Object.entries(routes)) {
    const transport = governance[route.provider];
    const isGateway = (transport?.kind ?? OPERATOR_KIND) === GATEWAY_KIND;
    const pin = route.upstreamPin;
    const harness = harnessCatalog.harnesses[route.harnessId];
    const sendsEndpointPin =
      Boolean(harness) && harnessImplementsFeature(harness, UPSTREAM_ENDPOINT_PIN_FEATURE);
    const downstreamOperators = isGateway
      ? [...new Set((pin?.endpoints ?? []).map((endpoint) => endpointOperator(endpoint, aliases)))]
      : [];
    const pinned = isGateway && downstreamOperators.length > 0 && sendsEndpointPin;
    const operator = isGateway
      ? pinned && downstreamOperators.length === 1
        ? downstreamOperators[0]
        : null
      : route.provider;
    const location = transport?.inferenceLocation;
    const processingLocations = pin?.region
      ? [pin.region]
      : !isGateway && location?.scope === 'fixed'
        ? [...location.regions]
        : null;
    const storage = operator ? governance[operator]?.storageLocations : undefined;
    const reached = isGateway ? (pinned ? downstreamOperators : []) : [];
    route.developer = models[route.modelKey]?.identity.developer ?? null;
    route.operator = operator;
    route.gateway = isGateway ? route.provider : null;
    route.downstream = isGateway
      ? { mode: pinned ? 'pinned' : 'unconstrained', operators: pinned ? downstreamOperators : [] }
      : null;
    route.processingLocations = processingLocations;
    route.storageLocations = storage ? [...storage.regions] : null;
    // The owner's decision on a named route answers a hold that rests on the legal question alone.
    const heldOnLegalOnly =
      legallyExempt.has(id) &&
      transport?.qualification?.reasons.every((reason) => reason === LEGAL_PENDING_REASON);
    route.qualification = mostRestrictiveQualification([
      route.qualification,
      heldOnLegalOnly ? undefined : transport?.qualification,
      ...reached.map((downstream) => governance[downstream]?.qualification),
    ]);
    assert.ok(route.qualification, `${id} has no qualification`);
  }
}

function resolveHarnessId(model) {
  if (model.provider === 'managed_cloud') return 'managed-cloud/gateway';
  if (model.modelType === 'embedding') return `${model.provider}/embeddings`;
  if (MEDIA_MODEL_TYPES.has(model.modelType)) return `${model.provider}/media`;
  if (model.provider === 'openai') {
    return model.modelType === 'reasoning' ? 'openai/responses' : 'openai/chat-completions';
  }
  if (model.provider === 'anthropic') return 'anthropic/messages';
  if (model.provider === 'google') return 'google/generate-content';
  if (model.provider === 'open_router') return 'open-router/chat-completions';
  if (model.provider === 'nvidia_nim') return 'nvidia-nim/chat-completions';
  return `${model.provider}/chat-completions`;
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const MODEL_DESCRIPTION_MAX_LENGTH = 60;
const MODEL_DESCRIPTION_PATTERN = /^[A-Z][^.!?\n]*\.$/u;
const PROSE_DATE_PATTERN = /^(?<month>[A-Z][a-z]+)\s+(?<day>\d{1,2}),\s*(?<year>\d{4})$/u;
const CALENDAR_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const ISO_MONTH_OFFSET = 1;
const ISO_DATE_PAD_WIDTH = 2;
const ISO_DATE_PAD_CHARACTER = '0';
const UNKNOWN_DATE = null;

function padCalendarPart(value) {
  return String(value).padStart(ISO_DATE_PAD_WIDTH, ISO_DATE_PAD_CHARACTER);
}

function isoDayFromProse(value) {
  if (typeof value !== 'string') return UNKNOWN_DATE;
  const trimmed = value.trim();
  if (ISO_DATE_PATTERN.test(trimmed)) return trimmed;
  const parsed = PROSE_DATE_PATTERN.exec(trimmed);
  if (!parsed?.groups) return UNKNOWN_DATE;
  const monthIndex = CALENDAR_MONTHS.indexOf(parsed.groups.month);
  if (monthIndex < 0) return UNKNOWN_DATE;
  const day = Number(parsed.groups.day);
  if (!Number.isInteger(day) || day < 1 || day > 31) return UNKNOWN_DATE;
  return `${parsed.groups.year}-${padCalendarPart(monthIndex + ISO_MONTH_OFFSET)}-${padCalendarPart(day)}`;
}

function assertIsoDateOrUnknown(label, value) {
  assert.ok(
    value === UNKNOWN_DATE || ISO_DATE_PATTERN.test(value),
    `${label} must be an ISO calendar day or null, received ${String(value)}`,
  );
  return value;
}

const UNKNOWN_FAMILY = null;
const UNKNOWN_VERSION = null;
const UNKNOWN_REPLACEMENT = null;

function resolveModelKeyForTarget(catalog, target) {
  if (catalog.models[target]) return target;
  return Object.keys(catalog.models).find((key) => catalog.models[key].apiModelId === target);
}

function buildModelAliasIndex(catalog) {
  const aliases = {};
  const record = (modelKey, alias) => {
    if (typeof alias !== 'string' || alias.length === 0 || alias === modelKey) return;
    (aliases[modelKey] ??= new Set()).add(alias);
  };
  for (const [modelKey, model] of Object.entries(catalog.models)) {
    record(modelKey, model.apiModelId);
    record(modelKey, model.openRouterSlug);
  }
  for (const provider of Object.values(catalog.providers ?? {})) {
    for (const [alias, target] of Object.entries(provider.canonicalization ?? {})) {
      const modelKey = resolveModelKeyForTarget(catalog, target);
      if (modelKey) record(modelKey, alias);
    }
  }
  return Object.fromEntries(
    Object.entries(aliases).map(([modelKey, values]) => [modelKey, [...values].sort()]),
  );
}

function buildModelFamilyIndex(catalog, familyCatalog) {
  const families = {};
  for (const [familyId, family] of Object.entries(familyCatalog.families)) {
    for (const [modelKey, model] of Object.entries(catalog.models)) {
      const member = matchFamilyMember(family, model, modelKey, familyCatalog.policy);
      if (!member) continue;
      const existing = families[modelKey];
      assert.ok(
        existing === undefined || existing.family === family.canonicalFamily,
        `${modelKey} matches more than one family slot (${existing?.family} and ${familyId})`,
      );
      families[modelKey] ??= {
        family: family.canonicalFamily,
        version: parseGeneration(member.generation).join('.'),
        activeModelKey: family.active.modelKey,
      };
    }
  }
  return families;
}

function resolveReplacement(modelKey, lifecycle, familyMember, catalog) {
  if (!lifecycle.deprecated || !familyMember || familyMember.activeModelKey === modelKey) {
    return UNKNOWN_REPLACEMENT;
  }
  const replacement = catalog.models[familyMember.activeModelKey];
  assert.ok(
    replacement && replacement.deprecated !== true && replacement.status !== 'deprecated',
    `${modelKey} is deprecated in favour of ${familyMember.activeModelKey}, which must be a live catalog model`,
  );
  return familyMember.activeModelKey;
}

const LIFECYCLE_STAGE_FIELDS = ['stage', 'stagedOn', 'source'];
const NON_LIVE_AVAILABILITY_STAGE_CEILING = LIFECYCLE_STAGE.shadow;
const DEPRECATED_STAGES = new Set([LIFECYCLE_STAGE.deprecated, LIFECYCLE_STAGE.removed]);

function normalizeLifecycleStage(modelKey, model, availability, deprecated) {
  const authored = model.lifecycle;
  assert.ok(
    authored && typeof authored === 'object' && !Array.isArray(authored),
    `${modelKey} must declare a lifecycle block naming the stage it has reached`,
  );
  const unsupported = Object.keys(authored).filter((key) => !LIFECYCLE_STAGE_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${modelKey} lifecycle has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    isLifecycleStage(authored.stage),
    `${modelKey} lifecycle.stage ${String(authored.stage)} is not one of the canonical stages`,
  );
  assert.ok(
    typeof authored.source === 'string' && authored.source.length > 0,
    `${modelKey} lifecycle.stage ${authored.stage} must name the source that justifies it`,
  );
  const stagedOn = assertIsoDateOrUnknown(`${modelKey} lifecycle.stagedOn`, authored.stagedOn);
  assert.ok(stagedOn !== UNKNOWN_DATE, `${modelKey} lifecycle.stagedOn must be a calendar day`);
  assert.ok(
    availability === 'live' || stageAtOrBefore(authored.stage, NON_LIVE_AVAILABILITY_STAGE_CEILING),
    `${modelKey} availability is ${availability}, so it may not sit past lifecycle stage ${NON_LIVE_AVAILABILITY_STAGE_CEILING}, found ${authored.stage}`,
  );
  assert.equal(
    DEPRECATED_STAGES.has(authored.stage),
    deprecated,
    `${modelKey} lifecycle.stage ${authored.stage} disagrees with deprecated=${deprecated}`,
  );
  return { stage: authored.stage, stagedOn, stageSource: authored.source };
}

export function normalizeLifecycle(modelKey, model) {
  const unavailable = model.availability && model.availability !== 'live';
  const deprecated = model.deprecated === true || model.status === 'deprecated';
  const availability = unavailable ? model.availability : 'live';
  const deprecatedOn = assertIsoDateOrUnknown(
    `${modelKey} lifecycle.deprecatedOn`,
    typeof model.deprecation_date === 'string' ? model.deprecation_date.trim() : UNKNOWN_DATE,
  );
  return {
    ...defined({
      status: deprecated ? 'deprecated' : (model.status ?? 'active'),
      availability,
      unavailableReason: model.unavailableReason,
      released: model.released,
      deprecationDate: model.deprecation_date,
      deprecated,
    }),
    releasedOn: assertIsoDateOrUnknown(
      `${modelKey} lifecycle.releasedOn`,
      isoDayFromProse(model.released),
    ),
    deprecatedOn,
    ...normalizeLifecycleStage(modelKey, model, availability, deprecated),
  };
}

const INTRINSIC_CAPABILITY_NAMES = [
  'textInput',
  'imageInput',
  'audioInput',
  'videoInput',
  'textOutput',
  'imageOutput',
  'audioOutput',
  'videoOutput',
  'streaming',
  'structuredOutput',
  'functionCalling',
  'reasoning',
  'imageEditing',
  'realtime',
  'reranking',
  'toolSchemaSupport',
];

const ROUTE_DEPENDENT_CAPABILITY_NAMES = [
  'computerUse',
  'agentic',
  'webSearch',
  'deepResearch',
  'codeExecution',
  'promptCaching',
];

const CAPABILITY_CLASSES = {
  intrinsic: INTRINSIC_CAPABILITY_NAMES,
  routeDependent: ROUTE_DEPENDENT_CAPABILITY_NAMES,
};

const CAPABILITY_NAMES = [...INTRINSIC_CAPABILITY_NAMES, ...ROUTE_DEPENDENT_CAPABILITY_NAMES];

const COMPAT_CAPABILITY_SOURCES = {
  streaming: 'streaming',
  tools: 'functionCalling',
  vision: 'imageInput',
  json: 'structuredOutput',
  thinking: 'reasoning',
  computerUse: 'computerUse',
  agentic: 'agentic',
  imageGen: 'imageOutput',
  videoGen: 'videoOutput',
  search: 'webSearch',
  research: 'deepResearch',
  codeExecution: 'codeExecution',
  caching: 'promptCaching',
};

const TEXTLESS_OUTPUT_MODEL_TYPES = ['embedding', 'image', 'video', 'tts'];
const TRANSCRIPTION_MODEL_TYPE = 'stt';
const IMAGE_MODEL_TYPE = 'image';
const VIDEO_MODEL_TYPE = 'video';
const SPEECH_MODEL_TYPE = 'tts';
const UNKNOWN_CAPABILITY = null;

function modalitySet(value) {
  return Array.isArray(value) ? new Set(value) : null;
}

function declaredCapability(caps, name) {
  return typeof caps[name] === 'boolean' ? caps[name] : UNKNOWN_CAPABILITY;
}

function normalizeCapabilities(model) {
  const caps = model.capabilities ?? {};
  const inputModalities = modalitySet(model.inputModalities);
  const outputModalities = modalitySet(model.outputModalities);
  return {
    textInput: inputModalities
      ? inputModalities.has('text')
      : model.modelType !== TRANSCRIPTION_MODEL_TYPE,
    imageInput: inputModalities ? inputModalities.has('image') : caps.vision === true,
    audioInput: inputModalities
      ? inputModalities.has('audio')
      : model.modelType === TRANSCRIPTION_MODEL_TYPE,
    videoInput: inputModalities ? inputModalities.has('video') : false,
    textOutput: outputModalities
      ? outputModalities.has('text')
      : !TEXTLESS_OUTPUT_MODEL_TYPES.includes(model.modelType),
    imageOutput: outputModalities
      ? outputModalities.has('image')
      : model.modelType === IMAGE_MODEL_TYPE,
    audioOutput: outputModalities
      ? outputModalities.has('audio')
      : model.modelType === SPEECH_MODEL_TYPE,
    videoOutput: outputModalities
      ? outputModalities.has('video')
      : model.modelType === VIDEO_MODEL_TYPE,
    streaming: caps.streaming === true,
    structuredOutput: caps.json === true,
    functionCalling: caps.tools === true,
    reasoning: caps.thinking === true,
    imageEditing: declaredCapability(caps, 'imageEditing'),
    realtime: declaredCapability(caps, 'realtime'),
    reranking: declaredCapability(caps, 'reranking'),
    toolSchemaSupport: declaredCapability(caps, 'toolSchemaSupport'),
    computerUse: caps.computerUse === true,
    agentic: caps.agentic === true,
    webSearch: caps.search === true,
    deepResearch: caps.research === true,
    codeExecution: caps.codeExecution === true,
    promptCaching: caps.caching === true,
  };
}

function projectCompatCapabilities(normalized) {
  return Object.fromEntries(
    Object.entries(COMPAT_CAPABILITY_SOURCES).map(([compatName, capabilityName]) => [
      compatName,
      normalized[capabilityName] === true,
    ]),
  );
}

const BENCHMARK_CONFIDENCES = new Set(['verified', 'aggregated', 'unknown']);
const AGGREGATED_BENCHMARK_CONFIDENCE = 'aggregated';
const UNKNOWN_BENCHMARK_FIELD = null;
const BENCHMARK_SCORE_FIELDS = ['value', 'source', 'version', 'date', 'confidence'];

function normalizeBenchmarkScore(label, name, raw, aggregatorSource) {
  if (typeof raw === 'number') {
    assert.ok(
      typeof aggregatorSource === 'string' && aggregatorSource.length > 0,
      `${label} benchmark ${name} is a bare score with no snapshot source to attribute it to`,
    );
    return {
      value: raw,
      source: aggregatorSource,
      version: UNKNOWN_BENCHMARK_FIELD,
      date: UNKNOWN_BENCHMARK_FIELD,
      confidence: AGGREGATED_BENCHMARK_CONFIDENCE,
    };
  }
  assert.ok(
    raw && typeof raw === 'object' && !Array.isArray(raw),
    `${label} benchmark ${name} must be a score or a sourced score record`,
  );
  const unsupported = Object.keys(raw).filter((key) => !BENCHMARK_SCORE_FIELDS.includes(key));
  assert.deepEqual(
    unsupported,
    [],
    `${label} benchmark ${name} has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    typeof raw.value === 'number' && Number.isFinite(raw.value),
    `${label} benchmark ${name} must carry a finite value`,
  );
  assert.ok(
    typeof raw.source === 'string' && raw.source.length > 0,
    `${label} benchmark ${name} must name the source it was read from`,
  );
  assert.ok(
    BENCHMARK_CONFIDENCES.has(raw.confidence),
    `${label} benchmark ${name} confidence ${String(raw.confidence)} is not a known value`,
  );
  return {
    value: raw.value,
    source: raw.source,
    version: raw.version ?? UNKNOWN_BENCHMARK_FIELD,
    date: assertIsoDateOrUnknown(
      `${label} benchmark ${name} date`,
      raw.date ?? UNKNOWN_BENCHMARK_FIELD,
    ),
    confidence: raw.confidence,
  };
}

function normalizeBenchmarks(modelKey, benchmarks, aggregatorSource) {
  return Object.fromEntries(
    Object.entries(benchmarks ?? {}).map(([name, raw]) => [
      name,
      normalizeBenchmarkScore(modelKey, name, raw, aggregatorSource),
    ]),
  );
}

function positiveIntegerOrUndefined(value) {
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

const CONTEXT_WINDOW_UNPUBLISHED_FIELDS = ['source', 'verifiedOn'];

export function normalizeContextWindowUnpublished(modelKey, model) {
  const marker = model.contextWindowUnpublished;
  if (marker === undefined) return undefined;
  assert.ok(
    marker && typeof marker === 'object' && !Array.isArray(marker),
    `${modelKey} contextWindowUnpublished must be an object naming its source and verifiedOn`,
  );
  const unsupported = Object.keys(marker).filter(
    (key) => !CONTEXT_WINDOW_UNPUBLISHED_FIELDS.includes(key),
  );
  assert.deepEqual(
    unsupported,
    [],
    `${modelKey} contextWindowUnpublished has unsupported keys: ${unsupported.join(', ')}`,
  );
  assert.ok(
    typeof marker.source === 'string' && marker.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX),
    `${modelKey} contextWindowUnpublished.source must be the https URL that publishes no context window`,
  );
  assert.ok(
    typeof marker.verifiedOn === 'string' && ISO_DATE_PATTERN.test(marker.verifiedOn),
    `${modelKey} contextWindowUnpublished.verifiedOn must be a calendar day`,
  );
  assert.equal(
    model.contextWindow,
    undefined,
    `${modelKey} declares a contextWindow and contextWindowUnpublished; keep only one`,
  );
  return { source: marker.source, verifiedOn: marker.verifiedOn };
}

const TRANSCRIPTION_LANGUAGE_FIELDS = ['language', 'languages'];
const TRANSCRIPTION_KEYWORDS_FIELDS = ['prompt', 'keywords'];

/** A recording is billed by its length or by its tokens, never by both. */
export function normalizeAudioPerMinuteCost(modelKey, model) {
  if (model.transcriptionLanguageField !== undefined) {
    assert.ok(
      model.modelType === 'stt' &&
        TRANSCRIPTION_LANGUAGE_FIELDS.includes(model.transcriptionLanguageField),
      `${modelKey} transcriptionLanguageField belongs to a speech-to-text model and must be one of ${TRANSCRIPTION_LANGUAGE_FIELDS.join(', ')}`,
    );
  }
  if (model.transcriptionKeywordsField !== undefined) {
    assert.ok(
      model.modelType === 'stt' &&
        TRANSCRIPTION_KEYWORDS_FIELDS.includes(model.transcriptionKeywordsField),
      `${modelKey} transcriptionKeywordsField belongs to a speech-to-text model and must be one of ${TRANSCRIPTION_KEYWORDS_FIELDS.join(', ')}`,
    );
  }
  const cost = model.audioPerMinuteCost;
  if (cost === undefined) return undefined;
  assert.equal(
    model.modelType,
    'stt',
    `${modelKey} declares audioPerMinuteCost but is not a speech-to-text model`,
  );
  assert.ok(
    Number.isFinite(cost) && cost > 0,
    `${modelKey} audioPerMinuteCost must be a positive price in USD per minute of audio`,
  );
  assert.ok(
    !model.inputCost && !model.outputCost,
    `${modelKey} declares audioPerMinuteCost and a token rate; keep only the one its provider bills`,
  );
  return cost;
}

function normalizeVideoGeneration(modelKey, video) {
  if (video === undefined) return undefined;
  const label = `${modelKey} videoGeneration`;
  assert.ok(
    video && typeof video === 'object' && !Array.isArray(video),
    `${label} must be an object`,
  );
  const allowedKeys = ['durationSecs', 'outputSizes', 'supportsAudio', 'supportsSeed', 'pricing'];
  assert.equal(
    Object.keys(video).filter((key) => !allowedKeys.includes(key)).length,
    0,
    `${label} has unsupported keys`,
  );
  assert.ok(
    Array.isArray(video.durationSecs) && video.durationSecs.length > 0,
    `${label}.durationSecs must be non-empty`,
  );
  assert.equal(
    new Set(video.durationSecs).size,
    video.durationSecs.length,
    `${label}.durationSecs must be unique`,
  );
  for (const duration of video.durationSecs) {
    assert.ok(
      Number.isInteger(duration) && duration > 0,
      `${label}.durationSecs must contain positive integers`,
    );
  }
  assert.ok(
    Array.isArray(video.outputSizes) && video.outputSizes.length > 0,
    `${label}.outputSizes must be non-empty`,
  );
  const tuples = new Set();
  for (const [index, output] of video.outputSizes.entries()) {
    const outputLabel = `${label}.outputSizes[${index}]`;
    const allowedOutputKeys = ['aspectRatio', 'durationSecs', 'height', 'resolution', 'width'];
    assert.equal(
      Object.keys(output).filter((key) => !allowedOutputKeys.includes(key)).length,
      0,
      `${outputLabel} has unsupported keys`,
    );
    assert.ok(
      typeof output.resolution === 'string' && output.resolution.length > 0,
      `${outputLabel}.resolution is required`,
    );
    assert.ok(
      typeof output.aspectRatio === 'string' && output.aspectRatio.length > 0,
      `${outputLabel}.aspectRatio is required`,
    );
    assert.ok(
      Number.isInteger(output.width) && output.width > 0,
      `${outputLabel}.width must be a positive integer`,
    );
    assert.ok(
      Number.isInteger(output.height) && output.height > 0,
      `${outputLabel}.height must be a positive integer`,
    );
    if (output.durationSecs !== undefined) {
      assert.ok(
        Array.isArray(output.durationSecs) && output.durationSecs.length > 0,
        `${outputLabel}.durationSecs must be non-empty when present`,
      );
      assert.equal(
        new Set(output.durationSecs).size,
        output.durationSecs.length,
        `${outputLabel}.durationSecs must be unique`,
      );
      for (const duration of output.durationSecs) {
        assert.ok(
          Number.isInteger(duration) && duration > 0,
          `${outputLabel}.durationSecs must contain positive integers`,
        );
        assert.ok(
          video.durationSecs.includes(duration),
          `${outputLabel}.durationSecs must be a subset of ${label}.durationSecs`,
        );
      }
    }
    const tuple = `${output.resolution}\u0000${output.aspectRatio}`;
    assert.ok(
      !tuples.has(tuple),
      `${label} repeats output tuple ${output.resolution}/${output.aspectRatio}`,
    );
    tuples.add(tuple);
  }
  assert.equal(typeof video.supportsAudio, 'boolean', `${label}.supportsAudio must be boolean`);
  if (video.supportsSeed !== undefined) {
    assert.equal(typeof video.supportsSeed, 'boolean', `${label}.supportsSeed must be boolean`);
  }
  if (video.pricing !== undefined) {
    const pricingKeys = [
      'unit',
      'framesPerSecond',
      'pixelsPerToken',
      'usdPerToken',
      'usdPerTokenWithoutAudio',
      'usdPerTokenWithVideoInput',
    ];
    assert.equal(
      Object.keys(video.pricing).filter((key) => !pricingKeys.includes(key)).length,
      0,
      `${label}.pricing has unsupported keys`,
    );
    assert.equal(video.pricing.unit, 'video_tokens', `${label}.pricing.unit must be video_tokens`);
    for (const field of ['framesPerSecond', 'pixelsPerToken']) {
      assert.ok(
        Number.isInteger(video.pricing[field]) && video.pricing[field] > 0,
        `${label}.pricing.${field} must be a positive integer`,
      );
    }
    for (const field of ['usdPerToken', 'usdPerTokenWithoutAudio', 'usdPerTokenWithVideoInput']) {
      if (video.pricing[field] === undefined) continue;
      assert.ok(
        Number.isFinite(video.pricing[field]) && video.pricing[field] > 0,
        `${label}.pricing.${field} must be positive`,
      );
    }
  }
  return video;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizePricingSchedule(modelKey, schedule) {
  if (schedule === undefined) return undefined;
  assert.ok(
    Array.isArray(schedule) && schedule.length > 0,
    `${modelKey} pricingSchedule must be a non-empty array when present`,
  );
  const normalizedSchedule = schedule.map((entry, index) => {
    const label = `${modelKey} pricingSchedule[${index}]`;
    assert.ok(
      entry.effectiveFrom !== undefined || entry.effectiveUntil !== undefined,
      `${label} must declare effectiveFrom, effectiveUntil, or both`,
    );
    for (const bound of ['effectiveFrom', 'effectiveUntil']) {
      if (entry[bound] === undefined) continue;
      assert.ok(ISO_DATE.test(entry[bound]), `${label}.${bound} must be a YYYY-MM-DD date`);
    }
    if (entry.effectiveFrom !== undefined && entry.effectiveUntil !== undefined) {
      assert.ok(
        entry.effectiveFrom <= entry.effectiveUntil,
        `${label} effectiveFrom must not be after effectiveUntil`,
      );
    }
    const normalized = defined({
      effectiveFrom: entry.effectiveFrom,
      effectiveUntil: entry.effectiveUntil,
      note: entry.note,
      inputPerMillion: entry.inputCost,
      outputPerMillion: entry.outputCost,
      cacheReadPerMillion: entry.cached_input,
      cacheWritePerMillion: entry.cached_write,
      cacheWrite1hPerMillion: entry.cached_write_1h,
      cacheWrite12hPerMillion: entry.cached_write_12h,
    });
    const unknownKeys = Object.keys(entry).filter(
      (key) =>
        ![
          'effectiveFrom',
          'effectiveUntil',
          'note',
          'inputCost',
          'outputCost',
          'cached_input',
          'cached_write',
          'cached_write_1h',
          'cached_write_12h',
        ].includes(key),
    );
    assert.equal(unknownKeys.length, 0, `${label} has unsupported keys: ${unknownKeys.join(', ')}`);
    return normalized;
  });
  assertNoOverlappingPricingWindows(modelKey, normalizedSchedule);
  return normalizedSchedule;
}

const PRICING_TIER_THRESHOLD_BOUNDARIES = new Set(['inclusive', 'exclusive']);

function normalizeInputTokenPricingTier(label, tier) {
  assert.ok(tier && typeof tier === 'object' && !Array.isArray(tier), `${label} must be an object`);
  assert.ok(
    Number.isInteger(tier.thresholdTokens) && tier.thresholdTokens > 0,
    `${label}.thresholdTokens must be a positive integer`,
  );
  if (tier.thresholdBoundary !== undefined) {
    assert.ok(
      PRICING_TIER_THRESHOLD_BOUNDARIES.has(tier.thresholdBoundary),
      `${label}.thresholdBoundary must be inclusive or exclusive when present`,
    );
  }
  for (const field of ['inputCost', 'outputCost']) {
    assert.ok(
      Number.isFinite(tier[field]) && tier[field] >= 0,
      `${label}.${field} must be a non-negative number`,
    );
  }
  for (const field of ['cached_input', 'cached_write', 'cached_write_1h', 'cached_write_12h']) {
    if (tier[field] === undefined) continue;
    assert.ok(
      Number.isFinite(tier[field]) && tier[field] >= 0,
      `${label}.${field} must be a non-negative number when present`,
    );
  }
  const unknownKeys = Object.keys(tier).filter(
    (key) =>
      ![
        'thresholdTokens',
        'thresholdBoundary',
        'inputCost',
        'outputCost',
        'cached_input',
        'cached_write',
        'cached_write_1h',
        'cached_write_12h',
      ].includes(key),
  );
  assert.equal(unknownKeys.length, 0, `${label} has unsupported keys: ${unknownKeys.join(', ')}`);
  return defined({
    thresholdTokens: tier.thresholdTokens,
    thresholdBoundary: tier.thresholdBoundary,
    inputPerMillion: tier.inputCost,
    outputPerMillion: tier.outputCost,
    cacheReadPerMillion: tier.cached_input,
    cacheWritePerMillion: tier.cached_write,
    cacheWrite1hPerMillion: tier.cached_write_1h,
    cacheWrite12hPerMillion: tier.cached_write_12h,
  });
}

export function normalizeInputTokenPricingTiers(modelKey, tiers) {
  if (tiers === undefined) return undefined;
  assert.ok(
    Array.isArray(tiers) && tiers.length > 0,
    `${modelKey} inputTokenPricingTiers must be a non-empty array when present`,
  );
  const normalized = tiers.map((tier, index) =>
    normalizeInputTokenPricingTier(`${modelKey} inputTokenPricingTiers[${index}]`, tier),
  );
  for (let index = 1; index < normalized.length; index += 1) {
    assert.ok(
      normalized[index].thresholdTokens > normalized[index - 1].thresholdTokens,
      `${modelKey} inputTokenPricingTiers thresholds must be strictly increasing`,
    );
  }
  return normalized;
}

/** @deprecated Compiler read compatibility for the former singleton field. */
export function normalizeLongContextPricing(modelKey, tier) {
  if (tier === undefined) return undefined;
  return normalizeInputTokenPricingTier(`${modelKey} longContext`, tier);
}

function assertNoOverlappingPricingWindows(modelKey, schedule) {
  const OPEN_PAST = '0000-01-01';
  const OPEN_FUTURE = '9999-12-31';
  const bounds = schedule.map((entry) => ({
    from: entry.effectiveFrom ?? OPEN_PAST,
    until: entry.effectiveUntil ?? OPEN_FUTURE,
  }));
  const describe = (index) => {
    const entry = schedule[index];
    return `[${index}] ${entry.effectiveFrom ?? '(open)'}..${entry.effectiveUntil ?? '(open)'}`;
  };
  for (let i = 0; i < bounds.length; i += 1) {
    for (let j = i + 1; j < bounds.length; j += 1) {
      const overlaps = bounds[i].from <= bounds[j].until && bounds[j].from <= bounds[i].until;
      assert.ok(
        !overlaps,
        `${modelKey} pricingSchedule windows must not overlap: ${describe(i)} intersects ` +
          `${describe(j)}. Both bounds are inclusive UTC calendar days and consumers take the ` +
          `FIRST covering window, so overlapping windows make the billed price depend on ` +
          `authoring order instead of on the date.`,
      );
    }
  }
}

function formatRoutingSlotLabel(slotId) {
  return slotId
    .split('_')
    .map((segment) => `${segment.charAt(0).toUpperCase()}${segment.slice(1)}`)
    .join(' ');
}

const SLOT_CANDIDATE_FIELDS = {
  shadow: ['modelKey', 'dailyRequestCap'],
  canary: ['modelKey', 'trafficFraction'],
};

function resolveSlotCandidates(slot) {
  return defined({
    shadow: slot.shadow === undefined ? undefined : { ...slot.shadow },
    canary: slot.canary === undefined ? undefined : { ...slot.canary },
  });
}

/**
 * A slot whose model left before a successor was certified serves nothing and
 * says why. It leaves `slots`, so no reader can mistake it for a served one, and
 * the plan lists that name it; anything automatic that still names it fails
 * validation as an unknown slot.
 */
export function withdrawUnavailableSlots(autoPolicy) {
  const unavailableSlots = {};
  const slots = {};
  for (const [slotId, slot] of Object.entries(autoPolicy.slots)) {
    if (slot.unavailable === undefined) {
      slots[slotId] = slot;
      continue;
    }
    assert.deepEqual(
      Object.keys(slot),
      ['unavailable'],
      `Routing slot ${slotId} is unavailable, so it may declare nothing else`,
    );
    assert.ok(
      typeof slot.unavailable === 'string' && slot.unavailable.trim().length > 0,
      `Routing slot ${slotId}.unavailable must say why nothing serves it`,
    );
    unavailableSlots[slotId] = { reason: slot.unavailable };
  }
  return {
    ...autoPolicy,
    slots,
    unavailableSlots,
    tierAllowedSlots: Object.fromEntries(
      Object.entries(autoPolicy.tierAllowedSlots).map(([tier, slotIds]) => [
        tier,
        slotIds.filter((slotId) => !Object.hasOwn(unavailableSlots, slotId)),
      ]),
    ),
  };
}

function resolveAutoPolicy(authoredPolicy, catalog) {
  const autoPolicy = withdrawUnavailableSlots(authoredPolicy);
  return {
    ...autoPolicy,
    slots: Object.fromEntries(
      Object.entries(autoPolicy.slots).map(([slotId, slot]) => {
        const hasModelKey = typeof slot.modelKey === 'string' && slot.modelKey.length > 0;
        const hasProviderTask = slot.providerTask !== undefined;
        assert.notEqual(
          hasModelKey,
          hasProviderTask,
          `Routing slot ${slotId} must declare exactly one of modelKey or providerTask`,
        );
        const candidates = resolveSlotCandidates(slot);
        if (hasModelKey) return [slotId, { modelKey: slot.modelKey, ...candidates }];

        const { provider, task } = slot.providerTask ?? {};
        assert.equal(
          typeof provider,
          'string',
          `Routing slot ${slotId}.providerTask.provider must be a string`,
        );
        assert.equal(
          typeof task,
          'string',
          `Routing slot ${slotId}.providerTask.task must be a string`,
        );
        const providerConfig = catalog.providers?.[provider];
        assert.ok(providerConfig, `Routing slot ${slotId} references unknown provider ${provider}`);
        const modelKey = providerConfig.taskRouting?.[task];
        assert.ok(
          modelKey,
          `Routing slot ${slotId} references missing provider task ${provider}.${task}`,
        );
        return [slotId, { modelKey, ...candidates }];
      }),
    ),
  };
}

function normalizeAutoPolicy(autoPolicy) {
  return {
    ...autoPolicy,
    slots: Object.fromEntries(
      Object.entries(autoPolicy.slots).map(([slotId, slot]) => {
        const label = formatRoutingSlotLabel(slotId);
        return [
          slotId,
          {
            ...slot,
            label,
            description: `Shared ${label.toLowerCase()} route. Model and provider are selected by the canonical registry.`,
          },
        ];
      }),
    ),
  };
}

function validateSemanticResponseAssessmentPolicy(policy, harnessCatalog) {
  assert.equal(typeof policy, 'object', 'semanticResponseAssessment must be an object');
  for (const field of [
    'model',
    'developer',
    'transportProvider',
    'upstreamProvider',
    'harnessId',
    'promptId',
  ]) {
    assert.equal(
      typeof policy[field],
      'string',
      `semanticResponseAssessment.${field} must be a string`,
    );
    assert.ok(policy[field].length > 0, `semanticResponseAssessment.${field} must not be empty`);
  }
  const harness = harnessCatalog.harnesses[policy.harnessId];
  assert.ok(harness, `semanticResponseAssessment references unknown harness ${policy.harnessId}`);
  assert.equal(
    harness.provider,
    policy.transportProvider,
    'semanticResponseAssessment harness provider must match transportProvider',
  );
  assert.deepEqual(
    harness.trustModes,
    ['managed_cloud'],
    'semanticResponseAssessment harness must be managed-cloud only',
  );
  assert.equal(harness.apiFamily, 'evaluation');
  assert.ok(Number.isInteger(policy.contextTokens) && policy.contextTokens > 0);
  assert.match(policy.promotionEndsOn, /^\d{4}-\d{2}-\d{2}$/u);
  assert.match(policy.pricing.verifiedOn, /^\d{4}-\d{2}-\d{2}$/u);
  assert.equal(policy.pricing.currency, 'USD');
  assert.equal(typeof policy.pricing.source, 'string');
  assert.ok(policy.pricing.source.startsWith('https://'));
  for (const field of ['inputPerMillion', 'outputPerMillion']) {
    assert.ok(Number.isFinite(policy.pricing[field]) && policy.pricing[field] >= 0);
  }
  for (const field of [
    'maxStateBytes',
    'maxInputTokensPerRequest',
    'timeoutMs',
    'maxInFlight',
    'dailyInputTokenCap',
  ]) {
    assert.ok(
      Number.isInteger(policy.limits[field]) && policy.limits[field] > 0,
      `semanticResponseAssessment.limits.${field} must be a positive integer`,
    );
  }
  assert.ok(
    policy.limits.minimumSelectedProbability >= 0 && policy.limits.minimumSelectedProbability <= 1,
    'semanticResponseAssessment.limits.minimumSelectedProbability must be between zero and one',
  );
  assert.equal(typeof policy.zeroDataRetentionVerified, 'boolean');
  assert.ok(Array.isArray(policy.residencyRegions));
}

function validateManagedRouteCostGuard(guard, routes) {
  assert.equal(typeof guard, 'object', 'auto.managedRouteCostGuard must be an object');
  for (const field of ['referenceInputTokens', 'referenceOutputTokens']) {
    assert.ok(
      Number.isInteger(guard[field]) && guard[field] > 0,
      `managedRouteCostGuard.${field} must be a positive integer`,
    );
  }
  assert.ok(
    typeof guard.cachedShareOfInput === 'number' &&
      guard.cachedShareOfInput >= 0 &&
      guard.cachedShareOfInput <= 1,
    'managedRouteCostGuard.cachedShareOfInput must be between 0 and 1',
  );
  assert.ok(
    Array.isArray(guard.allowAboveCreditPriceRoutes),
    'managedRouteCostGuard.allowAboveCreditPriceRoutes must be an array',
  );
  for (const routeId of guard.allowAboveCreditPriceRoutes) {
    assert.ok(routes[routeId], `managedRouteCostGuard allows unknown route ${routeId}`);
  }
}

function validateResidencyAdmission(policy, routes, governance) {
  assert.equal(typeof policy, 'object', 'auto.residencyAdmission must be an object');
  assert.ok(
    typeof policy.note === 'string' && policy.note.length > 0,
    'residencyAdmission.note must say what the policy enforces',
  );
  assert.ok(
    Array.isArray(policy.enforcedRegions) &&
      policy.enforcedRegions.every((region) => typeof region === 'string' && region.length > 0) &&
      new Set(policy.enforcedRegions).size === policy.enforcedRegions.length,
    'residencyAdmission.enforcedRegions must be distinct region ids',
  );
  const excluded = policy.excludedJurisdictions;
  assert.equal(typeof excluded, 'object', 'residencyAdmission.excludedJurisdictions is required');
  assert.ok(
    Array.isArray(excluded.countries) &&
      excluded.countries.length > 0 &&
      excluded.countries.every((country) => COUNTRY_CODE_PATTERN.test(country)) &&
      new Set(excluded.countries).size === excluded.countries.length,
    'residencyAdmission.excludedJurisdictions.countries must be distinct upper-case country codes',
  );
  assert.ok(
    typeof excluded.source === 'string' && excluded.source.startsWith(GOVERNANCE_SOURCE_URL_PREFIX),
    'residencyAdmission.excludedJurisdictions must cite the https page the list was read from',
  );
  assert.ok(
    typeof excluded.verifiedOn === 'string' && ISO_DATE_PATTERN.test(excluded.verifiedOn),
    'residencyAdmission.excludedJurisdictions must carry the day the list was read',
  );
  assert.ok(
    typeof excluded.status === 'string' && excluded.status.length > 0,
    'residencyAdmission.excludedJurisdictions must state its review status',
  );
  assert.ok(Array.isArray(policy.exemptRoutes), 'residencyAdmission.exemptRoutes must be an array');
  const seen = new Set();
  for (const exemption of policy.exemptRoutes) {
    assert.ok(
      routes[exemption.routeId],
      `residencyAdmission exempts unknown route ${exemption.routeId}`,
    );
    assert.ok(
      !seen.has(exemption.routeId),
      `residencyAdmission exempts ${exemption.routeId} twice`,
    );
    seen.add(exemption.routeId);
    assert.ok(
      typeof exemption.reason === 'string' && exemption.reason.length > 0,
      `residencyAdmission exemption ${exemption.routeId} must give its reason`,
    );
    assert.ok(
      typeof exemption.decidedOn === 'string' && ISO_DAY_PATTERN.test(exemption.decidedOn),
      `residencyAdmission exemption ${exemption.routeId} must carry the day it was decided`,
    );
    assert.ok(
      exemption.legalOnly === undefined || exemption.legalOnly === true,
      `residencyAdmission exemption ${exemption.routeId} legalOnly is true or left out`,
    );
  }
  for (const [routeId, route] of Object.entries(routes)) {
    if (!route.upstreamPin) continue;
    assert.equal(
      governance[route.provider]?.inferenceLocation?.scope,
      ROUTE_PIN_INFERENCE_LOCATION,
      `${routeId} carries an upstreamPin, so transport ${route.provider} must declare a route_pin inferenceLocation`,
    );
  }
}

function validateAutoPolicy(autoPolicy, models, capabilities, harnessCatalog) {
  const aliasKeys = Object.keys(autoPolicy.aliases).sort();
  const compatibilityAliases = [...AUTO_POLICY_MODEL_IDS].sort();
  assert.deepEqual(
    aliasKeys,
    compatibilityAliases,
    'Routing policy aliases must match the compatibility Auto aliases',
  );
  assert.ok(autoPolicy.aliases[autoPolicy.defaultAlias], 'defaultAlias must name an Auto alias');
  assert.ok(autoPolicy.slots[autoPolicy.fallbackSlot], 'fallbackSlot must name a routing slot');
  validateSemanticResponseAssessmentPolicy(autoPolicy.semanticResponseAssessment, harnessCatalog);

  for (const [slotId, slot] of Object.entries(autoPolicy.slots)) {
    assert.ok(
      models[slot.modelKey],
      `Routing slot ${slotId} references unknown model ${slot.modelKey}`,
    );
    validateSlotLifecycle(slotId, slot, models);
  }
  for (const [taskType, task] of Object.entries(autoPolicy.tasks)) {
    for (const capability of task.requiredCapabilities) {
      assert.ok(
        Object.hasOwn(capabilities[Object.values(autoPolicy.slots)[0].modelKey], capability),
        `Routing task ${taskType} references unknown capability ${capability}`,
      );
    }
    for (const [profile, slots] of Object.entries(task.preferredSlots)) {
      assert.ok(autoPolicy.profileOrder.includes(profile), `Unknown routing profile ${profile}`);
      for (const slotId of slots) {
        assert.ok(
          autoPolicy.slots[slotId],
          `Routing task ${taskType} references unknown slot ${slotId}`,
        );
      }
    }
  }
  for (const [tier, slots] of Object.entries(autoPolicy.tierAllowedSlots)) {
    for (const slotId of slots) {
      assert.ok(autoPolicy.slots[slotId], `Tier ${tier} references unknown routing slot ${slotId}`);
    }
  }
  for (const [tier, slots] of Object.entries(autoPolicy.jurisdictionFallbackSlots ?? {})) {
    assert.ok(
      autoPolicy.tierAllowedSlots[tier],
      `Jurisdiction fallback slots name unknown tier ${tier}`,
    );
    for (const slotId of slots) {
      assert.ok(
        autoPolicy.slots[slotId],
        `Tier ${tier} names unknown jurisdiction fallback slot ${slotId}`,
      );
    }
  }
  for (const [tier, slots] of Object.entries(autoPolicy.tierFallbackSlots ?? {})) {
    assert.ok(autoPolicy.tierAllowedSlots[tier], `Tier fallback slots name unknown tier ${tier}`);
    for (const slotId of slots) {
      assert.ok(
        autoPolicy.tierAllowedSlots[tier].includes(slotId),
        `Tier ${tier} falls back to slot ${slotId}, which it does not allow`,
      );
    }
  }
  for (const [slotId, backups] of Object.entries(autoPolicy.slotBackups ?? {})) {
    assert.ok(autoPolicy.slots[slotId], `Slot backups name unknown routing slot ${slotId}`);
    for (const backupId of backups) {
      assert.ok(
        autoPolicy.slots[backupId],
        `Routing slot ${slotId} names unknown backup slot ${backupId}`,
      );
      assert.notEqual(backupId, slotId, `Routing slot ${slotId} cannot back itself up`);
    }
  }
  validatePickOnlySlots(autoPolicy);
  validateAutoTaskFamilies(autoPolicy, capabilities);
}

/**
 * A pick-only slot admits an explicit pick and nothing else, so any automatic
 * path that names it would quietly turn a pick into a route.
 */
export function validatePickOnlySlots(autoPolicy) {
  const automaticNames = new Map();
  const name = (slotId, where) => automaticNames.set(slotId, where);
  for (const [taskType, task] of Object.entries(autoPolicy.tasks)) {
    for (const [profile, slots] of Object.entries(task.preferredSlots)) {
      for (const slotId of slots) name(slotId, `task ${taskType} (${profile})`);
    }
  }
  for (const [slotId, backups] of Object.entries(autoPolicy.slotBackups ?? {})) {
    name(slotId, 'slotBackups');
    for (const backupId of backups) name(backupId, `slotBackups.${slotId}`);
  }
  for (const [tier, slots] of Object.entries(autoPolicy.jurisdictionFallbackSlots ?? {})) {
    for (const slotId of slots) name(slotId, `jurisdictionFallbackSlots.${tier}`);
  }
  for (const [tier, slots] of Object.entries(autoPolicy.tierFallbackSlots ?? {})) {
    for (const slotId of slots) name(slotId, `tierFallbackSlots.${tier}`);
  }
  name(autoPolicy.fallbackSlot, 'fallbackSlot');

  const listedSlots = new Set(Object.values(autoPolicy.tierAllowedSlots).flat());
  for (const slotId of autoPolicy.pickOnlySlots ?? []) {
    assert.ok(autoPolicy.slots[slotId], `Pick-only slot ${slotId} is not a routing slot`);
    assert.ok(listedSlots.has(slotId), `Pick-only slot ${slotId} is allowed for no tier`);
    assert.ok(
      !automaticNames.has(slotId),
      `Pick-only slot ${slotId} is named by ${automaticNames.get(slotId)}, an automatic route`,
    );
  }
}

const SERVING_STAGES = new Set([LIFECYCLE_STAGE.promoted, LIFECYCLE_STAGE.canary]);
const MINIMUM_CANARY_FRACTION = 0;
const MAXIMUM_CANARY_FRACTION = 1;

/**
 * A slot is a promise that traffic lands on something that earned it. The
 * primary must be promoted, a canary must be a canary and sit beside a promoted
 * primary so a pull always has somewhere to land, and a shadow must declare the
 * ceiling on what it may spend before it is allowed to mirror anything.
 */
export function validateSlotLifecycle(slotId, slot, models) {
  const stage = models[slot.modelKey].lifecycle.stage;
  assert.ok(
    SERVING_STAGES.has(stage),
    `Routing slot ${slotId} serves ${slot.modelKey} at lifecycle stage ${stage}; a slot may serve only ${[...SERVING_STAGES].join(' or ')}`,
  );

  if (slot.canary !== undefined) {
    const unsupported = Object.keys(slot.canary).filter(
      (key) => !SLOT_CANDIDATE_FIELDS.canary.includes(key),
    );
    assert.deepEqual(
      unsupported,
      [],
      `Routing slot ${slotId} canary has unsupported keys: ${unsupported.join(', ')}`,
    );
    assert.ok(
      models[slot.canary.modelKey],
      `Routing slot ${slotId} canary references unknown model ${slot.canary.modelKey}`,
    );
    assert.equal(
      models[slot.canary.modelKey].lifecycle.stage,
      LIFECYCLE_STAGE.canary,
      `Routing slot ${slotId} canary ${slot.canary.modelKey} is not at lifecycle stage ${LIFECYCLE_STAGE.canary}`,
    );
    assert.equal(
      stage,
      LIFECYCLE_STAGE.promoted,
      `Routing slot ${slotId} has a canary but no promoted sibling to pull back to; ${slot.modelKey} is ${stage}`,
    );
    assert.ok(
      typeof slot.canary.trafficFraction === 'number' &&
        slot.canary.trafficFraction > MINIMUM_CANARY_FRACTION &&
        slot.canary.trafficFraction < MAXIMUM_CANARY_FRACTION,
      `Routing slot ${slotId} canary trafficFraction must sit strictly between ${MINIMUM_CANARY_FRACTION} and ${MAXIMUM_CANARY_FRACTION}`,
    );
  }

  if (slot.shadow !== undefined) {
    const unsupported = Object.keys(slot.shadow).filter(
      (key) => !SLOT_CANDIDATE_FIELDS.shadow.includes(key),
    );
    assert.deepEqual(
      unsupported,
      [],
      `Routing slot ${slotId} shadow has unsupported keys: ${unsupported.join(', ')}`,
    );
    assert.ok(
      models[slot.shadow.modelKey],
      `Routing slot ${slotId} shadow references unknown model ${slot.shadow.modelKey}`,
    );
    assert.equal(
      models[slot.shadow.modelKey].lifecycle.stage,
      LIFECYCLE_STAGE.shadow,
      `Routing slot ${slotId} shadow ${slot.shadow.modelKey} is not at lifecycle stage ${LIFECYCLE_STAGE.shadow}`,
    );
    assert.ok(
      Number.isInteger(slot.shadow.dailyRequestCap) && slot.shadow.dailyRequestCap > 0,
      `Routing slot ${slotId} shadow must declare a positive dailyRequestCap before it may mirror anything`,
    );
  }
}

function validateAutoTaskFamilies(autoPolicy, capabilities) {
  const taskFamilies = autoPolicy.taskFamilies;
  if (taskFamilies === undefined) return;

  const capabilityNames = Object.keys(Object.values(capabilities)[0] ?? {});
  for (const [familyId, family] of Object.entries(taskFamilies)) {
    assert.ok(familyId.length > 0, 'Task family ids must be non-empty');
    assert.ok(
      Array.isArray(family.appliesToTaskTypes) && family.appliesToTaskTypes.length > 0,
      `Task family ${familyId} must declare at least one canonical task type`,
    );
    for (const taskType of family.appliesToTaskTypes) {
      assert.ok(
        autoPolicy.tasks[taskType],
        `Task family ${familyId} references unknown routing task ${taskType}`,
      );
    }
    assert.ok(
      family.riskLabel === 'low' || family.riskLabel === 'high',
      `Task family ${familyId} riskLabel must be 'low' or 'high'`,
    );

    const floor = family.qualityFloor ?? {};
    if (floor.minimumSlotBand !== undefined) {
      assert.ok(
        autoPolicy.profileOrder.includes(floor.minimumSlotBand),
        `Task family ${familyId} minimumSlotBand ${floor.minimumSlotBand} is not a routing profile`,
      );
    }
    for (const capability of floor.requiredCapabilities ?? []) {
      assert.ok(
        capabilityNames.includes(capability),
        `Task family ${familyId} references unknown capability ${capability}`,
      );
    }
    if (floor.minimumContextTokens !== undefined) {
      assert.ok(
        Number.isInteger(floor.minimumContextTokens) && floor.minimumContextTokens > 0,
        `Task family ${familyId} minimumContextTokens must be a positive integer`,
      );
    }
    for (const [benchmark, minimum] of Object.entries(floor.minimumBenchmarkScores ?? {})) {
      assert.ok(
        typeof minimum === 'number' && minimum >= 0,
        `Task family ${familyId} benchmark floor ${benchmark} must be a non-negative number`,
      );
    }
  }
}

function gatewayGovernanceReviewedOn(governance) {
  const source = governance?.source;
  const verifiedOn = governance?.verifiedOn;
  if (typeof source !== 'string' || !source.startsWith(HTTPS_URL_PREFIX)) return undefined;
  if (typeof verifiedOn !== 'string' || !ISO_DAY_PATTERN.test(verifiedOn)) return undefined;
  return verifiedOn;
}

function validateGatewayDiscount(gatewayId, discount) {
  const label = `Gateway ${gatewayId} discount`;
  const unknown = Object.keys(discount).filter((key) => !GATEWAY_DISCOUNT_FIELDS.includes(key));
  assert.deepEqual(unknown, [], `${label} has unsupported keys: ${unknown.join(', ')}`);
  assert.ok(
    REQUEST_FIELD_PATTERN.test(discount.requestField ?? ''),
    `${label}.requestField must name the request body field that carries the minimum discount`,
  );
  assert.ok(
    typeof discount.minPercent === 'number' &&
      discount.minPercent > MIN_DISCOUNT_PERCENT &&
      discount.minPercent <= MAX_DISCOUNT_PERCENT,
    `${label}.minPercent must be a percentage above ${MIN_DISCOUNT_PERCENT} and at most ${MAX_DISCOUNT_PERCENT}`,
  );
  assert.ok(
    typeof discount.source === 'string' && discount.source.startsWith(HTTPS_URL_PREFIX),
    `${label}.source must be the https page documenting the discount control`,
  );
  assert.ok(
    ISO_DAY_PATTERN.test(discount.verifiedOn ?? ''),
    `${label}.verifiedOn must be an ISO day`,
  );
}

function normalizeGateways(gatewayCatalog, harnessCatalog) {
  const referenced = new Set(
    Object.values(harnessCatalog.harnesses)
      .map((harness) => harness.gatewayId)
      .filter((gatewayId) => gatewayId !== undefined),
  );
  const normalized = {};
  for (const gatewayId of [...referenced].sort()) {
    const gateway = gatewayCatalog.gateways[gatewayId];
    assert.ok(gateway, `Harness catalog references unknown gateway ${gatewayId}`);
    assert.ok(
      GATEWAY_PROTOCOL_HARNESS_PROTOCOL[gateway.protocol],
      `Gateway ${gatewayId} protocol ${gateway.protocol} maps to no harness wire protocol`,
    );
    for (const field of ['baseUrlEnv', 'apiKeyEnv']) {
      assert.ok(
        API_KEY_ENV_PATTERN.test(gateway[field] ?? ''),
        `Gateway ${gatewayId} ${field} must name an environment variable, never a value`,
      );
    }
    if (gateway.discount !== undefined) validateGatewayDiscount(gatewayId, gateway.discount);
    normalized[gatewayId] = defined({
      ...Object.fromEntries(
        GATEWAY_FIELDS.filter((field) => gateway[field] !== undefined).map((field) => [
          field,
          gateway[field],
        ]),
      ),
      governanceReviewedOn: gatewayGovernanceReviewedOn(gateway.governance),
    });
  }
  return normalized;
}

function normalizeHarnesses(harnessCatalog, gatewayCatalog) {
  const normalized = {};
  for (const [harnessId, harness] of Object.entries(harnessCatalog.harnesses)) {
    const unknown = Object.keys(harness).filter((key) => !HARNESS_FIELDS.includes(key));
    assert.deepEqual(
      unknown,
      [],
      `Harness ${harnessId} has unsupported keys: ${unknown.join(', ')}`,
    );
    const protocol = harness.protocol ?? HARNESS_PROTOCOL.providerNative;
    assert.ok(
      HARNESS_PROTOCOLS.has(protocol),
      `Harness ${harnessId} protocol ${protocol} is not a known wire protocol`,
    );
    const hostPolicy = harness.hostPolicy ?? HARNESS_HOST_POLICY.allowlistOnly;
    assert.ok(
      HARNESS_HOST_POLICIES.has(hostPolicy),
      `Harness ${harnessId} hostPolicy ${hostPolicy} is not a known policy`,
    );
    const mediaInput = harness.mediaInput ?? {};
    assert.deepEqual(
      Object.keys(mediaInput).filter((key) => !MEDIA_INPUT_FIELDS.includes(key)),
      [],
      `Harness ${harnessId} mediaInput has unsupported keys`,
    );
    for (const limit of ['maxImagesPerRequest', 'maxDocumentPagesPerRequest']) {
      assert.ok(
        mediaInput[limit] === undefined ||
          (Number.isInteger(mediaInput[limit]) && mediaInput[limit] > 0),
        `Harness ${harnessId} mediaInput.${limit} must be a positive integer`,
      );
    }
    assert.ok(
      mediaInput.documentMediaTypes === undefined ||
        (Array.isArray(mediaInput.documentMediaTypes) &&
          mediaInput.documentMediaTypes.every(
            (type) => typeof type === 'string' && type.includes('/'),
          )),
      `Harness ${harnessId} mediaInput.documentMediaTypes must list media types`,
    );
    const responseFormats = harness.responseFormats ?? [];
    assert.ok(
      Array.isArray(responseFormats) &&
        responseFormats.every((format) => RESPONSE_FORMATS.includes(format)) &&
        new Set(responseFormats).size === responseFormats.length,
      `Harness ${harnessId} responseFormats must be distinct names from ${RESPONSE_FORMATS.join(', ')}`,
    );
    const requestParameters = harness.requestParameters ?? [];
    assert.ok(
      Array.isArray(requestParameters) &&
        requestParameters.every((parameter) => REQUEST_PARAMETERS.includes(parameter)) &&
        new Set(requestParameters).size === requestParameters.length,
      `Harness ${harnessId} requestParameters must be distinct names from ${REQUEST_PARAMETERS.join(', ')}`,
    );
    if (protocol === HARNESS_PROTOCOL.providerNative) {
      assert.equal(
        harness.baseUrl,
        undefined,
        `Harness ${harnessId} declares a baseUrl without naming the wire protocol it speaks`,
      );
      assert.equal(
        harness.apiKeyEnv,
        undefined,
        `Harness ${harnessId} declares an apiKeyEnv without naming the wire protocol it speaks`,
      );
    } else if (harness.gatewayId !== undefined) {
      const gateway = gatewayCatalog.gateways[harness.gatewayId];
      assert.ok(gateway, `Harness ${harnessId} references unknown gateway ${harness.gatewayId}`);
      assert.equal(
        harness.baseUrl,
        undefined,
        `Harness ${harnessId} names a gateway and must take its base URL from the definition, not a literal`,
      );
      assert.equal(
        harness.apiKeyEnv,
        undefined,
        `Harness ${harnessId} names a gateway and must take its credential from the definition, not a literal`,
      );
      assert.equal(
        protocol,
        GATEWAY_PROTOCOL_HARNESS_PROTOCOL[gateway.protocol],
        `Harness ${harnessId} protocol ${protocol} does not speak gateway ${harness.gatewayId}'s ${gateway.protocol}`,
      );
    } else {
      assert.ok(
        typeof harness.baseUrl === 'string' && harness.baseUrl.length > 0,
        `Harness ${harnessId} declares protocol ${protocol} without a baseUrl or gatewayId to dispatch to`,
      );
      assert.equal(
        new URL(harness.baseUrl).protocol,
        HTTPS_URL_PROTOCOL,
        `Harness ${harnessId} baseUrl must be https`,
      );
      assert.ok(
        typeof harness.apiKeyEnv === 'string' && API_KEY_ENV_PATTERN.test(harness.apiKeyEnv),
        `Harness ${harnessId} declares protocol ${protocol} without an apiKeyEnv naming its credential`,
      );
    }
    assert.equal(
      harness.gatewayId !== undefined && protocol === HARNESS_PROTOCOL.providerNative,
      false,
      `Harness ${harnessId} names a gateway without naming the wire protocol it speaks`,
    );
    assert.ok(
      hostPolicy === HARNESS_HOST_POLICY.allowlistOnly ||
        harness.baseUrl !== undefined ||
        harness.gatewayId !== undefined,
      `Harness ${harnessId} declares hostPolicy ${hostPolicy} with no baseUrl host to admit`,
    );
    normalized[harnessId] = defined({ ...harness, protocol, hostPolicy });
  }
  return normalized;
}

function buildRuntimeProfiles(harnessCatalog) {
  const harnessGroups = harnessCatalog.harnessGroups ?? {};
  const runtimeProfiles = harnessCatalog.runtimeProfiles ?? {};

  for (const [groupId, harnessIds] of Object.entries(harnessGroups)) {
    assert.ok(Array.isArray(harnessIds), `Harness group ${groupId} must be an array`);
    assert.equal(
      new Set(harnessIds).size,
      harnessIds.length,
      `Harness group ${groupId} must not contain duplicate harness IDs`,
    );
    for (const harnessId of harnessIds) {
      assert.ok(
        harnessCatalog.harnesses[harnessId],
        `Harness group ${groupId} references unknown harness ${harnessId}`,
      );
    }
  }

  const normalizedProfiles = {};
  for (const [profileId, profile] of Object.entries(runtimeProfiles)) {
    const groupIds = profile.allowedHarnessGroups ?? [];
    const allowedHarnessIds = [];
    for (const groupId of groupIds) {
      const harnessIds = harnessGroups[groupId];
      assert.ok(harnessIds, `Runtime profile ${profileId} references unknown group ${groupId}`);
      allowedHarnessIds.push(...harnessIds);
    }
    const uniqueHarnessIds = [...new Set(allowedHarnessIds)];
    for (const harnessId of uniqueHarnessIds) {
      const harness = harnessCatalog.harnesses[harnessId];
      assert.ok(
        harness.trustModes.includes(profile.trustMode),
        `Runtime profile ${profileId} trust mode ${profile.trustMode} is incompatible with ${harnessId}`,
      );
    }

    if (profile.surface === 'web') {
      assert.equal(profile.trustMode, 'managed_cloud', 'Web runtime profiles must be cloud-only');
    }
    if (profile.surface === 'mobile' || profile.surface === 'chrome') {
      assert.notEqual(
        profile.trustMode,
        'byok',
        `${profile.surface} runtime profiles must not expose BYOK`,
      );
    }
    if (profileId === 'chrome/managed-chat') {
      assert.equal(profile.trustMode, 'managed_cloud', 'Chrome chat must be Managed Cloud only');
      assert.equal(profile.executionMode, 'cloud', 'Chrome chat executes through AGI Cloud');
    }
    if (profileId === 'chrome/browser-task') {
      assert.equal(profile.trustMode, 'local', 'Chrome browser mechanics stay local');
      assert.equal(
        uniqueHarnessIds.length,
        0,
        'Chrome browser mechanics must not admit an inference harness',
      );
    }

    const { allowedHarnessGroups: _allowedHarnessGroups, ...publicProfile } = profile;
    normalizedProfiles[profileId] = {
      ...publicProfile,
      features: profile.features ?? {},
      allowedHarnessIds: uniqueHarnessIds,
    };
  }
  return normalizedProfiles;
}

const RETIRED_RECORD_FIELDS = [
  'displayName',
  'provider',
  'developer',
  'modelType',
  'capabilities',
  'retiredOn',
  'metadataSource',
];

/**
 * Retirement is recorded, not inferred.
 *
 * A retired model leaves `models.curation.json` entirely, and once it is gone
 * nothing can reconstruct what it was: a conversation that used it keeps only
 * the id on the row, so it renders as a raw string with no name and no
 * capabilities. `retired` therefore carries the snapshot forward, and
 * `grandfathered` is the closed tail retired before that rule existed, whose
 * catalog entries no longer survive anywhere to be recovered.
 */
export function loadRetiredModels(file = RETIRED_MODELS_JSON) {
  const raw = readJson(file);
  assert.equal(
    raw.schemaVersion,
    RETIRED_MODELS_SCHEMA_VERSION,
    `retired-models.json must be schema ${RETIRED_MODELS_SCHEMA_VERSION}`,
  );
  const grandfathered = raw.grandfatheredWithoutMetadata ?? [];
  const records = raw.retiredModels ?? [];
  const seen = new Set();
  for (const record of records) {
    assert.ok(
      typeof record.id === 'string' && record.id.length > 0,
      'a retired record needs an id',
    );
    assert.ok(!seen.has(record.id), `${record.id} is listed twice in retiredModels`);
    seen.add(record.id);
    for (const field of RETIRED_RECORD_FIELDS) {
      assert.ok(
        record[field] !== undefined && record[field] !== null,
        `retired model ${record.id} must preserve ${field}; a model leaving the catalog brings its record with it`,
      );
    }
  }
  for (const id of grandfathered) {
    assert.ok(!seen.has(id), `${id} is both grandfathered and recorded; it belongs only in one`);
  }
  assert.deepEqual(
    [...raw.retiredModelIds].sort(),
    [...seen, ...grandfathered].sort(),
    'retiredModelIds must be exactly the recorded retirements plus the grandfathered tail',
  );
  return { records, grandfathered, ids: new Set(raw.retiredModelIds) };
}

function normalizeRetiredModels(retired) {
  const entries = [
    ...retired.records.map((record) => [record.id, { ...record, metadataPreserved: true }]),
    ...retired.grandfathered.map((id) => [id, { id, metadataPreserved: false }]),
  ];
  return Object.fromEntries(entries.sort(([left], [right]) => left.localeCompare(right)));
}

/*
 * Plan floors: the lowest plan that may use each model, so a resolver that cannot
 * read the catalog (the Rust crate) answers "may this plan use this model" as
 * canAccessModelForSubscriptionTier and getMinimumRequiredTier in
 * packages/contracts/types/src/model-catalog.ts do. This mirrors that rule:
 * the named tier tables first, then for an unnamed chat model with a
 * managed-traffic route, the cheapest plan whose named models' blended price
 * covers it. The rule reads prices that change on a date, so one table is
 * written per pricing period. tier-table-coverage.test.ts in packages/ai/routing
 * fails when this and the TypeScript rule disagree on any model.
 */
const PLAN_FLOOR_CHAT_MODEL_TYPES = new Set(['chat', 'code', 'reasoning', 'multimodal', 'search']);
const PLAN_FLOOR_MANAGED_COMMERCIAL_STATUSES = new Set([
  'agi_direct',
  'authorized_marketplace',
  'free_commercial',
]);
const PLAN_FLOOR_NAMED_TABLES = [
  { table: 'economy', plan: 'premium' },
  { table: 'premium_additions', plan: 'premium' },
  { table: 'flagship_additions', plan: 'max' },
];

function planFloorInstant(time) {
  return new Date(time).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function planFloorEffectivePrice(model, asOfMs) {
  const day = new Date(asOfMs).toISOString().slice(0, 10);
  let inputCost = model.inputCost;
  let outputCost = model.outputCost;
  const window = Array.isArray(model.pricingSchedule)
    ? model.pricingSchedule.find(
        (entry) =>
          (entry.effectiveFrom === undefined || entry.effectiveFrom <= day) &&
          (entry.effectiveUntil === undefined || day <= entry.effectiveUntil),
      )
    : undefined;
  if (window) {
    inputCost = window.inputCost ?? inputCost;
    outputCost = window.outputCost ?? outputCost;
  }
  const promoCutoff = model.promo_expires_at ? Date.parse(model.promo_expires_at) : NaN;
  if (model.post_promo_prices && !Number.isNaN(promoCutoff) && asOfMs >= promoCutoff) {
    inputCost = model.post_promo_prices.input ?? inputCost;
    outputCost = model.post_promo_prices.output ?? outputCost;
  }
  if (!Number.isFinite(inputCost) || !Number.isFinite(outputCost)) return null;
  return inputCost + outputCost;
}

function planFloorChangeInstants(catalogModels) {
  const instants = new Set();
  for (const model of Object.values(catalogModels)) {
    if (model.post_promo_prices && model.promo_expires_at) {
      const cutoff = Date.parse(model.promo_expires_at);
      if (!Number.isNaN(cutoff)) instants.add(cutoff);
    }
    for (const entry of Array.isArray(model.pricingSchedule) ? model.pricingSchedule : []) {
      if (entry.effectiveFrom !== undefined) {
        instants.add(Date.parse(`${entry.effectiveFrom}T00:00:00Z`));
      }
      if (entry.effectiveUntil !== undefined) {
        instants.add(Date.parse(`${entry.effectiveUntil}T00:00:00Z`) + 86_400_000);
      }
    }
  }
  return [...instants].filter((instant) => !Number.isNaN(instant)).sort((a, b) => a - b);
}

function planFloorsAt(catalog, managedModelKeys, asOfMs) {
  const tables = catalog.tierAllowedModels ?? {};
  const named = (table) => new Set(tables[table] ?? []);
  const flagship = named('flagship_additions');
  const pro = named('premium_additions');
  const economy = named('economy');
  let running = 0;
  const ceilings = PLAN_FLOOR_NAMED_TABLES.map(({ table, plan }) => {
    for (const modelKey of tables[table] ?? []) {
      const model = catalog.models[modelKey];
      const price = model ? planFloorEffectivePrice(model, asOfMs) : null;
      if (price !== null && price > running) running = price;
    }
    return { plan, ceiling: running };
  });
  const floors = {};
  for (const [modelKey, model] of Object.entries(catalog.models)) {
    let floor = null;
    if (flagship.has(modelKey)) floor = 'max';
    else if (pro.has(modelKey)) floor = 'premium';
    else if (economy.has(modelKey))
      floor = model.tierPolicy?.minTier === 'free' ? 'free' : 'premium';
    else if (managedModelKeys.has(modelKey) && PLAN_FLOOR_CHAT_MODEL_TYPES.has(model.modelType)) {
      const price = planFloorEffectivePrice(model, asOfMs);
      if (price !== null) {
        floor = (ceilings.find((entry) => price <= entry.ceiling) ?? ceilings.at(-1)).plan;
      }
    }
    if (floor !== null) floors[modelKey] = floor;
  }
  return floors;
}

export function buildPlanFloors(catalog, models, routes) {
  const managedModelKeys = new Set(
    Object.values(routes)
      .filter(
        (route) =>
          route.selectable &&
          route.trustModes.includes('managed_cloud') &&
          PLAN_FLOOR_MANAGED_COMMERCIAL_STATUSES.has(route.commercialStatus) &&
          (route.qualification?.status ?? 'qualified') === 'qualified',
      )
      .map((route) => route.modelKey)
      .filter((modelKey) => {
        const stage = models[modelKey]?.lifecycle?.stage;
        return isLifecycleStage(stage) && stageAtOrAfter(stage, LIFECYCLE_STAGE.registered);
      }),
  );
  const instants = planFloorChangeInstants(catalog.models);
  const periods = [];
  const starts = [null, ...instants];
  for (const start of starts) {
    const asOfMs = start === null ? (instants[0] ?? 0) - 1000 : start;
    const floors = planFloorsAt(catalog, managedModelKeys, asOfMs);
    const previous = periods.at(-1);
    if (previous && JSON.stringify(previous.floors) === JSON.stringify(floors)) continue;
    periods.push({ from: start === null ? null : planFloorInstant(start), floors });
  }
  return periods;
}

function buildNormalizedRegistry(
  catalog,
  harnessCatalog,
  modelRouteCatalog,
  routingPolicies,
  familyCatalog,
  governanceCatalog,
  benchmarkSource,
  hostCatalog,
  defaultsCatalog,
  computePricingCatalog,
  gatewayCatalog,
) {
  const governance = normalizeProviderGovernance(governanceCatalog);
  const computePricing = normalizeProviderComputePricing(computePricingCatalog);
  const endpointHosts = normalizeProviderHosts(hostCatalog);
  const models = {};
  const providerModelKeys = {};
  const routes = {};
  const pricing = {};
  const limits = {};
  const capabilities = {};
  const benchmarks = {};
  const aliasIndex = buildModelAliasIndex(catalog);
  const familyIndex = buildModelFamilyIndex(catalog, familyCatalog);

  for (const [modelKey, model] of Object.entries(catalog.models)) {
    if (AUTO_POLICY_MODEL_IDS.has(modelKey)) {
      throw new Error(
        `${modelKey} is an Auto routing profile and must live in routing-policies.json, not models.curation.json`,
      );
    }

    assert.ok(
      model.inputTokenPricingTiers === undefined || model.longContext === undefined,
      `${modelKey} must not declare both inputTokenPricingTiers and legacy longContext`,
    );

    const lifecycle = normalizeLifecycle(modelKey, model);
    const videoGeneration = normalizeVideoGeneration(modelKey, model.videoGeneration);
    if (
      model.modelType === 'image' &&
      model.imageApi === 'gemini' &&
      lifecycle.availability === 'live' &&
      lifecycle.deprecated !== true
    ) {
      assert.ok(
        GENERATED_IMAGE_MIME_TYPES.has(model.imageOutputMimeType),
        `${modelKey} is a live Gemini image model and must declare a supported imageOutputMimeType`,
      );
      assert.ok(
        model.imageAspectRatios !== undefined,
        `${modelKey} is a live Gemini image model and must declare the imageAspectRatios its provider documents`,
      );
    }
    assertImageAspectRatios(modelKey, model);
    models[modelKey] = {
      identity: {
        ...defined({
          key: modelKey,
          displayName: model.name,
          provider: model.provider,
          developer: model.developer,
          providerModelId: model.apiModelId ?? model.id ?? modelKey,
          openRouterSlug: model.openRouterSlug,
          kind: model.modelType,
          role: model.role,
          familyPartner: model.variantPartner,
          openWeight: model.openWeight,
          license: model.license,
          commercialRestrictions: model.commercialRestrictions,
        }),
        aliases: aliasIndex[modelKey] ?? [],
        family: familyIndex[modelKey]?.family ?? UNKNOWN_FAMILY,
        version: familyIndex[modelKey]?.version ?? UNKNOWN_VERSION,
      },
      lifecycle: {
        ...lifecycle,
        replacedBy: resolveReplacement(modelKey, lifecycle, familyIndex[modelKey], catalog),
      },
      ...(model.webSearchToolOfferPolicy
        ? { webSearchToolOfferPolicy: model.webSearchToolOfferPolicy }
        : {}),
      ...(model.transientSameRouteRetries
        ? { transientSameRouteRetries: model.transientSameRouteRetries }
        : {}),
      ...(model.speed ? { speed: model.speed } : {}),
      evidenceRefs: Array.isArray(model.evidenceRefs) ? model.evidenceRefs : [],
    };
    (providerModelKeys[model.provider] ??= []).push(modelKey);
    pricing[modelKey] = defined({
      currency: 'USD',
      unit: videoGeneration?.pricing
        ? 'video_tokens'
        : model.videoPerSecondCost
          ? 'per_second'
          : model.imagePerImageCost
            ? 'per_image'
            : model.sessionPerMinuteCost
              ? 'per_session_minute'
              : model.audioPerMinuteCost
                ? 'per_audio_minute'
                : 'per_million_tokens',
      inputPerMillion: model.inputCost,
      outputPerMillion: model.outputCost,
      cacheReadPerMillion: model.cached_input,
      cacheWritePerMillion: model.cached_write,
      cacheWrite1hPerMillion: model.cached_write_1h,
      cacheWrite12hPerMillion: model.cached_write_12h,
      imagePerImage: model.imagePerImageCost,
      sessionPerMinute: model.sessionPerMinuteCost,
      audioPerMinute: normalizeAudioPerMinuteCost(modelKey, model),
      videoPerSecond: model.videoPerSecondCost,
      videoPerSecondByResolution: model.videoPerSecondCostByResolution,
      videoTokenFormula: videoGeneration?.pricing,
      promoExpiresAt: model.promo_expires_at,
      postPromoPrices: model.post_promo_prices,
      schedule: normalizePricingSchedule(modelKey, model.pricingSchedule),
      inputTokenPricingTiers:
        model.inputTokenPricingTiers !== undefined
          ? normalizeInputTokenPricingTiers(modelKey, model.inputTokenPricingTiers)
          : model.longContext !== undefined
            ? [normalizeLongContextPricing(modelKey, model.longContext)]
            : undefined,
    });
    for (const [id, route] of buildModelRoutes({
      modelKey,
      model,
      harnessCatalog,
      gatewayCatalog,
      routeDeclaration: modelRouteCatalog.models?.[modelKey],
      governance,
      lifecycle,
      modelPricing: pricing[modelKey],
    })) {
      assert.equal(routes[id], undefined, `Duplicate route id ${id}`);
      routes[id] = route;
    }
    limits[modelKey] = defined({
      contextTokens: positiveIntegerOrUndefined(model.contextWindow),
      contextWindowUnpublished: normalizeContextWindowUnpublished(modelKey, model),
      maxInputTokens: positiveIntegerOrUndefined(model.maxInputTokens),
      maxOutputTokens: positiveIntegerOrUndefined(model.maxOutputTokens),
      responseBudgetFloorTokens: positiveIntegerOrUndefined(model.responseBudgetFloorTokens),
      knowledgeCutoff: model.knowledgeCutoff,
      embeddingDimensions: positiveIntegerOrUndefined(model.embeddingDimensions),
      videoGeneration: videoGeneration
        ? {
            durationSecs: videoGeneration.durationSecs,
            outputSizes: videoGeneration.outputSizes,
            supportsAudio: videoGeneration.supportsAudio,
            supportsSeed: videoGeneration.supportsSeed,
          }
        : undefined,
    });
    capabilities[modelKey] = normalizeCapabilities(model);
    assert.deepEqual(
      Object.keys(capabilities[modelKey]).sort(),
      [...CAPABILITY_NAMES].sort(),
      `${modelKey} must carry the whole capability vocabulary`,
    );
    benchmarks[modelKey] = normalizeBenchmarks(modelKey, model.benchmarks, benchmarkSource);
  }

  const providerDefaults = normalizeProviderDefaults(defaultsCatalog, catalog, capabilities);
  assertAmbiguousCapabilitiesAreResolved(defaultsCatalog, catalog, capabilities, providerDefaults);

  const evidence = (catalog.verificationLog ?? []).map((entry, index) => ({
    id: `verification/${entry.date ?? 'unknown'}/${index + 1}`,
    ...entry,
  }));
  const resolvedAutoPolicy = resolveAutoPolicy(
    resolveFamilyRefsDeep(routingPolicies.auto, familyCatalog),
    catalog,
  );
  validateAutoPolicy(resolvedAutoPolicy, models, capabilities, harnessCatalog);
  decorateRouteDimensions(
    routes,
    models,
    governance,
    harnessCatalog,
    governanceCatalog,
    routingPolicies.auto.residencyAdmission.exemptRoutes,
  );
  validateManagedRouteCostGuard(resolvedAutoPolicy.managedRouteCostGuard, routes);
  validateResidencyAdmission(resolvedAutoPolicy.residencyAdmission, routes, governance);
  const autoPolicy = normalizeAutoPolicy(resolvedAutoPolicy);
  const runtimeProfiles = buildRuntimeProfiles(harnessCatalog);
  const retiredModels = loadRetiredModels();
  const familySnapshot = {
    models: catalog.models,
    providers: catalog.providers,
    capabilities,
    pricing,
    limits,
    benchmarks,
    retiredModelKeys: retiredModels.ids,
  };
  validateFamilyCatalog(familyCatalog, familySnapshot);

  return {
    $schema: '../schema/registry.schema.json',
    schemaVersion: 1,
    models,
    developers: catalog.developers,
    providerModelKeys,
    routes,
    harnesses: normalizeHarnesses(harnessCatalog, gatewayCatalog),
    gateways: normalizeGateways(gatewayCatalog, harnessCatalog),
    runtimeProfiles,
    capabilities,
    capabilityClasses: CAPABILITY_CLASSES,
    governance,
    providerDefaults,
    computePricing,
    endpointHosts,
    pricing,
    limits,
    benchmarks,
    evidence,
    retiredModels: normalizeRetiredModels(retiredModels),
    families: buildFamilyView(familyCatalog, familySnapshot, familyCatalog.policy),
    policies: {
      auto: autoPolicy,
      legacyTiers: catalog.tierAllowedModels,
      planFloors: buildPlanFloors(catalog, models, routes),
      release: { policyVersion: routingPolicies.release.policyVersion },
    },
  };
}

const TYPESCRIPT_REGISTRY_MODULE = `/* This file is generated by @agiworkforce/model-registry. */\nimport registry from './registry.json' with { type: 'json' };\n\nexport const modelRegistry = registry;\nexport type ModelRegistry = typeof modelRegistry;\nexport type ModelKey = keyof ModelRegistry['models'];\nexport type ProviderId = keyof ModelRegistry['providerModelKeys'];\nexport type RouteId = keyof ModelRegistry['routes'];\nexport type HarnessId = keyof ModelRegistry['harnesses'];\nexport type RuntimeProfileId = keyof ModelRegistry['runtimeProfiles'];\n\nexport type RouteCacheClass =\n  | 'provider_implicit_prompt_cache'\n  | 'provider_explicit_prompt_cache'\n  | 'gateway_prompt_cache'\n  | 'gateway_response_cache'\n  | 'no_provider_cache';\n\nexport type RouteCommercialStatus =\n  | 'agi_direct'\n  | 'customer_byok'\n  | 'authorized_marketplace'\n  | 'free_commercial'\n  | 'experimental_only'\n  | 'blocked';\n\nexport type RouteDataRetention =\n  | 'zero_retention'\n  | 'provider_default'\n  | 'conditional'\n  | 'unknown';\n\ninterface RoutePricingRecord {\n  currency: string;\n  unit: string;\n  inputPerMillion?: number;\n  outputPerMillion?: number;\n  cacheReadPerMillion?: number;\n  cacheWritePerMillion?: number;\n  cacheWrite1hPerMillion?: number;\n  cacheWrite12hPerMillion?: number;\n  promoExpiresAt?: string;\n  postPromoPrices?: RoutePostPromoPrices;\n  inputTokenPricingTiers?: readonly RouteInputTokenPricingTier[];\n}\n\nexport interface RoutePostPromoPrices {\n  input?: number;\n  output?: number;\n  cached_input?: number;\n  cached_write?: number;\n  cached_write_1h?: number;\n  cached_write_12h?: number;\n}\n\nexport interface RouteInputTokenPricingTier {\n  thresholdTokens: number;\n  thresholdBoundary?: 'inclusive' | 'exclusive';\n  inputPerMillion: number;\n  outputPerMillion: number;\n  cacheReadPerMillion?: number;\n  cacheWritePerMillion?: number;\n  cacheWrite1hPerMillion?: number;\n  cacheWrite12hPerMillion?: number;\n}\n\nexport interface RouteDiscountRecord {\n  minPercent: number;\n  requestField: string;\n  listPricing: RoutePricingRecord;\n  source: string;\n  verifiedOn: string;\n}\n\ninterface RouteRecord {\n  modelKey: string;\n  provider: string;\n  providerModelId: string;\n  harnessId: string;\n  trustModes: readonly string[];\n  isDefault: boolean;\n  cacheClass: RouteCacheClass;\n  commercialStatus: RouteCommercialStatus;\n  dataRetention: RouteDataRetention;\n  pricing: RoutePricingRecord;\n  discount?: RouteDiscountRecord;\n  upstreamPin?: RouteUpstreamPin;\n  quantization?: RouteQuantization;\n}\n\n/** Where a gateway route is held to run, sent to the gateway with fallbacks off. */\nexport interface RouteUpstreamPin {\n  /** Absent on an endpoints pin whose location is not published. */\n  region?: string;\n  endpoints?: readonly string[];\n  /** Country of the company that operates the pinned endpoints, when the pin names them. */\n  operatorJurisdiction?: string;\n  source: string;\n  verifiedOn: string;\n}\n\nexport type RouteQuantization = ${[...ROUTE_QUANTIZATIONS].map((level) => `'${level}'`).join(' | ')};\n\n/** Harness features an adapter declares when it sends a route pin with fallbacks off. */\nexport const UPSTREAM_REGION_PIN_FEATURE = '${UPSTREAM_REGION_PIN_FEATURE}';\nexport const UPSTREAM_ENDPOINT_PIN_FEATURE = '${UPSTREAM_ENDPOINT_PIN_FEATURE}';\n\nexport function getRouteUpstreamPin(routeId: string): RouteUpstreamPin | null {\n  return routeRecords[routeId]?.upstreamPin ?? null;\n}\n\nexport function getRouteQuantization(routeId: string): RouteQuantization | null {\n  return routeRecords[routeId]?.quantization ?? null;\n}\n\nexport interface RoutePriceSheet {\n  routeId: string;\n  modelKey: string;\n  provider: string;\n  providerModelId: string;\n  harnessId: string;\n  isDefault: boolean;\n  cacheClass: RouteCacheClass;\n  commercialStatus: RouteCommercialStatus;\n  dataRetention: RouteDataRetention;\n  currency: string;\n  unit: string;\n  inputPerMillion: number | null;\n  outputPerMillion: number | null;\n  cacheReadPerMillion: number | null;\n  cacheWritePerMillion: number | null;\n  cacheWrite1hPerMillion: number | null;\n  cacheWrite12hPerMillion: number | null;\n  promoExpiresAt: string | null;\n  postPromoPrices: RoutePostPromoPrices | null;\n  inputTokenPricingTiers: readonly RouteInputTokenPricingTier[];\n  discount: RouteDiscountRecord | null;\n}\n\nconst routeRecords = registry.routes as unknown as Readonly<Record<string, RouteRecord>>;\n\nfunction toPriceSheet(routeId: string, route: RouteRecord): RoutePriceSheet {\n  const { pricing } = route;\n  return {\n    routeId,\n    modelKey: route.modelKey,\n    provider: route.provider,\n    providerModelId: route.providerModelId,\n    harnessId: route.harnessId,\n    isDefault: route.isDefault,\n    cacheClass: route.cacheClass,\n    commercialStatus: route.commercialStatus,\n    dataRetention: route.dataRetention,\n    currency: pricing.currency,\n    unit: pricing.unit,\n    inputPerMillion: pricing.inputPerMillion ?? null,\n    outputPerMillion: pricing.outputPerMillion ?? null,\n    cacheReadPerMillion: pricing.cacheReadPerMillion ?? null,\n    cacheWritePerMillion: pricing.cacheWritePerMillion ?? null,\n    cacheWrite1hPerMillion: pricing.cacheWrite1hPerMillion ?? null,\n    cacheWrite12hPerMillion: pricing.cacheWrite12hPerMillion ?? null,\n    promoExpiresAt: pricing.promoExpiresAt ?? null,\n    postPromoPrices: pricing.postPromoPrices ?? null,\n    inputTokenPricingTiers: pricing.inputTokenPricingTiers ?? [],\n    discount: route.discount ?? null,\n  };\n}\n\nexport function getRoutePricing(routeId: string): RoutePriceSheet | null {\n  const route = routeRecords[routeId];\n  return route ? toPriceSheet(routeId, route) : null;\n}\n\nexport function getRoutePricingForModel(modelKey: string): RoutePriceSheet[] {\n  return Object.entries(routeRecords)\n    .filter(([, route]) => route.modelKey === modelKey)\n    .map(([routeId, route]) => toPriceSheet(routeId, route));\n}\n\nexport type CacheTokenBillingClass = 'additional_to_input' | 'included_in_input' | 'unknown';\n\nexport type ProviderTrainingPolicy = 'never' | 'opt_in' | 'opt_out' | 'varies_by_route' | 'unknown';\n\nexport type InferenceLocationScope = 'fixed' | 'route_pin' | 'undocumented';\n\nexport interface InferenceLocation {\n  scope: InferenceLocationScope;\n  regions?: readonly string[];\n  source: string;\n  verifiedOn: string;\n  note?: string;\n}\n\nexport type TransportZeroDataRetentionMode =\n  | 'default'\n  | 'per_request_sent'\n  | 'per_request_unsent'\n  | 'none'\n  | 'unknown';\n\nexport interface TransportOperatorJurisdiction {\n  country: string;\n  source: string;\n  verifiedOn: string;\n  note?: string;\n}\n\nexport type TransportQualificationStatus = 'qualified' | 'restricted' | 'unreviewed' | 'disabled';\n\nexport interface TransportQualification {\n  status: TransportQualificationStatus;\n  reasons: readonly string[];\n  reviewedOn: string | null;\n  source: string | null;\n  note?: string;\n}\n\nexport interface TransportZeroDataRetention {\n  mode: TransportZeroDataRetentionMode;\n  source: string;\n  verifiedOn: string;\n  note?: string;\n}\n\ninterface ProviderGovernanceRecord {\n  cacheTokenBillingClass?: CacheTokenBillingClass;\n  reasoningTokenBillingClass?: ReasoningTokenBillingClass;\n  trainsOnInputs?: ProviderTrainingPolicy;\n  inferenceLocation?: InferenceLocation;\n  operatorJurisdiction?: TransportOperatorJurisdiction;\n  zeroDataRetention?: TransportZeroDataRetention;\n  qualification?: TransportQualification;\n  creditPurchaseFee?: { rate: number };\n  buyerSalesTaxRate?: number;\n}\n\nconst governanceRecords = registry.governance as unknown as Readonly<\n  Record<string, ProviderGovernanceRecord>\n>;\n\nexport function getProviderCacheTokenBillingClass(providerId: string): CacheTokenBillingClass {\n  return governanceRecords[providerId]?.cacheTokenBillingClass ?? 'unknown';\n}\n\n/** Where a transport runs inference, or null when no source has been read for it. */\nexport function getProviderInferenceLocation(providerId: string): InferenceLocation | null {\n  return governanceRecords[providerId]?.inferenceLocation ?? null;\n}\n\nexport function getProviderTrainingPolicy(providerId: string): ProviderTrainingPolicy {\n  return governanceRecords[providerId]?.trainsOnInputs ?? 'unknown';\n}\n\nexport function providerKeepsInputsOutOfTraining(providerId: string): boolean {\n  const policy = getProviderTrainingPolicy(providerId);\n  return policy === 'never' || policy === 'opt_in';\n}\n\n/**\n * What paying a provider adds to its prices, as shares: the fee on prepaid credits, and the sales tax AGI pays on\n * the price and that fee together. Both are 0 where nothing is added. AGI's cost, never a customer's.\n */\nexport function getProviderPurchaseRates(providerId: string): { fee: number; salesTax: number } {\n  const record = governanceRecords[providerId];\n  return { fee: record?.creditPurchaseFee?.rate ?? 0, salesTax: record?.buyerSalesTaxRate ?? 0 };\n}\n\n/** A transport's own qualification for managed traffic, or null when the catalog records none. */\nexport function getProviderQualification(providerId: string): TransportQualification | null {\n  return governanceRecords[providerId]?.qualification ?? null;\n}\n\n/**\n * Whether managed traffic may be sent to a transport at all. Every path that dials a\n * provider on AGI's key outside route admission must ask this, so a held transport is\n * held everywhere, not only where routing reads the route's copy of the hold.\n */\nexport function providerTransportQualified(providerId: string): boolean {\n  const qualification = getProviderQualification(providerId);\n  return qualification === null || qualification.status === 'qualified';\n}\n\nexport type ReasoningTokenBillingClass = 'included_in_output' | 'additional_to_output';\n\nexport const DEFAULT_REASONING_TOKEN_BILLING_CLASS: ReasoningTokenBillingClass = 'included_in_output';\n\nexport function getProviderReasoningTokenBillingClass(\n  providerId: string,\n): ReasoningTokenBillingClass {\n  return (\n    governanceRecords[providerId]?.reasoningTokenBillingClass ?? DEFAULT_REASONING_TOKEN_BILLING_CLASS\n  );\n}\n\nexport const LIFECYCLE_STAGES = ${JSON.stringify(LIFECYCLE_STAGES)} as const;\n\nexport type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];\n\nexport function lifecycleStageAtOrAfter(stage: string | null | undefined, floor: LifecycleStage): boolean {\n  const index = LIFECYCLE_STAGES.indexOf(stage as LifecycleStage);\n  return index >= 0 && index >= LIFECYCLE_STAGES.indexOf(floor);\n}\n\nexport type DeveloperId = keyof ModelRegistry['developers'];\n\ninterface DeveloperRecord {\n  label: string;\n  jurisdiction: string | null;\n}\n\nconst developerRecords = registry.developers as unknown as Readonly<Record<string, DeveloperRecord>>;\n\nexport function getDeveloperLabel(developerId: string): string | null {\n  return developerRecords[developerId]?.label ?? null;\n}\n\nexport function getDeveloperJurisdiction(developerId: string): string | null {\n  return developerRecords[developerId]?.jurisdiction ?? null;\n}\n\nexport function listDevelopers(): readonly { id: string; label: string }[] {\n  return Object.entries(developerRecords).map(([id, record]) => ({ id, label: record.label }));\n}\n\nexport type ComputePricingUnit = 'usd_per_vcpu_second';\n\nexport interface ProviderComputePricing {\n  unit: ComputePricingUnit;\n  ratePerUnit: number;\n  ramRatePerGibSecond?: number;\n}\n\nconst computePricingRecords = registry.computePricing as unknown as Readonly<\n  Record<string, ProviderComputePricing>\n>;\n\nexport function getProviderComputePricing(providerId: string): ProviderComputePricing | null {\n  return computePricingRecords[providerId] ?? null;\n}\nexport type HarnessProtocol =\n  | 'openai_chat'\n  | 'openai_responses'\n  | 'anthropic_messages'\n  | 'gemini_native'\n  | 'provider_native';\n\nexport type HarnessHostPolicy = 'allowlist_only' | 'registry_declared';\n\nexport const REQUEST_PARAMETERS = ${JSON.stringify(REQUEST_PARAMETERS)} as const;\n\nexport type RequestParameter = (typeof REQUEST_PARAMETERS)[number];\n\ninterface HarnessRecord {\n  provider: string;\n  apiFamily: string;\n  adapter: string;\n  trustModes: readonly string[];\n  protocol: HarnessProtocol;\n  hostPolicy: HarnessHostPolicy;\n  baseUrl?: string;\n  apiKeyEnv?: string;\n  gatewayId?: string;\n  requestParameters?: readonly RequestParameter[];\n  mediaInput?: HarnessMediaInput;\n  responseFormats?: readonly HarnessResponseFormat[];\n  features?: Readonly<Record<string, HarnessFeatureRecord>>;\n}\n\nexport type HarnessResponseFormat = ${RESPONSE_FORMATS.map((format) => `'${format}'`).join(' | ')};\n\ninterface HarnessFeatureRecord {\n  providerSupport: string;\n  implementation: string;\n}\n\nexport interface HarnessMediaInput {\n  maxImagesPerRequest?: number;\n  documentMediaTypes?: readonly string[];\n  maxDocumentPagesPerRequest?: number;\n}\n\nexport interface ProtocolHarness {\n  harnessId: string;\n  provider: string;\n  apiFamily: string;\n  protocol: Exclude<HarnessProtocol, 'provider_native'>;\n  baseUrl: string;\n  apiKeyEnv: string;\n  hostPolicy: HarnessHostPolicy;\n  trustModes: readonly string[];\n}\n\nexport interface ProtocolRoute extends ProtocolHarness {\n  routeId: string;\n  modelKey: string;\n  providerModelId: string;\n  cacheClass: RouteCacheClass;\n  commercialStatus: RouteCommercialStatus;\n}\n\nconst PROVIDER_NATIVE_PROTOCOL = 'provider_native' satisfies HarnessProtocol;\nconst REGISTRY_DECLARED_HOST_POLICY = 'registry_declared' satisfies HarnessHostPolicy;\n\nconst harnessRecords = registry.harnesses as unknown as Readonly<Record<string, HarnessRecord>>;\n\nexport function getHarnessRequestParameters(harnessId: string): readonly RequestParameter[] {\n  return harnessRecords[harnessId]?.requestParameters ?? [];\n}\n\nexport function getHarnessMediaInput(harnessId: string): HarnessMediaInput {\n  return harnessRecords[harnessId]?.mediaInput ?? {};\n}\n\nexport function getHarnessResponseFormats(harnessId: string): readonly HarnessResponseFormat[] {\n  return harnessRecords[harnessId]?.responseFormats ?? [];\n}\n\nexport function harnessFeatureImplemented(harnessId: string, feature: string): boolean {\n  const record = harnessRecords[harnessId]?.features?.[feature];\n  return (\n    record?.implementation === 'implemented' &&\n    (record.providerSupport === 'native' || record.providerSupport === 'compatible')\n  );\n}\n\nfunction toProtocolHarness(harnessId: string, harness: HarnessRecord): ProtocolHarness | null {\n  const { protocol, baseUrl, apiKeyEnv } = harness;\n  if (protocol === PROVIDER_NATIVE_PROTOCOL || !baseUrl || !apiKeyEnv) return null;\n  return {\n    harnessId,\n    provider: harness.provider,\n    apiFamily: harness.apiFamily,\n    protocol,\n    baseUrl,\n    apiKeyEnv,\n    hostPolicy: harness.hostPolicy,\n    trustModes: harness.trustModes,\n  };\n}\n\nexport function getProtocolHarness(harnessId: string): ProtocolHarness | null {\n  const harness = harnessRecords[harnessId];\n  return harness ? toProtocolHarness(harnessId, harness) : null;\n}\n\nexport function listProtocolRoutes(): ProtocolRoute[] {\n  return Object.entries(routeRecords).flatMap(([routeId, route]) => {\n    const harness = getProtocolHarness(route.harnessId);\n    if (!harness) return [];\n    return [\n      {\n        ...harness,\n        routeId,\n        modelKey: route.modelKey,\n        provider: route.provider,\n        providerModelId: route.providerModelId,\n        cacheClass: route.cacheClass,\n        commercialStatus: route.commercialStatus,\n        trustModes: route.trustModes,\n      },\n    ];\n  });\n}\n\nexport type GatewayProtocol =\n  | 'openai_chat_completions'\n  | 'anthropic_messages';\n\nexport interface GatewayRecord {\n  id: string;\n  displayName: string;\n  protocol: GatewayProtocol;\n  baseUrlEnv: string;\n  apiKeyEnv: string;\n  extraHeaderEnvs?: Readonly<Record<string, string>>;\n  host: string;\n  governanceReviewedOn?: string;\n  discount?: GatewayDiscountPolicy;\n}\n\nexport interface GatewayDiscountPolicy {\n  requestField: string;\n  minPercent: number;\n  source: string;\n  verifiedOn: string;\n}\n\nexport interface GatewayHarness {\n  harnessId: string;\n  provider: string;\n  apiFamily: string;\n  protocol: Exclude<HarnessProtocol, 'provider_native'>;\n  hostPolicy: HarnessHostPolicy;\n  trustModes: readonly string[];\n  gateway: GatewayRecord;\n}\n\nexport interface GatewayRoute extends GatewayHarness {\n  routeId: string;\n  modelKey: string;\n  providerModelId: string;\n  cacheClass: RouteCacheClass;\n  commercialStatus: RouteCommercialStatus;\n}\n\nconst gatewayRecords = registry.gateways as unknown as Readonly<Record<string, GatewayRecord>>;\n\nexport function getGatewayDefinition(gatewayId: string): GatewayRecord | null {\n  return gatewayRecords[gatewayId] ?? null;\n}\n\nexport function getGatewayHarness(harnessId: string): GatewayHarness | null {\n  const harness = harnessRecords[harnessId];\n  if (!harness || harness.protocol === PROVIDER_NATIVE_PROTOCOL || !harness.gatewayId) return null;\n  const gateway = gatewayRecords[harness.gatewayId];\n  if (!gateway) return null;\n  return {\n    harnessId,\n    provider: harness.provider,\n    apiFamily: harness.apiFamily,\n    protocol: harness.protocol,\n    hostPolicy: harness.hostPolicy,\n    trustModes: harness.trustModes,\n    gateway,\n  };\n}\n\nexport function listGatewayRoutes(): GatewayRoute[] {\n  return Object.entries(routeRecords).flatMap(([routeId, route]) => {\n    const harness = getGatewayHarness(route.harnessId);\n    if (!harness) return [];\n    return [\n      {\n        ...harness,\n        routeId,\n        modelKey: route.modelKey,\n        provider: route.provider,\n        providerModelId: route.providerModelId,\n        cacheClass: route.cacheClass,\n        commercialStatus: route.commercialStatus,\n        trustModes: route.trustModes,\n      },\n    ];\n  });\n}\n\nexport const GATEWAY_BACKED_HARNESS_IDS: readonly string[] = Object.entries(harnessRecords)\n  .filter(([, harness]) => harness.gatewayId !== undefined)\n  .map(([harnessId]) => harnessId);\n\nexport const REGISTRY_HARNESS_IDS: readonly string[] = Object.keys(harnessRecords);\n\nexport const REGISTRY_DECLARED_PROVIDER_HOSTS: readonly string[] = [\n  ...new Set([\n    ...Object.values(harnessRecords)\n      .filter((harness) => harness.hostPolicy === REGISTRY_DECLARED_HOST_POLICY && harness.baseUrl)\n      .map((harness) => new URL(harness.baseUrl as string).hostname.toLowerCase()),\n    ...Object.values(harnessRecords)\n      .filter((harness) => harness.hostPolicy === REGISTRY_DECLARED_HOST_POLICY && harness.gatewayId)\n      .flatMap((harness) => {\n        const gateway = gatewayRecords[harness.gatewayId as string];\n        return gateway?.governanceReviewedOn ? [gateway.host.toLowerCase()] : [];\n      }),\n  ]),\n];\n\nexport type EndpointHostMatch = 'host' | 'hostSuffix' | 'domain' | 'baseUrl';\n\nexport interface EndpointHostRule {\n  match: EndpointHostMatch;\n  pattern: string;\n  endpointClass: string;\n  longTtlPromptCache: boolean;\n  hostPattern?: string;\n}\n\ninterface EndpointHostRecords {\n  rules: readonly EndpointHostRule[];\n  localHosts: readonly string[];\n  localHostSuffixes: readonly string[];\n}\n\nconst endpointHostRecords = registry.endpointHosts as unknown as EndpointHostRecords;\n\nexport const REGISTRY_ENDPOINT_HOST_RULES: readonly EndpointHostRule[] = endpointHostRecords.rules;\n\nexport const REGISTRY_LOCAL_ENDPOINT_HOSTS: readonly string[] = endpointHostRecords.localHosts;\n\nexport const REGISTRY_LOCAL_ENDPOINT_HOST_SUFFIXES: readonly string[] =\n  endpointHostRecords.localHostSuffixes;\n\nexport const INTRINSIC_CAPABILITY_NAMES = ${JSON.stringify(INTRINSIC_CAPABILITY_NAMES)} as const;\n\nexport const ROUTE_DEPENDENT_CAPABILITY_NAMES = ${JSON.stringify(ROUTE_DEPENDENT_CAPABILITY_NAMES)} as const;\n\nexport type IntrinsicCapabilityName = (typeof INTRINSIC_CAPABILITY_NAMES)[number];\n\nexport type RouteDependentCapabilityName = (typeof ROUTE_DEPENDENT_CAPABILITY_NAMES)[number];\n\nexport type ModelCapabilityName = IntrinsicCapabilityName | RouteDependentCapabilityName;\n\nexport type ModelCapabilityValue = boolean | null;\n\nexport type NormalizedModelCapabilities = Readonly<Record<ModelCapabilityName, ModelCapabilityValue>>;\n\nexport interface RetiredModelRecord {\n  id: string;\n  metadataPreserved: boolean;\n  displayName?: string;\n  provider?: string;\n  developer?: string;\n  modelType?: string;\n  contextWindow?: number | null;\n  capabilities?: Readonly<Record<string, boolean>>;\n  released?: string | null;\n  retiredOn?: string;\n  replacedBy?: string | null;\n  metadataSource?: string;\n}\n\nconst retiredModelRecords = registry.retiredModels as unknown as Readonly<\n  Record<string, RetiredModelRecord>\n>;\n\n/**\n * What a retired model was, for rows that still name it.\n * A retired model is gone from the live catalog on purpose, so a conversation\n * that used one has only the id left on the row. This is the only place its name and\n * capabilities survive.\n */\nexport function getRetiredModelRecord(modelKey: string): RetiredModelRecord | null {\n  return retiredModelRecords[modelKey] ?? null;\n}\n\nexport function isRetiredModelKey(modelKey: string): boolean {\n  return retiredModelRecords[modelKey] !== undefined;\n}\n\nexport function listRetiredModels(): readonly RetiredModelRecord[] {\n  return Object.values(retiredModelRecords);\n}\n\nexport default registry;\n`;
const RUST_REGISTRY_MODULE_SOURCE = `// This file is generated by @agiworkforce/model-registry.\npub const MODEL_REGISTRY_JSON: &str = include_str!("model_registry.json");\n`;

function yamlSingleQuoted(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function buildSkillSpectorProviderRegistry(catalog, providerId) {
  const provider = catalog.providers?.[providerId];
  assert.ok(provider?.defaultModel, `${providerId} provider defaultModel is required`);
  const routedModelIds = [
    ...new Set([provider.defaultModel, ...Object.values(provider.taskRouting ?? {})]),
  ];
  const lines = [
    '# This file is generated by @agiworkforce/model-registry.',
    '# Edit packages/ai/model-registry/catalog/models.curation.json, then run pnpm sync:models.',
    `default_model: ${yamlSingleQuoted(provider.defaultModel)}`,
    'models:',
  ];
  for (const modelId of routedModelIds) {
    const model = catalog.models?.[modelId];
    assert.equal(
      model?.provider,
      providerId,
      `${providerId} route ${modelId} must resolve to its owning provider`,
    );
    assert.ok(
      ['chat', 'code', 'reasoning', 'multimodal'].includes(model.modelType),
      `${providerId} analyzer route ${modelId} must be chat-capable`,
    );
    assert.ok(Number.isInteger(model.contextWindow) && model.contextWindow > 0);
    assert.ok(Number.isInteger(model.maxOutputTokens) && model.maxOutputTokens > 0);
    lines.push(
      `  ${yamlSingleQuoted(modelId)}:`,
      `    context_length: ${model.contextWindow}`,
      `    max_output_tokens: ${model.maxOutputTokens}`,
    );
  }
  return `${lines.join('\n')}\n`;
}

async function buildNormalizedArtifacts(catalog, familyCatalog, syncedSnapshot) {
  const harnessCatalog = readJson(HARNESSES_JSON);
  const modelRouteCatalog = readJson(MODEL_ROUTES_JSON);
  const routingPolicies = readJson(ROUTING_POLICIES_JSON);
  const governanceCatalog = readJson(PROVIDER_GOVERNANCE_JSON);
  const computePricingCatalog = readJson(PROVIDER_COMPUTE_PRICING_JSON);
  const gatewayCatalog = readJson(GATEWAYS_JSON);
  const gatewayErrors = validateGatewaysCatalog(gatewayCatalog);
  assert.deepEqual(gatewayErrors, [], `gateways.json is invalid:\n${gatewayErrors.join('\n')}`);
  assert.equal(routingPolicies.schemaVersion, 1, 'Unsupported routing policy schema version');
  assert.equal(modelRouteCatalog.schemaVersion, 1, 'Unsupported model route schema version');
  assert.equal(familyCatalog.schemaVersion, 1, 'Unsupported model family schema version');
  assert.equal(
    governanceCatalog.schemaVersion,
    1,
    'Unsupported provider governance schema version',
  );
  assert.equal(
    computePricingCatalog.schemaVersion,
    1,
    'Unsupported provider compute pricing schema version',
  );
  const registry = buildNormalizedRegistry(
    catalog,
    harnessCatalog,
    modelRouteCatalog,
    routingPolicies,
    familyCatalog,
    governanceCatalog,
    syncedSnapshot.source,
    readJson(PROVIDER_HOSTS_JSON),
    readJson(PROVIDER_DEFAULTS_JSON),
    computePricingCatalog,
    gatewayCatalog,
  );
  const schema = readJson(REGISTRY_SCHEMA_JSON);
  const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);
  if (!validate(registry)) {
    throw new Error(
      `Normalized model registry failed schema validation:\n${JSON.stringify(validate.errors, null, 2)}`,
    );
  }
  return {
    registry,
    json: await formatJson(registry, REGISTRY_JSON),
    typescript: await formatTypescript(TYPESCRIPT_REGISTRY_MODULE, REGISTRY_TS),
    rustJson: await formatJson(registry, RUST_REGISTRY_JSON),
    rustModule: RUST_REGISTRY_MODULE_SOURCE,
    skillSpectorProviderYamls: Object.fromEntries(
      Object.keys(SKILLSPECTOR_PROVIDER_REGISTRY_YAMLS).map((providerId) => [
        providerId,
        buildSkillSpectorProviderRegistry(catalog, providerId),
      ]),
    ),
  };
}

function ensureGeneratedDirectories() {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  fs.mkdirSync(RUST_GENERATED_DIR, { recursive: true });
  fs.mkdirSync(RUST_ROUTING_GENERATED_DIR, { recursive: true });
  for (const file of Object.values(SKILLSPECTOR_PROVIDER_REGISTRY_YAMLS)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
}

function writeText(file, contents) {
  fs.writeFileSync(file, contents);
}

function checkGeneratedArtifact(file, expected) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== expected) {
    console.error(`[sync] ✗ GENERATED drift: ${path.relative(ROOT, file)} is missing or stale.`);
    console.error('       Run `pnpm sync:models` and commit the result.');
    process.exitCode = 1;
    return false;
  }
  return true;
}

function lifecycleStages(registry) {
  return Object.fromEntries(
    Object.entries(registry.models).map(([modelKey, model]) => [modelKey, model.lifecycle.stage]),
  );
}

async function generate() {
  const { curation, synced } = loadCurationAndSynced();
  const familyCatalog = loadFamilyCatalog(CATALOG_DIR);
  const catalog = buildCatalog(curation, synced, familyCatalog, readJson(PROVIDER_DEFAULTS_JSON));
  await writeJson(MODELS_JSON, catalog);
  const artifacts = await buildNormalizedArtifacts(catalog, familyCatalog, synced);
  ensureGeneratedDirectories();
  writeText(REGISTRY_JSON, artifacts.json);
  writeText(REGISTRY_TS, artifacts.typescript);
  writeText(RUST_REGISTRY_JSON, artifacts.rustJson);
  writeText(RUST_REGISTRY_MODULE, artifacts.rustModule);
  writeText(RUST_ROUTING_REGISTRY_JSON, artifacts.rustJson);
  writeText(RUST_ROUTING_REGISTRY_MODULE, artifacts.rustModule);
  for (const [providerId, file] of Object.entries(SKILLSPECTOR_PROVIDER_REGISTRY_YAMLS)) {
    writeText(file, artifacts.skillSpectorProviderYamls[providerId]);
  }
  console.log(
    `[sync] generate → ${Object.keys(catalog.models).length} compatibility models + ` +
      `${Object.keys(artifacts.registry.models).length} normalized models written`,
  );
  console.log(`[sync] lifecycle → ${formatStageCensus(lifecycleStages(artifacts.registry))}`);
  return catalog;
}

async function check() {
  const { curation, synced } = loadCurationAndSynced();
  const familyCatalog = loadFamilyCatalog(CATALOG_DIR);
  const built = buildCatalog(curation, synced, familyCatalog, readJson(PROVIDER_DEFAULTS_JSON));
  const regenerated = await formatJson(built, MODELS_JSON);
  const committed = fs.readFileSync(MODELS_JSON, 'utf8');

  try {
    assert.deepStrictEqual(built, JSON.parse(committed));
  } catch {
    console.error('[sync] ✗ DATA drift: regenerated catalog differs from committed models.json.');
    console.error('       Run `pnpm sync:models` and commit the result.');
    process.exitCode = 1;
    return;
  }
  if (regenerated !== committed) {
    console.error('[sync] ✗ FORMAT drift: byte output differs from committed models.json.');
    console.error('       Run `pnpm sync:models` and commit the result.');
    process.exitCode = 1;
    return;
  }
  const artifacts = await buildNormalizedArtifacts(built, familyCatalog, synced);
  const generatedOk = [
    checkGeneratedArtifact(REGISTRY_JSON, artifacts.json),
    checkGeneratedArtifact(REGISTRY_TS, artifacts.typescript),
    checkGeneratedArtifact(RUST_REGISTRY_JSON, artifacts.rustJson),
    checkGeneratedArtifact(RUST_REGISTRY_MODULE, artifacts.rustModule),
    checkGeneratedArtifact(RUST_ROUTING_REGISTRY_JSON, artifacts.rustJson),
    checkGeneratedArtifact(RUST_ROUTING_REGISTRY_MODULE, artifacts.rustModule),
    ...Object.entries(SKILLSPECTOR_PROVIDER_REGISTRY_YAMLS).map(([providerId, file]) =>
      checkGeneratedArtifact(file, artifacts.skillSpectorProviderYamls[providerId]),
    ),
  ].every(Boolean);
  if (!generatedOk) return;
  console.log('[sync] ✓ models.json is in sync with curation + synced inputs.');
}

function mapDevModel(devModel) {
  const out = {};
  if (devModel.limit?.context != null) out.contextWindow = devModel.limit.context;
  if (devModel.cost?.input != null) out.inputCost = devModel.cost.input;
  if (devModel.cost?.output != null) out.outputCost = devModel.cost.output;
  if (devModel.cost?.cache_read != null) out.cached_input = devModel.cost.cache_read;
  if (devModel.cost?.cache_write != null) out.cached_write = devModel.cost.cache_write;
  return out;
}

function deltaTrips(baseline, next, threshold) {
  const trips = [];
  for (const field of ['inputCost', 'outputCost', 'contextWindow']) {
    const a = baseline[field];
    const b = next[field];
    if (a == null || b == null || a === 0) continue;
    const delta = Math.abs(b - a) / a;
    if (delta > threshold) trips.push({ field, from: a, to: b, delta });
  }
  return trips;
}

async function refresh(threshold) {
  const { curation, synced } = loadCurationAndSynced();
  const dev = await loadModelsDev();

  const aaKey = process.env.ARTIFICIAL_ANALYSIS_API_KEY;
  if (!aaKey) {
    console.warn(
      '[sync] ARTIFICIAL_ANALYSIS_API_KEY not set, benchmarks/speed kept from snapshot.',
    );
  }

  const tripped = [];
  let refreshed = 0;
  for (const id of Object.keys(synced.models)) {
    const cur = curation.models[id];
    if (!cur) continue;
    const devModel = devLookup(dev, cur);
    if (!devModel) continue;
    const next = mapDevModel(devModel);
    const baseline = synced.models[id];
    const trips = deltaTrips(baseline, next, threshold);
    if (trips.length) {
      tripped.push({ id, trips });
      continue;
    }
    synced.models[id] = { ...baseline, ...next };
    refreshed += 1;
  }

  if (tripped.length) {
    console.error(
      `\n[sync] ⚠ sanity gate tripped for ${tripped.length} model(s) (> ${threshold * 100}%):`,
    );
    for (const { id, trips } of tripped) {
      for (const t of trips) {
        console.error(
          `   ${id}.${t.field}: ${t.from} → ${t.to} (${(t.delta * 100).toFixed(0)}% change)`,
        );
      }
    }
    console.error(
      '\n   These were NOT auto-applied. Verify against the provider, then either update\n' +
        '   the baseline in models.synced.json or pin via curation costOverride, and re-run.',
    );
  }

  await writeJson(SYNCED_JSON, synced);
  console.log(`[sync] refresh → ${refreshed} model(s) updated, ${tripped.length} held for review`);
  await generate();
}

async function main() {
  const args = process.argv.slice(2);
  const deltaArg = args.find((a) => a.startsWith('--delta='));
  const threshold = deltaArg ? Number(deltaArg.split('=')[1]) : 0.3;

  if (args.includes('extract')) return extract();
  if (args.includes('--check')) return check();
  if (args.includes('--refresh')) return refresh(threshold);
  return generate();
}

export const FAMILY_CATALOG_DIR = CATALOG_DIR;

export function loadFamilySnapshot() {
  const { curation, synced } = loadCurationAndSynced();
  const familyCatalog = loadFamilyCatalog(CATALOG_DIR);
  const catalog = buildCatalog(curation, synced, familyCatalog, readJson(PROVIDER_DEFAULTS_JSON));
  const registry = buildNormalizedRegistry(
    catalog,
    readJson(HARNESSES_JSON),
    readJson(MODEL_ROUTES_JSON),
    readJson(ROUTING_POLICIES_JSON),
    familyCatalog,
    readJson(PROVIDER_GOVERNANCE_JSON),
    synced.source,
    readJson(PROVIDER_HOSTS_JSON),
    readJson(PROVIDER_DEFAULTS_JSON),
    readJson(PROVIDER_COMPUTE_PRICING_JSON),
    readJson(GATEWAYS_JSON),
  );
  return {
    familyCatalog,
    snapshot: {
      models: catalog.models,
      providers: catalog.providers,
      capabilities: registry.capabilities,
      pricing: registry.pricing,
      limits: registry.limits,
      benchmarks: registry.benchmarks,
      retiredModelKeys: loadRetiredModels().ids,
    },
  };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  main().catch((err) => {
    console.error('[sync] fatal:', err);
    process.exitCode = 1;
  });
}
