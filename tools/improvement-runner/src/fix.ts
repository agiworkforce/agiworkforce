import { describeFindings, readFix, readReview } from './answers.ts';
import type { Finding, FixAnswer } from './answers.ts';
import { assessChange, diffText, MAX_DIFF_CHARACTERS, recordChange } from './change.ts';
import type { Change, PolicyResult } from './change.ts';
import { formatFiles } from './checks.ts';
import { programOf } from './check-programs.ts';
import { commitMessage, commitSubject } from './commit-message.ts';
import { askModel, requireAnswer } from './context.ts';
import type { TaskContext } from './context.ts';
import type { FixResult } from './contract.ts';
import { messageOf, TaskBlocked, TaskFailed, TaskStopped } from './errors.ts';
import type { PullRequest } from './github.ts';
import { lastLine } from './git.ts';
import { throwIfStopped } from './lease.ts';
import { FIX_SCHEMA, fixPrompt, repairPrompt, REVIEW_SCHEMA, reviewPrompt } from './prompts.ts';
import { plainMarkdown, pullRequestBody } from './pull-request.ts';
import { verifyChange } from './verify.ts';
import type { Verification } from './verify.ts';

/** How often the engineer may correct a change whose checks failed, and one a review refused. */
const CHECK_REPAIRS = 2;
const REVIEW_REPAIRS = 1;
/** Kept back from the engineer, so that there is always money for a review. */
const REVIEW_SHARE = 0.15;

interface Draft {
  readonly answer: FixAnswer;
  readonly change: Change;
  readonly policy: PolicyResult;
  readonly verification: Verification;
  readonly notes: readonly Finding[];
}

async function implement(context: TaskContext, feedback: string | null): Promise<FixAnswer> {
  const { task, report } = context;
  const answered = await askModel(context, {
    mode: 'edit',
    prompt: feedback === null ? fixPrompt(task) : repairPrompt(task, feedback),
    schema: FIX_SCHEMA,
    keepShare: REVIEW_SHARE,
  });
  const ran = {
    command: answered.result.command,
    exitCode: answered.result.run.exitCode,
    durationMs: answered.result.run.durationMs,
    costMicrousd: answered.costMicrousd,
  };
  let answer: FixAnswer;
  try {
    answer = readFix(requireAnswer(answered));
  } catch (error) {
    const output = answered.result.run.tail;
    await report('implement', 'failed', { summary: messageOf(error), output, ...ran });
    throw error;
  }
  if (answer.outcome !== 'changed') {
    const summary = `The engineer made no change (${answer.outcome.replaceAll('_', ' ')}): ${answer.summary}`;
    await report('implement', 'failed', { summary, ...ran });
    throw new TaskFailed(summary.slice(0, 600));
  }
  await report('implement', 'passed', { summary: answer.summary.slice(0, 600), ...ran });
  return answer;
}

/** Records the change as it will be committed, and ends the task when a rule forbids it. */
async function decide(context: TaskContext): Promise<{ change: Change; policy: PolicyResult }> {
  const { task, workspace, checks, signal, report } = context;
  const startedAt = Date.now();
  const drafted = await recordChange(workspace, signal);
  await formatFiles(
    checks,
    drafted.files.map(({ path }) => path),
  );
  const change = await recordChange(workspace, signal);
  throwIfStopped(signal);
  if (change.files.length === 0) {
    const summary = 'The engineer said it changed something, and no file is different.';
    await report('change_policy', 'failed', { summary });
    throw new TaskFailed(summary);
  }
  const policy = await assessChange(workspace, change, task.issue, context.findsCredential, signal);
  const durationMs = Date.now() - startedAt;
  if (policy.stops.length > 0) {
    const summary = `The change is not allowed: ${policy.stops.join('; ')}`;
    await report('change_policy', 'failed', { summary, durationMs });
    throw new TaskBlocked(summary);
  }
  const { riskClass, reasons } = policy.risk;
  const size = `${change.files.length} files, ${change.linesChanged} lines`;
  await report('change_policy', 'passed', {
    summary: `${riskClass} risk, ${size}${reasons.length > 0 ? `: ${reasons.join('; ')}` : ''}`,
    durationMs,
  });
  return { change, policy };
}

/** A second model call that did not write the change. It sees the change, not the reasoning. */
async function review(context: TaskContext, change: Change): Promise<Finding[]> {
  const { task, workspace, report, signal } = context;
  const diff = await diffText(workspace, workspace.baseSha, change.tree, signal);
  if (diff.length > MAX_DIFF_CHARACTERS) {
    const summary = 'The change is too large to be reviewed in one piece.';
    await report('review', 'failed', { summary });
    throw new TaskBlocked(summary);
  }
  const answered = await askModel(context, {
    mode: 'read',
    prompt: reviewPrompt(task, diff),
    schema: REVIEW_SCHEMA,
  });
  const ran = {
    command: answered.result.command,
    exitCode: answered.result.run.exitCode,
    durationMs: answered.result.run.durationMs,
    costMicrousd: answered.costMicrousd,
  };
  let findings: Finding[];
  try {
    findings = readReview(requireAnswer(answered));
  } catch (error) {
    const output = answered.result.run.tail;
    await report('review', 'failed', { summary: messageOf(error), output, ...ran });
    throw error;
  }
  const blocking = findings.filter((finding) => finding.blocking);
  await report('review', blocking.length === 0 ? 'passed' : 'failed', {
    summary:
      blocking.length === 0
        ? `The reviewer found nothing that must change, and left ${findings.length} notes.`
        : `The reviewer refused the change for ${blocking.length} reasons.`,
    output: describeFindings(findings) || null,
    ...ran,
  });
  return findings;
}

