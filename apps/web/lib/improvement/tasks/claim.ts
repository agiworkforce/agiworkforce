import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  improvementIssueRef,
  type ImprovementIssueKind,
  type ImprovementIssueStatus,
  type ImprovementSeverity,
  type ImprovementSurface,
  type ImprovementTaskKind,
  type RunnerClaimRequest,
  type RunnerTask,
} from '@agiworkforce/cloud-contracts/improvement';
import type { ImprovementRiskClass } from '@agiworkforce/cloud-contracts/improvement-risk';

import { readAgentPolicy, type AgentPolicy } from '../agents/agent-service';
import { committedTodayMicrousd } from '../agents/spend';
import { pausedAreasOf, readPausedAreas } from '../delivery/areas';
import { improvementRepository } from '../delivery/repository';
import {
  ENGINE_ACTOR,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
} from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';

import { attemptHistory } from './history';
import { TASK_LEASE_SECONDS, TASK_MAX_MINUTES } from './limits';
import { SEVERITY_RANK, TRUSTED_ACCOUNTS } from './priority';
import { AGENT_FOR_KIND, BEGINS_FROM, askToStart, startNeedsApproval } from './queue';
import { reapExpiredInside } from './reap';
import { recordRunnerSeen } from './runners';
import { assessStart } from './start-risk';
import { setAssignedAgent } from './store';

const CLAIM_LOCK_KEY = 'improvement-claim';
const CANDIDATES = 10;

interface CandidateRow {
  id: string;
  issue_id: string;
  kind: ImprovementTaskKind;
  agent: string;
  attempt: number;
  branch: string;
  number: string | number;
  title: string;
  issue_kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  status: ImprovementIssueStatus;
  problem: string;
  expected: string | null;
  reproduction: string | null;
  root_cause: string | null;
  surfaces: ImprovementSurface[];
  components: string[];
  observations: string[];
  likely_files: string[];
  risk_class: ImprovementRiskClass | null;
  reopened_count: number;
}

const WORKING_STATUS: Readonly<Record<ImprovementTaskKind, ImprovementIssueStatus>> = {
  investigate: 'investigating',
  fix: 'in_progress',
};

/** What a kind of work may still spend today, or null when nobody may start it now. */
async function openBudget(
  tx: DatabaseAdapter,
  kind: ImprovementTaskKind,
  taskBudgetMicrousd: number,
): Promise<{ policy: AgentPolicy; instructions: string; budgetMicrousd: number } | null> {
  const agent = AGENT_FOR_KIND[kind];
  const policy = await readAgentPolicy(tx, agent);
  if (!policy.enabled) return null;
  // A day's limit under one task's budget still allows one smaller task instead of none.
  const budgetMicrousd = Math.min(taskBudgetMicrousd, policy.dailyBudgetMicrousd);
  if (budgetMicrousd <= 0) return null;
  const committed = await committedTodayMicrousd(tx, agent);
  if (committed + budgetMicrousd > policy.dailyBudgetMicrousd) return null;
  if (kind === 'investigate') return { policy, instructions: policy.instructions, budgetMicrousd };

  // Every fix is reviewed before it leaves the runner, so without a reviewer none starts.
  const reviewer = await readAgentPolicy(tx, 'code_reviewer');
  if (!reviewer.enabled) return null;
  if ((await committedTodayMicrousd(tx, 'code_reviewer')) >= reviewer.dailyBudgetMicrousd) {
    return null;
  }
  const review = reviewer.instructions
    ? `The review of this change also checks: ${reviewer.instructions}`
    : '';
  return {
    policy,
    instructions: [policy.instructions, review].filter(Boolean).join('\n\n'),
    budgetMicrousd,
  };
}

/**
 * Hands one task to a runner, or nothing. The advisory lock makes the counts below true
 * for the moment of the claim: without it two runners would each see room for one more
 * task and one more budget. Rows someone else is changing are skipped, not waited for.
 */
