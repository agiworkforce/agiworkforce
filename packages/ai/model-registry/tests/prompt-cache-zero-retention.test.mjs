import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(packageRoot, file), 'utf8'));
const curation = readJson('catalog/models.curation.json');
const compatibility = readJson('../../contracts/types/src/models.json');

// https://platform.claude.com/docs/en/manage-claude/api-and-data-retention, read 2026-11-29:
// Fable 5, 5.1, 5.2 and Mythos 5, 5.1, 5.2 are the Covered Models. They require 30-day retention,
// so they are unavailable under zero data retention; every other model's prompt caching is eligible
// ("Prompt caching | /v1/messages | Yes"). The test holds the Fable and Mythos families ineligible
// whatever their generation and leaves the other rows to their own declaration, so a later
// generation Anthropic does not designate Covered is not forced to the wrong value.
const COVERED_MODEL_FAMILIES = /^claude-(fable|mythos)-/u;

const anthropicRows = Object.entries(curation.models).filter(
  ([, model]) => model.provider === 'anthropic',
);

test('every Anthropic row declares whether its prompt cache is eligible for zero retention', () => {
  assert.ok(anthropicRows.length > 0);
  for (const [modelKey, model] of anthropicRows) {
    assert.equal(
      typeof model.zeroRetentionPromptCache,
      'boolean',
      `${modelKey} must declare zeroRetentionPromptCache; Anthropic excludes its Covered Models`,
    );
  }
});

test('a Fable or Mythos row is never marked eligible', () => {
  const covered = anthropicRows.filter(([modelKey]) => COVERED_MODEL_FAMILIES.test(modelKey));
  assert.ok(covered.length > 0);
  for (const [modelKey, model] of covered) {
    assert.equal(model.zeroRetentionPromptCache, false, modelKey);
  }
});

test('the flag reaches the consumer catalog and no other provider carries it', () => {
  for (const [modelKey, model] of Object.entries(compatibility.models)) {
    if (model.provider === 'anthropic' && curation.models[modelKey]) {
      assert.equal(
        model.zeroRetentionPromptCache,
        curation.models[modelKey].zeroRetentionPromptCache,
        modelKey,
      );
    }
  }
  for (const [modelKey, model] of Object.entries(curation.models)) {
    if (model.provider !== 'anthropic') {
      assert.equal(model.zeroRetentionPromptCache, undefined, modelKey);
    }
  }
});
