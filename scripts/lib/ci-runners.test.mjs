import assert from 'node:assert/strict';
import test from 'node:test';

import { interpolate } from '../remote-ci/expressions.mjs';
import { checkRunners, loadRunners, runnerErrors, runnerExpression } from './ci-runners.mjs';

const runners = {
  variable: 'AGI_RUNNERS',
  ownValue: 'own',
  images: { 'ubuntu-24.04': { own: 'agi-linux', anchor: 'linux' } },
  hostedOnly: [{ id: 'a.yml:win:windows-latest', reason: 'no Windows machine' }],
};
const expression = runnerExpression('ubuntu-24.04', runners);
const windows = '  win:\n    runs-on: windows-latest\n';
const errorsFor = (jobs, contract = runners) =>
  runnerErrors([{ file: 'a.yml', text: `jobs:\n${jobs}${windows}` }], contract);

test('a job reaches our own machine only from a private repository with the switch on', () => {
  const resolve = (repository, vars) =>
    interpolate(expression, {
      values: { github: { event: repository === undefined ? {} : { repository } }, vars },
      functions: {},
    });
  const on = { AGI_RUNNERS: 'own' };
  assert.equal(resolve({ private: true }, on), 'agi-linux');
  assert.equal(resolve({ private: false }, on), 'ubuntu-24.04');
  assert.equal(resolve({}, on), 'ubuntu-24.04');
  assert.equal(resolve(undefined, on), 'ubuntu-24.04');
  assert.equal(resolve({ private: true }, {}), 'ubuntu-24.04');
  assert.equal(resolve({ private: true }, { AGI_RUNNERS: 'yes' }), 'ubuntu-24.04');
});

test('the shared expression passes, once per file and through a matrix column', () => {
  assert.deepEqual(
    errorsFor(`  one:\n    runs-on: &linux ${expression}\n  two:\n    runs-on: *linux\n`),
    [],
  );
  assert.deepEqual(
    errorsFor(
      `  one:\n    strategy:\n      matrix:\n        include:\n          - os: ${expression}\n    runs-on: \${{ matrix.os }}\n`,
    ),
    [],
  );
});

test('a label of our own machines is refused however it is written', () => {
  for (const runsOn of [
    'agi-linux',
    'self-hosted',
    '[self-hosted, linux]',
    "${{ vars.AGI_RUNNERS == 'own' && 'agi-linux' || 'ubuntu-24.04' }}",
    '{ group: mac }',
  ]) {
    assert.notDeepEqual(errorsFor(`  one:\n    runs-on: ${runsOn}\n`), [], runsOn);
  }
  assert.match(
    errorsFor(
      `  one:\n    strategy:\n      matrix:\n        os: [agi-linux]\n    runs-on: \${{ matrix.os }}\n`,
    ).join('\n'),
    /runs on "agi-linux"/,
  );
});

test('a plain hosted image needs an entry with a reason, and a stale entry fails', () => {
  assert.match(errorsFor('  one:\n    runs-on: ubuntu-24.04\n').join('\n'), /hosted only/);
  assert.match(
    errorsFor('', {
      ...runners,
      hostedOnly: [{ id: 'a.yml:win:windows-latest', reason: '' }],
    }).join(),
    /gives no reason/,
  );
  assert.match(
    errorsFor('', {
      ...runners,
      hostedOnly: [...runners.hostedOnly, { id: 'a.yml:gone:windows-latest', reason: 'x' }],
    }).join(),
    /matches no job/,
  );
});

test('the expression is written once in a file', () => {
  assert.match(
    errorsFor(`  one:\n    runs-on: ${expression}\n  two:\n    runs-on: ${expression}\n`).join(
      '\n',
    ),
    /define it once as a YAML anchor/,
  );
});

test('every workflow of this repository follows the rule', () => {
  assert.deepEqual(
    checkRunners().filter((error) => !error.includes('publish-downloads.yml')),
    [],
  );
  assert.ok(loadRunners().hostedOnly.length > 0);
});
