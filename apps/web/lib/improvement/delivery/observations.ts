import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  RunnerFixObservation,
  RunnerObservationsRequest,
} from '@agiworkforce/cloud-contracts/improvement';
import { assessChangeRisk } from '@agiworkforce/cloud-contracts/improvement-risk';

import { logger } from '@/lib/logger';

import { readAgentPolicy } from '../agents/agent-service';
import {
  ENGINE_ACTOR,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
} from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';
import { runnerSeenRecently } from '../tasks/runners';
import { safeText } from '../tasks/safe-text';

import { requestApproval, supersedeApprovals } from './approvals';
import { pauseAreasOfIssue, readPausedAreas } from './areas';
import { considerDeployment } from './deployments';
import { RunnerNotSeenError } from './errors';
import {
  WAITS_FOR_MERGE,
  coverApps,
  mergeDecisionFor,
  readFix,
  repositoryPaths,
  type FixRecord,
} from './fixes';
import { followRelease, latestMergedFix, moveToMerged } from './issue-path';
import { isImprovementRepository } from './repository';

const EVIDENCE_MAX = 600;
const ROLLED_BACK = 'rolled_back';
const FIX_COMMIT_CHANGED = 'fix_commit_changed';
const FIX_REOPENED = 'fix_reopened';

interface ObservationContext {
  readonly actor: IssueActor;
  readonly engineOn: boolean;
  readonly monitorHours: number;
  readonly autoMerge: 'none' | 'low' | 'medium';
  readonly pausedAreas: ReadonlySet<string>;
}

/**
 * Applies what a runner saw. It says the same every minute, so each part acts on the
 * difference from what is stored and an observation applied twice changes nothing. Each
 * fix has its own transaction: one that cannot be applied does not hold back the others.
 */
export async function applyObservations(
  db: DatabaseAdapter,
  body: RunnerObservationsRequest,
): Promise<void> {
  if (!(await runnerSeenRecently(db, body.runnerId))) throw new RunnerNotSeenError();
  const engineOn = await improvementEngineOn(db);
  const settings = await readImprovementSettings(db);
  const context: ObservationContext = {
    actor: { kind: 'runner', id: body.runnerId },
    engineOn,
    monitorHours: settings.monitorHours,
    autoMerge: settings.autoMerge,
    pausedAreas: await readPausedAreas(db),
  };
  for (const observation of body.fixes) {
    try {
      await db.transaction((tx) => applyObservation(tx, observation, context));
    } catch (error) {
      logger.error({ error, fixId: observation.fixId }, '[improvement] observation not applied');
    }
  }
  if (!body.deployCandidate || !engineOn) return;
  if (!(await readAgentPolicy(db, 'release_watcher')).enabled) return;
  await considerDeployment(db, body.deployCandidate, settings.autoDeploy);
}

/**
 * A reading older than the stored one changes nothing: with two runners, or a slow one, the
 * later reading may be handed in first. The runners' own times are compared with each other;
 * this server's clock only keeps one that runs ahead from claiming the future.
 */
async function applyObservation(
  tx: DatabaseAdapter,
  seen: RunnerFixObservation,
  context: ObservationContext,
): Promise<void> {
  const [known] = await tx.query<{ issue_id: string }>(
    'select issue_id from public.improvement_fixes where id = $1::uuid',
    [seen.fixId],
  );
  if (!known) return;
  await lockIssue(tx, known.issue_id);
  await tx.query('select id from public.improvement_fixes where id = $1::uuid for update', [
    seen.fixId,
  ]);
  const before = await readFix(tx, seen.fixId);
  if (!before) return;

  // What a runner did is done, however old the rest of what it says.
  if (seen.mergeRequested) await noteMergeRequest(tx, before, seen, context.actor);
  const readAt = Math.min(Date.parse(seen.readAt), Date.now());
  if (before.observedAt !== null && readAt < before.observedAt) return;

  const foreign = before.state === 'merged' ? null : whyForeign(before, seen);
  if (before.state !== 'merged' && !foreign) {
    await applyHead(tx, before, seen, context.actor);
    await applyFiles(tx, before, seen, context.actor);
  }
  const fix = (await readFix(tx, seen.fixId)) ?? before;
  await applyState(tx, fix, seen, context, {
    readAt: new Date(readAt),
    foreign,
    outside: !before.watched || before.headSha !== seen.headSha,
  });
  const now = await readFix(tx, seen.fixId);
  if (now?.state === 'merged') await applyReleases(tx, now, seen, context, new Date(readAt));
  if (now?.state === 'open') await applyReview(tx, now, context);
}

