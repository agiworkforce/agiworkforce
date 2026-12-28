import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { normalizeAudioPerMinuteCost } from '../scripts/compile.mjs';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'generated', 'registry.json'), 'utf8'),
);

const row = (overrides) => ({ modelType: 'stt', inputCost: 0, outputCost: 0, ...overrides });

test('a speech-to-text row may price the audio minute, and a token row is left alone', () => {
  assert.equal(normalizeAudioPerMinuteCost('m', row({ audioPerMinuteCost: 0.01 })), 0.01);
  assert.equal(normalizeAudioPerMinuteCost('m', row({ inputCost: 6 })), undefined);
});

test('an audio minute price is positive, belongs to speech-to-text and excludes a token rate', () => {
  for (const audioPerMinuteCost of [0, -1, Number.NaN, '0.01']) {
    assert.throws(
      () => normalizeAudioPerMinuteCost('m', row({ audioPerMinuteCost })),
      /positive price/u,
    );
  }
  assert.throws(
    () => normalizeAudioPerMinuteCost('m', row({ modelType: 'audio', audioPerMinuteCost: 0.01 })),
    /not a speech-to-text model/u,
  );
  assert.throws(
    () => normalizeAudioPerMinuteCost('m', row({ audioPerMinuteCost: 0.01, inputCost: 6 })),
    /keep only the one its provider bills/u,
  );
});

test('a language field is one of the two names a speech-to-text request takes', () => {
  assert.throws(
    () => normalizeAudioPerMinuteCost('m', row({ transcriptionLanguageField: 'lang' })),
    /must be one of language, languages/u,
  );
  assert.throws(
    () =>
      normalizeAudioPerMinuteCost('m', {
        modelType: 'chat',
        transcriptionLanguageField: 'languages',
      }),
    /belongs to a speech-to-text model/u,
  );
});

test('a keywords field is one of the two names a speech-to-text request takes', () => {
  for (const transcriptionKeywordsField of ['prompt', 'keywords']) {
    assert.equal(
      normalizeAudioPerMinuteCost(
        'm',
        row({ audioPerMinuteCost: 0.01, transcriptionKeywordsField }),
      ),
      0.01,
    );
  }
  assert.throws(
    () => normalizeAudioPerMinuteCost('m', row({ transcriptionKeywordsField: 'words' })),
    /must be one of prompt, keywords/u,
  );
  assert.throws(
    () =>
      normalizeAudioPerMinuteCost('m', { modelType: 'chat', transcriptionKeywordsField: 'prompt' }),
    /belongs to a speech-to-text model/u,
  );
});

test('the registry names the audio minute as the unit of every row that prices one', () => {
  for (const [modelKey, pricing] of Object.entries(registry.pricing)) {
    assert.equal(
      pricing.unit === 'per_audio_minute',
      pricing.audioPerMinute !== undefined,
      `${modelKey} unit and price must agree`,
    );
  }
});
