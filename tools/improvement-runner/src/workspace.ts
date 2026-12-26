import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { RunnerConfig } from './config.ts';
import { installEnvironment } from './environment.ts';
import type { Environment } from './environment.ts';
import { TaskFailed } from './errors.ts';
import { lastLine } from './git.ts';
import type { Git, GitOptions } from './git.ts';
import type { Log } from './log.ts';
import { run } from './process.ts';
import type { RunResult } from './process.ts';

const INSTALL_TIMEOUT_MS = 20 * 60_000;
const OWNER_FILE = 'owner';

/** One task's folder: the copy of the repository, and beside it what checks may write to. */
export interface TaskFolder {
  readonly folder: string;
  readonly tree: string;
  /** Becomes `/tmp` for checks. */
  readonly temporary: string;
  /** Becomes the home folder for checks, and starts empty. */
  readonly home: string;
}

export interface Workspace extends TaskFolder {
  readonly baseSha: string;
  /** Git on this copy. It never reads the `.git` file inside it, which an agent could rewrite. */
  git(args: readonly string[], options?: GitOptions): Promise<string>;
  attemptGit(args: readonly string[], options?: GitOptions): Promise<RunResult>;
}

/** Task folders live outside the clone, one parent for each runner and clone. */
export async function workspaceRoot(config: RunnerConfig): Promise<string> {
  const clone = createHash('sha256').update(config.repository).digest('hex').slice(0, 12);
  const root = join(await realpath(tmpdir()), 'agi-improvement', `${config.runnerId}-${clone}`);
  await mkdir(root, { recursive: true, mode: 0o700 });
  return root;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Removes what a runner that crashed left behind. A folder whose runner still runs is kept. */
export async function sweepWorkspaces(root: string, git: Git, log: Log): Promise<number> {
  let removed = 0;
  for (const name of await readdir(root)) {
    const folder = join(root, name);
    const owner = Number(await readFile(join(folder, OWNER_FILE), 'utf8').catch(() => ''));
    if (Number.isInteger(owner) && owner > 0 && owner !== process.pid && isAlive(owner)) continue;
    await removeWorkspace(folder, git);
    removed += 1;
  }
  if (removed > 0) log(`removed ${removed} unfinished task folders`);
  return removed;
}

export async function removeWorkspace(folder: string, git: Git): Promise<void> {
  await rm(folder, { recursive: true, force: true, maxRetries: 3 });
  // The clone still lists the copy it can no longer find.
  await git.attempt(['worktree', 'prune']);
}

export async function createFolder(root: string, name: string): Promise<TaskFolder> {
  const folder = join(root, name);
  await rm(folder, { recursive: true, force: true });
  const created = {
    folder,
    tree: join(folder, 'tree'),
    temporary: join(folder, 'tmp'),
    home: join(folder, 'home'),
  };
  await mkdir(created.temporary, { recursive: true, mode: 0o700 });
  await mkdir(created.home, { mode: 0o700 });
  await writeFile(join(folder, OWNER_FILE), String(process.pid));
  return created;
}

export async function createWorkspace(
  root: string,
  taskId: string,
  git: Git,
  signal: AbortSignal,
): Promise<Workspace> {
  const baseSha = await git.fetchMain(signal);
  const folders = await createFolder(root, taskId);
  const { tree } = folders;
  await git.attempt(['worktree', 'prune']);
  await git.read(['worktree', 'add', '--detach', '--quiet', tree, baseSha], { signal });
  const gitDir = (
    await git.read(['-C', tree, 'rev-parse', '--absolute-git-dir'], { signal })
  ).trim();
  const here = [`--git-dir=${gitDir}`, `--work-tree=${tree}`, '-C', tree];

  return {
    ...folders,
    baseSha,
    git: (args, options) => git.read([...here, ...args], options),
    attemptGit: (args, options) => git.attempt([...here, ...args], options),
  };
}

/**
 * Installs the packages the checks need, before an agent has touched anything: the scripts
 * that run here are the ones of the main branch, as on any developer's machine.
 */
export async function installPackages(
  workspace: Workspace,
  source: Environment,
  signal: AbortSignal,
): Promise<RunResult | null> {
  if (!existsSync(join(workspace.tree, 'pnpm-lock.yaml'))) return null;
  const result = await run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], {
    cwd: workspace.tree,
    env: installEnvironment(source),
    signal,
    timeoutMs: INSTALL_TIMEOUT_MS,
  });
  if (result.exitCode !== 0 && !signal.aborted) {
    throw new TaskFailed(`The packages could not be installed: ${lastLine(result)}`);
  }
  return result;
}
