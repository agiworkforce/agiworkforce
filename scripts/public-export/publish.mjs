#!/usr/bin/env node
// One-way export from this repository to its public repositories.
//
//   prepare --out <dir>                 assemble every enabled target and deny-check it
//   push --from <dir> --release <name>  mirror each prepared target into its repository and push
//
// The two run as separate workflow steps so only `push` ever sees the token. `push` checks the
// exact tree it is about to commit again, makes the public repository equal that tree (files
// that left the export are deleted there), and commits as the GitHub Actions bot on top of what is
// there. It never force-pushes: history on the public repository is never rewritten, and a change
// made there by hand is undone by the next export's commit, in the open.
//
// Node built-ins only: the publish job runs it without installing any package.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { REPO_ROOT, assembleTarget, loadTargets } from './assemble.mjs';
import { denyCheck } from './deny-check.mjs';

export const TOKEN_ENV = 'AGI_PUBLIC_REPOS_TOKEN';
export const RELEASE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
export const BOT_NAME = 'github-actions[bot]';
export const BOT_EMAIL = '41898282+github-actions[bot]@users.noreply.github.com';

const MANIFEST = 'manifest.json';
const TREE = 'tree';

function fail(message) {
  const error = new Error(message);
  error.expected = true;
  throw error;
}

function reportDenied(targetId, errors) {
  fail(`Public export deny check FAILED for ${targetId}:\n- ${errors.join('\n- ')}`);
}

/** Assembles and checks every enabled target under `outDir/<id>/`. */
export async function prepare({ repoRoot = REPO_ROOT, outDir, log = console.log }) {
  const config = loadTargets(repoRoot);
  const enabled = config.targets.filter((target) => target.enabled);
  if (enabled.length === 0)
    fail('No target is enabled in targets.json, so there is nothing to export.');
  fs.mkdirSync(outDir, { recursive: true });
  const prepared = [];
  for (const target of enabled) {
    const dir = path.join(outDir, target.id);
    fs.rmSync(dir, { recursive: true, force: true });
    const manifest = await assembleTarget(repoRoot, config, target, path.join(dir, TREE));
    const errors = denyCheck(path.join(dir, TREE), manifest);
    if (errors.length > 0) reportDenied(target.id, errors);
    fs.writeFileSync(path.join(dir, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    log(
      `Prepared ${target.id} for ${target.repo}: ${manifest.allow.length} files passed the deny check.`,
    );
    prepared.push(manifest);
  }
  return prepared;
}

// Git runs with no user or system configuration, so a hook path, a signing rule or a credential
// helper on the machine cannot change what is committed or where it goes. The token reaches Git
// as an environment-supplied header, never on a command line or in a remote URL.
function gitEnv(token) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
  );
  env.GIT_CONFIG_NOSYSTEM = '1';
  env.GIT_CONFIG_GLOBAL = os.devNull;
  env.GIT_TERMINAL_PROMPT = '0';
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
    env.GIT_CONFIG_COUNT = '1';
    env.GIT_CONFIG_KEY_0 = 'http.https://github.com/.extraheader';
    env.GIT_CONFIG_VALUE_0 = `AUTHORIZATION: basic ${basic}`;
  }
  return env;
}

