import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementDeploymentState,
  ImprovementSurface,
  RunnerDeployment,
  RunnerDeploymentResult,
  RunnerObservationsRequest,
} from '@agiworkforce/cloud-contracts/improvement';
import type { ImprovementRiskClass } from '@agiworkforce/cloud-contracts/improvement-risk';

import { readAgentPolicy } from '../agents/agent-service';
import { ENGINE_ACTOR, lockIssue, recordIssueEvent, type IssueActor } from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';
import { safeText } from '../tasks/safe-text';

import { requestApproval, supersedeApprovals } from './approvals';
import { pauseAreasOfIssue, pausedAreasOf, readPausedAreas } from './areas';
import { decideDeploy, type DeployDecision } from './deploy-policy';
import { HEAD_ASSESSED, fixRisk } from './fixes';

/**
 * Putting a merged commit live on the web. One deployment exists at a time. It starts only
 * with an approval for exactly its commit, or under the founder's standing setting, and
 * both are read again at the moment a runner takes it.
 */

const DEPLOY_LOCK_KEY = 'improvement-deploy';
const EVIDENCE_MAX = 600;
/**
 * A deployment has no heartbeat: this covers the build, the health check and a rollback. A
 * runner that has said nothing by then has left production in a state nobody has read.
 */
export const DEPLOYMENT_LEASE_SECONDS = 3_600;

export class DeploymentNotFoundError extends Error {
  constructor(readonly deploymentId: string) {
    super('No such deployment');
    this.name = 'DeploymentNotFoundError';
  }
}

type Candidate = NonNullable<RunnerObservationsRequest['deployCandidate']>;

interface WaitingFix {
  id: string;
  issue_id: string;
  merge_sha: string;
  risk_class: ImprovementRiskClass;
  components: string[];
  surfaces: ImprovementSurface[];
}

/** Merged fixes the web app does not serve yet, the one that merged last first, each with the risk it has now. */
async function fixesWaitingForWeb(tx: DatabaseAdapter): Promise<WaitingFix[]> {
  const rows = await tx.query<
    WaitingFix & { kind: string; head_assessed: boolean; merged_outside: boolean }
  >(
    `select f.id, f.issue_id, f.merge_sha, f.risk_class, f.merged_outside, i.kind,
            ${HEAD_ASSESSED} as head_assessed, i.components, i.surfaces
       from public.improvement_fixes f
       join public.improvement_issues i on i.id = f.issue_id
      where f.state = 'merged'
        and exists (select 1 from public.improvement_fix_releases r
                     where r.fix_id = f.id and r.surface = 'web' and r.state <> 'released')
      order by f.merged_at desc, f.id`,
  );
  return rows.map((row) => ({ ...row, risk_class: fixRisk(row) }));
}

const WAITING_NAMED = 200;

/** What a runner needs to offer the newest of them, whichever pull requests it looked up this time. */
export async function listWaitingForWeb(db: DatabaseAdapter): Promise<string[]> {
  if (!(await improvementEngineOn(db))) return [];
  const waiting = await fixesWaitingForWeb(db);
  return waiting.slice(0, WAITING_NAMED).map((fix) => fix.merge_sha);
}

const UNHAPPY: readonly ImprovementDeploymentState[] = ['failed', 'rolled_back', 'rollback_failed'];

/** How this commit was tried before: refused by a person, ended badly, or never. */
async function earlierAttempt(
  tx: DatabaseAdapter,
  commitSha: string,
): Promise<{ refused: boolean; ended: string | null }> {
  const [row] = await tx.query<{ state: ImprovementDeploymentState; refused: boolean }>(
    `select d.state,
            exists (select 1 from public.improvement_approvals a
                     where a.deployment_id = d.id and a.state = 'rejected') as refused
       from public.improvement_deployments d
      where d.commit_sha = $1 order by d.created_at desc, d.id limit 1`,
    [commitSha],
  );
  return {
    refused: row?.refused === true,
    ended: row && UNHAPPY.includes(row.state) ? row.state.replace('_', ' ') : null,
  };
}

