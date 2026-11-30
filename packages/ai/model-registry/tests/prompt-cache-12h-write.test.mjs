import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(packageRoot, file), 'utf8'));
const curation = readJson('catalog/models.curation.json');
const compatibility = readJson('../../contracts/types/src/models.json');
const registry = readJson('generated/registry.json');

// https://developers.openai.com/api/docs/guides/prompt-caching, read 2026-11-29: a write with the
// default 30-minute lifetime costs 1.25x the standard input rate and a 12-hour write costs 2.5x.
// The 12-hour lifetime is offered on the Responses API only, to the generation the guide names.
const WRITE_30M_MULTIPLE = 1.25;
const WRITE_12H_MULTIPLE = 2.5;

const explicitCacheRows = Object.entries(curation.models).filter(
  ([, model]) => model.provider === 'openai' && model.cachePolicy?.explicitBreakpoints === true,
);

test('every OpenAI row with explicit cache breakpoints declares its 12-hour write price', () => {
  assert.ok(explicitCacheRows.length > 0);
  for (const [modelKey, model] of explicitCacheRows) {
    const { inputCost, cached_write: write30m, cached_write_12h: write12h } = model.costOverride;
    assert.ok(model.endpoints.includes('v1/responses'), `${modelKey} must serve the Responses API`);
    assert.equal(write30m, inputCost * WRITE_30M_MULTIPLE, `${modelKey} 30-minute write`);
    assert.equal(write12h, inputCost * WRITE_12H_MULTIPLE, `${modelKey} 12-hour write`);
    assert.equal(
      compatibility.models[modelKey].cached_write_12h,
      write12h,
      `${modelKey} must carry it into the consumer catalog`,
    );
    assert.equal(
      registry.pricing[modelKey].cacheWrite12hPerMillion,
      write12h,
      `${modelKey} must carry it into the registry pricing`,
    );
    assert.equal(
      registry.routes[`openai/${modelKey}`].pricing.cacheWrite12hPerMillion,
      write12h,
      `${modelKey} must carry it into its route price sheet`,
    );
    for (const tier of model.inputTokenPricingTiers ?? []) {
      assert.equal(
        tier.cached_write_12h,
        tier.inputCost * WRITE_12H_MULTIPLE,
        `${modelKey} tier above ${tier.thresholdTokens} tokens`,
      );
    }
  }
});

test('no other row declares a 12-hour write price', () => {
  const holders = Object.entries(curation.models)
    .filter(([, model]) => model.costOverride?.cached_write_12h !== undefined)
    .map(([modelKey]) => modelKey)
    .sort();
  assert.deepEqual(holders, explicitCacheRows.map(([modelKey]) => modelKey).sort());
});

test('a 12-hour price sits above the 30-minute price it extends', () => {
  for (const [modelKey, model] of Object.entries(curation.models)) {
    if (model.costOverride?.cached_write_12h === undefined) continue;
    assert.ok(model.costOverride.cached_write_12h > model.costOverride.cached_write, modelKey);
    assert.equal(model.cached_write_12h, undefined, `${modelKey} keeps it in costOverride`);
  }
});
