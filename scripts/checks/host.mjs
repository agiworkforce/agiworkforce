// This machine as a runner for `pnpm checks`: which tools it has, and how
// scripts/remote-ci/lanes.mjs has to translate a job for it. The probe asks the
// machine; localHost() is pure, so scripts/checks/checks.test.mjs holds it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { postgresServices, shellQuote } from '../remote-ci/lanes.mjs';

/** The account lanes run as when `pnpm checks` is started as root in a cloud session. */
export const LANE_USER = 'agi-checks';

// Jobs that only speak to GitHub, with what stands in for each here. They are
// listed apart from skipped lanes, because nothing in them is left unchecked.
export const REPLACED_LANES = {
  'ci/ci-complete': 'the table of pnpm checks is this verdict',
  'test-l1/complete': 'the table of pnpm checks is this verdict',
  'test-l1/coverage-publication-status': 'reports a setting of the GitHub repository',
  'test-l1/upload-coverage': 'publishes the report to Codecov; the floors are in coverage-merge',
  'evals/quality-signal': 'posts the result to GitHub for the staged release of a model',
  'security-scanning/complete': 'the table of pnpm checks is this verdict',
};

// Lanes that start from the files another lane left behind.
const LANES_AFTER_OTHERS = new Set(['test-l1/coverage-merge']);

// Settings of the machine a lane needs to reach the network, and nothing else:
// every other variable, a key or a token above all, stays out of the lanes.
const INHERITED = [
  'USER',
  'LOGNAME',
  'SHELL',
  'TERM',
  'DEVELOPER_DIR',
  'JAVA_HOME',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'NO_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'no_proxy',
  'all_proxy',
  'NODE_EXTRA_CA_CERTS',
  'NODE_USE_SYSTEM_CA',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'REQUESTS_CA_BUNDLE',
  'CURL_CA_BUNDLE',
  'PIP_CERT',
  'CARGO_HTTP_CAINFO',
  'GIT_SSL_CAINFO',
];

// What a lane's empty home links from the real one: downloads that hold no
// sign-in. The folders around them do (Cargo's and pnpm's tokens), so only the
// parts named here are linked, never their parents.
const SHARED_CACHES = {
  darwin: ['Library/pnpm/store', '.cache/node/corepack', '.cache/uv'],
  linux: ['.local/share/pnpm/store', '.cache/node/corepack', '.cache/uv'],
};
const BROWSERS = { darwin: 'Library/Caches/ms-playwright', linux: '.cache/ms-playwright' };
// The two lock files go with the folders they protect, which the user's own
// Cargo may be writing at the same moment.
const CARGO_DOWNLOADS = ['registry', 'git', '.package-cache', '.package-cache-mutate'];
const RUST_PROGRAMS = [
  'cargo',
  'cargo-clippy',
  'cargo-fmt',
  'clippy-driver',
  'rustc',
  'rustdoc',
  'rustfmt',
  'rustup',
];

// Programs that install software or change the system. On a person's machine a
// lane finds these instead, each of which only refuses.
const REFUSED_PROGRAMS = ['sudo', 'brew', 'apt', 'apt-get'];

// The lane's own Git configuration. Apple's Git asks the keychain for a password
// and ssh reads the keys of the account whatever HOME says, so both are off.
const LANE_GITCONFIG = `[credential]
\thelper =
[core]
\tsshCommand = false
`;

export function inheritedEnvironment(environment) {
  return Object.fromEntries(
    INHERITED.filter((name) => environment[name]).map((name) => [name, environment[name]]),
  );
}

/** The user's PATH without the package folders `pnpm run` adds, which belong to another tree. */
export function toolPath(environment, first = [], without = []) {
  const entries = String(environment.PATH ?? '')
    .split(path.delimiter)
    .filter((entry) => entry && !entry.includes('node_modules') && !without.includes(entry));
  return [...new Set([...first, ...entries])].join(path.delimiter);
}

function answer(command, args, options = {}) {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 20_000,
      ...options,
    }).trim();
  } catch {
    return null;
  }
}

