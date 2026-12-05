#!/usr/bin/env node
// Runs one heavy command (a build, a suite, typecheck:all, cargo test or clippy, the guard chain)
// in an E2B sandbox instead of on this machine (docs/development/remote-jobs.md, "One command in a
// sandbox"). The sandbox gets the worktree's HEAD plus its uncommitted changes to tracked files,
// never untracked files, .env files, .vercel or node_modules. The key comes from
// E2B_DEV_API_KEY only and stays in this process. The pure parts are exported for
// scripts/dev/remote-job.test.mjs; the E2B SDK is imported only when a sandbox is really started.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  HOBBY_SANDBOX_MAX_MS,
  REPO_DIR,
  SANDBOX_CPUS,
  SANDBOX_MARGIN_MS,
  SANDBOX_MEMORY_MB,
  TEMPLATE_NAME,
  TEMPLATE_STATE_FILE,
  cacheRoot,
  envNumber,
  git,
  repoRoot,
  runnerLimits,
} from '../remote-ci/config.mjs';

export const PURPOSE = 'agi-remote-job';
export const KEY_VARIABLE = 'E2B_DEV_API_KEY';
// At most two sandboxes at once for these jobs; AGI_REMOTE_JOB_MAX can only lower it.
export const MAX_SANDBOXES = 2;
// Hobby sandboxes live at most an hour; the job gets 55 minutes and the sandbox a little more,
// so this runner, not E2B, ends a slow job and still records it.
export const MAX_TIMEOUT_MINUTES = 55;
export const DEFAULT_MONTHLY_VCPU_HOURS = 300;
export const EXIT_RUNNER = 125;
export const EXIT_TIMEOUT = 124;
// What a writer killed by SIGPIPE exits with: the reader (`| head`) went away.
export const EXIT_OUTPUT_CLOSED = 141;
// The sandbox applies the patch to its index too, so staged renames, deletions and additions
// look the same to `git ls-files` there as here.
export const PATCH_APPLY_ARGS = ['apply', '--index', '--binary', '--whitespace=nowarn'];
const KILL_TIMEOUT_MS = 30_000;
// How long an interrupted runner waits for a sandbox still being created before it gives up
// and points to --cleanup.
const CREATE_WAIT_MS = 60_000;
const WORK_DIR = '/tmp/agi-job';
const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|PRIVATE)/i;

const HELP = `Usage: scripts/dev/remote-job.sh [options] [--] <command...>
Runs <command...> at the repository root of an E2B sandbox holding this worktree's HEAD
plus its uncommitted changes to tracked files, streams its output and exits with its code.

  --dry-run              print the plan as JSON without calling E2B (no key needed)
  --timeout-minutes <n>  per-run limit (default and cap ${MAX_TIMEOUT_MINUTES}; AGI_REMOTE_JOB_TIMEOUT_MINUTES)
  --usage                print this month's use from the local ledger
  --cleanup              kill running sandboxes tagged ${PURPOSE}, and no others
  -h, --help             this text

Caps: at most ${MAX_SANDBOXES} sandboxes at once (AGI_REMOTE_JOB_MAX may lower it) and a monthly
vCPU-hour budget (AGI_REMOTE_JOB_MONTHLY_VCPU_HOURS, default ${DEFAULT_MONTHLY_VCPU_HOURS}, 0 disables).
A run that would pass a cap is refused, not queued. Key: ${KEY_VARIABLE}.
Exit codes: the command's own, ${EXIT_TIMEOUT} on timeout, ${EXIT_RUNNER} when the runner refused or failed,
${EXIT_OUTPUT_CLOSED} when its output was closed (piped into head), 128+n on signal n.`;

export function parseArgs(argv) {
  const options = { dryRun: false, usage: false, cleanup: false, help: false, command: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') {
      options.command = argv.slice(index + 1);
      break;
    }
    if (!arg.startsWith('-')) {
      options.command = argv.slice(index);
      break;
    }
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--usage') options.usage = true;
    else if (arg === '--cleanup') options.cleanup = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--timeout-minutes') {
      const next = argv[index + 1];
      if (next === undefined) throw new Error('--timeout-minutes needs a value');
      options.timeoutMinutes = positiveNumber('--timeout-minutes', next);
      index += 1;
    } else throw new Error(`Unknown option ${arg} (put the command after --)`);
  }
  if (!options.help && !options.usage && !options.cleanup && options.command.length === 0) {
    throw new Error(
      'remote-job needs a command, for example: scripts/dev/remote-job.sh pnpm typecheck:all',
    );
  }
  return options;
}

function positiveNumber(name, raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0)
    throw new Error(`${name} must be a positive number, got ${JSON.stringify(raw)}`);
  return value;
}