export async function claimTask(
  db: DatabaseAdapter,
  request: RunnerClaimRequest,
): Promise<RunnerTask | null> {
  await recordRunnerSeen(db, request);
  if (!(await improvementEngineOn(db))) return null;

  return db.transaction(async (tx) => {
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [CLAIM_LOCK_KEY]);
    await reapExpiredInside(tx);
    const settings = await readImprovementSettings(tx);
    const [running] = await tx.query<{ count: number }>(
      `select count(*)::int as count from public.improvement_tasks where state = 'running'`,
    );
    if ((running?.count ?? 0) >= settings.openTasks) return null;

    const open = new Map<
      ImprovementTaskKind,
      NonNullable<Awaited<ReturnType<typeof openBudget>>>
    >();
    for (const kind of new Set(request.kinds)) {
      // Without a repository to hold it to, no pull request could be taken afterwards.
      if (kind === 'fix' && improvementRepository() === null) continue;
      const budget = await openBudget(tx, kind, settings.taskBudgetMicrousd);
      if (budget) open.set(kind, budget);
    }
    if (open.size === 0) return null;

    const paused = await readPausedAreas(tx);
    const candidates = await tx.query<CandidateRow>(
      `select t.id, t.issue_id, t.kind, t.agent, t.attempt, t.branch,
              i.number, i.title, i.kind as issue_kind, i.severity, i.status, i.problem, i.expected,
              i.reproduction, i.root_cause, i.surfaces, i.components, i.observations,
              i.likely_files, i.risk_class, i.reopened_count
         from public.improvement_tasks t
         join public.improvement_issues i on i.id = t.issue_id
        where t.state = 'queued' and t.kind = any($1::text[])
          and i.status = any(case t.kind when 'fix' then $3::text[] else $4::text[] end)
          and not i.agents_wait_for_person
          and not (i.components || i.surfaces) && $2::text[]
        order by ${SEVERITY_RANK('i.severity')}, ${TRUSTED_ACCOUNTS('i.id')} desc, t.created_at, t.id
        limit ${CANDIDATES}
          for update of t, i skip locked`,
      [[...open.keys()], [...paused], [...BEGINS_FROM.fix], [...BEGINS_FROM.investigate]],
    );

    for (const row of candidates) {
      if (pausedAreasOf(row, paused).length > 0) continue;
      if (row.kind === 'fix' && (await waitsForApproval(tx, row))) continue;
      const budget = open.get(row.kind)!;
      return startTask(tx, row, request, budget);
    }
    return null;
  });
}

/**
 * Risk is read again at the claim, from what the problem is now: one that became a
 * security problem after its fix was queued waits for the CEO like any other.
 */
async function waitsForApproval(tx: DatabaseAdapter, row: CandidateRow): Promise<boolean> {
  const risk = assessStart({
    kind: row.issue_kind,
    surfaces: row.surfaces,
    likelyFiles: row.likely_files,
    riskClass: row.risk_class,
  });
  if (!(await startNeedsApproval(tx, row.issue_id, risk.riskClass))) return false;
  await askToStart(tx, {
    issue: await lockIssue(tx, row.issue_id),
    riskClass: risk.riskClass,
    reasons: risk.reasons,
    actor: ENGINE_ACTOR,
  });
  return true;
}

async function startTask(
  tx: DatabaseAdapter,
  row: CandidateRow,
  request: RunnerClaimRequest,
  budget: { policy: AgentPolicy; instructions: string; budgetMicrousd: number },
): Promise<RunnerTask> {
  const actor: IssueActor = { kind: 'runner', id: request.runnerId };
  const [claimed] = await tx.query<{ lease_token: string }>(
    `update public.improvement_tasks
        set state = 'running', runner_id = $2, lease_token = gen_random_uuid(),
            lease_expires_at = now() + make_interval(secs => $3::int), started_at = now(),
            budget_microusd = $4
      where id = $1::uuid and state = 'queued'
      returning lease_token`,
    [row.id, request.runnerId, TASK_LEASE_SECONDS, budget.budgetMicrousd],
  );
  if (!claimed) throw new Error('The engineering task was not claimed');
  await transitionIssue(tx, { issueId: row.issue_id, to: WORKING_STATUS[row.kind], actor });
  await setAssignedAgent(tx, row.issue_id, row.agent);
  await recordIssueEvent(tx, {
    issueId: row.issue_id,
    kind: 'task_started',
    actor,
    detail: { taskId: row.id, task: row.kind, attempt: row.attempt, engine: request.engine },
  });
  return {
    id: row.id,
    kind: row.kind,
    attempt: row.attempt,
    leaseToken: claimed.lease_token,
    leaseSeconds: TASK_LEASE_SECONDS,
    budgetMicrousd: budget.budgetMicrousd,
    maxMinutes: TASK_MAX_MINUTES[row.kind],
    modelTier: budget.policy.modelTier,
    instructions: budget.instructions,
    branch: row.branch,
    issue: {
      ref: improvementIssueRef(Number(row.number)),
      title: row.title,
      kind: row.issue_kind,
      severity: row.severity,
      problem: row.problem,
      expected: row.expected,
      reproduction: row.reproduction,
      rootCause: row.root_cause,
      surfaces: row.surfaces,
      components: row.components,
      observations: row.observations,
      reopenedCount: row.reopened_count,
    },
    history: await attemptHistory(tx, row.issue_id),
  };
}
