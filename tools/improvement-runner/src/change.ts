import { join } from 'node:path';

import {
  assessChangeRisk,
  isTestPath,
  LOW_RISK_PATHS,
  normalizeRepositoryPath,
} from './contract.ts';
import type { ImprovementRiskAssessment, RunnerIssueBrief } from './contract.ts';
import { weakenedTest } from './test-strength.ts';
import type { Workspace } from './workspace.ts';

const LINK_MODES = new Map([
  ['120000', 'a link to another file'],
  ['160000', 'a repository inside the repository'],
]);

/** The most a change may be before nobody could review it. */
const MAX_FILES = 200;
export const MAX_DIFF_CHARACTERS = 300_000;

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
  }
  if (change.files.length > MAX_FILES) stops.push(`${change.files.length} files are too many`);
  stops.push(...(await findWeakenedTests(workspace, change, signal)));
  return { risk, stops };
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
    if (!isTestPath(after)) {
      found.push(`${before} would no longer be a test`);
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

/** Turns a path a model named into one inside the copy, or null when it is not one. */
export function pathInside(workspace: Workspace, path: string): string | null {
  const normalized = normalizeRepositoryPath(path);
  return normalized === null ? null : join(workspace.tree, normalized);
}