export function jobLimits(environment = process.env, options = {}) {
  const team = runnerLimits(environment);
  const requestedMax = envNumber('AGI_REMOTE_JOB_MAX', MAX_SANDBOXES, environment);
  const requestedTimeout =
    options.timeoutMinutes ??
    envNumber('AGI_REMOTE_JOB_TIMEOUT_MINUTES', MAX_TIMEOUT_MINUTES, environment);
  if (!(requestedTimeout > 0)) throw new Error('The per-run timeout must be more than 0 minutes');
  const timeoutMinutes = Math.min(MAX_TIMEOUT_MINUTES, requestedTimeout);
  return {
    maxSandboxes: Math.max(1, Math.min(MAX_SANDBOXES, Math.floor(requestedMax))),
    timeoutMinutes,
    sandboxTimeoutMs: Math.min(HOBBY_SANDBOX_MAX_MS, timeoutMinutes * 60_000 + SANDBOX_MARGIN_MS),
    monthlyVcpuHours: envNumber(
      'AGI_REMOTE_JOB_MONTHLY_VCPU_HOURS',
      DEFAULT_MONTHLY_VCPU_HOURS,
      environment,
    ),
    teamLimit: team.teamLimit,
    reserve: team.reserve,
    swapGiB: team.swapGiB,
  };
}

/** The dev key, from its own variable only; never the product key, never a file. */
export function readDevApiKey(environment = process.env) {
  const value = (environment[KEY_VARIABLE] ?? '').trim();
  return value || null;
}

const SECRET_DIRS = new Set(['.vercel', 'node_modules', '.playwright-cli']);

/**
 * True for a path that must never leave this machine: any .env file other than a tracked
 * `*.example` template (those are public on main), anything under .vercel, node_modules or
 * .playwright-cli, private keys, and the credential files .gitignore names. Paths .gitignore
 * ignores are held back as well (ignoredPaths); this list still holds if .gitignore is edited.
 */
export function isSecretPath(file) {
  const parts = file.split('/');
  if (parts.some((part) => SECRET_DIRS.has(part))) return true;
  const base = parts.at(-1) ?? '';
  if (/^\.env/.test(base) && !/\.example$/.test(base)) return true;
  if (/^(\.netrc|id_rsa|id_ecdsa|id_ed25519)(\.|$)/.test(base) && !base.endsWith('.pub'))
    return true;
  if (/^(\.mcp\.json|\.sentryclirc|\.neon|\.neon\.env.*|\.neon\.local.*|tauri-signing)$/.test(base))
    return true;
  return /\.(pem|p12|pfx|key)$/.test(base);
}

/**
 * The paths among `paths` that .gitignore ignores, asked of git itself so .gitignore stays the
 * one list. A tracked file that is also ignored was force-added, which is how secrets get in.
 */
export function ignoredPaths(root, allPaths) {
  const paths = allPaths.filter(Boolean);
  if (!paths.length) return new Set();
  const result = spawnSync('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
    cwd: root,
    input: `${paths.join('\0')}\0`,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  // Exit 1 means nothing matched; anything else but 0 is a failure, and failing closed refuses.
  if (result.status === 1) return new Set();
  if (result.status !== 0)
    throw new Error(`git check-ignore failed: ${String(result.stderr).trim()}`);
  return new Set(result.stdout.toString('utf8').split('\0').filter(Boolean));
}

/** Parse `git diff --name-status -z --no-renames` output. */
export function parseNameStatus(text) {
  const fields = text.split('\0');
  const entries = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    if (!fields[index]) break;
    entries.push({ status: fields[index], path: fields[index + 1] });
  }
  return entries;
}

/** Split uncommitted changes to tracked files into what is sent and what is held back. */
export function selectChanges(entries, ignored = new Set()) {
  const conflicted = entries.filter((entry) => entry.status.startsWith('U'));
  if (conflicted.length) {
    throw new Error(
      `Resolve the merge conflicts first: ${conflicted.map((entry) => entry.path).join(', ')}`,
    );
  }
  const include = [];
  const excluded = [];
  for (const entry of entries)
    (isSecretPath(entry.path) || ignored.has(entry.path) ? excluded : include).push(entry);
  return { include, excluded };
}

const C_ESCAPES = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 };

/** Read one C-quoted name as git writes it, starting at `start` (the opening quote). */
function readQuoted(text, start) {
  const bytes = [];
  for (let index = start + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') return { value: Buffer.from(bytes).toString('utf8'), end: index + 1 };
    if (char !== '\\') {
      bytes.push(...Buffer.from(char, 'utf8'));
      continue;
    }
    const next = text[index + 1];
    if (/[0-7]/.test(next ?? '')) {
      bytes.push(Number.parseInt(text.slice(index + 1, index + 4), 8));
      index += 3;
    } else if (next in C_ESCAPES) {
      bytes.push(C_ESCAPES[next]);
      index += 1;
    } else return null;
  }
  return null;
}

