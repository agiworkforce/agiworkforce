import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'generated', 'registry.json'), 'utf8'),
);
const catalogRoutes = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'catalog', 'model-routes.json'), 'utf8'),
);
const policy = registry.policies.auto.residencyAdmission;
const COUNTRIES_OF_CONCERN_28_CFR_202_601 = ['CN', 'CU', 'IR', 'KP', 'RU', 'VE'];
const CHINA_SPECIAL_ADMINISTRATIVE_REGIONS_28_CFR_202_208 = ['HK', 'MO'];

test('the excluded jurisdictions are the 28 CFR 202.601 list with China as 202.208 defines it', () => {
  assert.deepEqual(
    [...policy.excludedJurisdictions.countries].sort(),
    [
      ...COUNTRIES_OF_CONCERN_28_CFR_202_601,
      ...CHINA_SPECIAL_ADMINISTRATIVE_REGIONS_28_CFR_202_208,
    ].sort(),
  );
  assert.match(policy.excludedJurisdictions.source, /^https:\/\/www\.ecfr\.gov\//u);
  assert.equal(policy.excludedJurisdictions.status, 'pending counsel review');
});

test('every transport operated from a country of concern is recorded with its source', () => {
  const operated = Object.entries(registry.governance).filter(([, entry]) =>
    policy.excludedJurisdictions.countries.includes(entry.operatorJurisdiction?.country),
  );
  assert.deepEqual(operated.map(([id]) => id).sort(), [
    'deepseek',
    'deepseek_anthropic',
    'minimax',
    'moonshot',
    'moonshot_anthropic',
    'zhipu',
    'zhipu_anthropic',
  ]);
  for (const [id, entry] of operated) {
    assert.match(entry.operatorJurisdiction.source, /^https:\/\//u, id);
    assert.match(entry.operatorJurisdiction.verifiedOn, /^\d{4}-\d{2}-\d{2}$/u, id);
  }
});

test('the allow-list holds only routes pinned to a region, each with its reason in the guard note', () => {
  const guard = registry.policies.auto.managedRouteCostGuard;
  // Empty is the healthy state: no managed route costs more than the turn is charged.
  assert.ok(Array.isArray(guard.allowAboveCreditPriceRoutes));
  for (const routeId of guard.allowAboveCreditPriceRoutes) {
    assert.ok(
      registry.routes[routeId].upstreamPin,
      `${routeId} is allowed above list but unpinned`,
    );
    assert.ok(guard.note.includes(routeId), `${routeId} has no reason in the guard note`);
  }
});

test('a route that is exempt names a route that exists and carries its reason and day', () => {
  for (const exemption of policy.exemptRoutes) {
    assert.ok(registry.routes[exemption.routeId], exemption.routeId);
    assert.ok(exemption.reason.length > 0);
    assert.match(exemption.decidedOn, /^\d{4}-\d{2}-\d{2}$/u);
  }
});

test('a US-pinned route carries a full price sheet for the cost guard to judge', () => {
  for (const [routeId, route] of Object.entries(registry.routes)) {
    if (!route.upstreamPin || route.upstreamPin.region !== 'us') continue;
    assert.ok(route.pricing.inputPerMillion > 0, `${routeId} has no input price`);
    assert.ok(route.pricing.outputPerMillion > 0, `${routeId} has no output price`);
    assert.ok(
      route.pricing.cacheReadPerMillion !== undefined,
      `${routeId} has no cache read price`,
    );
  }
});

test('a pin that names no region names its endpoints and an operator outside the excluded list', () => {
  for (const [routeId, route] of Object.entries(registry.routes)) {
    const pin = route.upstreamPin;
    if (!pin || pin.region !== undefined) continue;
    assert.ok(pin.endpoints?.length > 0, `${routeId} pins no region and no endpoints`);
    assert.match(pin.operatorJurisdiction ?? '', /^[A-Z]{2}$/u, routeId);
    assert.ok(
      !policy.excludedJurisdictions.countries.includes(pin.operatorJurisdiction),
      `${routeId} is pinned to an operator in an excluded jurisdiction`,
    );
  }
});

// The developer's own OpenRouter endpoint, the failover for a model whose only
// other managed route is the developer's direct API (read 2026-11-29 from
// https://openrouter.ai/api/v1/models/<slug>/endpoints).
const DEVELOPER_ENDPOINT_TAG = {
  anthropic: 'anthropic',
  openai: 'openai',
  google: 'google-ai-studio',
};
const OPENROUTER_TERMS_CONDITION =
  'OpenRouter terms s7: written confirmation of embedded use pending (owner action)';

test('a developer-pinned OpenRouter route reaches only the developer and costs what the direct route costs', () => {
  const pinned = Object.entries(registry.routes).filter(
    ([, route]) =>
      route.provider === 'open_router' &&
      route.trustModes.includes('managed_cloud') &&
      route.upstreamPin?.endpoints?.length === 1 &&
      Object.values(DEVELOPER_ENDPOINT_TAG).includes(route.upstreamPin.endpoints[0]),
  );
  assert.ok(
    pinned.length >= 7,
    `expected the seven developer-pinned routes, found ${pinned.length}`,
  );
  for (const [routeId, route] of pinned) {
    const developer = Object.keys(DEVELOPER_ENDPOINT_TAG).find(
      (id) => DEVELOPER_ENDPOINT_TAG[id] === route.upstreamPin.endpoints[0],
    );
    const direct = registry.routes[`${developer}/${route.modelKey}`];
    assert.ok(direct?.isDefault, `${routeId} has no default direct route on ${developer}`);
    assert.equal(route.upstreamPin.operatorJurisdiction, 'US', routeId);
    assert.equal(route.upstreamPin.region, undefined, `${routeId} claims a region it was not read`);
    for (const field of ['inputPerMillion', 'outputPerMillion', 'cacheReadPerMillion']) {
      assert.equal(route.pricing[field], direct.pricing[field], `${routeId} ${field}`);
    }
    assert.equal(route.pricing.promoExpiresAt, direct.pricing.promoExpiresAt, routeId);
    // The developer's API is not on OpenRouter's zero-retention list, so the
    // route must not be offered to a workspace that requires zero retention.
    assert.equal(route.dataRetention, 'provider_default', routeId);
    const authored = catalogRoutes.models[route.modelKey].additionalRoutes.find(
      (entry) => entry.provider === 'open_router',
    );
    assert.ok(
      authored.pricingNote?.includes(OPENROUTER_TERMS_CONDITION),
      `${routeId} qualification`,
    );
  }
});

// OpenRouter's provider slugs for the developers' own APIs that the legal list
// excludes, read from https://openrouter.ai/api/v1/providers on 2026-11-29.
const EXCLUDED_DEVELOPER_ENDPOINT_PROVIDERS = new Set([
  'deepseek',
  'moonshotai',
  'z-ai',
  'minimax',
]);

test('a model whose developer API is excluded reaches managed traffic only through a gateway held to named endpoints', () => {
  const excluded = new Set(policy.excludedJurisdictions.countries);
  const excludedDevelopers = new Set(
    Object.entries(registry.governance)
      .filter(([, entry]) => excluded.has(entry.operatorJurisdiction?.country))
      .map(([id]) => id),
  );
  const models = new Set(
    Object.values(registry.routes)
      .filter((route) => excludedDevelopers.has(route.provider))
      .map((route) => route.modelKey),
  );
  const pinnedGatewayRoutes = Object.entries(registry.routes).filter(
    ([, route]) =>
      models.has(route.modelKey) &&
      route.provider === 'open_router' &&
      route.trustModes.includes('managed_cloud') &&
      route.commercialStatus !== 'blocked',
  );
  // Every such model a gateway carries for managed traffic has an OpenRouter
  // route held to named hosts, so refusing unconstrained gateways keeps it served.
  const gatewayServed = new Set(
    Object.values(registry.routes)
      .filter(
        (route) =>
          models.has(route.modelKey) &&
          ['open_router', 'vercel_gateway'].includes(route.provider) &&
          route.trustModes.includes('managed_cloud') &&
          route.commercialStatus !== 'blocked',
      )
      .map((route) => route.modelKey),
  );
  assert.ok(gatewayServed.size >= 2, 'expected gateway-served models of excluded developers');
  for (const modelKey of gatewayServed) {
    assert.ok(
      pinnedGatewayRoutes.some(([, route]) => route.modelKey === modelKey),
      `${modelKey} has no managed OpenRouter route held to named hosts`,
    );
  }
  for (const [routeId, route] of pinnedGatewayRoutes) {
    const pin = route.upstreamPin;
    assert.ok(
      pin?.endpoints?.length >= 1 && pin.endpoints.length <= 3,
      `${routeId} names 1 to 3 hosts`,
    );
    for (const endpoint of pin.endpoints) {
      assert.ok(
        !EXCLUDED_DEVELOPER_ENDPOINT_PROVIDERS.has(endpoint.split('/')[0]),
        `${routeId} is pinned to an excluded developer's own endpoint ${endpoint}`,
      );
    }
    if (pin.region === undefined) {
      assert.ok(!excluded.has(pin.operatorJurisdiction), `${routeId} pins an excluded operator`);
    }
  }
});