async function decide(
  tx: DatabaseAdapter,
  input: {
    onlyEngineChanges: boolean;
    autoDeploy: 'none' | 'low';
    waiting: readonly WaitingFix[];
    ended: string | null;
  },
): Promise<DeployDecision> {
  const paused = await readPausedAreas(tx);
  return decideDeploy({
    fixes: input.waiting.map((fix) => ({ riskClass: fix.risk_class })),
    onlyEngineChanges: input.onlyEngineChanges,
    autoDeploy: input.autoDeploy,
    pausedAreas: [...new Set(input.waiting.flatMap((fix) => pausedAreasOf(fix, paused)))],
    earlierAttempt: input.ended,
  });
}

/**
 * Turns what a runner could deploy into a deployment waiting for approval, or an allowed
 * one. The candidate has to be a fix this engine saw merge: a commit the runner names on
 * its own is nobody's to approve.
 */
export async function considerDeployment(
  db: DatabaseAdapter,
  candidate: Candidate,
  autoDeploy: 'none' | 'low',
): Promise<void> {
  if (candidate.commitSha === candidate.servingSha) return;
  await db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [DEPLOY_LOCK_KEY]);
    const waiting = await fixesWaitingForWeb(tx);
    const fix = waiting.find((entry) => entry.merge_sha === candidate.commitSha);
    if (!fix) return;

    const [active] = await tx.query<{ id: string; commit_sha: string; state: string }>(
      `select id, commit_sha, state from public.improvement_deployments
        where state in ('awaiting_approval', 'approved', 'running')`,
    );
    // An approved or running one goes first: what the CEO allowed is not replaced behind them.
    if (active && active.state !== 'awaiting_approval') return;
    // A runner that could not read the newest fix offers an older one, which replaces nothing.
    const asked = waiting.findIndex((entry) => entry.merge_sha === active?.commit_sha);
    if (asked !== -1 && asked <= waiting.indexOf(fix)) return;
    const earlier = await earlierAttempt(tx, candidate.commitSha);
    if (earlier.refused) return;

    if (active && !(await withdrawUndecided(tx, active.id))) return;
    await lockIssue(tx, fix.issue_id);
    const decision = await decide(tx, {
      onlyEngineChanges: candidate.onlyEngineChanges,
      autoDeploy,
      waiting,
      ended: earlier.ended,
    });
    const [deployment] = await tx.query<{ id: string }>(
      `insert into public.improvement_deployments (commit_sha, previous_sha, state)
       values ($1, $2, $3) returning id`,
      [
        candidate.commitSha,
        candidate.servingSha,
        decision.allowed ? 'approved' : 'awaiting_approval',
      ],
    );
    if (!deployment) throw new Error('The deployment was not stored');
    if (decision.allowed) {
      await recordIssueEvent(tx, {
        issueId: fix.issue_id,
        kind: 'deployment_allowed',
        actor: ENGINE_ACTOR,
        note: 'Allowed by the standing setting for low-risk changes.',
        detail: { deploymentId: deployment.id, commitSha: candidate.commitSha },
      });
      return;
    }
    await askToDeploy(tx, {
      deploymentId: deployment.id,
      issueId: fix.issue_id,
      commitSha: candidate.commitSha,
      decision,
    });
  });
}

/** Ends a deployment nobody decided, because another commit is there to decide about. */
async function withdrawUndecided(tx: DatabaseAdapter, deploymentId: string): Promise<boolean> {
  const [approval] = await tx.query<{ issue_id: string | null }>(
    `select issue_id from public.improvement_approvals
      where deployment_id = $1::uuid and state = 'pending'`,
    [deploymentId],
  );
  // The issue is locked before the deployment, in the order a person's decision takes them.
  if (approval?.issue_id) await lockIssue(tx, approval.issue_id);
  const ended = await tx.execute(
    `update public.improvement_deployments set state = 'cancelled', finished_at = now(),
            evidence = 'Another commit was there to deploy before this one was decided.'
      where id = $1::uuid and state = 'awaiting_approval'`,
    [deploymentId],
  );
  if (ended === 0) return false;
  await supersedeApprovals(
    tx,
    { action: 'deploy', deploymentId },
    'Another commit is ready to deploy instead.',
    ENGINE_ACTOR,
  );
  return true;
}

async function askToDeploy(
  tx: DatabaseAdapter,
  input: { deploymentId: string; issueId: string; commitSha: string; decision: DeployDecision },
): Promise<void> {
  await requestApproval(
    tx,
    {
      action: 'deploy',
      issueId: input.issueId,
      deploymentId: input.deploymentId,
      headSha: input.commitSha,
      riskClass: input.decision.riskClass,
      reasons: input.decision.refusals,
    },
    ENGINE_ACTOR,
  );
}