function headerPath(rest) {
  if (rest.startsWith('"')) {
    const first = readQuoted(rest, 0);
    if (!first || rest[first.end] !== ' ' || rest[first.end + 1] !== '"') return null;
    const second = readQuoted(rest, first.end + 1);
    if (!second || second.end !== rest.length) return null;
    if (!first.value.startsWith('a/') || !second.value.startsWith('b/')) return null;
    const name = first.value.slice(2);
    return second.value.slice(2) === name ? name : null;
  }
  // `a/NAME b/NAME`: with --no-renames both names are the same, so the length fixes the split
  // even when NAME holds " b/".
  const length = (rest.length - 5) / 2;
  if (!Number.isInteger(length) || length < 1) return null;
  const name = rest.slice(2, 2 + length);
  return rest === `a/${name} b/${name}` ? name : null;
}

/**
 * The paths a patch touches, read from its own headers, so the filter is checked on what is
 * sent. A header it cannot read refuses the patch instead of skipping it.
 */
export function patchPaths(patch) {
  const text = Buffer.isBuffer(patch) ? patch.toString('utf8') : patch;
  const found = new Set();
  for (const match of text.matchAll(/^diff --git (.*)$/gm)) {
    const name = headerPath(match[1]);
    if (name === null) throw new Error(`cannot read the path in patch header: ${match[0]}`);
    found.add(name);
  }
  return [...found];
}

export function shellQuote(value) {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(value)
    ? value
    : `'${String(value).replace(/'/g, "'\\''")}'`;
}

/** Refuse a command that would put a secret in the sandbox or the usage ledger. */
export function assertSafeCommand(command, apiKey) {
  for (const arg of command) {
    if (apiKey && apiKey.length >= 8 && arg.includes(apiKey))
      throw new Error('Refusing to send the E2B key to a sandbox');
    const assignment = arg.match(/^([A-Za-z_][A-Za-z0-9_]*)=/);
    if (assignment && (SECRET_NAME.test(assignment[1]) || /^E2B_/.test(assignment[1]))) {
      throw new Error(`Refusing to send ${assignment[1]} to a sandbox; secrets never go there`);
    }
  }
}

// ---- concurrency slots: one directory per sandbox, created atomically ----

function slotOwnerAlive(owner, now, isAlive) {
  if (!owner || !Number.isInteger(owner.pid)) return false;
  if (Number.isFinite(owner.expiresAt) && now > owner.expiresAt) return false;
  return isAlive(owner.pid);
}

export function processAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * Take one of `max` slots under `dir`. mkdir is atomic, so two runners never get the same
 * slot. A slot whose owner died or outlived its sandbox is reclaimed. Returns null when all
 * slots are held: the caller refuses instead of waiting.
 */
