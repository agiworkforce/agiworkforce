import { basename, dirname, join } from 'node:path';

import {
  assessChangeRisk,
  isTestPath,
  LOW_RISK_PATHS,
  normalizeRepositoryPath,
} from './contract.ts';
import type { ImprovementRiskAssessment, RunnerIssueBrief } from './contract.ts';
import { isRunnableTest } from './check-programs.ts';
import type { FindsCredential } from './credentials.ts';
import { weakenedTest } from './test-strength.ts';
import type { Workspace } from './workspace.ts';

const LINK_MODES = new Map([
  ['120000', 'a link to another file'],
  ['160000', 'a repository inside the repository'],
]);

/** The most a change may be before nobody could review it. */
const MAX_FILES = 200;
export const MAX_DIFF_CHARACTERS = 300_000;
/** More than this is not searched for credentials, and what is not searched is not committed. */
const MAX_ADDED_CHARACTERS = 8_000_000;

/** What decides which files are tests, so a change to it can switch off any number of them. */
const TEST_SETUP =
  /(^|\/)(vitest|jest|playwright|mocha|karma)\.(config|workspace|projects?)\.|\.mocharc/;

export interface ChangedFile {
  readonly path: string;
  readonly status: 'added' | 'modified' | 'deleted';
  readonly mode: string;
}

/**
 * What an agent changed, as git recorded it. `tree` is the exact content every later step
 * checks, reviews and commits, so nothing a check writes afterwards can reach the commit.
 */
export interface Change {
  readonly tree: string;
  readonly files: readonly ChangedFile[];
  readonly linesChanged: number;
}

export async function recordChange(workspace: Workspace, signal: AbortSignal): Promise<Change> {
  await workspace.git(['add', '--all', '--', '.'], { signal });
  const tree = (await workspace.git(['write-tree'], { signal })).trim();
  const compare = ['diff-tree', '-r', '-z', '--no-renames', workspace.baseSha, tree];

  const files: ChangedFile[] = [];
  const raw = (await workspace.git([...compare, '--raw'], { signal })).split('\0');
  for (let index = 0; index + 1 < raw.length; index += 2) {
    // `:oldmode newmode oldsha newsha status`
    const [, mode = '', , , status = ''] = (raw[index] ?? '').split(' ');
    files.push({
      path: raw[index + 1] ?? '',
      mode,
      status: status === 'A' ? 'added' : status === 'D' ? 'deleted' : 'modified',
    });
  }

  let linesChanged = 0;
  for (const row of (await workspace.git([...compare, '--numstat'], { signal })).split('\0')) {
    const [added = '', deleted = ''] = row.split('\t');
    linesChanged += (Number(added) || 0) + (Number(deleted) || 0);
  }
  return { tree, files, linesChanged };
}

/** Puts the copy back to exactly the recorded change, dropping whatever a check wrote. */
export async function restoreChange(workspace: Workspace, change: Change): Promise<void> {
  await workspace.git(['read-tree', '--reset', '-u', change.tree]);
  await workspace.git(['clean', '-ffdq']);
}

/** Leaves only the tests of the change on top of the code as it was before it. */
export async function showTestsWithoutFix(workspace: Workspace, change: Change): Promise<void> {
  await workspace.git(['read-tree', '--reset', '-u', workspace.baseSha]);
  await workspace.git(['clean', '-ffdq']);
  const tests = change.files.filter((file) => isTestPath(file.path) && file.status !== 'deleted');
  if (tests.length > 0) {
    await workspace.git([
      '--literal-pathspecs',
      'restore',
      `--source=${change.tree}`,
      '--worktree',
      '--',
      ...tests.map((file) => file.path),
    ]);
  }
}

export async function diffText(
  workspace: Workspace,
  from: string,
  to: string,
  signal: AbortSignal,
): Promise<string> {
  return workspace.git(['diff-tree', '-r', '-p', '--no-ext-diff', '--no-textconv', from, to], {
    signal,
  });
}

/** Text and styling have no behaviour a test could fail on. */
export function isTextOrStyling(path: string): boolean {
  const rule = LOW_RISK_PATHS.find((candidate) => candidate.pattern.test(path));
  return (
    rule !== undefined && ['documentation', 'help and site text', 'styling'].includes(rule.reason)
  );
}

export interface PolicyResult {
  readonly risk: ImprovementRiskAssessment;
  /** Each one ends the task. */
  readonly stops: readonly string[];
}

