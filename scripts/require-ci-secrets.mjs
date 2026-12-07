#!/usr/bin/env node
// Preflight for a scheduled check whose measurement needs secrets. A missing
// secret fails the job: a check that measured nothing must never conclude
// `success`, and a failed scheduled run is what notifies the person who last
// changed its cron. `lib/ci-prerequisites.mjs` reports the same absence as a
// warning on a green run for the checks that still accept that.
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { missingEnvironment } from './lib/ci-prerequisites.mjs';

function escapeData(text) {
  return text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

export function requireCiSecrets(
  { check, names, ownerAction, flawId },
  { env = process.env, log = console.log } = {},
) {
  const missing = missingEnvironment(names, env);
  if (missing.length === 0) {
    log(`${check}: prerequisites present (${names.join(', ')}).`);
    return 0;
  }
  const noun = missing.length === 1 ? 'secret' : 'secrets';
  log(
    `::error::${escapeData(
      `NOT RUN: ${check}. Missing ${noun}: ${missing.join(', ')}. Owner action: ${ownerAction} (${flawId})`,
    )}`,
  );
  const summary = [
    `## NOT RUN: ${check}`,
    '',
    'This job failed on purpose: a prerequisite is missing, so nothing was measured, and an unmeasured check never reports success.',
    '',
    `Missing ${noun}: ${missing.map((name) => `\`${name}\``).join(', ')}`,
    '',
    `Owner action: ${ownerAction}`,
    '',
    `Tracked in audit/registers/known-flaws.md: ${flawId}.`,
    '',
  ].join('\n');
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
  return 1;
}

export function parseArguments(argv) {
  const options = { check: null, ownerAction: null, flawId: null, names: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--check') options.check = argv[++index] ?? null;
    else if (argument === '--owner-action') options.ownerAction = argv[++index] ?? null;
    else if (argument === '--flaw') options.flawId = argv[++index] ?? null;
    else if (argument.startsWith('--')) throw new Error(`Unknown argument ${argument}`);
    else options.names.push(argument);
  }
  for (const [flag, value] of [
    ['--check', options.check],
    ['--owner-action', options.ownerAction],
    ['--flaw', options.flawId],
  ]) {
    if (!value?.trim()) throw new Error(`${flag} is required`);
  }
  if (options.names.length === 0) throw new Error('Name at least one required secret');
  return options;
}

export function main(argv = process.argv.slice(2), dependencies = {}) {
  const { env = process.env, log = console.log, logError = console.error } = dependencies;
  let options;
  try {
    options = parseArguments(argv);
  } catch (error) {
    logError(`::error::require-ci-secrets: ${escapeData(error.message)}`);
    return 2;
  }
  return requireCiSecrets(options, { env, log });
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) process.exitCode = main();