async function write(context: TaskContext): Promise<Draft> {
  let checkRepairs = CHECK_REPAIRS;
  let reviewRepairs = REVIEW_REPAIRS;
  let feedback: string | null = null;
  for (;;) {
    const answer = await implement(context, feedback);
    const { change, policy } = await decide(context);
    const verification = await verifyChange(context, change, answer.noTestReason);
    if (verification.feedback !== null) {
      if (checkRepairs > 0) {
        checkRepairs -= 1;
        feedback = verification.feedback;
        continue;
      }
      // A change without a proven test may still be right. The pull request says so, and the
      // server then leaves the merge to a person.
      if (verification.broken) {
        throw new TaskFailed('The checks still fail after the engineer corrected the change twice');
      }
    }
    const findings = await review(context, change);
    const blocking = findings.filter((finding) => finding.blocking);
    if (blocking.length === 0) return { answer, change, policy, verification, notes: findings };
    if (reviewRepairs === 0) {
      throw new TaskFailed('The reviewer still refuses the change after it was corrected');
    }
    reviewRepairs -= 1;
    feedback = `A reviewer refused the change:\n\n${describeFindings(blocking)}`;
  }
}

/** The repository's own commit rules, run on the message. The commit itself runs no hook. */
async function messageIsAccepted(context: TaskContext, message: string): Promise<boolean> {
  const { workspace, sandbox, signal } = context.checks;
  const program = programOf(workspace.tree, '', '@commitlint/cli/cli.js');
  if (program === null) return true;
  const result = await sandbox.run(process.execPath, [program], {
    workspace,
    cwd: workspace.tree,
    signal,
    timeoutMs: 60_000,
    input: message,
  });
  return result.exitCode === 0;
}

async function subjectOf(context: TaskContext, draft: Draft): Promise<string> {
  const { issue } = context.task;
  const title = commitSubject(draft.answer.commitSubject, issue);
  return (await messageIsAccepted(context, commitMessage(title, issue)))
    ? title
    : commitSubject('', issue);
}

async function commit(context: TaskContext, draft: Draft, title: string): Promise<string> {
  const { task, workspace, report, signal } = context;
  const startedAt = Date.now();
  // Built from the recorded content, so what was checked and reviewed is what is committed.
  const result = await workspace.attemptGit(
    ['commit-tree', draft.change.tree, '-p', workspace.baseSha, '-F', '-'],
    { signal, input: commitMessage(title, task.issue) },
  );
  throwIfStopped(signal);
  const sha = result.stdout.trim();
  const passed = result.exitCode === 0;
  await report('commit', passed ? 'passed' : 'failed', {
    summary: passed ? `${sha.slice(0, 10)} ${title}` : `No commit was made: ${lastLine(result)}`,
    exitCode: result.exitCode,
    durationMs: Date.now() - startedAt,
  });
  if (!passed) throw new TaskFailed(`No commit was made: ${lastLine(result)}`);
  return sha;
}

async function push(context: TaskContext, sha: string): Promise<void> {
  const { task, git, report, signal } = context;
  const result = await git.push(sha, task.branch, signal);
  throwIfStopped(signal);
  const passed = result.exitCode === 0;
  await report('push', passed ? 'passed' : 'failed', {
    summary: passed ? `Pushed to ${task.branch}` : `The push was refused: ${lastLine(result)}`,
    command: `git push origin ${sha}:refs/heads/${task.branch}`,
    exitCode: result.exitCode,
    durationMs: result.durationMs,
    output: passed ? null : result.tail,
  });
  if (!passed) throw new TaskFailed(`The push was refused: ${context.redact(lastLine(result))}`);
}

async function open(
  context: TaskContext,
  text: { readonly title: string; readonly body: string },
): Promise<PullRequest> {
  const { task, report, github, redact } = context;
  const startedAt = Date.now();
  let pullRequest: PullRequest;
  try {
    pullRequest = await github.openPullRequest({ ...text, branch: task.branch });
  } catch (error) {
    const summary = `The pull request could not be opened: ${redact(messageOf(error))}`;
    await report('pull_request', 'failed', { summary, durationMs: Date.now() - startedAt });
    throw new TaskFailed(summary);
  }
  try {
    await report('pull_request', 'passed', {
      summary: `Opened pull request ${pullRequest.number}`,
      durationMs: Date.now() - startedAt,
    });
  } catch (error) {
    // A stop that comes now changes nothing about the pull request, so it is handed in all the same.
    if (!(error instanceof TaskStopped)) throw error;
  }
  return pullRequest;
}

export async function fix(context: TaskContext): Promise<FixResult> {
  const { task, workspace, redact } = context;
  const draft = await write(context);
  const { answer, change, policy, verification } = draft;
  const title = await subjectOf(context, draft);
  const body = pullRequestBody({
    issue: task.issue,
    answer,
    change,
    risk: policy.risk,
    checks: verification.lines.map(plainMarkdown),
    regressionTests: verification.regressionTests,
    notes: draft.notes,
  });
  // Before the commit, because what is pushed cannot be taken back.
  if ([title, body].some(context.findsCredential)) {
    throw new TaskBlocked(
      'The text of the pull request holds a credential, or something that looks like one',
    );
  }
  const headSha = await commit(context, draft, title);
  await push(context, headSha);
  const pullRequest = await open(context, { title, body: redact(body) });
  return {
    summary: redact(answer.summary),
    rootCause: redact(answer.rootCause),
    changedFiles: change.files.map(({ path }) => path),
    regressionTests: verification.regressionTests.slice(0, 40),
    testsFailWithoutFix: verification.regressionTests.length > 0,
    linesChanged: Math.min(change.linesChanged, 100_000),
    baseSha: workspace.baseSha,
    headSha,
    branch: task.branch,
    pullRequest: { number: pullRequest.number, url: pullRequest.url },
  };
}