export function acquireSlot(
  dir,
  max,
  { pid = process.pid, expiresAt, now = Date.now(), isAlive = processAlive } = {},
) {
  fs.mkdirSync(dir, { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    for (let index = 1; index <= max; index += 1) {
      const slot = path.join(dir, `slot-${index}`);
      try {
        fs.mkdirSync(slot);
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error;
        if (attempt === 0) continue;
        let owner = null;
        try {
          owner = JSON.parse(fs.readFileSync(path.join(slot, 'owner.json'), 'utf8'));
        } catch {
          // A slot without a readable owner is being written now, is mid-reclaim by another
          // runner (removed and not yet recreated), or was abandoned; only an old one is
          // reclaimed.
          const age = slotAge(slot, now);
          if (age === null || age < 60_000) continue;
        }
        if (owner && slotOwnerAlive(owner, now, isAlive)) continue;
        if (!reclaim(slot, now, isAlive)) continue;
      }
      fs.writeFileSync(
        path.join(slot, 'owner.json'),
        JSON.stringify({ pid, startedAt: now, expiresAt }),
      );
      return slot;
    }
  }
  return null;
}

/** Milliseconds since `slot` last changed, or null when another runner has just removed it. */
function slotAge(slot, now) {
  try {
    return now - fs.statSync(slot).mtimeMs;
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

/**
 * Reclaim a dead slot under its own mkdir lock, re-reading the owner inside the lock, so two
 * runners that both saw the dead owner cannot both recreate the slot.
 */
function reclaim(slot, now, isAlive) {
  const lock = `${slot}.reclaim`;
  try {
    fs.mkdirSync(lock);
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error;
    // A reclaim lock left by a runner that died mid-reclaim is cleared for the next attempt.
    try {
      if (now - fs.statSync(lock).mtimeMs > 60_000)
        fs.rmSync(lock, { recursive: true, force: true });
    } catch {
      // Gone already.
    }
    return false;
  }
  try {
    let owner = null;
    try {
      owner = JSON.parse(fs.readFileSync(path.join(slot, 'owner.json'), 'utf8'));
    } catch {
      const age = slotAge(slot, now);
      if (age !== null && age < 60_000) return false;
    }
    if (owner && slotOwnerAlive(owner, now, isAlive)) return false;
    fs.rmSync(slot, { recursive: true, force: true });
    try {
      fs.mkdirSync(slot);
      return true;
    } catch {
      return false;
    }
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}

/**
 * Free `slot` only while this process still owns it: a runner that outlived its expiry (a
 * sleeping laptop) may find its slot reclaimed by another runner, whose slot it must not free.
 */
export function releaseSlot(slot, { pid = process.pid } = {}) {
  if (!slot) return;
  let owner;
  try {
    owner = JSON.parse(fs.readFileSync(path.join(slot, 'owner.json'), 'utf8'));
  } catch {
    return;
  }
  if (owner?.pid === pid) fs.rmSync(slot, { recursive: true, force: true });
}

export function slotsInUse(dir, { now = Date.now(), isAlive = processAlive } = {}) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const name of fs.readdirSync(dir)) {
    try {
      const owner = JSON.parse(fs.readFileSync(path.join(dir, name, 'owner.json'), 'utf8'));
      if (slotOwnerAlive(owner, now, isAlive)) count += 1;
    } catch {
      // Unreadable slots are not counted; acquireSlot reclaims them.
    }
  }
  return count;
}

// ---- usage ledger: start and end lines, no secrets ----

export function jobsDir() {
  return path.join(cacheRoot(), 'jobs');
}

export function ledgerFile(dir = jobsDir()) {
  return path.join(dir, 'usage.jsonl');
}

export function appendLedger(file, entry) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

/**
 * This UTC month's use. A run with a start line and no end line (a killed runner) counts its
 * whole sandbox timeout, because E2B bills it until that timeout ends it.
 */
export function monthUsage(file, now = new Date()) {
  const month = now.toISOString().slice(0, 7);
  const starts = new Map();
  const ends = new Map();
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        continue;
      }
      if (String(entry.at ?? '').slice(0, 7) !== month) continue;
      if (entry.event === 'start') starts.set(entry.run, entry);
      if (entry.event === 'end') ends.set(entry.run, entry);
    }
  }
  let vcpuSeconds = 0;
  let gibSeconds = 0;
  let unfinished = 0;
  for (const [run, start] of starts) {
    const end = ends.get(run);
    if (end) {
      vcpuSeconds += Number(end.vcpuSeconds) || 0;
      gibSeconds += Number(end.gibSeconds) || 0;
    } else {
      unfinished += 1;
      vcpuSeconds += Number(start.maxVcpuSeconds) || 0;
      gibSeconds += Number(start.maxGibSeconds) || 0;
    }
  }
  for (const [run, end] of ends) {
    if (starts.has(run)) continue;
    vcpuSeconds += Number(end.vcpuSeconds) || 0;
    gibSeconds += Number(end.gibSeconds) || 0;
  }
  return {
    month,
    runs: new Set([...starts.keys(), ...ends.keys()]).size,
    unfinished,
    vcpuSeconds,
    gibSeconds,
  };
}

// ---- the plan: what would be sent, computed from git without calling E2B ----

function originMainRef(root) {
  try {
    git(['rev-parse', '--verify', '-q', 'refs/remotes/origin/main'], { cwd: root });
    return 'refs/remotes/origin/main';
  } catch {
    return null;
  }
}

/** Every path whose object the git bundle carries: the objects HEAD reaches and the base does not. */
function committedDelta(root, sha, base) {
  const range = base ? [sha, `^${base}`] : [sha];
  const ahead = Number(git(['rev-list', '--count', ...range], { cwd: root }).trim());
  if (!ahead) return { ahead, paths: [] };
  const out = git(['rev-list', '--objects', ...range], { cwd: root });
  const paths = new Set();
  for (const line of out.split('\n')) {
    const space = line.indexOf(' ');
    if (space > 0) paths.add(line.slice(space + 1));
  }
  return { ahead, paths: [...paths] };
}

/** Uncommitted changes to tracked files, relative to `sha`, split as selectChanges does. */
export function uncommittedChanges(root, sha) {
  const entries = parseNameStatus(
    git(['diff', sha, '--name-status', '-z', '--no-renames', '--no-relative'], { cwd: root }),
  );
  return selectChanges(
    entries,
    ignoredPaths(
      root,
      entries.map((entry) => entry.path),
    ),
  );
}