/**
 * Hands the allowed deployment to a runner that holds a deploy command, or nothing. The runner
 * names the lease, so one whose answer was lost asks again and is given the same deployment.
 */
export async function claimDeployment(
  db: DatabaseAdapter,
  runnerId: string,
  leaseToken: string,
): Promise<RunnerDeployment | null> {
  if (!(await improvementEngineOn(db))) return null;
  if (!(await readAgentPolicy(db, 'release_watcher')).enabled) return null;
  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [DEPLOY_LOCK_KEY]);
    const [held] = await tx.query<{ id: string; commit_sha: string }>(
      `select id, commit_sha from public.improvement_deployments
        where state = 'running' and lease_token = $1::uuid and runner_id = $2`,
      [leaseToken, runnerId],
    );
    if (held) return { deploymentId: held.id, leaseToken, commitSha: held.commit_sha };
    const [deployment] = await tx.query<{ id: string; commit_sha: string; approved: boolean }>(
      `select d.id, d.commit_sha,
              exists (select 1 from public.improvement_approvals a
                       where a.deployment_id = d.id and a.action = 'deploy' and a.state = 'approved'
                         and a.head_sha = d.commit_sha) as approved
         from public.improvement_deployments d
        where d.state = 'approved'
          for update of d skip locked`,
    );
    if (!deployment || !(await stillAllowed(tx, deployment))) return null;
    await tx.execute(
      `update public.improvement_deployments
          set state = 'running', runner_id = $2, lease_token = $4::uuid,
              lease_expires_at = now() + make_interval(secs => $3::int), started_at = now()
        where id = $1::uuid`,
      [deployment.id, runnerId, DEPLOYMENT_LEASE_SECONDS, leaseToken],
    );
    await recordForDeployment(tx, deployment.commit_sha, 'deployment_started', {
      actor: { kind: 'runner', id: runnerId },
      deploymentId: deployment.id,
    });
    return { deploymentId: deployment.id, leaseToken, commitSha: deployment.commit_sha };
  });
}

/**
 * Looks at an allowed deployment again when a runner is about to take it. A fix that went
 * live another way needs no deployment, and putting its older commit live could take
 * newer work back. One the standing setting allowed becomes a question for the CEO when
 * the founder lowered the limit or an area was stopped since.
 */
async function stillAllowed(
  tx: DatabaseAdapter,
  deployment: { id: string; commit_sha: string; approved: boolean },
): Promise<boolean> {
  const waiting = await fixesWaitingForWeb(tx);
  const fix = waiting.find((entry) => entry.merge_sha === deployment.commit_sha);
  if (!fix) {
    await tx.execute(
      `update public.improvement_deployments
          set state = 'cancelled', finished_at = now(),
              evidence = 'The fix was live before this deployment started.'
        where id = $1::uuid`,
      [deployment.id],
    );
    return false;
  }
  if (deployment.approved) return true;
  const decision = await decide(tx, {
    onlyEngineChanges: true,
    autoDeploy: (await readImprovementSettings(tx)).autoDeploy,
    waiting,
    ended: null,
  });
  if (decision.allowed) return true;
  await tx.execute(
    `update public.improvement_deployments set state = 'awaiting_approval' where id = $1::uuid`,
    [deployment.id],
  );
  await askToDeploy(tx, {
    deploymentId: deployment.id,
    issueId: fix.issue_id,
    commitSha: deployment.commit_sha,
    decision,
  });
  return false;
}

async function recordForDeployment(
  tx: DatabaseAdapter,
  commitSha: string,
  kind: string,
  event: { actor: IssueActor; deploymentId: string; note?: string },
): Promise<void> {
  const issues = await tx.query<{ issue_id: string }>(
    `select distinct issue_id from public.improvement_fixes where merge_sha = $1`,
    [commitSha],
  );
  for (const { issue_id } of issues) {
    await recordIssueEvent(tx, {
      issueId: issue_id,
      kind,
      actor: event.actor,
      note: event.note ?? null,
      detail: { deploymentId: event.deploymentId, commitSha },
    });
  }
}

