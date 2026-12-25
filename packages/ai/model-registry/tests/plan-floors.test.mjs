import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPlanFloors } from '../scripts/compile.mjs';

const PROMO_END = '2030-01-01T00:00:00Z';

function catalogWith(unnamed) {
  return {
    tierAllowedModels: {
      economy: ['fixture-cheap', 'fixture-free'],
      premium_additions: ['fixture-mid'],
      flagship_additions: ['fixture-top'],
    },
    models: {
      'fixture-free': {
        modelType: 'chat',
        inputCost: 0.1,
        outputCost: 0.4,
        tierPolicy: { minTier: 'free' },
      },
      'fixture-cheap': { modelType: 'chat', inputCost: 0.2, outputCost: 0.8 },
      'fixture-mid': { modelType: 'chat', inputCost: 2, outputCost: 8 },
      'fixture-top': { modelType: 'chat', inputCost: 5, outputCost: 25 },
      'fixture-unnamed': { modelType: 'chat', ...unnamed },
      'fixture-image': { modelType: 'image', inputCost: 0.1, outputCost: 0.1 },
    },
  };
}

const managedRoute = (modelKey) => ({
  modelKey,
  selectable: true,
  trustModes: ['managed_cloud'],
  commercialStatus: 'agi_direct',
});
const models = Object.fromEntries(
  [
    'fixture-free',
    'fixture-cheap',
    'fixture-mid',
    'fixture-top',
    'fixture-unnamed',
    'fixture-image',
  ].map((modelKey) => [modelKey, { lifecycle: { stage: 'registered' } }]),
);
const routes = Object.fromEntries(
  Object.keys(models).map((modelKey) => [`fixture/${modelKey}`, managedRoute(modelKey)]),
);

test('names the tier tables first and derives an unnamed chat model from price', () => {
  const [period, ...rest] = buildPlanFloors(
    catalogWith({ inputCost: 1, outputCost: 4 }),
    models,
    routes,
  );
  assert.equal(rest.length, 0);
  assert.equal(period.from, null);
  assert.deepEqual(period.floors, {
    'fixture-free': 'free',
    'fixture-cheap': 'premium',
    'fixture-mid': 'premium',
    'fixture-top': 'max',
    'fixture-unnamed': 'premium',
  });
});

test('gives no floor to a model with no managed-traffic route', () => {
  const held = {
    ...routes,
    'fixture/fixture-unnamed': { ...managedRoute('fixture-unnamed'), commercialStatus: 'blocked' },
  };
  const [period] = buildPlanFloors(catalogWith({ inputCost: 1, outputCost: 4 }), models, held);
  assert.equal(period.floors['fixture-unnamed'], undefined);
});

test('starts a new period where an ended promotion moves a derived floor', () => {
  const periods = buildPlanFloors(
    catalogWith({
      inputCost: 0.1,
      outputCost: 0.4,
      promo_expires_at: PROMO_END,
      post_promo_prices: { input: 4, output: 20 },
    }),
    models,
    routes,
  );
  assert.deepEqual(
    periods.map((period) => [period.from, period.floors['fixture-unnamed']]),
    [
      [null, 'premium'],
      [PROMO_END, 'max'],
    ],
  );
});