function git(cwd, env, args, options = {}) {
  return execFileSync('git', args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

function emptyExceptGit(dir) {
  for (const entry of fs.readdirSync(dir)) {
    if (entry !== '.git') fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
  }
}

/**
 * Pushes one prepared target. `remoteRoot` replaces github.com with a local folder of bare
 * repositories; tests use it, the workflow never passes it.
 */
export function pushTarget({
  preparedDir,
  manifest,
  release,
  token,
  remoteRoot,
  log = console.log,
}) {
  if (manifest.pendingOwnerApproval.length > 0) {
    fail(
      `${manifest.target} is waiting for the owner to approve ${manifest.pendingOwnerApproval.join(', ')}. ` +
        'Empty pendingOwnerApproval in scripts/public-export/targets.json once they are approved.',
    );
  }
  let remote;
  if (remoteRoot) {
    remote = path.join(remoteRoot, `${manifest.repo}.git`);
  } else {
    if (!token) {
      fail(
        `${TOKEN_ENV} is not set. Add it as a secret of the public-repos environment ` +
          '(docs/runbooks/public-front-repo.md).',
      );
    }
    remote = `https://github.com/${manifest.repo}.git`;
  }

  const env = gitEnv(remoteRoot ? null : token);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), `public-export-${manifest.target}-`));
  try {
    git(work, env, ['init', '--quiet', `--initial-branch=${manifest.branch}`]);
    git(work, env, ['remote', 'add', 'origin', remote]);
    const heads = git(work, env, ['ls-remote', '--heads', 'origin', manifest.branch]).trim();
    if (heads) {
      git(work, env, ['fetch', '--quiet', '--depth', '1', 'origin', manifest.branch]);
      git(work, env, ['checkout', '--quiet', '-B', manifest.branch, 'FETCH_HEAD']);
    }

    emptyExceptGit(work);
    fs.cpSync(path.join(preparedDir, TREE), work, { recursive: true });

    const errors = denyCheck(work, manifest);
    if (errors.length > 0) reportDenied(manifest.target, errors);

    git(work, env, ['add', '--all', '.']);
    const changed = git(work, env, ['status', '--porcelain']).trim();
    if (!changed) {
      log(`${manifest.repo} already matches the export; nothing to push.`);
      return { pushed: false };
    }
    git(work, env, [
      '-c',
      `user.name=${BOT_NAME}`,
      '-c',
      `user.email=${BOT_EMAIL}`,
      '-c',
      'commit.gpgsign=false',
      'commit',
      '--quiet',
      '--no-verify',
      '-m',
      `Publish ${release}`,
      '-m',
      'Exported one way by the public export workflow. Changes made here directly are not kept.',
    ]);
    git(work, env, ['push', '--quiet', 'origin', `HEAD:refs/heads/${manifest.branch}`]);
    log(`Pushed ${release} to ${manifest.repo} (${manifest.branch}).`);
    return { pushed: true };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export function push({ fromDir, release, token, remoteRoot, log = console.log }) {
  if (!RELEASE_NAME.test(String(release ?? ''))) {
    fail(`Release name ${JSON.stringify(release)} must match ${RELEASE_NAME}.`);
  }
  if (!fs.existsSync(fromDir)) fail(`${fromDir} does not exist; run prepare first.`);
  const ids = fs
    .readdirSync(fromDir)
    .filter((id) => fs.existsSync(path.join(fromDir, id, MANIFEST)))
    .sort();
  if (ids.length === 0) fail(`${fromDir} holds no prepared target; run prepare first.`);
  return ids.map((id) => {
    const preparedDir = path.join(fromDir, id);
    const manifest = JSON.parse(fs.readFileSync(path.join(preparedDir, MANIFEST), 'utf8'));
    return pushTarget({ preparedDir, manifest, release, token, remoteRoot, log });
  });
}

function option(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

async function main(argv) {
  const [command, ...args] = argv;
  if (command === 'prepare') {
    const outDir = option(args, '--out');
    if (!outDir) fail('Usage: publish.mjs prepare --out <dir>');
    await prepare({ outDir: path.resolve(outDir) });
    return;
  }
  if (command === 'push') {
    const fromDir = option(args, '--from');
    if (!fromDir) fail('Usage: publish.mjs push --from <dir> --release <name>');
    push({
      fromDir: path.resolve(fromDir),
      release: option(args, '--release'),
      token: process.env[TOKEN_ENV],
    });
    return;
  }
  fail('Usage: publish.mjs prepare --out <dir> | push --from <dir> --release <name>');
}

if (path.resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.expected ? error.message : error);
    process.exit(1);
  });
}