/** Set once for each commit, so the merge of a commit is asked for once. */
async function noteMergeRequest(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  actor: IssueActor,
): Promise<void> {
  if (fix.state !== 'open' || fix.mergeRequested || fix.headSha !== seen.headSha) return;
  await tx.execute(
    'update public.improvement_fixes set merge_requested_at = now() where id = $1::uuid',
    [fix.id],
  );
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'merge_requested',
    actor,
    detail: { fixId: fix.id, headSha: seen.headSha },
  });
}

/** Why a pull request is not the one this fix is about. Only its own branch can hold its change. */
function whyForeign(fix: FixRecord, seen: RunnerFixObservation): string | null {
  if (!isImprovementRepository(seen.headRepository)) {
    return 'the pull request comes from another repository';
  }
  return seen.headBranch === fix.branch
    ? null
    : 'the pull request comes from another branch than the task was given';
}

/** A new head commit is another change: whatever was allowed for the old one no longer holds. */
async function applyHead(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  actor: IssueActor,
): Promise<void> {
  if (fix.headSha === seen.headSha) return;
  await tx.execute(
    `update public.improvement_fixes
        set head_sha = $2, merge_requested_at = null, merge_stuck_at = null where id = $1::uuid`,
    [fix.id, seen.headSha],
  );
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: FIX_COMMIT_CHANGED,
    actor,
    detail: { fixId: fix.id, fromSha: fix.headSha, toSha: seen.headSha },
  });
  await supersedeApprovals(
    tx,
    { action: 'merge', fixId: fix.id, exceptHeadSha: seen.headSha },
    'A new commit was added to the pull request.',
    actor,
  );
  const issue = await lockIssue(tx, fix.issueId);
  if (issue.status === 'awaiting_approval' && fix.newestFix && fix.state === 'open') {
    await transitionIssue(tx, {
      issueId: issue.id,
      to: 'pull_request_open',
      actor,
      note: 'A new commit was added, so the change is checked again.',
    });
  }
}

/**
 * Puts GitHub's own list of files in place of the one the task handed in, with the risk that
 * list has. Files the task did not name leave the merge to a person on GitHub.
 */
async function applyFiles(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  actor: IssueActor,
): Promise<void> {
  const files = repositoryPaths(seen.files ?? []);
  const risk = assessChangeRisk({
    files: seen.files ?? [],
    linesChanged: fix.linesChanged,
    issueKind: fix.issueKind,
    surfaces: fix.surfaces,
  });
  const problem = whyNotAsRecorded(fix, seen, files, risk.forbidden.length > 0);
  await tx.execute(
    `update public.improvement_fixes
        set not_as_recorded = $2,
            changed_files = case when cardinality($3::text[]) > 0 then $3::text[] else changed_files end,
            risk_class = case when cardinality($3::text[]) > 0 then $4 else risk_class end,
            risk_reasons = case when cardinality($3::text[]) > 0 then $5::text[] else risk_reasons end
      where id = $1::uuid`,
    [fix.id, problem, files, risk.riskClass, risk.reasons],
  );
  if (problem === null || problem === fix.notAsRecorded) return;
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_not_as_recorded',
    actor,
    note: `Pull request ${fix.pullRequestNumber} is not merged by the engine: ${problem}.`,
    detail: { fixId: fix.id, headSha: seen.headSha },
  });
  await supersedeApprovals(
    tx,
    { action: 'merge', fixId: fix.id },
    'The pull request is not what its task handed in.',
    actor,
  );
}

