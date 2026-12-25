/**
 * Test-only fixture: the generated catalog plus a few SYNTHETIC models.
 *
 * The real catalog holds too few unnamed managed chat models to exercise the
 * price-derived plan floors (a band with no model proves nothing), and none
 * that is tool-less once its provider retires them. Tests that need such a
 * model load it from here instead of leaning on whichever catalog row happens
 * to fit today, so retiring a real row never removes a test's subject. Install
 * it with `vi.mock` on the models JSON and on the registry package; production
 * code never imports this file.
 *
 * Every synthetic model is a copy of a real managed-eligible chat model with its
 * identity, price and capabilities replaced, so it passes every admission rule
 * the real one does. None is named in a tier list, so each derives its plan
 * floor from its price.
 */

type JsonRecord = Record<string, unknown>;

export interface SyntheticModelSpec {
  readonly id: string;
  readonly inputCost: number;
  readonly outputCost: number;
  readonly modelType: 'chat' | 'search';
  readonly toolCalling: boolean;
}

/** Prices are chosen far from every plan ceiling, before and after a promotion ends. */
export const SYNTHETIC_MODELS = {
  economyBand: {
    id: 'synthetic-economy-band-chat',
    inputCost: 0.5,
    outputCost: 1,
    modelType: 'chat',
    toolCalling: true,
  },
  proBand: {
    id: 'synthetic-pro-band-chat',
    inputCost: 2,
    outputCost: 10,
    modelType: 'chat',
    toolCalling: true,
  },
  maxBand: {
    id: 'synthetic-max-band-chat',
    inputCost: 40,
    outputCost: 120,
    modelType: 'chat',
    toolCalling: true,
  },
  toollessSearch: {
    id: 'synthetic-toolless-search',
    inputCost: 1,
    outputCost: 1,
    modelType: 'search',
    toolCalling: false,
  },
} as const satisfies Record<string, SyntheticModelSpec>;

const SPECS: readonly SyntheticModelSpec[] = Object.values(SYNTHETIC_MODELS);

function clone<T>(value: T): T {
  return structuredClone(value);
}

function asRecord(value: unknown, what: string): JsonRecord {
  if (typeof value !== 'object' || value === null) throw new Error(`${what} is not an object`);
  return value as JsonRecord;
}

function managedChatTemplate(registry: JsonRecord, catalog: JsonRecord): string {
  const routes = asRecord(registry['routes'], 'registry.routes');
  const models = asRecord(catalog['models'], 'catalog.models');
  const chatTypes = new Set(['chat', 'code', 'reasoning', 'multimodal']);
  const keys = Object.values(routes)
    .map((route) => asRecord(route, 'route'))
    .filter(
      (route) =>
        route['isDefault'] === true &&
        route['selectable'] === true &&
        route['commercialStatus'] === 'agi_direct' &&
        Array.isArray(route['trustModes']) &&
        route['trustModes'].includes('managed_cloud'),
    )
    .map((route) => String(route['modelKey']))
    .filter((key) => {
      const model = models[key] as JsonRecord | undefined;
      return (
        model !== undefined &&
        chatTypes.has(String(model['modelType'])) &&
        !model['post_promo_prices'] &&
        !model['pricingSchedule'] &&
        !model['inputTokenPricingTiers'] &&
        !model['longContext']
      );
    })
    .sort();
  const [first] = keys;
  if (first === undefined) throw new Error('no managed chat model to copy for a synthetic one');
  return first;
}

/** `models.json` with the synthetic models added. */
export function catalogWithSyntheticModels<C extends JsonRecord>(
  catalog: C,
  registry: JsonRecord,
): C {
  const next = clone(catalog);
  const models = asRecord(next['models'], 'catalog.models');
  const template = managedChatTemplate(registry, catalog);
  for (const spec of SPECS) {
    const copy = clone(asRecord(models[template], 'template')) as JsonRecord;
    copy['id'] = spec.id;
    copy['apiModelId'] = spec.id;
    copy['name'] = spec.id;
    copy['modelType'] = spec.modelType;
    copy['inputCost'] = spec.inputCost;
    copy['outputCost'] = spec.outputCost;
    delete copy['tierPolicy'];
    delete copy['cached_input'];
    delete copy['cached_write'];
    delete copy['cached_write_1h'];
    delete copy['openRouterSlug'];
    delete copy['variantPartner'];
    delete copy['pickerRecommended'];
    copy['capabilities'] = {
      ...asRecord(copy['capabilities'], 'capabilities'),
      tools: spec.toolCalling,
    };
    models[spec.id] = copy;
  }
  return next;
}

/** The generated registry with the synthetic models, their routes and facts added. */
export function registryWithSyntheticModels<R extends JsonRecord>(
  registry: R,
  catalog: JsonRecord,
): R {
  const next = clone(registry);
  const template = managedChatTemplate(registry, catalog);
  const routes = asRecord(next['routes'], 'registry.routes');
  const templateRoute = Object.entries(routes).find(([, route]) => {
    const record = asRecord(route, 'route');
    return record['modelKey'] === template && record['isDefault'] === true;
  });
  if (!templateRoute) throw new Error('the template model has no default route');
  const [, templateRouteValue] = templateRoute;
  const provider = String(asRecord(templateRouteValue, 'route')['provider']);
  const perModel = ['models', 'capabilities', 'pricing', 'limits', 'benchmarks'] as const;
  const providerKeys = asRecord(next['providerModelKeys'], 'providerModelKeys');
  for (const spec of SPECS) {
    for (const field of perModel) {
      const table = asRecord(next[field], `registry.${field}`);
      if (table[template] === undefined) continue;
      table[spec.id] = clone(table[template]);
    }
    const model = asRecord(asRecord(next['models'], 'models')[spec.id], 'model');
    const identity = asRecord(model['identity'], 'identity');
    identity['key'] = spec.id;
    identity['displayName'] = spec.id;
    identity['providerModelId'] = spec.id;
    identity['aliases'] = [];
    identity['family'] = null;
    identity['version'] = null;
    delete identity['openRouterSlug'];
    delete identity['familyPartner'];
    identity['kind'] = spec.modelType;
    model['lifecycle'] = {
      ...asRecord(model['lifecycle'], 'lifecycle'),
      stage: 'registered',
      deprecated: false,
      deprecationDate: null,
      replacedBy: null,
      availability: 'live',
      status: 'active',
    };
    const capabilities = asRecord(asRecord(next['capabilities'], 'capabilities')[spec.id], 'caps');
    capabilities['functionCalling'] = spec.toolCalling;
    const pricing = asRecord(asRecord(next['pricing'], 'pricing')[spec.id], 'pricing');
    pricing['inputPerMillion'] = spec.inputCost;
    pricing['outputPerMillion'] = spec.outputCost;
    delete pricing['cacheReadPerMillion'];
    delete pricing['cacheWritePerMillion'];
    const route = clone(asRecord(templateRouteValue, 'route'));
    route['modelKey'] = spec.id;
    route['providerModelId'] = spec.id;
    route['pricing'] = {
      currency: 'USD',
      unit: 'per_million_tokens',
      inputPerMillion: spec.inputCost,
      outputPerMillion: spec.outputCost,
    };
    routes[`${provider}/${spec.id}`] = route;
    const keys = providerKeys[provider];
    if (Array.isArray(keys)) keys.push(spec.id);
  }
  return next;
}
