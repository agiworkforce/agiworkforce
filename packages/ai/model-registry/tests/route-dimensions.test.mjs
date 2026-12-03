import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...parts) => JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, ...parts), 'utf8'));
const registry = read('generated', 'registry.json');
const governance = read('catalog', 'provider-governance.json').governance;
const catalogRoutes = read('catalog', 'model-routes.json').models;

const routes = Object.entries(registry.routes);

test('a model carries no location of its own, so a host never inherits the developer API residency', () => {
  for (const [modelKey, model] of Object.entries(registry.models)) {
    assert.equal('residencyRegions' in model, false, modelKey);
  }
});

test('every route separates developer, operator, gateway and downstream operators', () => {
  for (const [routeId, route] of routes) {
    const isGateway = governance[route.provider]?.kind === 'gateway';
    assert.equal(route.developer, registry.models[route.modelKey].identity.developer, routeId);
    assert.equal(route.gateway, isGateway ? route.provider : null, routeId);
    if (isGateway) {
      assert.ok(['pinned', 'unconstrained'].includes(route.downstream.mode), routeId);
      if (route.downstream.mode === 'unconstrained') {
        assert.equal(route.operator, null, `${routeId} has no single operator when unconstrained`);
        assert.deepEqual(route.downstream.operators, [], routeId);
      }
    } else {
      assert.equal(route.operator, route.provider, routeId);
      assert.equal(route.downstream, null, routeId);
    }
  }
});

test('a gateway route pinned to one operator names that operator, not the gateway', () => {
  const pinned = routes.filter(
    ([, route]) => route.downstream?.mode === 'pinned' && route.downstream.operators.length === 1,
  );
  assert.ok(pinned.length > 0);
  for (const [routeId, route] of pinned) {
    assert.equal(route.operator, route.downstream.operators[0], routeId);
    assert.notEqual(route.operator, route.gateway, routeId);
  }
});

test('commercialStatus no longer carries a qualification hold', () => {
  const held = [
    'cheaperinference',
    'cheaperinference_anthropic',
    'experientiallabs',
    'experientiallabs_anthropic',
  ];
  for (const [routeId, route] of routes) {
    if (!held.includes(route.provider)) continue;
    assert.equal(route.commercialStatus, 'authorized_marketplace', routeId);
    assert.equal(route.qualification.status, 'disabled', routeId);
    assert.ok(route.qualification.reasons.length > 0, routeId);
    assert.match(route.qualification.source, /^https:\/\//u, routeId);
  }
});

test('a route is qualified no better than any operator it can reach', () => {
  const order = ['qualified', 'restricted', 'unreviewed', 'disabled'];
  for (const [routeId, route] of routes) {
    const reached = [route.provider, ...(route.downstream?.operators ?? [])];
    for (const operator of reached) {
      const held = governance[operator]?.qualification;
      if (!held) continue;
      assert.ok(order.indexOf(route.qualification.status) >= order.indexOf(held.status), routeId);
    }
    const own = Object.values(catalogRoutes[route.modelKey]?.additionalRoutes ?? []).find(
      (declared) => declared.provider === route.provider,
    )?.qualification;
    if (own)
      assert.ok(order.indexOf(route.qualification.status) >= order.indexOf(own.status), routeId);
  }
});

test('the operator Model Studio routes are held pending counsel rather than guessed a country', () => {
  assert.equal(governance.qwen.operatorJurisdiction, undefined);
  assert.deepEqual(governance.qwen.qualification.reasons, ['legal_pending']);
  for (const [routeId, route] of routes) {
    if (route.provider === 'qwen') assert.equal(route.qualification.status, 'disabled', routeId);
  }
});

test('managed Kimi K3 through OpenRouter is pinned to an fp8 endpoint only', () => {
  const route = registry.routes['open_router/kimi-k3'];
  assert.deepEqual(route.upstreamPin.endpoints, ['baseten/fp8']);
  assert.equal(route.quantization, 'fp8');
  assert.equal(route.qualification.status, 'qualified');
  assert.equal(route.dataRetention, 'provider_default');
});