/** Where Postgres installations put their programs, newest layout of each kind first. */
function postgresFolders(home) {
  const folders = [];
  const versions = (base, suffix) => {
    if (!fs.existsSync(base)) return;
    for (const entry of fs.readdirSync(base)) folders.push(path.join(base, entry, suffix));
  };
  versions('/usr/lib/postgresql', 'bin');
  for (const applications of ['/Applications', path.join(home, 'Applications')])
    versions(path.join(applications, 'Postgres.app/Contents/Versions'), 'bin');
  for (const opt of ['/opt/homebrew/opt', '/usr/local/opt']) {
    if (!fs.existsSync(opt)) continue;
    for (const entry of fs.readdirSync(opt))
      if (/^postgresql(@\d+)?$/.test(entry)) folders.push(path.join(opt, entry, 'bin'));
  }
  return folders;
}

/** Where `pnpm checks` keeps what outlives a run: results, logs, and the browsers lanes download. */
export function stateRoot(home, environment = process.env) {
  return environment.AGI_CHECKS_HOME || path.join(home, '.cache/agi-checks');
}

/** Postgres servers on this machine that carry pgvector, by major version. */
function findPostgres(home) {
  const found = {};
  for (const bin of postgresFolders(home)) {
    const major = answer(path.join(bin, 'postgres'), ['--version'])?.match(/\s(\d+)[.\s]/)?.[1];
    if (!major || found[major]) continue;
    const share = answer(path.join(bin, 'pg_config'), ['--sharedir']);
    const extension = [share, path.join('/usr/share/postgresql', major)].some(
      (folder) => folder && fs.existsSync(path.join(folder, 'extension/vector.control')),
    );
    if (extension && fs.existsSync(path.join(bin, 'initdb'))) found[major] = bin;
  }
  return found;
}

/** What this machine has. Plain data: the lane worker receives it as JSON. */
export function probeMachine(environment = process.env) {
  const platform = process.platform;
  const cloud = environment.CLAUDE_CODE_REMOTE === 'true';
  const root = process.getuid?.() === 0;
  const home = root ? `/home/${LANE_USER}` : os.homedir();
  const python = ['python3.12', 'python3']
    .map((command) => ({
      command,
      version: answer(command, ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])']),
    }))
    .find((entry) => entry.version);
  const mac = platform === 'darwin';
  const xcode = mac ? answer('xcodebuild', ['-version'])?.match(/^Xcode (\d+)/)?.[1] : null;
  return {
    platform,
    os: mac ? 'macOS' : 'Linux',
    arch: process.arch === 'arm64' ? 'ARM64' : 'X64',
    cloud,
    root,
    // Only a cloud session's machine may have packages installed or folders
    // removed by a lane: it is thrown away after the session.
    disposable: cloud && platform === 'linux',
    home,
    state: stateRoot(home, environment),
    rustupHome: (!root && environment.RUSTUP_HOME) || path.join(home, '.rustup'),
    // What the iOS lane needs and would otherwise install.
    programs: ['applesimutils', 'pod'].filter(
      (program) => answer('/usr/bin/which', [program]) !== null,
    ),
    node: path.dirname(process.execPath),
    python: python ?? { command: 'python3', version: '' },
    docker: answer('docker', ['info', '--format', '{{.ServerVersion}}']) !== null,
    postgres: findPostgres(os.homedir()),
    xcode: xcode ? Number(xcode) : 0,
    metal: mac && answer('xcrun', ['--find', 'metal']) !== null,
    inherited: inheritedEnvironment(environment),
    path: environment.PATH ?? '',
  };
}

export function machineName(machine) {
  return `${machine.cloud ? 'cloud session' : 'this machine'}, ${machine.os} ${machine.arch}`;
}

/** The folders one lane uses. Everything in them is deleted afterwards. */
export function laneFolders(slot) {
  return {
    slot,
    repoDir: path.join(slot, 'repo'),
    workDir: path.join(slot, 'job'),
    runnerTemp: path.join(slot, 'job', 'runner-temp'),
    home: path.join(slot, 'home'),
    cargo: path.join(slot, 'home', '.cargo'),
    tmp: path.join(slot, 'tmp'),
    bin: path.join(slot, 'bin'),
    turbo: path.join(path.dirname(slot), 'turbo'),
  };
}

