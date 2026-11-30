import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const curation = JSON.parse(
  fs.readFileSync(path.join(packageRoot, 'catalog/models.curation.json'), 'utf8'),
);

// https://platform.claude.com/docs/en/build-with-claude/effort-per-message, read 2026-11-30: on the
// Claude API the mid-conversation effort message works on Claude Fable 5.2 and 5.1, Opus 5.5,
// Sonnet 5.5 and Haiku 5.5, so the Anthropic request path may rely on it for every current row.
const claudeRows = Object.entries(curation.models).filter(
  ([, model]) => model.provider === 'anthropic',
);

test('every current Claude row declares per-message effort updates and a cache policy that matches its prices', () => {
  assert.ok(claudeRows.length >= 4);
  for (const [modelKey, model] of claudeRows) {
    const policy = model.cachePolicy;
    assert.ok(policy, `${modelKey} must declare a cachePolicy`);
    assert.equal(policy.effortUpdates, true, `${modelKey} effortUpdates`);
    assert.equal(policy.explicitBreakpoints, true, `${modelKey} caches on explicit breakpoints`);
    assert.equal(policy.minCacheLifeMin, 5, `${modelKey} cache life`);
    const { inputCost, cached_input: read, cached_write: write } = model.costOverride;
    assert.equal(policy.writeMultiplier, write / inputCost, `${modelKey} write multiplier`);
    assert.ok(
      Math.abs(policy.readDiscount - (1 - read / inputCost)) < 1e-9,
      `${modelKey} read discount`,
    );
  }
});
