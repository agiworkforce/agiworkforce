#!/usr/bin/env node
// Laptop proofs for CI test lanes.
//
// The owner accepted the laptop as the judge for a short list of test lanes:
// when this script ran a lane's exact CI job on a clean commit and it passed,
// CI may skip that lane for the same commit. This is the only writer of
// refs/notes/ci-proofs; scripts/production-deploy-scope.mjs only reads it.
//
// A proof's key binds: the lane id, the git blob id of every file the lane
// reads (its inputs in CI_LANES plus the inputs that change every lane), the
// job's own definition in the workflow (its YAML text and matrix entry), the
// lockfile's blob id, and the tool versions (node, and pnpm as pinned in
// package.json). Change any of them and the key no longer matches.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { GIT_MAX_BUFFER } from './lib/git-output.mjs';
import {
  CI_LANES,
  JS_TEST_LANES,
  isCiFullRunInput,
  jsTestShards,
} from './production-deploy-scope.mjs';

export const PROOF_NOTES_REF = 'refs/notes/ci-proofs';
// A note is unauthenticated: anyone who can push the notes ref, including a
// workflow with contents: write, could write one. So every proof carries an
// SSH signature in this namespace, and CI accepts only a signature from the
// principal in ALLOWED_SIGNERS_FILE (the public key the owner pushes with).
export const PROOF_NAMESPACE = 'agi-ci-proof';
export const PROOF_PRINCIPAL = 'agi-ci-proof-owner';
export const ALLOWED_SIGNERS_FILE = '.github/ci-proof-allowed-signers';
export const PROOF_WORKFLOW = 'ci.yml';
const PROOF_VERSION = 1;
export const PROOF_RUNNER_PATH = 'scripts/ci-lane-proof.mjs';

export function proofLanes() {
  return CI_LANES[PROOF_WORKFLOW].filter((lane) => lane.laptopProof);
}

// The YAML text of one job, cut by indentation so CI can hash it without a
// YAML parser (the scope job installs no dependencies).
export function jobDefinitionText(workflowText, jobId) {
  const lines = workflowText.split('\n');
  const start = lines.indexOf(`  ${jobId}:`);
  if (start === -1) throw new Error(`The workflow has no job ${jobId}`);
  let end = start + 1;
  while (
    end < lines.length &&
    !/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[end]) &&
    !/^\S/.test(lines[end])
  ) {
    end += 1;
  }
  return lines.slice(start, end).join('\n').trimEnd();
}

// The matrix entries a lane's proof must run: every shard of a test lane, or
// the job once.
export function laneMatrix(lane) {
  const tests = JS_TEST_LANES.find((entry) => entry.id === lane.id);
  return tests ? jsTestShards(tests).map((entry) => ({ ...entry, base: 'all' })) : [{}];
}

export function laneInputDigest(lane, workflow, tree) {
  const hash = createHash('sha256');
  for (const { path: file, blob } of [...tree].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    if (lane.inputs(file) || isCiFullRunInput(file, workflow)) hash.update(`${file}\0${blob}\n`);
  }
  return hash.digest('hex');
}

export function computeLaneKey({ lane, workflow = PROOF_WORKFLOW, tree, workflowText, tools }) {
  const lockfile = tree.find((entry) => entry.path === 'pnpm-lock.yaml');
  if (!lockfile) throw new Error('The tree has no pnpm-lock.yaml');
  // The runner decides which steps a proof ran, so a proof made by one version
  // of it is not a proof for another.
  const runner = tree.find((entry) => entry.path === PROOF_RUNNER_PATH);
  if (!runner) throw new Error(`The tree has no ${PROOF_RUNNER_PATH}`);
  if (!tools?.node || !tools?.pnpm) throw new Error('Tool versions are required');
  return createHash('sha256')
    .update(
      JSON.stringify({
        version: PROOF_VERSION,
        lane: lane.id,
        inputs: laneInputDigest(lane, workflow, tree),
        command: {
          job: jobDefinitionText(workflowText, lane.job),
          matrix: laneMatrix(lane),
        },
        lockfile: lockfile.blob,
        runner: runner.blob,
        tools: { node: tools.node, pnpm: tools.pnpm },
      }),
    )
    .digest('hex');
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

export function readTree(commit = 'HEAD', run = git) {
  return run(['ls-tree', '-r', '-z', '--full-tree', commit])
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [meta, file] = line.split('\t');
      const [, type, blob] = meta.split(' ');
      return { path: file, blob, type };
    })
    .filter((entry) => entry.type === 'blob' || entry.type === 'commit');
}

