import { isRunnableTest } from './check-programs.ts';
import { runLint } from './checks.ts';
import { isTextOrStyling, restoreChange, showTestsWithoutFix } from './change.ts';
import type { Change } from './change.ts';
import type { TaskContext } from './context.ts';
import { isTestPath } from './contract.ts';
import { throwIfStopped } from './lease.ts';
import { relatedTests } from './related-tests.ts';
import { runTests } from './tests.ts';
import type { TestReport } from './tests.ts';

/** What came back from a check, for the model. The end of an output is where the reason is. */
const FEEDBACK_LENGTH = 6_000;

export interface Verification {
  /** What the model has to correct, or null when nothing is wrong. */
  readonly feedback: string | null;
  /** The change breaks a test or a lint rule. A test that proves nothing does not count here. */
  readonly broken: boolean;
  /** The new or changed tests seen to fail without the change. */
  readonly regressionTests: readonly string[];
  /** One line for each check, for the pull request. */
  readonly lines: readonly string[];
}

function present(change: Change): string[] {
  return change.files.filter(({ status }) => status !== 'deleted').map(({ path }) => path);
}

function namesOf(files: readonly string[]): string {
  const shown = files.slice(0, 5).join(', ');
  return files.length > 5 ? `${shown} and ${files.length - 5} more` : shown;
}

/**
 * Takes the change away, keeps its tests, and runs them. Only a test that then fails shows the
 * fault, so only such a test counts as a regression test.
 */
async function proveTests(
  context: TaskContext,
  change: Change,
  noTestReason: string | null,
): Promise<{ proven: string[]; feedback: string | null; line: string }> {
  const { workspace, report, checks } = context;
  const tests = present(change).filter(isRunnableTest);
  const source = change.files.filter(({ path }) => !isTestPath(path));
  const skip = async (reason: string, feedback: string | null = null) => {
    await report('test_fails_without_fix', 'skipped', { summary: reason });
    return { proven: [], feedback, line: `Test without the change: not run. ${reason}` };
  };

  if (source.length === 0) return skip('Only tests changed, so there is no fix to take away.');
  if (tests.length === 0) {
    if (source.every(({ path }) => isTextOrStyling(path))) {
      return skip('Only text or styling changed.');
    }
    if (noTestReason) return skip(`The engineer added no test: ${noTestReason}`);
    return skip(
      'The change holds no test.',
      'The change has no test. Add one that fails without it, or say in noTestReason why none can.',
    );
  }

  let without: TestReport;
  try {
    await showTestsWithoutFix(workspace, change);
    without = await runTests(checks, tests);
  } finally {
    await restoreChange(workspace, change);
  }
  throwIfStopped(context.signal);
  if (without.state === 'skipped') {
    return skip(without.notes.join('. ') || 'No program on this machine runs these tests.');
  }
  const proven = tests.filter((test) => without.failedFiles.includes(test));
  const ran = {
    command: without.commands.join(' ; '),
    exitCode: without.exitCode,
    durationMs: without.durationMs,
    output: without.tail,
  };
  if (proven.length > 0) {
    const summary = `Without the change ${proven.length} of ${tests.length} test files fail, as they should.`;
    await report('test_fails_without_fix', 'passed', { summary, ...ran });
    return { proven, feedback: null, line: summary };
  }
  const summary = 'The tests pass without the change, so they do not show the fault.';
  await report('test_fails_without_fix', 'failed', { summary, ...ran });
  return {
    proven: [],
    feedback:
      `With your change taken away, ${namesOf(tests)} still passes, so it does not show the fault. ` +
      'Make it exercise what the change corrects.',
    line: summary,
  };
}

/**
 * Of what failed, what fails on the main branch too, on this machine. A failure that names no
 * test file, such as a crate that cannot be built here, is asked about with everything that ran.
 */
async function failingAnyway(
  context: TaskContext,
  change: Change,
  ran: readonly string[],
  failed: readonly string[],
): Promise<string[]> {
  const changed = new Set(change.files.map(({ path }) => path));
  const others = failed.filter((file) => !changed.has(file));
  if (others.length === 0) return [];
  await context.workspace.git(['read-tree', '--reset', '-u', context.workspace.baseSha]);
  try {
    const before = await runTests(context.checks, others.every(isRunnableTest) ? others : ran);
    return others.filter((file) => before.failedFiles.includes(file));
  } finally {
    await restoreChange(context.workspace, change);
  }
}

