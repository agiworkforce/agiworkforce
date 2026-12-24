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

// Routes the owner let past the legal hold by name, and by nothing wider.
const legallyExempt = new Set(
  registry.policies.auto.residencyAdmission.exemptRoutes
    .filter((exemption) => exemption.legalOnly)
    .map((exemption) => exemption.routeId),
);

test('a route is qualified no better than any operator it can reach', () => {
  const order = ['qualified', 'restricted', 'unreviewed', 'disabled'];
  for (const [routeId, route] of routes) {
    const reached = [route.provider, ...(route.downstream?.operators ?? [])];
    for (const operator of reached) {
      const held = governance[operator]?.qualification;
      if (!held) continue;
      if (
        legallyExempt.has(routeId) &&
        held.reasons.every((reason) => reason === 'legal_pending')
      ) {
        continue;
      }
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
    if (route.provider !== 'qwen' || legallyExempt.has(routeId)) continue;
    assert.equal(route.qualification.status, 'disabled', routeId);
  }
});

test('the legal exemptions are the two closed models the owner sent to their creators', () => {
  // Owner decision of 2026-12-22: open-weight models through OpenRouter, closed ones from their maker.
  assert.equal(legallyExempt.size, 2);
  for (const routeId of legallyExempt) {
    const route = registry.routes[routeId];
    assert.ok(route.isDefault, routeId);
    assert.equal(route.provider, registry.models[route.modelKey].identity.provider, routeId);
    assert.equal(registry.models[route.modelKey].identity.openWeight, false, routeId);
    assert.equal(route.qualification.status, 'qualified', routeId);
  }
});

test('managed Kimi through OpenRouter is held to one US host at published precision or better', () => {
  // The cheapest standard endpoint whose operator documents US processing and no API data storage:
  // https://openrouter.ai/api/v1/models/moonshotai/kimi-k3.1-pro/endpoints, read 2026-12-22.
  const route = registry.routes['open_router/kimi-k3.1-pro'];
  assert.deepEqual(route.upstreamPin.endpoints, ['deepinfra/bf16']);
  assert.equal(route.quantization, 'bf16');
  assert.equal(route.qualification.status, 'qualified');
});

test('a credit purchase fee is a cited share, recorded only where credits are bought with one', () => {
  const withFee = Object.entries(governance).filter(([, entry]) => entry.creditPurchaseFee);
  assert.deepEqual(
    withFee.map(([providerId]) => providerId),
    ['open_router'],
  );
  for (const [, { creditPurchaseFee: fee }] of withFee) {
    assert.ok(fee.rate > 0 && fee.rate < 0.5);
    assert.match(fee.source, /^https:\/\//u);
    assert.match(fee.verifiedOn, /^\d{4}-\d{2}-\d{2}$/u);
  }
});

test('one sales tax rate reaches every provider AGI pays it to, and no other', () => {
  const taxed = Object.entries(registry.governance).filter(([, entry]) => entry.buyerSalesTaxRate);
  assert.deepEqual(taxed.map(([providerId]) => providerId).sort(), [
    'anthropic',
    'google',
    'open_router',
    'openai',
    'perplexity',
    'xai',
  ]);
  assert.equal(new Set(taxed.map(([, entry]) => entry.buyerSalesTaxRate)).size, 1);
});