export function readWorkflowText(commit = 'HEAD', run = git) {
  return run(['show', `${commit}:.github/workflows/${PROOF_WORKFLOW}`]);
}

// pnpm is pinned by packageManager; the version that runs CI is that pin.
export function pinnedPnpm(packageJsonText) {
  const pin = JSON.parse(packageJsonText).packageManager ?? '';
  const match = /^pnpm@(\d+\.\d+\.\d+)$/.exec(pin);
  if (!match) throw new Error('package.json does not pin pnpm');
  return match[1];
}

export function parseProofNote(text) {
  let note;
  try {
    note = JSON.parse(text);
  } catch {
    return null;
  }
  if (note?.version !== PROOF_VERSION || typeof note.proofs !== 'object' || !note.proofs) {
    return null;
  }
  return note;
}

// The proof for `commit`, as written by `prove`. Fetches the notes ref first
// when asked. Every failure (no ref on the remote, no note, malformed note)
// returns null, and CI then runs the lane.
export function readProofNote(commit, { fetch = false, run = git } = {}) {
  try {
    if (fetch) {
      run(['fetch', '--no-tags', '--quiet', 'origin', `+${PROOF_NOTES_REF}:${PROOF_NOTES_REF}`]);
    }
    return parseProofNote(run(['notes', `--ref=${PROOF_NOTES_REF}`, 'show', commit]));
  } catch {
    return null;
  }
}

// The exact bytes a proof's signature covers.
export function proofPayload(laneId, proof) {
  return JSON.stringify({
    version: PROOF_VERSION,
    namespace: PROOF_NAMESPACE,
    lane: laneId,
    key: proof.key,
    commit: proof.commit,
    result: proof.result,
    at: proof.at,
  });
}