async function checkTests(
  context: TaskContext,
  change: Change,
): Promise<{ feedback: string | null; line: string; passedFiles: readonly string[] }> {
  const files = present(change);
  const related = await relatedTests(context.workspace, files);
  const rust = files.filter((file) => file.endsWith('.rs') && !isRunnableTest(file));
  const chosen = [...related.tests, ...rust];
  const tests = await runTests(context.checks, chosen);
  await restoreChange(context.workspace, change);
  throwIfStopped(context.signal);
  if (tests.state === 'skipped') {
    const reason = tests.notes.join('. ') || 'No test on this machine reaches the changed files.';
    await context.report('tests', 'skipped', { summary: reason });
    return { feedback: null, line: `Related tests: not run. ${reason}`, passedFiles: [] };
  }

  const anyway = await failingAnyway(context, change, chosen, tests.failedFiles);
  throwIfStopped(context.signal);
  const broken = tests.failedFiles.filter((file) => !anyway.includes(file));
  const already =
    anyway.length > 0
      ? ` ${anyway.length} more test files fail with and without the change on this machine: ${namesOf(anyway)}.`
      : '';
  const left = related.left > 0 ? [`${related.left} more tests that reach it`] : [];
  const missing = [...tests.notes, ...left];
  const notRun = missing.length > 0 ? ` Not run: ${missing.join('. ')}.` : '';
  const counted = `${tests.passed} passed, ${tests.failed} failed`;
  const summary =
    broken.length === 0
      ? `Related tests: ${counted}.${already}${notRun}`
      : `Related tests: ${counted}. Broken by the change: ${namesOf(broken)}.${already}${notRun}`;
  // Nothing passed and nothing is the change's fault: these tests cannot run on this machine.
  const useless = broken.length === 0 && tests.passed === 0 && anyway.length > 0;
  await context.report('tests', useless ? 'skipped' : broken.length === 0 ? 'passed' : 'failed', {
    summary,
    command: tests.commands.join(' ; '),
    exitCode: tests.exitCode,
    durationMs: tests.durationMs,
    output: tests.tail,
  });
  return {
    feedback:
      broken.length === 0
        ? null
        : `These tests fail with your change: ${namesOf(broken)}\n\n${tests.tail.slice(-FEEDBACK_LENGTH)}`,
    line: summary,
    passedFiles: tests.passedFiles,
  };
}

async function checkLint(
  context: TaskContext,
  change: Change,
): Promise<{ feedback: string | null; line: string }> {
  const lint = await runLint(context.checks, present(change));
  await restoreChange(context.workspace, change);
  throwIfStopped(context.signal);
  if (lint.state === 'skipped') {
    const summary = 'No linter on this machine covers the changed files.';
    await context.report('lint', 'skipped', { summary });
    return { feedback: null, line: `Lint: not run. ${summary}` };
  }
  const summary = lint.state === 'passed' ? 'Lint: clean.' : 'Lint: problems found.';
  await context.report('lint', lint.state, {
    summary,
    command: lint.commands.join(' ; '),
    exitCode: lint.exitCode,
    durationMs: lint.durationMs,
    output: lint.tail,
  });
  return {
    feedback:
      lint.state === 'passed'
        ? null
        : `The linter refused the change:\n\n${lint.tail.slice(-FEEDBACK_LENGTH)}`,
    line: summary,
  };
}

/** Proves, tests and lints one recorded change, and leaves the copy exactly as recorded. */
export async function verifyChange(
  context: TaskContext,
  change: Change,
  noTestReason: string | null,
): Promise<Verification> {
  const proof = await proveTests(context, change, noTestReason);
  const tests = await checkTests(context, change);
  const lint = await checkLint(context, change);
  const feedback = [tests.feedback, lint.feedback, proof.feedback].filter((part) => part !== null);
  return {
    feedback: feedback.length > 0 ? feedback.join('\n\n') : null,
    broken: tests.feedback !== null || lint.feedback !== null,
    // One that also fails with the change proves nothing yet.
    regressionTests: proof.proven.filter((test) => tests.passedFiles.includes(test)),
    lines: [proof.line, tests.line, lint.line],
  };
}
