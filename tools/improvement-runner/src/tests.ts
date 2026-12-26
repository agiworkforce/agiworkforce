import { existsSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

import { groupByTool, isRunnableTest, programOf, shownCommand } from './check-programs.ts';
import type { CheckContext, TestGroup } from './check-programs.ts';
import { outputWorthReading } from './checks.ts';
import type { RunResult } from './process.ts';

const TEST_TIMEOUT_MS = 25 * 60_000;
const REPORT_FILE = 'test-report.json';

export interface TestReport {
  readonly state: 'passed' | 'failed' | 'skipped';
  readonly passed: number;
  readonly failed: number;
  /** Test files that failed, or the package when its tool failed without naming one. */
  readonly failedFiles: readonly string[];
  /** Test files a tool ran to the end and found good. */
  readonly passedFiles: readonly string[];
  readonly commands: readonly string[];
  readonly exitCode: number | null;
  readonly durationMs: number;
  readonly tail: string;
  /** What was not run, and why. */
  readonly notes: readonly string[];
}

interface GroupResult {
  passed: number;
  failed: number;
  failedFiles: string[];
  passedFiles: string[];
  results: { command: string; result: RunResult }[];
  notes: string[];
}

/** What Vitest and Jest both write. */
interface JsonReport {
  numPassedTests?: number;
  numFailedTests?: number;
  testResults?: { name?: string; status?: string }[];
}

function emptyResult(note?: string): GroupResult {
  return {
    passed: 0,
    failed: 0,
    failedFiles: [],
    passedFiles: [],
    results: [],
    notes: note ? [note] : [],
  };
}

async function runWithReport(context: CheckContext, group: TestGroup): Promise<GroupResult> {
  const { workspace, sandbox } = context;
  const cwd = join(workspace.tree, group.folder);
  const entry = group.tool === 'vitest' ? 'vitest/vitest.mjs' : 'jest/bin/jest.js';
  const program = programOf(workspace.tree, group.folder, entry);
  if (program === null) {
    return emptyResult(`${group.tool} is not installed for ${group.folder || 'the root'}`);
  }

  const files = group.files.map((file) => relative(join('/', group.folder), join('/', file)));
  const outside = join(workspace.temporary, REPORT_FILE);
  const inside = sandbox.temporaryPath(workspace, REPORT_FILE);
  await rm(outside, { force: true });
  const args =
    group.tool === 'vitest'
      ? [
          'run',
          '--passWithNoTests',
          '--reporter=default',
          '--reporter=json',
          `--outputFile.json=${inside}`,
          ...files,
        ]
      : [
          '--ci',
          '--json',
          `--outputFile=${inside}`,
          '--passWithNoTests',
          '--runTestsByPath',
          ...files,
        ];
  const result = await sandbox.run(process.execPath, [program, ...args], {
    workspace,
    cwd,
    signal: context.signal,
    timeoutMs: TEST_TIMEOUT_MS,
  });

  const report = await readFile(outside, 'utf8')
    .then((text) => JSON.parse(text) as JsonReport)
    .catch(() => null);
  const failedFiles: string[] = [];
  const passedFiles: string[] = [];
  for (const row of report?.testResults ?? []) {
    const path = relative(workspace.tree, row.name ?? '');
    (row.status === 'passed' ? passedFiles : failedFiles).push(path);
  }
  const name = group.folder || 'the root';
  if (result.exitCode === 0 && passedFiles.length === 0 && failedFiles.length === 0) {
    return emptyResult(`${group.tool} runs none of these tests in ${name}`);
  }
  // No report, or a bad exit with only good files, is a fault of the run as a whole.
  if (result.exitCode !== 0 && failedFiles.length === 0) failedFiles.push(group.folder || '.');
  return {
    passed: report?.numPassedTests ?? 0,
    failed: report?.numFailedTests ?? 0,
    failedFiles,
    passedFiles,
    results: [{ command: shownCommand(group.folder, [relative(cwd, program), ...args]), result }],
    notes: [],
  };
}

async function runNodeTests(context: CheckContext, group: TestGroup): Promise<GroupResult> {
  const { workspace, sandbox } = context;
  const cwd = join(workspace.tree, group.folder);
  const total = emptyResult();
  for (const file of group.files) {
    const args = ['--test', '--test-reporter=tap', relative(cwd, join(workspace.tree, file))];
    const result = await sandbox.run(process.execPath, args, {
      workspace,
      cwd,
      signal: context.signal,
      timeoutMs: TEST_TIMEOUT_MS,
    });
    total.passed += Number(/^# pass (\d+)$/m.exec(result.stdout)?.[1] ?? 0);
    total.failed += Number(/^# fail (\d+)$/m.exec(result.stdout)?.[1] ?? 0);
    (result.exitCode === 0 ? total.passedFiles : total.failedFiles).push(file);
    total.results.push({ command: shownCommand(group.folder, args), result });
  }
  return total;
}

async function runCargoTests(context: CheckContext, group: TestGroup): Promise<GroupResult> {
  const { workspace, sandbox } = context;
  const name = group.folder || 'the root';
  if (!(await context.has('cargo'))) {
    return emptyResult(`${name} is Rust, and this machine has no cargo`);
  }
  const args = ['test', '--offline', '--quiet'];
  const result = await sandbox.run('cargo', args, {
    workspace,
    cwd: join(workspace.tree, group.folder),
    signal: context.signal,
    timeoutMs: TEST_TIMEOUT_MS,
  });
  let passed = 0;
  let failed = 0;
  for (const row of result.stdout.matchAll(/test result: \w+\. (\d+) passed; (\d+) failed/g)) {
    passed += Number(row[1]);
    failed += Number(row[2]);
  }
  // Cargo reports crates and not files, so the test files of one stand or fall together.
  const tests = group.files.filter(isRunnableTest);
  const good = result.exitCode === 0;
  return {
    passed,
    failed,
    failedFiles: good ? [] : tests.length > 0 ? tests : [group.folder || '.'],
    passedFiles: good ? tests : [],
    results: [{ command: shownCommand(group.folder, args, 'cargo'), result }],
    notes: [],
  };
}

/** Runs exactly these test files, and for Rust the tests of the crate a file is in. */
export async function runTests(
  context: CheckContext,
  files: readonly string[],
): Promise<TestReport> {
  const total = emptyResult();
  const runnable = files.filter(
    (file) =>
      (isRunnableTest(file) || extname(file) === '.rs') &&
      existsSync(join(context.workspace.tree, file)),
  );
  for (const group of await groupByTool(context.workspace.tree, runnable)) {
    if (context.signal.aborted) break;
    const part =
      group.tool === 'cargo'
        ? await runCargoTests(context, group)
        : group.tool === 'node'
          ? await runNodeTests(context, group)
          : await runWithReport(context, group);
    total.passed += part.passed;
    total.failed += part.failed;
    total.failedFiles.push(...part.failedFiles);
    total.passedFiles.push(...part.passedFiles);
    total.results.push(...part.results);
    total.notes.push(...part.notes);
  }
  const worst = total.results.find(({ result }) => result.exitCode !== 0) ?? total.results.at(-1);
  const ran = total.results.length > 0;
  return {
    state: total.failedFiles.length > 0 ? 'failed' : ran ? 'passed' : 'skipped',
    passed: total.passed,
    failed: total.failed,
    failedFiles: total.failedFiles,
    passedFiles: total.passedFiles,
    commands: total.results.map(({ command }) => command),
    exitCode: worst?.result.exitCode ?? null,
    durationMs: total.results.reduce((all, { result }) => all + result.durationMs, 0),
    tail: outputWorthReading(total.results),
    notes: total.notes,
  };
}
