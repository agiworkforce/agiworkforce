import { execFile } from 'node:child_process';

const GIT_TIMEOUT_MS = 30_000;

export type BranchComparison =
  { status: 'absent' } | { status: 'here'; ownCommits: number; newCommits: number };

export interface CloudBranchGit {
  gitPath: string;
  rootPath: string;
  remote: string;
}

function run({ gitPath, rootPath }: CloudBranchGit, args: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      gitPath,
      [...args],
      { cwd: rootPath, timeout: GIT_TIMEOUT_MS, windowsHide: true },
      (error, stdout, stderr) => {
        if (error === null) resolve(stdout.trim());
        else reject(Object.assign(new Error(stderr.trim() || error.message), { code: error.code }));
      },
    );
  });
}

async function refExists(git: CloudBranchGit, ref: string): Promise<boolean> {
  try {
    await run(git, ['show-ref', '--verify', '--quiet', ref]);
    return true;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return false;
    throw error;
  }
}

export type FetchedBranch = 'fetched' | 'not-in-cloud';

export type FetchFromRemote = (remote: string, refspec: string) => Promise<void>;

function gitOutput(error: unknown): string {
  const { stderr, message } = (error ?? {}) as { stderr?: unknown; message?: unknown };
  return [stderr, message].filter((part) => typeof part === 'string').join('\n');
}

export function gitFailureReason(error: unknown): string {
  const output = gitOutput(error);
  return /^(?:fatal|error): (.+)$/mu.exec(output)?.[1] ?? (output.trim() || String(error));
}

const localRef = (branch: string): string => `refs/heads/${branch}`;
const cloudRef = (git: CloudBranchGit, branch: string): string =>
  `refs/remotes/${git.remote}/${branch}`;

export async function fetchFromCloud(
  git: CloudBranchGit,
  fetch: FetchFromRemote,
  branch: string,
): Promise<FetchedBranch> {
  try {
    await fetch(git.remote, `+${localRef(branch)}:${cloudRef(git, branch)}`);
    return 'fetched';
  } catch (error) {
    if (/couldn't find remote ref/iu.test(gitOutput(error))) return 'not-in-cloud';
    throw error;
  }
}

export async function compareWithCloud(
  git: CloudBranchGit,
  branch: string,
): Promise<BranchComparison> {
  if (!(await refExists(git, localRef(branch)))) return { status: 'absent' };
  const counts = await run(git, [
    'rev-list',
    '--left-right',
    '--count',
    `${localRef(branch)}...${cloudRef(git, branch)}`,
  ]);
  const [ownCommits = NaN, newCommits = NaN] = counts.split(/\s+/u).map(Number);
  if (!Number.isInteger(ownCommits) || !Number.isInteger(newCommits)) {
    throw new Error(`git rev-list answered ${JSON.stringify(counts)}`);
  }
  return { status: 'here', ownCommits, newCommits };
}

export async function fastForward(
  git: CloudBranchGit,
  branch: string,
  checkedOut: boolean,
): Promise<void> {
  if (checkedOut) await run(git, ['merge', '--ff-only', cloudRef(git, branch)]);
  else await run(git, ['fetch', '.', `${cloudRef(git, branch)}:${localRef(branch)}`]);
}

export async function checkOutCloudBranch(
  git: CloudBranchGit,
  branch: string,
  checkOut: (branch: string) => Promise<void>,
): Promise<void> {
  const isNew = !(await refExists(git, localRef(branch)));
  if (isNew) {
    await run(git, ['branch', '--no-track', '--', branch, cloudRef(git, branch)]);
    await run(git, ['config', `branch.${branch}.remote`, git.remote]);
    await run(git, ['config', `branch.${branch}.merge`, localRef(branch)]);
  }
  try {
    await checkOut(branch);
  } catch (error) {
    if (isNew) await run(git, ['branch', '-D', '--', branch]).catch(() => undefined);
    throw error;
  }
}
