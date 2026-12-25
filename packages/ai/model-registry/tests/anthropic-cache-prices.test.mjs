import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const curation = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'catalog/models.curation.json'), 'utf8'),
);

// https://platform.claude.com/docs/en/build-with-claude/prompt-caching, pasted by the owner
// 2026-11-30: a 5-minute write costs 1.25x the input rate and a 1-hour write 2x. A read costs 0.1x,
// except 0.05x on Opus and Sonnet 5.5 and 5.6 (5.6 read from the pricing page 2026-12-22) and
// 0.025x on Fable and Mythos 5.1 and 5.2.
const WRITE_5M = 1.25;
const WRITE_1H = 2;
const READ_STANDARD = 0.1;
const READ_BY_FAMILY = [
  [/^claude-(opus|sonnet)-5-[56]$/u, 0.05],
  [/^claude-(fable|mythos)-5-[12]$/u, 0.025],
];

const rows = Object.entries(curation.models).filter(([, model]) => model.provider === 'anthropic');
const readMultiple = (modelKey) =>
  READ_BY_FAMILY.find(([pattern]) => pattern.test(modelKey))?.[1] ?? READ_STANDARD;
const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} is not ${expected}`);

test('every Claude row prices its reads and its 5-minute and 1-hour writes off its input rate', () => {
  assert.ok(rows.length > 0);
  for (const [modelKey, model] of rows) {
    const {
      inputCost,
      cached_input: read,
      cached_write: write5m,
      cached_write_1h: write1h,
    } = model.costOverride;
    near(read, inputCost * readMultiple(modelKey), `${modelKey} read`);
    near(write5m, inputCost * WRITE_5M, `${modelKey} 5-minute write`);
    near(write1h, inputCost * WRITE_1H, `${modelKey} 1-hour write`);
  }
});

test('a long-prompt tier scales every rate of the row together', () => {
  for (const [modelKey, model] of rows) {
    for (const tier of model.inputTokenPricingTiers ?? []) {
      const scale = tier.inputCost / model.costOverride.inputCost;
      near(tier.cached_input, model.costOverride.cached_input * scale, `${modelKey} tier read`);
      near(tier.cached_write, model.costOverride.cached_write * scale, `${modelKey} tier 5m write`);
      near(
        tier.cached_write_1h,
        model.costOverride.cached_write_1h * scale,
        `${modelKey} tier 1h write`,
      );
    }
  }
});