function withScratch(work) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-proof-signature-'));
  try {
    return work(scratch);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// ssh-keygen -Y verify against the given allowed_signers text. Any error,
// unknown signer, wrong namespace or bad signature is false.
export function verifyProofSignature({
  payload,
  signature,
  allowedSigners,
  keygen = 'ssh-keygen',
}) {
  if (typeof signature !== 'string' || !signature.includes('BEGIN SSH SIGNATURE')) return false;
  if (typeof allowedSigners !== 'string' || !allowedSigners.trim()) return false;
  return withScratch((scratch) => {
    const signers = path.join(scratch, 'allowed_signers');
    const signatureFile = path.join(scratch, 'proof.sig');
    fs.writeFileSync(signers, allowedSigners);
    fs.writeFileSync(signatureFile, signature);
    const result = spawnSync(
      keygen,
      [
        '-Y',
        'verify',
        '-f',
        signers,
        '-I',
        PROOF_PRINCIPAL,
        '-n',
        PROOF_NAMESPACE,
        '-s',
        signatureFile,
      ],
      { input: payload, encoding: 'utf8', timeout: 10000 },
    );
    return result.error === undefined && result.status === 0;
  });
}

// ssh-keygen -Y sign with the owner's key. Only the key's path is passed;
// ssh-keygen (or the SSH agent, for a .pub path) does the signing.
export function signProofPayload({ payload, keyFile, keygen = 'ssh-keygen' }) {
  return withScratch((scratch) => {
    const message = path.join(scratch, 'proof.json');
    fs.writeFileSync(message, payload);
    const result = spawnSync(
      keygen,
      ['-Y', 'sign', '-f', keyFile, '-n', PROOF_NAMESPACE, message],
      {
        stdio: ['inherit', 'inherit', 'inherit'],
        timeout: 120000,
      },
    );
    if (result.error || result.status !== 0) {
      throw new Error(`ssh-keygen could not sign the proof with ${keyFile}`);
    }
    return fs.readFileSync(`${message}.sig`, 'utf8');
  });
}

// What CI may conclude from a note: a lane is proven only when the note sits on
// the exact commit CI is judging, names that commit, recorded a pass, its key
// equals the key CI computed from the checked-out tree, and `verify` accepts
// its signature. Without a verifier nothing is proven.
export function provenLanes({ note, commit, keys, verify }) {
  const proven = new Map();
  if (!note || typeof verify !== 'function') return proven;
  for (const [laneId, key] of keys) {
    const proof = note.proofs[laneId];
    if (
      proof &&
      proof.result === 'pass' &&
      proof.commit === commit &&
      typeof proof.key === 'string' &&
      proof.key === key &&
      typeof proof.at === 'string' &&
      verify(proofPayload(laneId, proof), proof.signature) === true
    ) {
      proven.set(laneId, { at: proof.at });
    }
  }
  return proven;
}

// CI's side, called by the scope job: recompute each eligible lane's key from
// the checked-out tree and this runner's tools, fetch the notes ref, and keep
// only the proofs that match. `commit` is the commit the developer pushed (the
// pull request head on a pull request).
// `trustedRef` is where the allowed signers are read from: the target branch
// on a pull request, so a pull request cannot add its own signer.
export async function readLaneProofs(
  { workflow, lanes, commit, trustedRef = 'HEAD' },
  options = {},
) {
  if (workflow !== PROOF_WORKFLOW) return new Map();
  const run = options.git ?? git;
  let allowedSigners;
  try {
    allowedSigners = run(['show', `${trustedRef}:${ALLOWED_SIGNERS_FILE}`]);
  } catch {
    return new Map();
  }
  const tree = readTree('HEAD', run);
  const workflowText = readWorkflowText('HEAD', run);
  const tools = {
    node: options.nodeVersion ?? process.version,
    pnpm: pinnedPnpm(run(['show', 'HEAD:package.json'])),
  };
  const keys = new Map(
    lanes
      .filter((lane) => lane.laptopProof)
      .map((lane) => [lane.id, computeLaneKey({ lane, workflow, tree, workflowText, tools })]),
  );
  const note = readProofNote(commit, { fetch: options.fetch ?? true, run });
  const verify =
    options.verify ??
    ((payload, signature) => verifyProofSignature({ payload, signature, allowedSigners }));
  return provenLanes({ note, commit, keys, verify });
}

const EXPRESSION = /\$\{\{\s*([^}]+?)\s*\}\}/g;

function substitute(value, matrix) {
  return String(value).replace(EXPRESSION, (_, expression) => {
    const matrixKey = /^matrix\.(\w+)$/.exec(expression);
    if (matrixKey && matrixKey[1] in matrix) return String(matrix[matrixKey[1]]);
    if (/^needs\.scope\.outputs\.\w+_base$/.test(expression)) return 'all';
    throw new Error(`The proof runner cannot evaluate \${{ ${expression} }}`);
  });
}

// One matrix value compared with a quoted string or a whole number.
const MATRIX_EQUALS = /^matrix\.(\w+) == (?:'([^']*)'|(0|[1-9]\d*))$/;
const WHOLE_NUMBER = /^(?:0|[1-9]\d*)$/;
const ASCII = /^[\x20-\x7e]*$/;

// Reproduces Actions only where its rules are plain: two ASCII strings compare
// ignoring case, and a whole number compares with a string of the same digits.
// A key the entry lacks, a boolean or null value, and any other coercion
// (`'01'`, `1.0`, a padded string) is refused rather than guessed, because a
// clause read as false where Actions reads it as true would skip a step CI runs.
function clauseHolds([, key, quoted, digits], matrix) {
  if (!Object.hasOwn(matrix, key)) return undefined;
  const value = matrix[key];
  if (typeof value === 'string' && ASCII.test(value)) {
    if (quoted !== undefined) {
      return ASCII.test(quoted) ? value.toLowerCase() === quoted.toLowerCase() : undefined;
    }
    return WHOLE_NUMBER.test(value) ? value === digits : undefined;
  }
  if (Number.isSafeInteger(value) && value >= 0) {
    const literal = quoted ?? digits;
    return WHOLE_NUMBER.test(literal) ? String(value) === literal : undefined;
  }
  return undefined;
}

