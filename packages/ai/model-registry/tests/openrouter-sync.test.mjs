import assert from 'node:assert/strict';
import test from 'node:test';

import { buildSyncedCatalog } from '../scripts/sync-openrouter-catalog.mjs';

const listing = (id, input) => ({
  id,
  name: id,
  created: 1_790_000_000,
  context_length: 100_000,
  architecture: { input_modalities: input, output_modalities: ['text'] },
  pricing: { prompt: '0.000001', completion: '0.000002' },
  supported_parameters: ['tools'],
});

test('the OpenRouter sync takes no model that reads only text', async () => {
  const data = [
    listing('acme/reads-text', ['text']),
    listing('acme/reads-images', ['text', 'image']),
  ];
  const { catalog, stats } = await buildSyncedCatalog({
    fetchImpl: async () => ({ ok: true, json: async () => ({ data }) }),
    now: new Date('2026-12-22T00:00:00Z'),
  });
  assert.deepEqual(Object.keys(catalog.models), ['or-acme-reads-images']);
  assert.equal(stats.skippedTextOnlyCount, 1);
});