function whyNotAsRecorded(
  fix: FixRecord,
  seen: RunnerFixObservation,
  files: readonly string[],
  forbidden: boolean,
): string | null {
  if (seen.files === null) return 'it changes more files than can be listed';
  if (forbidden) return 'it touches files no agent may edit';
  const same =
    files.length === fix.reportedFiles.length &&
    files.every((file) => fix.reportedFiles.includes(file));
  return same ? null : 'its files are not the ones its task handed in';
}

async function applyState(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  context: ObservationContext,
  read: { readAt: Date; foreign: string | null; outside: boolean },
): Promise<void> {
  const { actor } = context;
  // A merge is final, and one without its commit is not proven yet.
  let state = fix.state === 'merged' ? 'merged' : seen.state;
  if (read.foreign) state = 'closed';
  const merges = state === 'merged' && fix.state !== 'merged';
  if (merges && !(seen.mergeSha && seen.mergedAt)) {
    logger.warn({ fixId: fix.id }, '[improvement] a merge was reported without its commit');
    return;
  }
  const givenBack =
    state === 'open' &&
    fix.mergeRequested &&
    !seen.mergeRequested &&
    !fix.stuck &&
    seen.queued === false;
  const stuck = givenBack || (state === 'open' && fix.stuck && seen.queued !== true);
  await tx.execute(
    `update public.improvement_fixes
        set state = $2, checks = $3,
            merge_sha = case when $2 = 'merged' then coalesce(merge_sha, $4) else merge_sha end,
            merged_at = case when $2 = 'merged'
                             then coalesce(merged_at, least($5::timestamptz, now())) else merged_at end,
            merged_outside = merged_outside or $6,
            merge_stuck_at = case when $7 then coalesce(merge_stuck_at, now()) end,
            not_as_recorded = coalesce($8, not_as_recorded),
            observed_at = $9::timestamptz
      where id = $1::uuid`,
    [
      fix.id,
      state,
      seen.checks,
      seen.mergeSha ?? null,
      seen.mergedAt ?? null,
      merges && read.outside,
      stuck,
      read.foreign,
      read.readAt.toISOString(),
    ],
  );
  if (givenBack) await afterGivenBack(tx, fix, actor);
  if (state === fix.state) return;
  if (state === 'merged') await afterMerge(tx, fix, seen, context, read.outside);
  else if (state === 'closed') await afterClose(tx, fix, actor, read.foreign);
  else {
    await recordIssueEvent(tx, {
      issueId: fix.issueId,
      kind: FIX_REOPENED,
      actor,
      detail: { fixId: fix.id, pullRequestNumber: fix.pullRequestNumber },
    });
  }
}

/**
 * The merge queue tried the commit on top of the others and dropped it. Trying again costs a
 * whole run of the checks and ends the same way, so whatever allowed the merge is used up and a
 * person is asked once.
 */
async function afterGivenBack(
  tx: DatabaseAdapter,
  fix: FixRecord,
  actor: IssueActor,
): Promise<void> {
  const reason = 'The merge queue gave the pull request back without merging it.';
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'merge_stuck',
    actor,
    note: reason,
    detail: { fixId: fix.id, headSha: fix.headSha },
  });
  await supersedeApprovals(tx, { action: 'merge', fixId: fix.id }, reason, actor);
}

async function afterMerge(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  context: ObservationContext,
  outside: boolean,
): Promise<void> {
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_merged',
    actor: context.actor,
    note: outside ? 'The engine had not seen the commit that was merged.' : null,
    detail: { fixId: fix.id, mergeSha: seen.mergeSha, approval: fix.approval, outside },
  });
  // A question nobody answered is moot. An approval that was given stays on record as given.
  await tx.execute(
    `update public.improvement_approvals set state = 'superseded',
            note = 'The pull request was merged before this was decided.'
      where fix_id = $1::uuid and action = 'merge' and state = 'pending'`,
    [fix.id],
  );
  const issue = await moveToMerged(
    tx,
    fix.issueId,
    context.actor,
    `Pull request ${fix.pullRequestNumber} was merged.`,
  );
  await followRelease(tx, { issue, actor: context.actor, monitorHours: context.monitorHours });
}

