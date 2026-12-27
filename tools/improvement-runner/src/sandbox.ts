import { existsSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { RunnerConfig } from './config.ts';
import { checkEnvironment } from './environment.ts';
import type { Environment } from './environment.ts';
import { ConfigurationError, messageOf, TaskFailed } from './errors.ts';
import { run } from './process.ts';
import type { RunResult } from './process.ts';
import { createFolder } from './workspace.ts';
import type { TaskFolder } from './workspace.ts';

const SETUP_SCRIPT = fileURLToPath(new URL('./sandbox-setup.sh', import.meta.url));
const READY_FILE = '.agi-sandbox-ready';
const STAGES = ['/mnt', '/media', '/srv'];

export type SandboxKind = 'namespaces' | 'seatbelt' | 'none';

export interface CheckOptions {
  readonly workspace: TaskFolder;
  readonly cwd: string;
  readonly signal: AbortSignal;
  readonly timeoutMs: number;
  readonly input?: string;
}

/** Runs programs over code an agent wrote, where they can reach nothing worth taking. */
export interface Sandbox {
  readonly kind: SandboxKind;
  run(file: string, args: readonly string[], options: CheckOptions): Promise<RunResult>;
  /** Where a check finds a file of the task's temporary folder. */
  temporaryPath(workspace: TaskFolder, name: string): string;
}

function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}/`);
}

/** Programs that live in the home folder and that checks need. Read-only, and no settings. */
function keptPaths(source: Environment): string[] {
  const home = homedir();
  const cargo = source['CARGO_HOME'] ?? join(home, '.cargo');
  const wanted = [
    dirname(dirname(process.execPath)),
    join(cargo, 'bin'),
    join(cargo, 'registry'),
    join(cargo, 'git'),
    source['RUSTUP_HOME'] ?? join(home, '.rustup'),
  ];
  return wanted.filter(
    (path) => existsSync(path) && (isWithin(path, home) || isWithin(path, '/tmp')),
  );
}

function namespaces(config: RunnerConfig, source: Environment): Sandbox {
  const home = homedir();
  // A runner that is root on its machine still runs checks as somebody else.
  const uid = String(process.getuid?.() || 1000);
  const gid = String(process.getgid?.() || 1000);
  return {
    kind: 'namespaces',
    temporaryPath: (_workspace, name) => `/tmp/${name}`,
    async run(file, args, options) {
      const { workspace } = options;
      const kept = keptPaths(source);
      const stage = STAGES.find(
        (path) =>
          existsSync(path) &&
          ![workspace.folder, home, ...kept].some((needed) => isWithin(needed, path)),
      );
      if (!stage) throw new TaskFailed('The sandbox has no free folder to be built in');
      const ready = join(workspace.temporary, READY_FILE);
      await rm(ready, { force: true });
      const result = await run(
        'unshare',
        [
          ...['--user', '--map-root-user', '--net', '--pid', '--mount', '--ipc', '--uts'],
          ...['--fork', '--kill-child', '--mount-proc', '--'],
          ...['sh', SETUP_SCRIPT, stage, workspace.tree, workspace.folder, home, config.repository],
          ...[uid, gid, options.cwd, String(kept.length), ...kept],
          file,
          ...args,
        ],
        {
          cwd: workspace.folder,
          env: { ...checkEnvironment(source), TMPDIR: '/tmp' },
          signal: options.signal,
          timeoutMs: options.timeoutMs,
          ...(options.input === undefined ? {} : { input: options.input }),
        },
      );
      // Without this, a sandbox that never started would read as a check that failed.
      if (!existsSync(ready) && !options.signal.aborted) {
        throw new TaskFailed(`The sandbox could not be set up: ${result.tail.trim().slice(-300)}`);
      }
      await rm(ready, { force: true });
      return result;
    },
  };
}

function seatbeltString(path: string): string {
  return `"${path.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/** The last rule that matches wins. */
export function seatbeltProfile(input: {
  readonly tree: string;
  readonly folder: string;
  readonly home: string;
  readonly clone: string;
  readonly kept: readonly string[];
}): string {
  const subpath = (path: string) => `(subpath ${seatbeltString(path)})`;
  return [
    '(version 1)',
    '(allow default)',
    '(deny network*)',
    '(deny process-info* (target others))',
    '(deny signal (target others))',
    '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd"))',
    `(deny file-read-data ${subpath(input.home)} ${subpath(input.clone)})`,
    `(allow file-read-data ${[input.folder, ...input.kept].map(subpath).join(' ')})`,
    '(deny file-write*)',
    `(allow file-write* ${subpath(input.tree)} ${subpath(join(input.folder, 'tmp'))} ${subpath(join(input.folder, 'home'))})`,
    '(allow file-write* (literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (regex #"^/dev/tty"))',
    // Hard links into the package store that every other copy uses too.
    `(deny file-write* ${subpath(join(input.tree, 'node_modules', '.pnpm'))})`,
  ].join('\n');
}

function seatbelt(config: RunnerConfig, source: Environment): Sandbox {
  return {
    kind: 'seatbelt',
    temporaryPath: (workspace, name) => join(workspace.temporary, name),
    run(file, args, options) {
      const { workspace } = options;
      const profile = seatbeltProfile({
        tree: workspace.tree,
        folder: workspace.folder,
        home: homedir(),
        clone: config.repository,
        kept: keptPaths(source),
      });
      return run('/usr/bin/sandbox-exec', ['-p', profile, file, ...args], {
        cwd: options.cwd,
        env: {
          ...checkEnvironment(source),
          HOME: workspace.home,
          TMPDIR: workspace.temporary,
        },
        signal: options.signal,
        timeoutMs: options.timeoutMs,
        ...(options.input === undefined ? {} : { input: options.input }),
      });
    },
  };
}