// Prepares memory on GitHub's small private machines, so a laptop never needs it.
const PRIVATE_HOSTED_RUNNER =
  "github.event.repository.private == true && runner.environment == 'github-hosted'";

function stepRuns(condition, matrix) {
  if (condition === undefined) return true;
  if (condition === PRIVATE_HOSTED_RUNNER) return false;
  // Only a conjunction of matrix comparisons is read; anything else, `||`,
  // parentheses or a quoted `&&` included, leaves a clause that does not match.
  const clauses = typeof condition === 'string' ? condition.split(' && ') : [];
  const verdicts = clauses.map((clause) => {
    const match = MATRIX_EQUALS.exec(clause);
    return match ? clauseHolds(match, matrix) : undefined;
  });
  if (verdicts.length > 0 && verdicts.every((verdict) => typeof verdict === 'boolean')) {
    return verdicts.every(Boolean);
  }
  throw new Error(`The proof runner cannot evaluate the condition ${condition}`);
}

const SETUP_ACTIONS = [
  'actions/checkout@',
  'actions/setup-node@',
  'pnpm/action-setup@',
  './.github/actions/prepare-runner-memory',
];

// Turns one job of the parsed workflow into the shell steps CI runs for one
// matrix entry. Any construct it cannot reproduce exactly is refused.
export function laneSteps(job, matrix) {
  const steps = [];
  for (const step of job.steps ?? []) {
    if (!stepRuns(step.if, matrix)) continue;
    if (step.uses) {
      if (!SETUP_ACTIONS.some((prefix) => step.uses.startsWith(prefix))) {
        throw new Error(`The proof runner cannot reproduce ${step.uses}`);
      }
      continue;
    }
    if (step['working-directory']) throw new Error('The proof runner does not change directory');
    const env = {};
    for (const [name, value] of Object.entries({
      ...(job.env ?? {}),
      ...(step.env ?? {}),
    })) {
      env[name] = substitute(value, matrix);
    }
    steps.push({
      name: step.name ?? step.run.split('\n')[0],
      script: step.run,
      shell: step.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail'] : ['-e'],
      env,
    });
  }
  return steps;
}

function readGithubEnv(file) {
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) values[line.slice(0, at)] = line.slice(at + 1);
  }
  return values;
}