export function buildPlan({ root, options, environment = process.env, now = new Date() }) {
  const sha = git(['rev-parse', '--verify', 'HEAD^{commit}'], { cwd: root }).trim();
  const base = originMainRef(root);
  const delta = committedDelta(root, sha, base);
  const ignoredCommitted = ignoredPaths(root, delta.paths);
  const committedSecrets = delta.paths.filter(
    (file) => isSecretPath(file) || ignoredCommitted.has(file),
  );
  const { include, excluded } = uncommittedChanges(root, sha);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root })
    .split('\0')
    .filter(Boolean).length;
  const limits = jobLimits(environment, options);
  const dir = jobsDir();
  const usage = monthUsage(ledgerFile(dir), now);
  const refusals = [];
  if (committedSecrets.length) {
    refusals.push(
      `commits not on origin/main touch files that never leave this machine or that .gitignore ignores (${committedSecrets.join(', ')}); they would ride in the git bundle`,
    );
  }
  if (limits.monthlyVcpuHours > 0 && usage.vcpuSeconds / 3600 >= limits.monthlyVcpuHours) {
    refusals.push(
      `this month's use is ${(usage.vcpuSeconds / 3600).toFixed(1)} vCPU-hours, at or past AGI_REMOTE_JOB_MONTHLY_VCPU_HOURS=${limits.monthlyVcpuHours}`,
    );
  }
  const inUse = slotsInUse(path.join(dir, 'slots'));
  if (inUse >= limits.maxSandboxes)
    refusals.push(
      `${inUse} of ${limits.maxSandboxes} remote jobs are already running on this machine`,
    );
  return {
    commit: sha,
    base: base ?? '(no origin/main; the whole history is bundled)',
    commitsAhead: delta.ahead,
    uncommitted: {
      sent: include.map((entry) => `${entry.status} ${entry.path}`),
      heldBack: excluded.map((entry) => entry.path),
    },
    untrackedNotSent: untracked,
    command: options.command.map(shellQuote).join(' '),
    template: TEMPLATE_NAME,
    limits,
    keySet: Boolean(readDevApiKey(environment)),
    month: { ...usage, vcpuHours: Number((usage.vcpuSeconds / 3600).toFixed(2)) },
    refusals,
  };
}

// ---- the E2B side ----

function stamp() {
  return new Date().toISOString().slice(11, 19);
}

// A stream whose reader went away is not written to again: the cleanup must still run.
const outputOpen = { stdout: true, stderr: true };

function write(stream, chunk) {
  if (!outputOpen[stream]) return;
  try {
    process[stream].write(chunk);
  } catch {
    outputOpen[stream] = false;
  }
}

function say(text) {
  write('stderr', `${stamp()} [remote-job] ${text}\n`);
}

function makeBundle(root, sha, base, runId) {
  const ref = `refs/agi-remote-job/${runId}`;
  const file = path.join(jobsDir(), 'runs', runId, 'commits.bundle');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  git(['update-ref', ref, sha], { cwd: root });
  try {
    git(['bundle', 'create', file, ref, ...(base ? [`^${base}`] : [])], { cwd: root });
  } finally {
    git(['update-ref', '-d', ref], { cwd: root });
  }
  return { file, ref };
}

/**
 * The working tree against `base` (the commit the sandbox checks out) as a binary patch,
 * returned as bytes so content that is not UTF-8 arrives unchanged. The prefixes, quoting
 * and diff drivers are pinned so no local git config changes what patchPaths reads.
 */
export function makePatch(root, excluded, base = 'HEAD') {
  const args = [
    '-c',
    'core.quotepath=off',
    'diff',
    base,
    '--binary',
    '--no-renames',
    '--no-relative',
    '--no-ext-diff',
    '--no-textconv',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    '--',
    ':/',
  ];
  for (const entry of excluded) args.push(`:(exclude,literal,top)${entry.path}`);
  const patch = git(args, { cwd: root, encoding: 'buffer' });
  const touched = patchPaths(patch);
  const ignored = ignoredPaths(root, touched);
  const leaked = touched.filter((file) => isSecretPath(file) || ignored.has(file));
  if (leaked.length)
    throw new Error(`The patch still touches ${leaked.join(', ')}; refusing to send it`);
  return patch;
}