const INSTALLS_PACKAGES = /\bapt(?:-get)?\s+(?:[^\n;&|]*\s)?install\b/;
const USES_SUDO = /\bsudo\b(?!\s+-n\b)/;
const USES_BREW = /\bbrew\s+(?:tap|trust|install|upgrade|reinstall|link|update)\b/;

/** A step that installs a program only when it is missing installs nothing when it is there. */
function brewReason(script, machine) {
  if (!USES_BREW.test(script)) return '';
  const wanted = script.match(/if ! command -v ([\w.-]+)/)?.[1];
  if (wanted && machine.programs.includes(wanted)) return '';
  return `needs ${wanted ?? 'software from Homebrew'}, which you install yourself (docs/runbooks/private-repository.md, Part 2)`;
}

function commandReasons(script, machine) {
  const reasons = [];
  const linux = machine.platform === 'linux';
  if (/\bxvfb-run\b/.test(script) && !linux) reasons.push('needs xvfb, which is Linux only');
  if (INSTALLS_PACKAGES.test(script)) {
    if (!linux) reasons.push('installs Linux system packages');
    else if (!machine.disposable)
      reasons.push('installs system packages, which only a cloud session may do');
  } else if (USES_SUDO.test(script) && !machine.disposable) {
    reasons.push('uses sudo, which only a cloud session may do');
  }
  const brew = brewReason(script, machine);
  if (brew) reasons.push(brew);
  // Expo installs CocoaPods by itself when it does not find it.
  if (/\bexpo\s+prebuild\b[^\n]*\bios\b/.test(script) && !machine.programs.includes('pod'))
    reasons.push(
      'needs CocoaPods, which you install yourself (docs/runbooks/private-repository.md, Part 2)',
    );
  if (/playwright\s+install\b[^\n]*--with-deps/.test(script) && linux && !machine.disposable)
    reasons.push('installs system packages, which only a cloud session may do');
  if (
    /\bdocker\s+(?:run|build|buildx|compose|pull|create|network)\b/.test(script) &&
    !machine.docker
  )
    reasons.push('needs Docker');
  if (/\bxcodebuild\s+-downloadComponent\b/.test(script) && !machine.metal)
    reasons.push('needs the Metal compiler (xcodebuild -downloadComponent MetalToolchain)');
  return reasons;
}

const SERVICE_IMAGE = /^(?:pgvector\/pgvector:pg|postgres:)(\d+)(?:[.-].*)?$/;

function services(machine) {
  return (declared, context) => {
    const [service, ...others] = postgresServices(declared, context);
    const major = service && SERVICE_IMAGE.exec(service.image)?.[1];
    if (!major || others.length)
      return {
        supported: false,
        reason: `service ${[service, ...others].map((entry) => entry?.image).join(', ')} has no stand-in here`,
      };
    if (service.ports.some((port) => !/^5432(:5432)?$/.test(port)))
      return { supported: false, reason: `service ${service.name} uses a port other than 5432` };
    const bin = machine.postgres[major];
    if (!bin && !machine.docker)
      return { supported: false, reason: `needs Postgres ${major} with pgvector, or Docker` };
    return {
      supported: true,
      script: '',
      postgres: { ...service, major, bin: bin ?? null },
      note: bin ? `run on the Postgres ${major} of this machine` : 'run in Docker',
    };
  };
}

/**
 * The host description lanes.mjs works with. `folders` and `ports` are absent
 * when lanes are only listed.
 */