/** Nothing was started where production held the commit already, so there is nothing to judge. */
const END_STATE: Readonly<Record<RunnerDeploymentResult['state'], ImprovementDeploymentState>> = {
  verified: 'verified',
  failed: 'failed',
  rolled_back: 'rolled_back',
  rollback_failed: 'rollback_failed',
  already_live: 'cancelled',
};

/**
 * Takes the result of a deployment. `verified` is believed only when the commit production
 * reported is the commit that was approved. Whether each fix is live is still read by the
 * next observation, never assumed from here.
 */
export async function finishDeployment(
  db: DatabaseAdapter,
  deploymentId: string,
  body: RunnerDeploymentResult,
): Promise<{ accepted: boolean; state: ImprovementDeploymentState }> {
  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [DEPLOY_LOCK_KEY]);
    const [deployment] = await tx.query<{
      commit_sha: string;
      state: ImprovementDeploymentState;
      lease_token: string | null;
      runner_id: string | null;
    }>(
      `select commit_sha, state, lease_token, runner_id from public.improvement_deployments
        where id = $1::uuid for update`,
      [deploymentId],
    );
    if (!deployment) throw new DeploymentNotFoundError(deploymentId);
    if (deployment.state !== 'running' || deployment.lease_token !== body.leaseToken) {
      return { accepted: false, state: deployment.state };
    }
    const unproven = body.state === 'verified' && body.servingSha !== deployment.commit_sha;
    const state = unproven ? 'failed' : END_STATE[body.state];
    const evidence = unproven
      ? `Production does not report the approved commit. ${body.evidence}`
      : body.evidence;
    await tx.execute(
      `update public.improvement_deployments
          set state = $2, lease_token = null, lease_expires_at = null, finished_at = now(),
              previous_sha = coalesce($3, previous_sha), serving_sha = $4, evidence = $5
        where id = $1::uuid`,
      [
        deploymentId,
        state,
        body.previousSha,
        body.servingSha,
        safeText(evidence, EVIDENCE_MAX) || 'No evidence was given.',
      ],
    );
    await afterDeployment(tx, {
      deploymentId,
      commitSha: deployment.commit_sha,
      state,
      evidence,
      actor: deployment.runner_id ? { kind: 'runner', id: deployment.runner_id } : ENGINE_ACTOR,
    });
    return { accepted: true, state };
  });
}

/** A change that had to be taken back stops autonomous work where it came from. */
async function afterDeployment(
  tx: DatabaseAdapter,
  end: {
    deploymentId: string;
    commitSha: string;
    state: ImprovementDeploymentState;
    evidence: string;
    actor: IssueActor;
  },
): Promise<void> {
  await recordForDeployment(tx, end.commitSha, `deployment_${end.state}`, {
    actor: end.actor,
    deploymentId: end.deploymentId,
    note: safeText(end.evidence, EVIDENCE_MAX),
  });
  if (end.state !== 'rolled_back' && end.state !== 'rollback_failed') return;
  for (const fix of await fixesWaitingForWeb(tx)) {
    await pauseAreasOfIssue(tx, {
      issue: { id: fix.issue_id, components: fix.components, surfaces: fix.surfaces },
      reason:
        end.state === 'rolled_back'
          ? 'A deployment with a fix here was rolled back.'
          : 'A deployment with a fix here failed and could not be rolled back.',
      actor: ENGINE_ACTOR,
    });
  }
}

/** A deployment whose runner went silent: nobody knows what production serves, and it says so. */
export async function reapExpiredDeployments(db: DatabaseAdapter): Promise<{ expired: number }> {
  return db.transaction(async (tx) => {
    const rows = await tx.query<{ id: string; commit_sha: string }>(
      `update public.improvement_deployments
          set state = 'failed', lease_token = null, lease_expires_at = null, finished_at = now(),
              evidence = 'The runner stopped answering during the deployment. Check which commit production serves.'
        where state = 'running' and lease_expires_at < now()
        returning id, commit_sha`,
    );
    for (const row of rows) {
      await recordForDeployment(tx, row.commit_sha, 'deployment_failed', {
        actor: ENGINE_ACTOR,
        deploymentId: row.id,
        note: 'The runner stopped answering during the deployment.',
      });
    }
    return { expired: rows.length };
  });
}
