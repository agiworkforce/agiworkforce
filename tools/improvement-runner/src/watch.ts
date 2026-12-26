import type { RunnerFixObservation, RunnerWatchedFix } from './contract.ts';
import { assessChangeRisk, isCommitSha } from './contract.ts';
import { DEFAULT_BRANCH, mayDeploy } from './config.ts';
import { deploy } from './deploy.ts';
import { ConfigurationError, messageOf } from './errors.ts';
import { sameRepository } from './github.ts';
import type { PullRequest } from './github.ts';
import { deployCandidate, Releases } from './releases.ts';
import type { Runner } from './task.ts';

type Allowed = NonNullable<RunnerWatchedFix['merge']>;

/**
 * Whether the pull request holds what the server decided about. The server knows it only from a
 * runner, and whoever has the runner's credential can tell it anything, so it is read here again.
 */
async function whyNotTheSame(
  runner: Runner,
  pull: PullRequest,
  fix: RunnerWatchedFix,
  allowed: Allowed,
): Promise<string | null> {
  if (!sameRepository(pull.headRepository, runner.config.github.repository)) {
    return 'it comes from another repository';
  }
  if (pull.headBranch !== fix.branch) return 'it comes from another branch than the task was given';
  const files = await runner.github.pullRequestFiles(pull.number);
  const expected = new Set(allowed.files);
  if (
    files === null ||
    files.length !== expected.size ||
    !files.every((file) => expected.has(file))
  ) {
    return 'its files are not the ones the merge was allowed for';
  }
  const { forbidden } = assessChangeRisk({ files });
  return forbidden.length > 0 ? 'it touches files no agent may edit' : null;
}

/** Why a merge the server allowed does not happen now, or what GitHub says about its queue. */
async function whyNotMerge(
  runner: Runner,
  pull: PullRequest,
  fix: RunnerWatchedFix,
  merge: Allowed,
): Promise<{ reason: string } | { queued: boolean; hasQueue: boolean }> {
  const allowed = merge.headSha;
  if (pull.state !== 'open' || pull.draft) return { reason: 'the pull request is not open' };
  if (pull.baseBranch !== DEFAULT_BRANCH) return { reason: 'it does not merge into main' };
  if (!isCommitSha(allowed) || pull.headSha !== allowed) {
    return { reason: 'its commit is not the one that was allowed' };
  }
  const other = await whyNotTheSame(runner, pull, fix, merge);
  if (other !== null) return { reason: other };
  // Read after the files, so the list just compared is the one of this commit.
  const facts = await runner.github.mergeFacts(pull.number);
  if (facts.headSha !== allowed) return { reason: 'a new commit was added' };
  if (facts.unresolvedThreads > 0) return { reason: 'a review conversation is open' };
  if (!facts.mergeable) return { reason: 'it cannot be merged into main as it is' };
  const checks = await runner.github.requiredCheck(allowed);
  if (checks !== 'passing') return { reason: `the required check is ${checks}` };
  return { queued: facts.queued, hasQueue: facts.hasQueue };
}

/**
 * Asks for the merge of exactly the commit the server allowed, after reading the same facts
 * again here. Both ways carry that commit, so GitHub refuses when the branch moved meanwhile.
 */
async function requestMerge(
  runner: Runner,
  pull: PullRequest,
  fix: RunnerWatchedFix,
  merge: Allowed,
): Promise<boolean> {
  const { github, log } = runner;
  const allowed = merge.headSha;
  const answer = await whyNotMerge(runner, pull, fix, merge);
  if ('reason' in answer) {
    log(`pull request ${pull.number}: not merged, ${answer.reason}`);
    return false;
  }
  if (answer.queued) return true;
  if (answer.hasQueue) {
    await github.enqueue(pull, allowed);
    log(`pull request ${pull.number}: added to the merge queue`);
    return true;
  }
  // Without a queue nothing tests the merged result, so the branch must already hold main.
  if ((await github.commitsBehind(allowed)) > 0) {
    log(`pull request ${pull.number}: not merged, main has moved on`);
    return false;
  }
  const { methods } = await github.repository();
  await github.mergeCommit(pull.number, allowed, methods[0] ?? 'merge');
  log(`pull request ${pull.number}: merged`);
  return true;
}