export function localHost(machine, { folders = laneFolders('/checks'), ports = {} } = {}) {
  const swap = (text, from, to) =>
    to
      ? text.replace(new RegExp(`\\b(localhost|127\\.0\\.0\\.1):${from}\\b`, 'g'), `$1:${to}`)
      : text;
  return {
    place: 'this machine',
    tools: 'this machine',
    repoDir: folders.repoDir,
    workDir: folders.workDir,
    runnerTemp: folders.runnerTemp,
    os: machine.os,
    arch: machine.arch,
    runnerName: 'agi-checks',
    python: machine.python.version,
    pythonCommand: machine.python.command,
    measuredLimits: {},
    environment: {
      ...machine.inherited,
      LANG: machine.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8',
      // GitHub's machines and its Postgres containers keep UTC. Tests about the turn of a day rely on it.
      TZ: 'UTC',
      HOME: folders.home,
      TMPDIR: folders.tmp,
      CARGO_HOME: folders.cargo,
      RUSTUP_HOME: machine.rustupHome,
      ...(machine.disposable ? {} : { RUSTUP_AUTO_INSTALL: '0' }),
      // Apple's Git brings a configuration of its own, which asks the keychain.
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      HUSKY: '0',
      PLAYWRIGHT_SKIP_BROWSER_GC: '1',
      // Turbo would otherwise share the task cache of the tree this copy came from.
      TURBO_CACHE_DIR: folders.turbo,
      TURBO_TELEMETRY_DISABLED: '1',
      ...(ports.proxy ? { AGI_DATABASE_WS_PROXY_PORT: String(ports.proxy) } : {}),
      PATH: toolPath(
        { PATH: machine.path },
        [
          folders.bin,
          machine.node,
          path.join(folders.cargo, 'bin'),
          ...(ports.bin ? [ports.bin] : []),
        ],
        [path.join(machine.home, '.cargo/bin')],
      ),
    },
    runnerReason(labels) {
      const label = labels.join(', ');
      if (/^ubuntu-/.test(label)) return '';
      if (/^(macos|xcode)-/.test(label)) {
        if (machine.platform !== 'darwin') return `needs a Mac (${label})`;
        const wanted = Number(label.match(/^xcode-(\d+)/)?.[1] ?? 0);
        return wanted > machine.xcode ? `needs Xcode ${wanted}` : '';
      }
      return /^windows-/.test(label) ? 'needs Windows' : `unknown runner ${label}`;
    },
    /** A job that installs Linux packages proves something about Linux, whatever its steps skip. */
    jobReason(job) {
      const linuxOnly = (job.steps ?? []).some((step) =>
        INSTALLS_PACKAGES.test(String(step.run ?? '')),
      );
      return machine.platform === 'darwin' && linuxOnly ? 'installs Linux system packages' : '';
    },
    commandReasons: (script) => commandReasons(script, machine),
    services: services(machine),
    runsAfter: (id) => LANES_AFTER_OTHERS.has(id),
    rustSetup: (toolchain) => {
      const install = `rustup toolchain install ${toolchain} --profile minimal --component clippy,rustfmt`;
      return (
        // Not grep -q: it stops reading, and under pipefail rustup then fails on the closed pipe.
        `rustup toolchain list | grep '^${toolchain}' > /dev/null || ` +
        (machine.disposable
          ? install
          : `{ echo "Rust ${toolchain} is not installed here. Install it yourself: ${install}"; exit 1; }`)
      );
    },
    /** Keeps one folder a later lane asks for. Other uploads stay in the lane. */
    keepArtifact({ name, path: kept }) {
      if (!/^[\w./-]+$/.test(name) || !/^[\w./-]+$/.test(kept ?? '')) return null;
      const target = '"$AGI_CHECKS_ARTIFACTS"/' + shellQuote(name);
      return `if [ -d ${shellQuote(kept)} ]; then rm -rf ${target} && mkdir -p ${target} && cp -R ${shellQuote(kept)}/. ${target}/; fi`;
    },
    fetchArtifacts({ pattern, path: target }) {
      if (!/^[\w./*-]+$/.test(pattern ?? '') || !/^[\w./-]+$/.test(target ?? '')) return null;
      return `mkdir -p ${shellQuote(target)} && cp -R "$AGI_CHECKS_ARTIFACTS"/${pattern} ${shellQuote(target)}/`;
    },
    /** Another Postgres may already listen on 5432, so every address moves to this lane's port. */
    adapt(text) {
      if (text === '5433' && ports.proxy) return String(ports.proxy);
      return swap(swap(text, 5432, ports.postgres), 5433, ports.proxy);
    },
  };
}

/** Ports a lane's own commands name, apart from the two that move. They cannot be shared. */
export function fixedPorts(lane) {
  const texts = [
    ...Object.values(lane.jobEnv ?? {}),
    ...lane.steps
      .filter((entry) => !entry.skipped)
      .flatMap(({ step }) => [step.run ?? '', ...Object.values(step.env ?? {})]),
  ];
  const ports = new Set();
  for (const text of texts.map(String)) {
    for (const match of text.matchAll(/\b(?:localhost|127\.0\.0\.1):(\d{2,5})\b/g))
      if (!['5432', '5433'].includes(match[1])) ports.add(Number(match[1]));
  }
  return [...ports].sort((a, b) => a - b);
}

/** Whether a lane drives a browser or serves pages, which only one lane may do at a time. */
export function needsMachineAlone(lane) {
  return (
    fixedPorts(lane).length > 0 ||
    lane.steps.some(
      ({ step, skipped }) =>
        !skipped && /playwright\s+test\b|test:e2e|test:integration/.test(String(step.run ?? '')),
    )
  );
}

/** Whether a lane drives an iOS simulator. It gets one of its own, made for it and deleted after it. */
export function needsSimulator(lane) {
  return lane.steps.some(
    ({ step, skipped }) => !skipped && /\bsimctl\b|\bdetox\s+test\b/.test(String(step.run ?? '')),
  );
}

/** The newest iOS of this Mac and a current Pro iPhone that runs it, as simctl names them. */
export function simulatorModel({ runtimes, devicetypes }) {
  const number = (text) => text.split('.').map(Number);
  const newer = (a, b) => {
    const [left, right] = [number(a.version), number(b.version)];
    return right[0] - left[0] || (right[1] ?? 0) - (left[1] ?? 0);
  };
  const pro = ({ name }) => Number(name.match(/^iPhone (\d+) Pro$/)?.[1] ?? 0);
  for (const runtime of runtimes
    .filter((entry) => entry.isAvailable && /SimRuntime\.iOS-/.test(entry.identifier))
    .sort(newer)) {
    const supported = new Set((runtime.supportedDeviceTypes ?? []).map((type) => type.identifier));
    const [device] = devicetypes
      .filter((type) => supported.has(type.identifier) && pro(type))
      .sort((a, b) => pro(b) - pro(a));
    if (device) return { runtime: runtime.identifier, device: device.identifier };
  }
  return null;
}

/** The name of a lane's simulator carries its process, so a later run can tell one left behind. */
export const SIMULATOR_NAME = /^AGI checks (\d+)$/;

function linkInto(folder, source, name = path.basename(source)) {
  fs.mkdirSync(folder, { recursive: true });
  const link = path.join(folder, name);
  fs.rmSync(link, { recursive: true, force: true });
  fs.symlinkSync(source, link);
}

/** An empty home that links downloads and programs, and none of the user's settings or sign-ins. */
export function prepareHome(folders, machine) {
  const { home, cargo, tmp, bin, turbo } = folders;
  // What an earlier lane left in its home is gone before the next one starts.
  fs.rmSync(home, { recursive: true, force: true });
  for (const folder of [home, tmp, bin, turbo]) fs.mkdirSync(folder, { recursive: true });
  const share = (source, target) => {
    fs.mkdirSync(source, { recursive: true });
    linkInto(path.join(home, path.dirname(target)), source, path.basename(target));
  };
  for (const shared of SHARED_CACHES[machine.platform] ?? [])
    share(path.join(machine.home, shared), shared);
  // A cloud session has downloaded its browser already. Elsewhere lanes keep their own, so that
  // the browsers of the user are neither added to nor replaced.
  const browsers = BROWSERS[machine.platform];
  share(
    machine.disposable
      ? path.join(machine.home, browsers)
      : path.join(machine.state, 'ms-playwright'),
    browsers,
  );
  const realCargo = path.join(machine.home, '.cargo');
  for (const shared of CARGO_DOWNLOADS) {
    const source = path.join(realCargo, shared);
    if (fs.existsSync(source)) linkInto(cargo, source);
  }
  for (const program of RUST_PROGRAMS) {
    const source = path.join(realCargo, 'bin', program);
    if (fs.existsSync(source)) linkInto(path.join(cargo, 'bin'), source);
  }
  if (fs.existsSync(machine.rustupHome)) linkInto(home, machine.rustupHome, '.rustup');
  fs.writeFileSync(path.join(home, '.gitconfig'), LANE_GITCONFIG);
  if (machine.disposable) return;
  for (const program of REFUSED_PROGRAMS)
    fs.writeFileSync(
      path.join(bin, program),
      `#!/bin/sh\necho "pnpm checks never runs ${program} on this machine" >&2\nexit 1\n`,
      { mode: 0o755 },
    );
}
