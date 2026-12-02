// Shared settings for the remote CI runner (docs/development/remote-jobs.md).
// Toolchain versions are read from the repository's own pins, never restated here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const PURPOSE = 'agi-remote-ci';
export const TEMPLATE_NAME = 'agi-remote-ci';
export const SANDBOX_HOME = '/home/user';
export const REPO_DIR = `${SANDBOX_HOME}/repo`;
export const TEMPLATE_STATE_FILE = `${SANDBOX_HOME}/.agi-remote/template.json`;
// The sandbox shape. GitHub's public ubuntu runners have 4 vCPU, and test
// runners size their worker pools from the CPU count: with 8 vCPU in 8 GiB the
// pools doubled, memory ran out, and timing-sensitive tests failed that pass on
// GitHub. So the sandbox matches GitHub's CPU count, inside Hobby's 8 vCPU / 8
// GiB. The ledger multiplies wall time by these numbers.
export const SANDBOX_CPUS = 4;
export const SANDBOX_MEMORY_MB = 8192;
// Hobby sandboxes live at most one hour; a lane gets 55 minutes and the
// sandbox itself a little more so the runner, not E2B, ends a slow lane.
export const HOBBY_SANDBOX_MAX_MS = 60 * 60 * 1000;
export const SANDBOX_MARGIN_MS = 3 * 60 * 1000;
// Browsers baked into the template; a lane asking Playwright for any other is unsupported.
export const TEMPLATE_BROWSERS = ['chromium', 'chromium-headless-shell'];
// Ubuntu 24.04's python3.
export const TEMPLATE_PYTHON = '3.12';
// The service images the template can stand in for with its own Postgres.
export const TEMPLATE_POSTGRES_MAJOR = '16';
// System packages the template installs (apt). A lane step that apt-installs
// anything outside this list is unsupported, because the disk has no room for
// the desktop's GTK/WebKit stack.
export const TEMPLATE_APT_PACKAGES = [
  'build-essential',
  'ca-certificates',
  'curl',
  'file',
  'git',
  'jq',
  'libssl-dev',
  'pkg-config',
  'postgresql-16',
  'postgresql-16-pgvector',
  'postgresql-client-16',
  'python3',
  'python3-pip',
  'python3-venv',
  'sudo',
  'unzip',
  'wget',
  'xz-utils',
  'zip',
];

export function envNumber(name, fallback, environment = process.env) {
  const raw = environment[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative number, got ${JSON.stringify(raw)}`);
  }
  return value;
}

export function runnerLimits(environment = process.env) {
  return {
    teamLimit: envNumber('AGI_REMOTE_TEAM_LIMIT', 10, environment),
    reserve: envNumber('AGI_REMOTE_RESERVE', 4, environment),
    max: Math.max(1, envNumber('AGI_REMOTE_MAX', 6, environment)),
    laneTimeoutMinutes: Math.min(55, envNumber('AGI_REMOTE_LANE_TIMEOUT_MINUTES', 55, environment)),
    monthlyVcpuHours: envNumber('AGI_REMOTE_MONTHLY_VCPU_HOURS', 1500, environment),
    swapGiB: Math.floor(envNumber('AGI_REMOTE_SWAP_GIB', 8, environment)),
  };
}

export function cacheRoot() {
  return path.join(os.homedir(), '.cache', 'agi-remote');
}

export function git(args, options = {}) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
    ...options,
  });
}

export function repoRoot() {
  return git(['rev-parse', '--show-toplevel']).trim();
}

// The public HTTPS clone URL of origin; the template clones it anonymously.
export function originHttpsUrl(cwd = repoRoot()) {
  const raw = (
    process.env.AGI_REMOTE_REPO_URL || git(['remote', 'get-url', 'origin'], { cwd })
  ).trim();
  const ssh = raw.match(/^git@([^:]+):(.+?)(\.git)?$/);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}.git`;
  const https = raw.match(/^https:\/\/(?:[^@/]+@)?([^/]+)\/(.+?)(\.git)?$/);
  if (https) return `https://${https[1]}/${https[2]}.git`;
  throw new Error(`origin ${raw} is not a GitHub SSH or HTTPS URL`);
}

export function repositorySlug(url) {
  const match = url.match(/^https:\/\/[^/]+\/(.+?)\.git$/);
  return match ? match[1] : '';
}

// Toolchain pins, read from a given commit so a template refresh and a lane run
// agree with the tree they test.
export function toolchainPins(readFile) {
  const nvmrc = readFile('.nvmrc').trim();
  const manifest = JSON.parse(readFile('package.json'));
  const pnpm = String(manifest.packageManager || '').match(/^pnpm@(\d+\.\d+\.\d+)/)?.[1];
  const rust = readFile('rust-toolchain.toml').match(/^channel\s*=\s*"([^"]+)"/m)?.[1];
  const nodeMajor = nvmrc.match(/^v?(\d+)/)?.[1];
  if (!nodeMajor || !pnpm || !rust) {
    throw new Error(
      'Could not read the Node, pnpm and Rust pins from .nvmrc, package.json and rust-toolchain.toml',
    );
  }
  return { nodeMajor, pnpm, rust };
}

/**
 * The E2B key, read in this process only. It comes from E2B_API_KEY in the
 * environment or from that one line of the main checkout's .env.local. It is
 * returned to the caller, which passes it to the SDK as `apiKey`; it is never
 * placed in process.env, a sandbox environment, a file or a log.
 */
export function readApiKey(environment = process.env, cwd = undefined) {
  if (environment.E2B_API_KEY) return environment.E2B_API_KEY.trim();
  let common;
  try {
    common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd }).trim();
  } catch {
    return null;
  }
  const file = path.join(path.dirname(common), '.env.local');
  if (!fs.existsSync(file)) return null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = line.match(/^\s*(?:export\s+)?E2B_API_KEY\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[1].trim().replace(/^(['"])(.*)\1$/, '$2');
    return value || null;
  }
  return null;
}