/** Somebody closed the pull request without merging it, or it never was this problem's change. */
async function afterClose(
  tx: DatabaseAdapter,
  fix: FixRecord,
  actor: IssueActor,
  foreign: string | null,
): Promise<void> {
  const note = foreign
    ? `Pull request ${fix.pullRequestNumber} is not followed: ${foreign}.`
    : `Pull request ${fix.pullRequestNumber} was closed without merging.`;
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_closed',
    actor,
    note: foreign ? note : null,
    detail: { fixId: fix.id, pullRequestNumber: fix.pullRequestNumber },
  });
  await supersedeApprovals(tx, { action: 'merge', fixId: fix.id }, note, actor);
  const issue = await lockIssue(tx, fix.issueId);
  if (!fix.newestFix) return;
  if (WAITS_FOR_MERGE.includes(issue.status)) {
    await transitionIssue(tx, { issueId: issue.id, to: 'ready_for_engineering', actor, note });
  }
}

/** Brings an open pull request to the person who has to decide about it, or takes the question back. */
async function applyReview(
  tx: DatabaseAdapter,
  fix: FixRecord,
  context: ObservationContext,
): Promise<void> {
  let open = fix;
  if (await returnsToReview(tx, fix)) {
    await transitionIssue(tx, {
      issueId: fix.issueId,
      to: 'pull_request_open',
      actor: context.actor,
      note: `Pull request ${fix.pullRequestNumber} is open with a commit nobody has turned down.`,
    });
    open = (await readFix(tx, fix.id)) ?? fix;
  }
  if (!WAITS_FOR_MERGE.includes(open.issueStatus)) {
    await supersedeApprovals(
      tx,
      { action: 'merge', fixId: open.id },
      'The problem no longer waits for this change.',
      ENGINE_ACTOR,
    );
    return;
  }
  if (context.engineOn) await askForMerge(tx, open, context);
}

/**
 * Whether a problem that went back to engineering has an open pull request to decide about
 * after all: one that was opened again, got a new commit, or was left by a stopped task. A
 * person who refused the change, or took the problem back, said so about what was there then.
 */
async function returnsToReview(tx: DatabaseAdapter, fix: FixRecord): Promise<boolean> {
  if (!fix.newestFix || fix.issueStatus !== 'ready_for_engineering') return false;
  const [last] = await tx.query<{ kind: string }>(
    `select e.kind from public.improvement_issue_events e
      where e.issue_id = $1::uuid
        and ((e.kind = any($3::text[]) and e.detail->>'fixId' = $2)
             or (e.actor_kind = 'staff' and e.to_status = 'ready_for_engineering'))
        and not exists (select 1 from public.improvement_tasks t
                         where t.issue_id = e.issue_id and t.state in ('queued', 'running'))
      order by e.id desc limit 1`,
    [fix.issueId, fix.id, ['fix_recorded', FIX_COMMIT_CHANGED, FIX_REOPENED]],
  );
  return last !== undefined && last.kind !== 'status_changed';
}

/**
 * Which apps serve the merged fix. An app that served it and no longer does was rolled
 * back, whichever word the runner used, because the fix is not where people are.
 */