export async function assessChange(
  workspace: Workspace,
  change: Change,
  issue: RunnerIssueBrief,
  findsCredential: FindsCredential,
  signal: AbortSignal,
): Promise<PolicyResult> {
  const risk = assessChangeRisk({
    files: change.files.map((file) => file.path),
    linesChanged: change.linesChanged,
    issueKind: issue.kind,
    surfaces: issue.surfaces,
  });
  const stops = risk.forbidden.map(({ path, reason }) => `${path} is ${reason}`);

  for (const file of change.files) {
    const link = LINK_MODES.get(file.mode);
    if (link) stops.push(`${file.path} is ${link}`);
    if (TEST_SETUP.test(file.path)) stops.push(`${file.path} decides which tests are run`);
  }
  if (change.files.length > MAX_FILES) stops.push(`${change.files.length} files are too many`);
  stops.push(...(await findWeakenedTests(workspace, change, signal)));
  // Said alone and without its place: the other reasons name files, and a name may be the leak.
  const leak = await findCredentials(workspace, change, findsCredential, signal);
  return { risk, stops: leak === null ? stops : [leak] };
}

/** What the change adds, as git will store it: the text of every file, binary ones too, and their names. */
async function findCredentials(
  workspace: Workspace,
  change: Change,
  findsCredential: FindsCredential,
  signal: AbortSignal,
): Promise<string | null> {
  const compare = ['diff-tree', '-r', '-p', '-U0', '--text', '--no-ext-diff', '--no-textconv'];
  const diff = await workspace.git([...compare, workspace.baseSha, change.tree], { signal });
  if (diff.length > MAX_ADDED_CHARACTERS) return 'it is too large to be searched for credentials';
  const added = diff.split('\n').filter((line) => line.startsWith('+'));
  const text = added.map((line) => line.slice(1)).join('\n');
  const names = change.files.map(({ path }) => path);
  return [text, ...names].some(findsCredential)
    ? 'it holds a credential, or something that looks like one'
    : null;
}

async function readAt(
  workspace: Workspace,
  commit: string,
  path: string,
  signal: AbortSignal,
): Promise<string | null> {
  const result = await workspace.attemptGit(['cat-file', 'blob', `${commit}:${path}`], { signal });
  return result.exitCode === 0 ? result.stdout : null;
}

/** A test file moved with everything in it is not a deleted one, so moves are followed here. */
async function findWeakenedTests(
  workspace: Workspace,
  change: Change,
  signal: AbortSignal,
): Promise<string[]> {
  const rows = (
    await workspace.git(
      ['diff-tree', '-r', '-z', '-M', '--name-status', workspace.baseSha, change.tree],
      { signal },
    )
  ).split('\0');

  const found: string[] = [];
  for (let index = 0; index < rows.length - 1;) {
    const status = rows[index] ?? '';
    const before = rows[index + 1] ?? '';
    const moved = status.startsWith('R') || status.startsWith('C');
    const after = moved ? (rows[index + 2] ?? '') : before;
    index += moved ? 3 : 2;
    if (status === 'A' || !isTestPath(before)) continue;
    if (status === 'D') {
      found.push(`${before} is a test that would be deleted`);
      continue;
    }
    if (!isTestPath(after) || (isRunnableTest(before) && !isRunnableTest(after))) {
      found.push(`${before} would no longer be a test`);
      continue;
    }
    if (moved && !(await isPickedUp(workspace, before, after, signal))) {
      found.push(`${before} would move to where nothing is known to run it`);
      continue;
    }
    const [old, now] = await Promise.all([
      readAt(workspace, workspace.baseSha, before, signal),
      readAt(workspace, change.tree, after, signal),
    ]);
    const reason = weakenedTest(old ?? '', now ?? '');
    if (reason) found.push(`${after} ${reason}`);
  }
  return found;
}

/**
 * Which files a test program picks up is written in its settings, in too many ways to read. A
 * test of the same kind that is in the folder already shows that the folder is picked up.
 */
async function isPickedUp(
  workspace: Workspace,
  before: string,
  after: string,
  signal: AbortSignal,
): Promise<boolean> {
  const kind = (path: string) => basename(path).replace(/^[^.]*/, '');
  if (kind(before) !== kind(after)) return false;
  if (dirname(before) === dirname(after)) return true;
  const folder = dirname(after) === '.' ? '' : `${dirname(after)}/`;
  const beside = await workspace.git(
    ['ls-tree', '-z', '--name-only', workspace.baseSha, ...(folder ? ['--', folder] : [])],
    { signal },
  );
  return beside.split('\0').some((path) => isRunnableTest(path) && kind(path) === kind(after));
}

/** Turns a path a model named into one inside the copy, or null when it is not one. */
export function pathInside(workspace: Workspace, path: string): string | null {
  const normalized = normalizeRepositoryPath(path);
  return normalized === null ? null : join(workspace.tree, normalized);
}
