import { mayDeploy } from './config.ts';
import type { RunnerDeployment, RunnerDeploymentResult } from './contract.ts';
import { isCommitSha } from './contract.ts';
import { operatorEnvironment } from './environment.ts';
import { messageOf } from './errors.ts';
import { REQUIRED_CHECK } from './github.ts';
import { pause } from './http.ts';
import { run } from './process.ts';
import { servingCommit, settledCommit } from './releases.ts';
import type { Runner } from './task.ts';

export interface DeployTimes {
  readonly deployMs: number;
  /** How long to wait for production to change after a command that succeeded, or one that did not. */
  readonly settleMs: number;
  readonly failedSettleMs: number;
  readonly rollbackMs: number;
  readonly pollMs: number;
}

/** Together under the hour the server gives a deployment before it calls the runner lost. */
const TIMES: DeployTimes = {
  deployMs: 30 * 60_000,
  settleMs: 10 * 60_000,
  failedSettleMs: 30_000,
  rollbackMs: 10 * 60_000,
  pollMs: 5_000,
};

type Outcome = Omit<RunnerDeploymentResult, 'leaseToken'>;

/** The program is the operator's own word. The commit comes over the network, so it is only an argument. */
function commandFor(words: readonly string[], sha: string): { file: string; args: string[] } {
  const [file = '', ...args] = words;
  return { file, args: args.map((word) => word.replaceAll('{sha}', sha)) };
}

/** Reads production until it reports the commit twice in a row, and says what it reported last. */
async function waitFor(
  productionUrl: string,
  commit: string,
  forMs: number,
  pollMs: number,
): Promise<string | null> {
  const until = Date.now() + forMs;
  let seen = 0;
  for (;;) {
    const serving = await servingCommit(productionUrl);
    seen = serving === commit ? seen + 1 : 0;
    if (seen >= 2 || (Date.now() >= until && seen === 0)) return serving;
    await pause(pollMs);
  }
}

function named(commit: string | null): string {
  return commit === null ? 'no commit' : `commit ${commit.slice(0, 10)}`;
}

/** Why this commit may not go live, read again here, or null. */
async function refusal(runner: Runner, commit: string): Promise<string | null> {
  if (!mayDeploy(runner.config)) return 'this runner holds no deploy command';
  if (!isCommitSha(commit)) return 'the deployment names no commit';
  const main = await runner.git.fetchMain();
  if ((await runner.git.contains(main, commit)) !== true) return 'the commit is not on main';
  const check = await runner.github.requiredCheck(commit);
  return check === 'passing' ? null : `${REQUIRED_CHECK} is ${check} on this commit`;
}

async function carryOut(runner: Runner, commit: string, times: DeployTimes): Promise<Outcome> {
  const { config, git, log, source } = runner;
  const { productionUrl, deployCommand, rollbackCommand } = config;
  const previousSha = productionUrl ? await settledCommit(productionUrl, times.pollMs) : null;
  const unstarted = (state: Outcome['state'], reason: string): Outcome => {
    const evidence = `Nothing was started: ${reason}.`;
    return { state, previousSha, servingSha: previousSha, evidence };
  };
  const refused = await refusal(runner, commit);
  if (refused !== null) return unstarted('failed', refused);
  if (!productionUrl || !deployCommand) return unstarted('failed', 'this runner cannot deploy');
  // Somebody may have deployed since this was allowed, and an older commit would undo that.
  if (previousSha === null) {
    return unstarted('failed', 'production does not say which commit it serves');
  }
  await git.fetchCommit(previousSha);
  const held = await git.contains(previousSha, commit);
  if (held === null) {
    return unstarted(
      'failed',
      `this clone does not know ${named(previousSha)}, which production serves`,
    );
  }
  if (held) {
    return unstarted(
      'already_live',
      `production serves ${named(previousSha)}, which holds the change`,
    );
  }
  // A correction put live past main would be gone, so a person decides about it first.
  if ((await git.contains(commit, previousSha)) !== true) {
    return unstarted(
      'failed',
      `production serves ${named(previousSha)}, which is not part of ${named(commit)} and would be lost`,
    );
  }

  const options = { cwd: config.repository, env: operatorEnvironment(source) };
  const command = commandFor(deployCommand, commit);
  log(`deployment of ${commit.slice(0, 10)} started`);
  const result = await run(command.file, command.args, { ...options, timeoutMs: times.deployMs });
  const ended = `The deploy command ended with ${result.exitCode}.`;
  const settleMs = result.exitCode === 0 ? times.settleMs : times.failedSettleMs;
  const servingSha = await waitFor(productionUrl, commit, settleMs, times.pollMs);
  if (servingSha === commit) {
    const evidence = `Production reports ${named(commit)}. ${ended}`;
    return { state: 'verified', previousSha, servingSha, evidence };
  }

  const found = `Production reports ${named(servingSha)} and not ${named(commit)}. ${ended}`;
  if (servingSha) await git.fetchCommit(servingSha);
  if (servingSha && (await git.contains(servingSha, commit)) === true) {
    const evidence = `${found} It holds the change and more, so somebody deployed after this. Nothing was rolled back.`;
    return { state: 'failed', previousSha, servingSha, evidence };
  }
  if (!rollbackCommand) {
    const evidence = `${found} No rollback command is set.`;
    return { state: 'failed', previousSha, servingSha, evidence };
  }

  log(`deployment of ${commit.slice(0, 10)} failed, rolling back`);
  const back = commandFor(rollbackCommand, previousSha);
  const undone = await run(back.file, back.args, { ...options, timeoutMs: times.rollbackMs });
  const after = await waitFor(
    productionUrl,
    previousSha,
    undone.exitCode === 0 ? times.settleMs / 2 : times.failedSettleMs,
    times.pollMs,
  );
  return {
    state: after === previousSha ? 'rolled_back' : 'rollback_failed',
    previousSha,
    servingSha: after,
    evidence: `${found} The rollback command ended with ${undone.exitCode}, and production now reports ${named(after)}.`,
  };
}

/**
 * Puts one commit live that the server handed over. The answer is what production says about
 * itself afterwards. What a command printed or returned is only mentioned.
 */
export async function deploy(
  runner: Runner,
  deployment: RunnerDeployment,
  times: DeployTimes = TIMES,
): Promise<Outcome> {
  let outcome: Outcome;
  try {
    outcome = await carryOut(runner, deployment.commitSha, times);
  } catch (error) {
    const { productionUrl } = runner.config;
    outcome = {
      state: 'failed',
      previousSha: null,
      servingSha: productionUrl ? await servingCommit(productionUrl) : null,
      evidence: runner
        .redact(`The deployment stopped with an error: ${messageOf(error)}`)
        .slice(0, 600),
    };
  }
  await runner.api.finishDeployment(deployment.deploymentId, {
    ...outcome,
    leaseToken: deployment.leaseToken,
  });
  runner.log(`deployment of ${deployment.commitSha.slice(0, 10)}: ${outcome.state}`);
  return outcome;
}
