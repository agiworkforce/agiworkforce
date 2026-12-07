#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { requireCiSecrets } from './require-ci-secrets.mjs';

export function runLiveEvals({
  env = process.env,
  spawnImpl = spawnSync,
  requireSecrets = requireCiSecrets,
} = {}) {
  // A run without the key measured nothing, so it fails rather than passing
  // with a warning nobody is notified about.
  const prerequisites = requireSecrets(
    {
      check: 'Live model quality',
      names: ['ANTHROPIC_API_KEY'],
      ownerAction:
        'Add a funded ANTHROPIC_API_KEY repository secret (audit/decisions/founder-actions.md, "[CI] Funded ANTHROPIC_API_KEY secret"), then rerun "AI output quality evals" from the Actions tab.',
      flawId: 'CI-LIVE-EVAL-CREDENTIAL-MISSING-01',
    },
    { env },
  );
  if (prerequisites !== 0) return prerequisites;

  const result = spawnImpl('pnpm', ['exec', 'vitest', 'run', 'tools/evals'], {
    env: { ...env, AGIWORKFORCE_LIVE_TEST: '1' },
    stdio: 'inherit',
  });
  if (result.error) console.error(`Cannot start the live eval runner: ${result.error.message}`);
  return result.status ?? 1;
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) process.exitCode = runLiveEvals();