async function observe(
  runner: Runner,
  fix: RunnerWatchedFix,
  releases: () => Promise<Releases>,
): Promise<RunnerFixObservation> {
  const { github, log } = runner;
  let readAt = new Date();
  // Asked first: one that is still open afterwards was dropped by the queue and not merged by it.
  const queued = fix.mergeRequested
    ? (await github.mergeFacts(fix.pullRequestNumber)).queued
    : null;
  let pull = await github.pullRequest(fix.pullRequestNumber);
  // What a merge the server knows already held was decided about then.
  const files = fix.mergeSha === null ? await github.pullRequestFiles(pull.number) : null;
  const checks = await github.requiredCheck(pull.headSha);
  let mergeRequested = false;
  if (fix.merge && !pull.merged) {
    try {
      mergeRequested = await requestMerge(runner, pull, fix, fix.merge);
      if (mergeRequested) {
        // Newer than what another runner read before the merge was asked for.
        readAt = new Date();
        pull = await github.pullRequest(fix.pullRequestNumber);
      }
    } catch (error) {
      log(`pull request ${pull.number}: the merge was refused (${messageOf(error)})`);
    }
  }

  const found: RunnerFixObservation['releases'] = [];
  if (pull.merged && pull.mergeSha) {
    const read = await releases();
    if (read.readAt < readAt) readAt = read.readAt;
    for (const surface of new Set(fix.surfaces)) {
      const release = await read.of(surface, pull.mergeSha);
      if (release) found.push(release);
    }
  }
  return {
    fixId: fix.fixId,
    readAt: readAt.toISOString(),
    state: pull.merged ? 'merged' : pull.state,
    headSha: pull.headSha,
    headBranch: pull.headBranch,
    headRepository: pull.headRepository,
    files,
    checks,
    mergeSha: pull.mergeSha,
    mergedAt: pull.mergedAt,
    mergeRequested,
    queued: mergeRequested ? null : queued,
    releases: found,
  };
}

/** One look at everything that was opened and is not yet live and quiet. */
export async function watchOnce(runner: Runner): Promise<void> {
  const { api, config, log } = runner;
  const { repository, fixes, waitingForWeb } = await api.watch();
  if (!sameRepository(repository, config.github.repository)) {
    throw new ConfigurationError(notOurs(repository, config.github.repository));
  }
  if (fixes.length > 0 || waitingForWeb.length > 0) await lookAt(runner, fixes, waitingForWeb);
  if (!mayDeploy(config) || runner.shutdown.aborted) return;
  // Taken at the last moment: a deployment nobody carries out holds up the others for an hour.
  const deployment = await api.takeDeployment();
  if (!deployment) return;
  log(`deployment of ${deployment.commitSha.slice(0, 10)} taken`);
  await deploy(runner, deployment);
}

export function notOurs(theirs: string | null, ours: string): string {
  return theirs === null
    ? 'the web app has no IMPROVEMENT_GITHUB_REPOSITORY, so it takes no pull request from anybody'
    : `the web app follows ${theirs} and this runner works on ${ours}`;
}

async function lookAt(
  runner: Runner,
  fixes: readonly RunnerWatchedFix[],
  waitingForWeb: readonly string[],
): Promise<void> {
  const { api, git, config, log } = runner;
  await git.fetchMain();

  let reading: Promise<Releases> | null = null;
  const releases = () => (reading ??= Releases.read(git, config, log));
  const observations: RunnerFixObservation[] = [];
  for (const fix of fixes) {
    try {
      observations.push(await observe(runner, fix, releases));
    } catch (error) {
      log(`pull request ${fix.pullRequestNumber}: could not be read (${messageOf(error)})`);
    }
  }

  const justMerged = observations.flatMap((seen) => {
    const known = fixes.find((fix) => fix.fixId === seen.fixId);
    const ours =
      seen.headBranch === known?.branch &&
      sameRepository(seen.headRepository, config.github.repository);
    const news = seen.state === 'merged' && ours && known.surfaces.includes('web');
    return news && seen.mergeSha ? [seen.mergeSha] : [];
  });
  // The server names every fix that waits, so one that could not be read here is not forgotten.
  const merged = [...new Set([...waitingForWeb, ...justMerged])];
  const candidate =
    mayDeploy(config) && merged.length > 0
      ? await deployCandidate(git, config, await releases(), merged)
      : null;
  if (observations.length === 0 && candidate === null) return;
  await api.observe({ fixes: observations, deployCandidate: candidate });
  log(`${observations.length} fixes observed`);
}