function prepareScript({ sha, bundle, hasPatch, swapGiB }) {
  return [
    'set -euo pipefail',
    `cd ${REPO_DIR}`,
    "git fetch -q origin '+refs/heads/main:refs/remotes/origin/main'",
    bundle
      ? `git fetch -q ${WORK_DIR}/commits.bundle '+${bundle.ref}:refs/agi-remote-job/run'`
      : 'true',
    `git -c advice.detachedHead=false checkout -q --force --detach ${sha}`,
    'git clean -ffdxq -e node_modules',
    hasPatch ? `git ${PATCH_APPLY_ARGS.join(' ')} ${WORK_DIR}/worktree.patch` : 'true',
    `expected=$(node -p 'require("${TEMPLATE_STATE_FILE}").lockfileSha256')`,
    'actual=$(sha256sum pnpm-lock.yaml | cut -d" " -f1)',
    // Same rule as the CI mirror: a different lockfile gets a fresh tree from the warm store,
    // because installing over the template's tree once left a patched package unpatched.
    'if [ "$expected" != "$actual" ]; then echo "pnpm-lock.yaml differs from the template; installing with --frozen-lockfile"; find . -name node_modules -type d -prune -exec rm -rf {} +; pnpm install --frozen-lockfile --prefer-offline --reporter=append-only | tail -5; fi',
    `if [ ${swapGiB} -gt 0 ] && ! swapon --show | grep -q /swapfile; then sudo fallocate -l ${swapGiB}G /swapfile && sudo chmod 600 /swapfile && sudo mkswap -q /swapfile && sudo swapon /swapfile; fi`,
    'git log -1 --format="at %H %s"',
  ].join('\n');
}

async function listOwn(Sandbox, apiKey, state = ['running', 'paused']) {
  const paginator = Sandbox.list({ apiKey, query: { metadata: { purpose: PURPOSE }, state } });
  const found = [];
  while (paginator.hasNext) found.push(...(await paginator.nextItems()));
  return found.filter((info) => info.metadata?.purpose === PURPOSE);
}

async function countRunning(Sandbox, apiKey) {
  const paginator = Sandbox.list({ apiKey, query: { state: ['running'] } });
  let count = 0;
  while (paginator.hasNext) count += (await paginator.nextItems()).length;
  return count;
}

function noKeyMessage() {
  return [
    `${KEY_VARIABLE} is not set. This runner uses its own E2B key, never the product's.`,
    'Founder step: in the E2B console (console.e2b.dev, Keys tab), create a key in the project that holds',
    `the agi-remote-ci template, name it for laptop dev jobs, and export it as ${KEY_VARIABLE} from your`,
    'shell profile or password manager, never from the repository or an .env file in it.',
    'Deleting that key in the console stops every remote job. See docs/development/remote-jobs.md.',
  ].join('\n');
}

/**
 * Start the sandbox, run the command and always kill it. `deps` replaces the E2B SDK and the
 * sandbox helpers in tests; by default they are imported here, so a dry run never loads them.
 */
