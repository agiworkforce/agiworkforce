import { join } from 'node:path';

import type { RunnerApi } from './api.ts';
import type { RunnerConfig } from './config.ts';
import type { TaskContext } from './context.ts';
import type { RunnerFinishRequest, RunnerTask } from './contract.ts';
import type { FindsCredential } from './credentials.ts';
import type { Engine } from './engines/engine.ts';
import { toolEnvironment } from './environment.ts';
import type { Environment } from './environment.ts';
import { messageOf, TaskBlocked, TaskFailed, TaskStopped } from './errors.ts';
import { fix } from './fix.ts';
import type { GitHub } from './github.ts';
import type { Git } from './git.ts';
import { investigate } from './investigate.ts';
import { holdLease, throwIfStopped } from './lease.ts';
import type { Lease } from './lease.ts';
import type { Log } from './log.ts';
import { run } from './process.ts';
import { systemRules } from './prompts.ts';
import type { Redact } from './redact.ts';
import { repositoryRules } from './rules.ts';
import type { Sandbox } from './sandbox.ts';
import { Spending } from './spending.ts';
import { clean, createStepReporter } from './steps.ts';
import { createWorkspace, installPackages, removeWorkspace } from './workspace.ts';
import type { Workspace } from './workspace.ts';

export interface Runner {
  readonly config: RunnerConfig;
  readonly source: Environment;
  readonly api: RunnerApi;
  readonly git: Git;
  readonly github: GitHub;
  readonly engine: Engine;
  readonly sandbox: Sandbox;
  readonly root: string;
  readonly redact: Redact;
  readonly findsCredential: FindsCredential;
  readonly log: Log;
  readonly shutdown: AbortSignal;
  readonly heartbeatMs?: number;
}

/** The id names a folder that is deleted afterwards, so it may hold no path. */
const TASK_ID = /^[0-9a-f-]{36}$/;

function programFinder(source: Environment): (program: string) => Promise<boolean> {
  const known = new Map<string, Promise<boolean>>();
  return (program) => {
    const answer =
      known.get(program) ??
      run(program, ['--version'], {
        cwd: '/',
        env: toolEnvironment(source),
        timeoutMs: 30_000,
      }).then((result) => result.exitCode === 0);
    known.set(program, answer);
    return answer;
  };
}

/** Does one task from the copy to the answer, and always gives the copy back. */
export async function runTask(runner: Runner, task: RunnerTask): Promise<void> {
  const { api, log } = runner;
  log(`task ${task.id}: ${task.kind} for ${task.issue.ref}, attempt ${task.attempt}`);
  const spending = new Spending(task.budgetMicrousd);
  const lease = holdLease({
    api,
    task,
    spending,
    log,
    shutdown: runner.shutdown,
    heartbeatMs: runner.heartbeatMs,
  });

  let result: RunnerFinishRequest;
  try {
    result = await work(runner, task, spending, lease);
  } catch (error) {
    // A child killed by a stop fails in its own way first; the stop is the reason that counts.
    const cause: unknown = lease.signal.aborted ? lease.signal.reason : error;
    const reason = clean(messageOf(cause), runner.redact).slice(0, 600) || 'The task failed';
    log(`task ${task.id}: ${cause instanceof TaskStopped ? 'stopped' : 'failed'}`);
    result = {
      outcome: 'failed',
      leaseToken: task.leaseToken,
      spentMicrousd: spending.spent,
      reason,
      blocked: cause instanceof TaskBlocked,
    };
  } finally {
    lease.release();
  }

  try {
    const accepted = await api.finish(task, result);
    log(`task ${task.id}: ${accepted ? result.outcome : 'the server no longer wanted the result'}`);
  } catch (error) {
    log(`task ${task.id}: the result could not be handed in (${messageOf(error)})`);
  }
}

/**
 * A change for a security problem shows the weakness to whoever can read the repository, long
 * before it is live. In a public one a person makes it, through a private advisory.
 */
async function requirePrivateFix(runner: Runner, task: RunnerTask): Promise<void> {
  if (task.issue.kind !== 'security') return;
  const { isPrivate } = await runner.github.repository();
  if (isPrivate) return;
  throw new TaskBlocked(
    'The repository is public, so no agent writes this change. A person has to make it through a private security advisory.',
  );
}

async function work(
  runner: Runner,
  task: RunnerTask,
  spending: Spending,
  lease: Lease,
): Promise<RunnerFinishRequest> {
  const { signal } = lease;
  const report = createStepReporter(runner.api, task, runner.redact, runner.log);
  const startedAt = Date.now();
  if (!TASK_ID.test(task.id)) throw new TaskFailed('The task has no usable id');
  let workspace: Workspace;
  try {
    try {
      if (task.kind === 'fix') {
        await runner.git.requireTaskBranch(task.branch);
        await requirePrivateFix(runner, task);
      }
      workspace = await createWorkspace(runner.root, task.id, runner.git, signal);
      const install =
        task.kind === 'fix' ? await installPackages(workspace, runner.source, signal) : null;
      throwIfStopped(signal);
      await report('workspace', 'passed', {
        summary: `A copy of main at ${workspace.baseSha.slice(0, 10)}${install ? ', packages installed' : ''}`,
        command: install ? 'pnpm install --frozen-lockfile --prefer-offline' : null,
        exitCode: install?.exitCode ?? null,
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      throwIfStopped(signal);
      const summary = messageOf(error);
      await report('workspace', 'failed', { summary, durationMs: Date.now() - startedAt });
      throw error;
    }

    const context: TaskContext = {
      task,
      workspace,
      spending,
      report,
      signal,
      engine: runner.engine,
      rules: systemRules(await repositoryRules(workspace, task.issue, task.history), task),
      checks: {
        workspace,
        signal,
        sandbox: runner.sandbox,
        has: programFinder(runner.source),
      },
      git: runner.git,
      github: runner.github,
      redact: runner.redact,
      findsCredential: runner.findsCredential,
    };
    const done = { leaseToken: task.leaseToken };
    if (task.kind === 'investigate') {
      const result = await investigate(context);
      return { ...done, outcome: 'investigated', result, spentMicrousd: spending.spent };
    }
    const result = await fix(context);
    return { ...done, outcome: 'fixed', result, spentMicrousd: spending.spent };
  } finally {
    await removeWorkspace(join(runner.root, task.id), runner.git);
  }
}