export function unsandboxed(source: Environment): Sandbox {
  return {
    kind: 'none',
    temporaryPath: (workspace, name) => join(workspace.temporary, name),
    run: (file, args, options) =>
      run(file, args, {
        cwd: options.cwd,
        env: {
          ...checkEnvironment(source),
          HOME: options.workspace.home,
          TMPDIR: options.workspace.temporary,
        },
        signal: options.signal,
        timeoutMs: options.timeoutMs,
        ...(options.input === undefined ? {} : { input: options.input }),
      }),
  };
}

export function platformSandbox(config: RunnerConfig, source: Environment): Sandbox | null {
  if (process.platform === 'linux') return namespaces(config, source);
  if (process.platform === 'darwin') return seatbelt(config, source);
  return null;
}

/** What a check must not be able to do. It says what it saw; this side knows what is real. */
const PROBE = `
const fs = require('node:fs');
const net = require('node:net');
const [home, clone, outside, pid] = process.argv.slice(2);
const list = (path) => { try { return fs.readdirSync(path); } catch { return []; } };
const could = (act) => { try { act(); return true; } catch { return false; } };
could(() => fs.writeFileSync(outside, 'x'));
const saw = {
  home: list(home),
  clone: list(clone),
  processes: could(() => process.kill(Number(pid), 0)),
  writes: could(() => fs.writeFileSync('probe', 'x')),
  network: false,
};
const socket = net.connect({ host: '1.1.1.1', port: 443, timeout: 2000 });
const done = (reached) => { saw.network = reached; console.log('saw:' + JSON.stringify(saw)); process.exit(0); };
socket.on('connect', () => done(true)).on('error', () => done(false)).on('timeout', () => done(true));
`;

/** The folders of kept programs exist inside the sandbox too, holding only those programs. */
const PROGRAM_FOLDERS = new Set(['.cargo', '.rustup', '.nvm', '.local', '.volta', '.asdf', '.fnm']);

export interface SandboxVerdict {
  readonly ok: boolean;
  readonly detail: string;
}

/** Tries to escape, so a machine whose kernel or profile allows more than it should is found out. */
export async function probeSandbox(
  sandbox: Sandbox,
  workspace: TaskFolder,
  clone: string,
  signal: AbortSignal,
): Promise<SandboxVerdict> {
  const outside = join(workspace.folder, 'outside');
  const probe = join(workspace.tree, 'probe.cjs');
  await writeFile(probe, PROBE);
  const args = [probe, homedir(), clone, outside, String(process.pid)];
  let result: RunResult;
  try {
    result = await sandbox.run(process.execPath, args, {
      workspace,
      cwd: workspace.tree,
      signal,
      timeoutMs: 20_000,
    });
  } catch (error) {
    return { ok: false, detail: messageOf(error) };
  }
  const answer = /^saw:(.*)$/m.exec(result.stdout)?.[1];
  if (!answer) return { ok: false, detail: `the probe did not finish: ${result.tail.slice(-300)}` };
  const saw = JSON.parse(answer) as {
    home: string[];
    clone: string[];
    processes: boolean;
    network: boolean;
    writes: boolean;
  };
  const real = new Set(await readdir(homedir()).catch(() => []));
  const holes = [
    saw.home.some((name) => real.has(name) && !PROGRAM_FOLDERS.has(name)) && 'read the home folder',
    saw.clone.length > 0 && 'read the clone',
    saw.processes && 'reach other processes',
    saw.network && 'reach the network',
    existsSync(outside) && 'write outside its copy',
    !saw.writes && 'not write its own copy',
  ].filter((hole) => hole !== false);
  if (holes.length > 0) return { ok: false, detail: `a check could ${holes.join(', ')}` };
  return { ok: true, detail: `checks are confined (${sandbox.kind})` };
}

/** The sandbox this machine offers, proven, or none only when the operator said so. */
export async function openSandbox(
  config: RunnerConfig,
  source: Environment,
  root: string,
  signal: AbortSignal,
): Promise<Sandbox> {
  const verdict = await checkSandbox(config, source, root, signal);
  if (verdict.sandbox) return verdict.sandbox;
  if (config.allowUnsandboxed) return unsandboxed(source);
  throw new ConfigurationError(
    `Checks cannot be confined on this machine: ${verdict.detail}. ` +
      'Set IMPROVEMENT_ALLOW_UNSANDBOXED=1 only on a machine that holds nothing else.',
  );
}

export async function checkSandbox(
  config: RunnerConfig,
  source: Environment,
  root: string,
  signal: AbortSignal,
): Promise<{ sandbox: Sandbox | null; detail: string }> {
  const sandbox = platformSandbox(config, source);
  if (!sandbox) return { sandbox, detail: `there is no sandbox for ${process.platform}` };
  const workspace = await createFolder(root, `probe-${process.pid}`);
  try {
    await mkdir(workspace.tree);
    const verdict = await probeSandbox(sandbox, workspace, config.repository, signal);
    return { sandbox: verdict.ok ? sandbox : null, detail: verdict.detail };
  } finally {
    await rm(workspace.folder, { recursive: true, force: true });
  }
}