async function applyReleases(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  context: ObservationContext,
  readAt: Date,
): Promise<void> {
  const latest = (await latestMergedFix(tx, fix.issueId)) === fix.id;
  if (latest) {
    // An app may have reported the problem since the pull request was opened or merged.
    await coverApps(tx, { fixId: fix.id, surfaces: fix.surfaces, changedFiles: fix.changedFiles });
  }
  const rows = await tx.query<{ surface: string; state: string }>(
    'select surface, state from public.improvement_fix_releases where fix_id = $1::uuid for update',
    [fix.id],
  );
  const stored = new Map(rows.map((row) => [row.surface, row.state]));
  const takenBack: string[] = [];
  let released = false;
  for (const release of seen.releases) {
    const before = stored.get(release.surface);
    if (before === undefined) continue;
    const after = release.state === 'waiting' && before !== 'waiting' ? ROLLED_BACK : release.state;
    const unchanged = after === before || (after === ROLLED_BACK && before === 'waiting');
    if (unchanged) {
      // The end of a watch asks whether production was looked at since, so that is kept too.
      await tx.execute(
        `update public.improvement_fix_releases set observed_at = $3::timestamptz
          where fix_id = $1::uuid and surface = $2`,
        [fix.id, release.surface, readAt.toISOString()],
      );
      continue;
    }
    await tx.execute(
      `update public.improvement_fix_releases
          set state = $3, version = $4, commit_sha = $5, evidence = $6,
              observed_at = $7::timestamptz,
              released_at = case when $3 = 'released' then now() else released_at end
        where fix_id = $1::uuid and surface = $2`,
      [
        fix.id,
        release.surface,
        after,
        release.version,
        release.commitSha,
        safeText(release.evidence, EVIDENCE_MAX) || 'Reported by the runner.',
        readAt.toISOString(),
      ],
    );
    await recordIssueEvent(tx, {
      issueId: fix.issueId,
      kind: after === 'released' ? 'release_seen' : 'release_taken_back',
      actor: context.actor,
      note: safeText(release.evidence, EVIDENCE_MAX),
      detail: { fixId: fix.id, surface: release.surface, version: release.version },
    });
    if (after === 'released') released = true;
    else takenBack.push(release.surface);
  }
  if (takenBack.length === 0 && !released) return;
  if (!latest) return;
  if (takenBack.length > 0) await afterRollback(tx, fix, takenBack, context);
  else await afterRelease(tx, fix, context);
}

async function afterRollback(
  tx: DatabaseAdapter,
  fix: FixRecord,
  surfaces: readonly string[],
  context: ObservationContext,
): Promise<void> {
  const reason = `The fix in pull request ${fix.pullRequestNumber} was taken back from ${surfaces.join(', ')}.`;
  const issue = await lockIssue(tx, fix.issueId);
  if (issue.status === 'deployed' || issue.status === 'monitoring') {
    await transitionIssue(tx, {
      issueId: issue.id,
      to: 'reopened',
      actor: context.actor,
      note: reason,
      detail: { cause: ROLLED_BACK, fixId: fix.id },
    });
  }
  await pauseAreasOfIssue(tx, { issue, reason, actor: ENGINE_ACTOR });
}

/**
 * A release that came back after a rollback returns the problem to the watch, but only
 * when the rollback is why it was open: one reopened by a report stays open.
 */
async function afterRelease(
  tx: DatabaseAdapter,
  fix: FixRecord,
  context: ObservationContext,
): Promise<void> {
  let issue = await lockIssue(tx, fix.issueId);
  if (issue.status === 'reopened') {
    const [last] = await tx.query<{ cause: string | null }>(
      `select detail->>'cause' as cause from public.improvement_issue_events
        where issue_id = $1::uuid and to_status is not null order by id desc limit 1`,
      [issue.id],
    );
    if (last?.cause !== ROLLED_BACK) return;
    issue = await moveToMerged(tx, issue.id, context.actor, 'The fix is live again.');
  }
  await followRelease(tx, { issue, actor: context.actor, monitorHours: context.monitorHours });
}

/** Asks a person once the only thing missing is their decision. */
async function askForMerge(
  tx: DatabaseAdapter,
  fix: FixRecord,
  context: ObservationContext,
): Promise<void> {
  const decision = mergeDecisionFor(fix, context);
  if (!decision.askPerson) return;
  await supersedeApprovals(
    tx,
    { action: 'merge', fixId: fix.id },
    'The change carries more risk than when this was asked.',
    ENGINE_ACTOR,
  );
  await requestApproval(
    tx,
    {
      action: 'merge',
      issueId: fix.issueId,
      fixId: fix.id,
      headSha: fix.headSha,
      riskClass: fix.riskClass,
      reasons: [...decision.refusals, ...fix.riskReasons],
    },
    ENGINE_ACTOR,
  );
  await transitionIssue(tx, {
    issueId: fix.issueId,
    to: 'awaiting_approval',
    actor: ENGINE_ACTOR,
    note: 'Every check passed. The merge waits for approval.',
  });
}