function runSteps(steps, { cwd, environment, log }) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-proof-'));
  try {
    const githubEnv = path.join(scratch, 'github-env');
    fs.writeFileSync(githubEnv, '');
    let carried = {};
    for (const step of steps) {
      log(`proof step: ${step.name}`);
      const script = path.join(scratch, 'step.sh');
      fs.writeFileSync(script, step.script);
      const result = spawnSync('bash', [...step.shell, script], {
        cwd,
        stdio: 'inherit',
        env: {
          ...environment,
          ...carried,
          ...step.env,
          CI: 'true',
          GITHUB_ENV: githubEnv,
        },
      });
      if (result.status !== 0) return false;
      carried = { ...carried, ...readGithubEnv(githubEnv) };
    }
    return true;
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

// The key the owner signs with: AGI_CI_PROOF_SIGNING_KEY, else Git's SSH
// signing key, else the default ed25519 key. Only the path is used.
function signingKeyPath(run) {
  if (process.env.AGI_CI_PROOF_SIGNING_KEY) return process.env.AGI_CI_PROOF_SIGNING_KEY;
  try {
    const configured = run(['config', '--get', 'user.signingkey']).trim();
    if (configured) return configured.replace(/^~(?=\/)/, os.homedir());
  } catch {
    // not configured
  }
  return path.join(os.homedir(), '.ssh', 'id_ed25519');
}

function worktreeIsClean(run) {
  return run(['status', '--porcelain', '--untracked-files=normal']).trim() === '';
}

// Runs `laneId`'s CI job on HEAD and records a pass. Nothing is written unless
// every step exited 0 and the tree was clean and unchanged before and after.
export async function prove(laneId, options = {}) {
  const run = options.git ?? git;
  const log = options.log ?? ((message) => process.stderr.write(`${message}\n`));
  const lane = proofLanes().find((entry) => entry.id === laneId);
  if (!lane) {
    throw new Error(
      `${laneId} cannot be proven on the laptop; eligible: ${proofLanes()
        .map((entry) => entry.id)
        .join(', ')}`,
    );
  }
  if (!worktreeIsClean(run)) throw new Error('Commit or remove every change before proving a lane');
  const commit = run(['rev-parse', 'HEAD']).trim();
  const tree = readTree(commit, run);
  const workflowText = readWorkflowText(commit, run);
  const tools = {
    node: options.nodeVersion ?? process.version,
    pnpm: pinnedPnpm(run(['show', `${commit}:package.json`])),
  };
  const installedPnpm = (
    options.pnpmVersion ?? (() => execFileSync('pnpm', ['--version'], { encoding: 'utf8' }).trim())
  )();
  if (installedPnpm !== tools.pnpm) {
    throw new Error(`pnpm ${installedPnpm} is installed; package.json pins ${tools.pnpm}`);
  }
  const key = computeLaneKey({ lane, tree, workflowText, tools });
  const parse = options.parseYaml ?? (await import('yaml')).parse;
  const job = parse(workflowText).jobs[lane.job];
  const plan = laneMatrix(lane).map((matrix) => laneSteps(job, matrix));
  const execute = options.runSteps ?? runSteps;
  const cwd = run(['rev-parse', '--show-toplevel']).trim();
  for (const steps of plan) {
    if (!execute(steps, { cwd, environment: process.env, log })) {
      log(`${laneId} failed; no proof was written.`);
      return { proven: false };
    }
  }
  if (run(['rev-parse', 'HEAD']).trim() !== commit || !worktreeIsClean(run)) {
    throw new Error('HEAD or the worktree changed while the lane ran; no proof was written');
  }
  const note = readProofNote(commit, { run }) ?? {
    version: PROOF_VERSION,
    proofs: {},
  };
  const at = (options.now ?? (() => new Date()))().toISOString();
  const proof = { key, commit, result: 'pass', at };
  const payload = proofPayload(laneId, proof);
  const keyFile = options.signingKey ?? signingKeyPath(run);
  const signature = (options.sign ?? signProofPayload)({ payload, keyFile });
  // Refuse to write a proof CI would reject: the key must be the listed one.
  const allowedSigners = run(['show', `${commit}:${ALLOWED_SIGNERS_FILE}`]);
  const verify =
    options.verify ??
    ((message, signed) =>
      verifyProofSignature({ payload: message, signature: signed, allowedSigners }));
  if (!verify(payload, signature)) {
    throw new Error(
      `${keyFile} is not the signer in ${ALLOWED_SIGNERS_FILE}; no proof was written`,
    );
  }
  note.proofs[laneId] = { ...proof, signature };
  run(['notes', `--ref=${PROOF_NOTES_REF}`, 'add', '-f', '-m', JSON.stringify(note), commit]);
  log(`${laneId} passed at ${at}; proof recorded on ${commit.slice(0, 12)} in ${PROOF_NOTES_REF}.`);
  log(`Push it before the branch: git push origin ${PROOF_NOTES_REF}`);
  return { proven: true, key, at };
}

async function main() {
  const [command, laneId] = process.argv.slice(2);
  if (command !== 'prove' || !laneId) {
    throw new Error(
      `usage: pnpm ci:prove <lane>; lanes: ${proofLanes()
        .map((lane) => lane.id)
        .join(', ')}`,
    );
  }
  const { proven } = await prove(laneId);
  if (!proven) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
