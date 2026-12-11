import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  checkWindow,
  readExceptions,
  rowsInWindow,
  windowEnd,
} from '../scripts/shutdown-window.mjs';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(
  fs.readFileSync(path.join(PACKAGE_ROOT, 'generated', 'registry.json'), 'utf8'),
);

/**
 * The day this catalog was last reviewed against the window. The weekly job
 * checks the moving calendar; a pull request checks the catalog against this
 * fixed day, so its answer changes only with the change under review.
 */
const CATALOG_REVIEWED_ON = '2026-12-09';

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
  const synthetic = {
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
    rowsInWindow(synthetic, '2026-12-09').map(({ modelKey, alreadyShutDown }) => [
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
  const synthetic = { models: { transcribe: model('2027-02-26') } };
  assert.deepEqual(rowsInWindow(synthetic, '2026-12-25'), []);
  assert.equal(rowsInWindow(synthetic, '2026-12-26').length, 1);
});

const declaration = (flaw, deadline = '2027-03-01') => ({ flaw, deadline });
const REGISTER = '| EXAMPLE-ROW-01 | High | ... |';

test('a declared row is reported but only an undeclared one fails', () => {
  const synthetic = { models: { kept: model('2027-01-06'), fresh: model('2027-01-20') } };
  const result = checkWindow({
    registry: synthetic,
    exceptions: { kept: declaration('EXAMPLE-ROW-01') },
    today: '2026-12-09',
    registerText: REGISTER,
  });
  assert.deepEqual(
    result.declared.map((row) => [row.modelKey, row.flaw]),
    [['kept', 'EXAMPLE-ROW-01']],
  );
  assert.deepEqual(
    result.undeclared.map((row) => row.modelKey),
    ['fresh'],
  );
  assert.deepEqual(result.stale, []);
});

test('a declaration stops covering its row on the deadline its register row sets', () => {
  const synthetic = { models: { kept: model('2027-01-06') } };
  const exceptions = { kept: declaration('EXAMPLE-ROW-01', '2027-01-06') };
  const on = (today) =>
    checkWindow({ registry: synthetic, exceptions, today, registerText: REGISTER });
  assert.deepEqual(on('2027-01-05').undeclared, []);
  assert.deepEqual(
    on('2027-01-06').undeclared.map((row) => [row.modelKey, row.expired?.deadline]),
    [['kept', '2027-01-06']],
  );
});

test('a declaration goes stale when its model, its deadline or its register row is missing, or it comes early', () => {
  const synthetic = {
    models: {
      undated: model(null),
      retired: model('2027-01-06', { deprecated: true }),
      rowClosed: model('2027-01-06'),
      noDeadline: model('2027-01-06'),
      early: model('2027-06-01'),
    },
  };
  const result = checkWindow({
    registry: synthetic,
    exceptions: {
      missing: declaration('EXAMPLE-ROW-01'),
      undated: declaration('EXAMPLE-ROW-01'),
      retired: declaration('EXAMPLE-ROW-01'),
      rowClosed: declaration('EXAMPLE-ROW-02'),
      noDeadline: { flaw: 'EXAMPLE-ROW-01' },
      early: declaration('EXAMPLE-ROW-01'),
    },
    today: '2026-12-09',
    registerText: REGISTER,
  });
  assert.deepEqual(
    result.stale.map((entry) => entry.modelKey),
    ['missing', 'undated', 'retired', 'rowClosed', 'noDeadline', 'early'],
  );
  assert.deepEqual(
    result.undeclared.map((row) => row.modelKey),
    ['noDeadline'],
  );
});

// Slot holders are reachable rows, so this also covers every Auto slot. That
// each declaration still names an open register row is checked by the
// reference-integrity guard, which reads the register; this test does not.
test('every reachable catalog row inside the window on the review day is declared', () => {
  const result = checkWindow({
    registry,
    exceptions: readExceptions(),
    today: CATALOG_REVIEWED_ON,
  });
  assert.deepEqual(result.undeclared, []);
  assert.deepEqual(result.stale, []);
});
