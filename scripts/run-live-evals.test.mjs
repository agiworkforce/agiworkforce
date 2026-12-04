import assert from 'node:assert/strict';
import test from 'node:test';

import { requireCiSecrets } from './require-ci-secrets.mjs';
import { runLiveEvals } from './run-live-evals.mjs';

for (const value of [undefined, '', ' \t ']) {
  test(`live evals fail on a missing provider key without calling a runner (${JSON.stringify(value)})`, () => {
    const lines = [];
    const requirements = [];
    const code = runLiveEvals({
      env: { ANTHROPIC_API_KEY: value },
      spawnImpl: () => assert.fail('a missing key must never start live evals'),
      requireSecrets: (requirement, options) => {
        requirements.push(requirement);
        return requireCiSecrets(requirement, { ...options, log: (line) => lines.push(line) });
      },
    });

    assert.equal(code, 1);
    assert.equal(requirements.length, 1);
    assert.deepEqual(requirements[0].names, ['ANTHROPIC_API_KEY']);
    assert.equal(requirements[0].flawId, 'CI-LIVE-EVAL-CREDENTIAL-MISSING-01');
    assert.equal(lines.length, 1);
    assert.match(
      lines[0],
      /^::error::NOT RUN: Live model quality\. Missing secret: ANTHROPIC_API_KEY\. Owner action: Add a funded ANTHROPIC_API_KEY repository secret/u,
    );
  });
}

for (const status of [0, 1, 2, null]) {
  test(`configured evals preserve the runner result (${status})`, () => {
    const calls = [];
    const code = runLiveEvals({
      env: { ANTHROPIC_API_KEY: 'fixture-key', AGIWORKFORCE_LIVE_TEST: '0' },
      spawnImpl: (...args) => {
        calls.push(args);
        return { status };
      },
      requireSecrets: (requirement, options) =>
        requireCiSecrets(requirement, { ...options, log: () => {} }),
    });

    assert.equal(code, status ?? 1);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'pnpm');
    assert.deepEqual(calls[0][1], ['exec', 'vitest', 'run', 'tools/evals']);
    assert.equal(calls[0][2].env.AGIWORKFORCE_LIVE_TEST, '1');
    assert.equal(calls[0][2].env.ANTHROPIC_API_KEY, 'fixture-key');
    assert.equal(calls[0][2].stdio, 'inherit');
  });
}
