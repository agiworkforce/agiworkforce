import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { main, parseArguments, requireCiSecrets } from './require-ci-secrets.mjs';

const SCRIPT = fileURLToPath(new URL('./require-ci-secrets.mjs', import.meta.url));
const REQUIREMENT = {
  check: 'Fixture drill',
  names: ['FIRST_SECRET', 'SECOND_SECRET'],
  ownerAction: 'Add the secrets to the fixture environment.',
  flawId: 'FIXTURE-GAP-01',
};

test('a missing secret fails, and the first error line names it and the owner action', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'agi-require-ci-secrets-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const summaryPath = join(directory, 'summary.md');
  writeFileSync(summaryPath, 'Earlier result\n');
  const lines = [];

  const code = requireCiSecrets(REQUIREMENT, {
    env: { FIRST_SECRET: 'fixture-value', SECOND_SECRET: ' \t ', GITHUB_STEP_SUMMARY: summaryPath },
    log: (line) => lines.push(line),
  });

  assert.equal(code, 1);
  assert.equal(lines.length, 1);
  assert.equal(
    lines[0],
    '::error::NOT RUN: Fixture drill. Missing secret: SECOND_SECRET. Owner action: Add the secrets to the fixture environment. (FIXTURE-GAP-01)',
  );
  const summary = readFileSync(summaryPath, 'utf8');
  assert.match(summary, /^Earlier result\n## NOT RUN: Fixture drill\n/u);
  assert.match(summary, /failed on purpose/u);
  assert.match(summary, /Missing secret: `SECOND_SECRET`/u);
  assert.doesNotMatch(summary, /FIRST_SECRET/u);
  assert.match(summary, /audit\/registers\/known-flaws\.md: FIXTURE-GAP-01/u);
});

test('every missing secret is named, and newlines cannot split the annotation', () => {
  const lines = [];
  const code = requireCiSecrets(
    { ...REQUIREMENT, ownerAction: 'Line one.\n100% line two.' },
    { env: {}, log: (line) => lines.push(line) },
  );
  assert.equal(code, 1);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Missing secrets: FIRST_SECRET, SECOND_SECRET\./u);
  assert.match(lines[0], /Line one\.%0A100%25 line two\./u);
  assert.ok(!lines[0].includes('\n'));
});

test('present secrets pass without printing their values', () => {
  const lines = [];
  const code = requireCiSecrets(REQUIREMENT, {
    env: { FIRST_SECRET: 'fixture-one', SECOND_SECRET: 'fixture-two' },
    log: (line) => lines.push(line),
  });
  assert.equal(code, 0);
  assert.deepEqual(lines, ['Fixture drill: prerequisites present (FIRST_SECRET, SECOND_SECRET).']);
});

test('arguments are parsed, and an incomplete invocation is refused', () => {
  assert.deepEqual(
    parseArguments(['--check', 'Drill', '--flaw', 'GAP-01', '--owner-action', 'Do it.', 'A', 'B']),
    { check: 'Drill', ownerAction: 'Do it.', flawId: 'GAP-01', names: ['A', 'B'] },
  );
  assert.throws(
    () => parseArguments(['--check', 'Drill', '--flaw', 'GAP-01', 'A']),
    /--owner-action/u,
  );
  assert.throws(
    () => parseArguments(['--check', 'Drill', '--flaw', 'GAP-01', '--owner-action', 'Do it.']),
    /at least one/u,
  );
  assert.throws(() => parseArguments(['--unknown']), /Unknown argument --unknown/u);

  const errors = [];
  const code = main(['--check', 'Drill'], {
    env: {},
    log: () => assert.fail('an invalid invocation must not report a result'),
    logError: (line) => errors.push(line),
  });
  assert.equal(code, 2);
  assert.match(errors[0], /^::error::require-ci-secrets: /u);
});

test('the command exits non-zero when a secret is absent', () => {
  const env = { ...process.env, FIXTURE_ONLY_SECRET: '' };
  delete env.GITHUB_STEP_SUMMARY;
  const result = spawnSync(
    process.execPath,
    [
      SCRIPT,
      '--check',
      'Drill',
      '--flaw',
      'GAP-01',
      '--owner-action',
      'Do it.',
      'FIXTURE_ONLY_SECRET',
    ],
    { env, encoding: 'utf8' },
  );
  assert.equal(result.status, 1);
  assert.match(result.stdout, /NOT RUN: Drill\. Missing secret: FIXTURE_ONLY_SECRET\./u);
});
