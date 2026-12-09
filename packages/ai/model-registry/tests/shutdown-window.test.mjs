import assert from 'node:assert/strict';
import test from 'node:test';

import { rowsInWindow, windowEnd } from '../scripts/shutdown-window.mjs';

const model = (deprecationDate, overrides = {}) => ({
  identity: { provider: 'example' },
  lifecycle: { availability: 'live', deprecated: false, deprecationDate, ...overrides },
});

test('the window ends two calendar months out, clamped to the end of a shorter month', () => {
  assert.equal(windowEnd('2026-12-09'), '2027-02-09');
  assert.equal(windowEnd('2026-12-31'), '2027-02-28');
  assert.equal(windowEnd('2026-12-26'), '2027-02-26');
  assert.throws(() => windowEnd('12/09/2026'));
});

test('lists reachable rows dated inside the window, past dates included, and nothing else', () => {
  const registry = {
    models: {
      inside: model('2027-01-06'),
      boundary: model('2027-02-09'),
      outside: model('2027-02-26'),
      past: model('2026-10-22'),
      undated: model(null),
      unknownDate: model('unknown'),
      notLive: model('2027-01-06', { availability: 'coming_soon' }),
      alreadyDeprecated: model('2027-01-06', { deprecated: true }),
    },
  };
  assert.deepEqual(
    rowsInWindow(registry, '2026-12-09').map(({ modelKey, alreadyShutDown }) => [
      modelKey,
      alreadyShutDown,
    ]),
    [
      ['past', true],
      ['inside', false],
      ['boundary', false],
    ],
  );
});

test('a row enters the window two months before its date', () => {
  const registry = { models: { transcribe: model('2027-02-26') } };
  assert.deepEqual(rowsInWindow(registry, '2026-12-25'), []);
  assert.equal(rowsInWindow(registry, '2026-12-26').length, 1);
});
