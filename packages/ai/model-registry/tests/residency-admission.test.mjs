import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'generated', 'registry.json'), 'utf8'),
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
  assert.ok(guard.allowAboveCreditPriceRoutes.length > 0);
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
