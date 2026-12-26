import { existsSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

import { nearest, programOf, SCRIPT, shownCommand } from './check-programs.ts';
import type { CheckContext } from './check-programs.ts';
import type { RunResult } from './process.ts';

const LINT_TIMEOUT_MS = 10 * 60_000;

const FORMATTED = /\.([cm]?[jt]sx?|json|md|css|scss|html|ya?ml)$/;

export interface LintReport {
  readonly state: 'passed' | 'failed' | 'skipped';
  readonly commands: readonly string[];
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly tail: string;
}

interface LintStep {
  readonly folder: string;
  readonly program: string;
  readonly args: readonly string[];
  readonly shown: string;
}

async function rustFolders(context: CheckContext, files: readonly string[]): Promise<string[]> {
  const { tree } = context.workspace;
  const folders = files
    .filter((file) => extname(file) === '.rs')
    .map((file) => nearest(tree, file, (path) => existsSync(join(path, 'Cargo.toml'))))
    .filter((folder) => folder !== null);
  if (folders.length === 0 || !(await context.has('cargo'))) return [];
  return [...new Set(folders)];
}

async function lintSteps(context: CheckContext, files: readonly string[]): Promise<LintStep[]> {
  const { tree } = context.workspace;
  const steps: LintStep[] = [];
  const addNode = (folder: string, program: string, args: readonly string[]) =>
    steps.push({
      folder,
      program: process.execPath,
      args: [program, ...args],
      shown: shownCommand(folder, [relative(join(tree, folder), program), ...args]),
    });

  const scripts = new Map<string, string[]>();
  for (const file of files.filter((candidate) => SCRIPT.test(candidate))) {
    const folder = nearest(tree, file, (candidate) =>
      existsSync(join(candidate, 'eslint.config.mjs')),
    );
    if (folder === null) continue;
    scripts.set(folder, [...(scripts.get(folder) ?? []), file]);
  }
  for (const [folder, group] of scripts) {
    const program = programOf(tree, folder, 'eslint/bin/eslint.js');
    if (program === null) continue;
    const paths = group.map((file) => relative(join('/', folder), join('/', file)));
    addNode(folder, program, ['--max-warnings=0', '--no-warn-ignored', '--', ...paths]);
  }

  const formatted = files.filter((file) => FORMATTED.test(file));
  const prettier = programOf(tree, '', 'prettier/bin/prettier.cjs');
  if (prettier && formatted.length > 0) {
    addNode('', prettier, ['--check', '--ignore-unknown', '--', ...formatted]);
  }
  for (const folder of await rustFolders(context, files)) {
    const args = ['fmt', '--', '--check'];
    steps.push({ folder, program: 'cargo', args, shown: shownCommand(folder, args, 'cargo') });
  }
  return steps;
}

/** What the commit hook would run on these files. The runner's own commit runs no hook. */
export async function runLint(
  context: CheckContext,
  files: readonly string[],
): Promise<LintReport> {
  const { workspace, sandbox, signal } = context;
  const present = files.filter((file) => existsSync(join(workspace.tree, file)));
  const results: { command: string; result: RunResult }[] = [];
  for (const step of await lintSteps(context, present)) {
    if (signal.aborted) break;
    const result = await sandbox.run(step.program, step.args, {
      workspace,
      cwd: join(workspace.tree, step.folder),
      signal,
      timeoutMs: LINT_TIMEOUT_MS,
    });
    results.push({ command: step.shown, result });
  }
  const failed = results.find(({ result }) => result.exitCode !== 0);
  return {
    state: failed ? 'failed' : results.length > 0 ? 'passed' : 'skipped',
    commands: results.map(({ command }) => command),
    exitCode: (failed ?? results.at(-1))?.result.exitCode ?? null,
    durationMs: results.reduce((all, { result }) => all + result.durationMs, 0),
    tail: outputWorthReading(results),
  };
}

/** Formats the files as the commit hook would. A file that cannot be parsed fails later, in lint. */
export async function formatFiles(context: CheckContext, files: readonly string[]): Promise<void> {
  const { workspace, sandbox, signal } = context;
  const options = { workspace, signal, timeoutMs: LINT_TIMEOUT_MS };
  const present = files.filter((file) => existsSync(join(workspace.tree, file)));
  const formatted = present.filter((file) => FORMATTED.test(file));
  const prettier = programOf(workspace.tree, '', 'prettier/bin/prettier.cjs');
  if (prettier && formatted.length > 0) {
    await sandbox.run(
      process.execPath,
      [prettier, '--write', '--ignore-unknown', '--log-level=error', '--', ...formatted],
      { ...options, cwd: workspace.tree },
    );
  }
  for (const folder of await rustFolders(context, present)) {
    await sandbox.run('cargo', ['fmt'], { ...options, cwd: join(workspace.tree, folder) });
  }
}

/** The output of what failed when something did, else of the last run. */
export function outputWorthReading(results: readonly { result: RunResult }[]): string {
  const failed = results.filter(({ result }) => result.exitCode !== 0);
  const shown = failed.length > 0 ? failed : results.slice(-1);
  return shown
    .map(({ result }) =>
      result.timedOut ? `${result.tail}\n(stopped: it took too long)` : result.tail,
    )
    .join('\n');
}
