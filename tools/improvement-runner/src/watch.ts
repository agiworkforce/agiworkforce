import type { RunnerFixObservation, RunnerWatchedFix } from './contract.ts';
import { isCommitSha } from './contract.ts';
import { DEFAULT_BRANCH } from './config.ts';
import { deploy } from './deploy.ts';
import { messageOf } from './errors.ts';
import type { PullRequest } from './github.ts';
import { deployCandidate, Releases } from './releases.ts';
import type { Runner } from './task.ts';

/** Why a merge the server allowed does not happen now, or null when nothing is in the way. */
async function whyNotMerge(
  runner: Runner,
  pull: PullRequest,
  allowed: string,
): Promise<{ reason: string } | { queued: boolean; hasQueue: boolean }> {
  if (pull.state !== 'open' || pull.draft) return { reason: 'the pull request is not open' };
  if (pull.baseBranch !== DEFAULT_BRANCH) return { reason: 'it does not merge into main' };
  if (!isCommitSha(allowed) || pull.headSha !== allowed) {
    return { reason: 'its commit is not the one that was allowed' };
  }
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
async function requestMerge(runner: Runner, pull: PullRequest, allowed: string): Promise<boolean> {
  const { github, log } = runner;
  const answer = await whyNotMerge(runner, pull, allowed);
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
  let pull = await github.pullRequest(fix.pullRequestNumber);
  const checks = await github.requiredCheck(pull.headSha);
  let mergeRequested = false;
  if (fix.merge && !pull.merged) {
    try {
      mergeRequested = await requestMerge(runner, pull, fix.merge.headSha);
      if (mergeRequested) pull = await github.pullRequest(fix.pullRequestNumber);
    } catch (error) {
      log(`pull request ${pull.number}: the merge was refused (${messageOf(error)})`);
    }
  }

  const found: RunnerFixObservation['releases'] = [];
  if (pull.merged && pull.mergeSha) {
    const read = await releases();
    for (const surface of new Set(fix.surfaces)) {
      const release = await read.of(surface, pull.mergeSha);
      if (release) found.push(release);
    }
  }
  return {
    fixId: fix.fixId,
    state: pull.merged ? 'merged' : pull.state,
    headSha: pull.headSha,
    checks,
    mergeSha: pull.mergeSha,
    mergedAt: pull.mergedAt,
    mergeRequested,
    releases: found,
  };
}

/** One look at everything that was opened and is not yet live and quiet. */
export async function watchOnce(runner: Runner): Promise<void> {
  const { api, git, config, log } = runner;
  const { fixes, deployment } = await api.watch();
  if (fixes.length === 0 && deployment === null) return;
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

  const merged = observations.flatMap(({ fixId, state, mergeSha }) => {
    const surfaces = fixes.find((fix) => fix.fixId === fixId)?.surfaces ?? [];
    return state === 'merged' && mergeSha && surfaces.includes('web') ? [mergeSha] : [];
  });
  const candidate =
    deployment === null && merged.length > 0
      ? await deployCandidate(git, config, await releases(), merged)
      : null;
  if (observations.length > 0) {
    await api.observe({ fixes: observations, deployCandidate: candidate });
    log(`${observations.length} fixes observed`);
  }
  if (deployment) await deploy(runner, deployment);
}
