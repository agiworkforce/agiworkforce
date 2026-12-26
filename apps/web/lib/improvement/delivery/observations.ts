import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  RunnerFixObservation,
  RunnerObservationsRequest,
} from '@agiworkforce/cloud-contracts/improvement';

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
import { safeText } from '../tasks/safe-text';

import { requestApproval, supersedeApprovals } from './approvals';
import { pauseAreasOfIssue, readPausedAreas } from './areas';
import { considerDeployment } from './deployments';
import { mergeDecisionFor, readFix, type FixRecord } from './fixes';
import { followRelease, latestMergedFix, moveToMerged } from './issue-path';

const EVIDENCE_MAX = 600;
const ROLLED_BACK = 'rolled_back';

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
  const fix = await readFix(tx, seen.fixId);
  if (!fix) return;

  await applyHead(tx, fix, seen, context.actor);
  await applyState(tx, fix, seen, context);
  const now = await readFix(tx, seen.fixId);
  if (now?.state === 'merged') await applyReleases(tx, now, seen, context);
  if (now?.state === 'open' && context.engineOn) await askForMerge(tx, now, context);
}

/** A new head commit is another change: whatever was allowed for the old one no longer holds. */
async function applyHead(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  actor: IssueActor,
): Promise<void> {
  if (fix.state === 'merged' || fix.headSha === seen.headSha) return;
  await tx.execute(
    `update public.improvement_fixes set head_sha = $2, merge_requested_at = null where id = $1::uuid`,
    [fix.id, seen.headSha],
  );
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_commit_changed',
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

async function applyState(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  context: ObservationContext,
): Promise<void> {
  const { actor } = context;
  // A merge is final, and one without its commit is not proven yet.
  const state = fix.state === 'merged' ? 'merged' : seen.state;
  if (state === 'merged' && fix.state !== 'merged' && !(seen.mergeSha && seen.mergedAt)) {
    logger.warn({ fixId: fix.id }, '[improvement] a merge was reported without its commit');
    return;
  }
  const requestMerge = seen.mergeRequested === true && !fix.mergeRequested && state === 'open';
  await tx.execute(
    `update public.improvement_fixes
        set state = $2, checks = $3,
            merge_sha = case when $2 = 'merged' then coalesce(merge_sha, $4) else merge_sha end,
            merged_at = case when $2 = 'merged' then coalesce(merged_at, $5::timestamptz) else merged_at end,
            merge_requested_at = case when $6 then now() else merge_requested_at end,
            observed_at = now()
      where id = $1::uuid`,
    [fix.id, state, seen.checks, seen.mergeSha ?? null, seen.mergedAt ?? null, requestMerge],
  );
  if (requestMerge) {
    await recordIssueEvent(tx, {
      issueId: fix.issueId,
      kind: 'merge_requested',
      actor,
      detail: { fixId: fix.id, headSha: seen.headSha },
    });
  }
  if (state === fix.state) return;
  if (state === 'merged') await afterMerge(tx, fix, seen, context);
  else if (state === 'closed') await afterClose(tx, fix, actor);
}

async function afterMerge(
  tx: DatabaseAdapter,
  fix: FixRecord,
  seen: RunnerFixObservation,
  context: ObservationContext,
): Promise<void> {
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_merged',
    actor: context.actor,
    detail: { fixId: fix.id, mergeSha: seen.mergeSha, approval: fix.approval },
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

/** Somebody closed the pull request without merging it, so the change is not coming. */
async function afterClose(tx: DatabaseAdapter, fix: FixRecord, actor: IssueActor): Promise<void> {
  await recordIssueEvent(tx, {
    issueId: fix.issueId,
    kind: 'fix_closed',
    actor,
    detail: { fixId: fix.id, pullRequestNumber: fix.pullRequestNumber },
  });
  await supersedeApprovals(
    tx,
    { action: 'merge', fixId: fix.id },
    'The pull request was closed without merging.',
    actor,
  );
  const issue = await lockIssue(tx, fix.issueId);
  if (!fix.newestFix) return;
  if (issue.status === 'pull_request_open' || issue.status === 'awaiting_approval') {
    await transitionIssue(tx, {
      issueId: issue.id,
      to: 'ready_for_engineering',
      actor,
      note: `Pull request ${fix.pullRequestNumber} was closed without merging.`,
    });
  }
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
): Promise<void> {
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
    if (after === ROLLED_BACK && before === 'waiting') continue;
    if (after === before) continue;
    await tx.execute(
      `update public.improvement_fix_releases
          set state = $3, version = $4, commit_sha = $5, evidence = $6, observed_at = now(),
              released_at = case when $3 = 'released' then now() else released_at end
        where fix_id = $1::uuid and surface = $2`,
      [
        fix.id,
        release.surface,
        after,
        release.version,
        release.commitSha,
        safeText(release.evidence, EVIDENCE_MAX) || 'Reported by the runner.',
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
  if ((await latestMergedFix(tx, fix.issueId)) !== fix.id) return;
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
  await requestApproval(
    tx,
    {
      action: 'merge',
      issueId: fix.issueId,
      fixId: fix.id,
      headSha: fix.headSha,
      // Commits nobody assessed may hold anything, so they carry the highest class.
      riskClass: fix.headAssessed ? fix.riskClass : 'high',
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