export async function runRemote(root, options, { environment = process.env, deps = null } = {}) {
  const plan = buildPlan({ root, options, environment });
  if (plan.refusals.length) throw new Error(`Refusing to start: ${plan.refusals.join('; ')}`);
  const apiKey = readDevApiKey(environment);
  if (!apiKey) throw new Error(noKeyMessage());
  assertSafeCommand(options.command, apiKey);
  const { limits } = plan;
  const { Sandbox, exec, runDetached } = deps ?? {
    ...(await import('e2b')),
    ...(await import('../remote-ci/sandbox.mjs')),
  };

  const own = await listOwn(Sandbox, apiKey, ['running']);
  if (own.length >= limits.maxSandboxes) {
    throw new Error(
      `Refusing to start: ${own.length} ${PURPOSE} sandboxes already run on this key (cap ${limits.maxSandboxes}); scripts/dev/remote-job.sh --cleanup kills strays`,
    );
  }
  const running = await countRunning(Sandbox, apiKey);
  if (running >= limits.teamLimit - limits.reserve) {
    throw new Error(
      `Refusing to start: the team runs ${running} sandboxes, and ${limits.reserve} of ${limits.teamLimit} stay free for the product`,
    );
  }

  const runId = `${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '')}-${plan.commit.slice(0, 8)}-${process.pid}`;
  const startedAt = Date.now();
  const slot = acquireSlot(path.join(jobsDir(), 'slots'), limits.maxSandboxes, {
    expiresAt: startedAt + limits.sandboxTimeoutMs,
  });
  if (!slot)
    throw new Error(
      `Refusing to start: ${limits.maxSandboxes} remote jobs already run on this machine`,
    );

  const base = originMainRef(root);
  const ledger = ledgerFile();
  const runDir = path.join(jobsDir(), 'runs', runId);
  const command = options.command.map(shellQuote).join(' ');
  let sandbox = null;
  let creating = null;
  let started = false;
  let cpus = SANDBOX_CPUS;
  let memoryMB = SANDBOX_MEMORY_MB;
  let aborting = null;
  let finishing = null;

  // Written as soon as the sandbox exists, so a runner killed at any later point still leaves
  // a start line the budget counts at the full timeout.
  const recordStart = (sandboxId = sandbox?.sandboxId) => {
    if (started || !sandboxId) return;
    started = true;
    appendLedger(ledger, {
      event: 'start',
      at: new Date(startedAt).toISOString(),
      run: runId,
      sandboxId,
      commit: plan.commit,
      command,
      timeoutMinutes: limits.timeoutMinutes,
      maxVcpuSeconds: Math.round((limits.sandboxTimeoutMs / 1000) * cpus),
      maxGibSeconds: Math.round(((limits.sandboxTimeoutMs / 1000) * memoryMB) / 1024),
    });
  };

  const settle = async (result, exitCode) => {
    // A signal during Sandbox.create: E2B still makes the sandbox, so wait for it and kill it.
    if (!sandbox && creating) {
      sandbox = await withTimeout(creating, CREATE_WAIT_MS).catch((error) => {
        if (/^no answer in/.test(error?.message ?? '')) {
          // No end line follows, so the budget counts this run at its full timeout.
          recordStart('unknown (still being created)');
          say(
            `the sandbox was still being created after ${CREATE_WAIT_MS / 1000}s and may exist; scripts/dev/remote-job.sh --cleanup kills it`,
          );
        }
        return null;
      });
    }
    if (sandbox) {
      recordStart();
      let killFailed = false;
      try {
        await withTimeout(Sandbox.kill(sandbox.sandboxId, { apiKey }), KILL_TIMEOUT_MS);
      } catch (error) {
        killFailed = true;
        say(
          `could not kill sandbox ${sandbox.sandboxId} (${error instanceof Error ? error.message : String(error)}); it ends at its own timeout, or run scripts/dev/remote-job.sh --cleanup`,
        );
      }
      // A sandbox that was not killed is billed until its own timeout ends it.
      const seconds =
        (killFailed
          ? limits.sandboxTimeoutMs
          : Math.min(Date.now() - startedAt, limits.sandboxTimeoutMs)) / 1000;
      appendLedger(ledger, {
        event: 'end',
        at: new Date().toISOString(),
        run: runId,
        sandboxId: sandbox.sandboxId,
        result,
        exitCode,
        ...(killFailed ? { killFailed: true } : {}),
        seconds: Math.round(seconds),
        vcpuSeconds: Math.round(seconds * cpus),
        gibSeconds: Math.round((seconds * memoryMB) / 1024),
      });
    }
    fs.rmSync(runDir, { recursive: true, force: true });
    releaseSlot(slot);
    for (const [target, event, handler] of handlers) target.off(event, handler);
  };
  // Every caller waits for the same cleanup; the first result and code are the ones recorded.
  const finish = (result, exitCode) => (finishing ??= settle(result, exitCode));

  // Leave through the cleanup on any interruption: a signal, the reader of our output going
  // away (`| head`), or an error nothing else caught.
  const abort = (result, code, message) => {
    if (aborting) {
      // Only a person pressing Ctrl-C again needs an answer; repeated errors stay quiet, so an
      // error from writing this line cannot feed itself.
      if (result === 'interrupted') say('still killing the sandbox');
      return;
    }
    aborting = { result, code };
    if (message) say(message);
    finish(result, code).finally(() => process.exit(code));
  };
  const outputClosed = (stream) => () => {
    outputOpen[stream] = false;
    abort('output-closed', EXIT_OUTPUT_CLOSED, `${stream} was closed: killing the sandbox`);
  };
  const crashed = (error) =>
    abort('error', EXIT_RUNNER, error instanceof Error ? error.message : String(error));
  const handlers = [
    ...[
      ['SIGINT', 130],
      ['SIGTERM', 143],
      ['SIGHUP', 129],
    ].map(([signal, code]) => [
      process,
      signal,
      () => abort('interrupted', code, `${signal}: killing the sandbox`),
    ]),
    [process.stdout, 'error', outputClosed('stdout')],
    [process.stderr, 'error', outputClosed('stderr')],
    [process, 'uncaughtException', crashed],
    [process, 'unhandledRejection', crashed],
    [process, 'exit', () => releaseSlot(slot)],
  ];
  // `on`, not `once`: a second Ctrl-C must not take the default action in the middle of the kill.
  for (const [target, event, handler] of handlers) target.on(event, handler);
  const outcome = (code) => aborting?.code ?? code;
  const stopIfAborting = () => {
    if (aborting) throw new Error(`stopped: ${aborting.result}`);
  };

  try {
    const bundle = plan.commitsAhead ? makeBundle(root, plan.commit, base, runId) : null;
    // Against the planned commit, not HEAD: another agent may commit in this worktree meanwhile.
    const { excluded } = uncommittedChanges(root, plan.commit);
    const patch = makePatch(root, excluded, plan.commit);
    if (patch.includes(apiKey))
      throw new Error('Refusing to send a patch that contains the E2B key');
    for (const file of excluded) say(`held back (never sent): ${file.path}`);
    if (plan.untrackedNotSent)
      say(`${plan.untrackedNotSent} untracked file(s) are not sent; git add them to include them`);

    stopIfAborting();
    const metadata = { purpose: PURPOSE, commit: plan.commit, run: runId };
    creating = Sandbox.create(TEMPLATE_NAME, {
      apiKey,
      metadata,
      timeoutMs: limits.sandboxTimeoutMs,
      allowInternetAccess: true,
    });
    sandbox = await creating;
    recordStart();
    stopIfAborting();
    try {
      const info = await sandbox.getInfo();
      cpus = info.cpuCount || cpus;
      memoryMB = info.memoryMB || memoryMB;
    } catch {
      // Sizing falls back to the template's build shape.
    }
    say(
      `sandbox ${sandbox.sandboxId} (${cpus} vCPU, ${memoryMB} MiB), limit ${limits.timeoutMinutes} min`,
    );

    await exec(sandbox, `mkdir -p ${WORK_DIR}`, { apiKey });
    if (bundle)
      await sandbox.files.write(`${WORK_DIR}/commits.bundle`, fs.readFileSync(bundle.file));
    if (patch.length) await sandbox.files.write(`${WORK_DIR}/worktree.patch`, patch);
    stopIfAborting();
    const deadline = startedAt + limits.timeoutMinutes * 60_000;
    const prepared = await runDetached(sandbox, {
      apiKey,
      script: prepareScript({
        sha: plan.commit,
        bundle,
        hasPatch: patch.length > 0,
        swapGiB: limits.swapGiB,
      }),
      file: `${WORK_DIR}/prepare.sh`,
      command: `bash ${WORK_DIR}/prepare.sh`,
      envs: {},
      deadline,
      onOutput: (chunk) => write('stderr', chunk),
    });
    if (prepared.exitCode !== 0) {
      await finish(prepared.timedOut ? 'timeout' : 'prepare-failed', prepared.exitCode);
      say(
        prepared.timedOut
          ? 'timed out while preparing the checkout'
          : `preparing the checkout failed (exit ${prepared.exitCode})`,
      );
      return outcome(prepared.timedOut ? EXIT_TIMEOUT : EXIT_RUNNER);
    }
    stopIfAborting();
    say(`running: ${command}`);
    const result = await runDetached(sandbox, {
      apiKey,
      script: `set -o pipefail\ncd ${REPO_DIR}\nexec ${command}\n`,
      file: `${WORK_DIR}/command.sh`,
      command: `bash ${WORK_DIR}/command.sh`,
      cwd: REPO_DIR,
      envs: {},
      deadline,
      onOutput: (chunk) => write('stdout', chunk),
    });
    const code = result.timedOut ? EXIT_TIMEOUT : result.exitCode;
    await finish(result.timedOut ? 'timeout' : code === 0 ? 'passed' : 'failed', code);
    say(
      result.timedOut
        ? `timed out after ${limits.timeoutMinutes} min`
        : `exit ${code} in ${Math.round((Date.now() - startedAt) / 1000)}s`,
    );
    return outcome(code);
  } catch (error) {
    // After an abort the process exits with the abort's code; this error is only its echo.
    if (aborting) {
      await finish(aborting.result, aborting.code);
      return aborting.code;
    }
    throw error;
  } finally {
    await finish('error', EXIT_RUNNER);
  }
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer in ${ms / 1000}s`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  const root = repoRoot();
  if (options.usage) {
    const usage = monthUsage(ledgerFile());
    const limits = jobLimits(process.env, options);
    console.log(
      `${usage.month}: ${usage.runs} run(s), ${(usage.vcpuSeconds / 3600).toFixed(2)} vCPU-hours, ${(usage.gibSeconds / 3600).toFixed(2)} GiB-hours` +
        `${usage.unfinished ? ` (${usage.unfinished} without an end line, counted at their full timeout)` : ''}; budget ${limits.monthlyVcpuHours || 'off'}; ledger ${ledgerFile()}`,
    );
    return 0;
  }
  if (options.cleanup) {
    const apiKey = readDevApiKey();
    if (!apiKey) throw new Error(noKeyMessage());
    const { Sandbox } = await import('e2b');
    const own = await listOwn(Sandbox, apiKey);
    for (const info of own) {
      await Sandbox.kill(info.sandboxId, { apiKey });
      say(`killed ${info.sandboxId} (run ${info.metadata?.run ?? '?'})`);
    }
    say(`cleanup: ${own.length} ${PURPOSE} sandbox(es) killed`);
    return 0;
  }
  if (options.dryRun) {
    console.log(JSON.stringify(buildPlan({ root, options }), null, 2));
    return 0;
  }
  return runRemote(root, options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      say(error instanceof Error ? error.message : String(error));
      process.exit(EXIT_RUNNER);
    },
  );
}
