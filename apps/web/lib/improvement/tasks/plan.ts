import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_CLOSED_STATUSES,
  type ImprovementIssueStatus,
  type ImprovementSeverity,
  type ImprovementSurface,
  type ImprovementTaskKind,
} from '@agiworkforce/cloud-contracts/improvement';
import type { ImprovementRiskClass } from '@agiworkforce/cloud-contracts/improvement-risk';

import { logger } from '@/lib/logger';

import { readAgentPolicy } from '../agents/agent-service';
import { pausedAreasOf, readPausedAreas } from '../delivery/areas';
import { ENGINE_ACTOR, recordIssueEvent } from '../issue-service';
import { improvementEngineOn, readImprovementSettings } from '../settings';

import { ENGINE_ID, QUEUED_PER_OPEN_TASK } from './limits';
import { SEVERITY_RANK, TRUSTED_ACCOUNTS, compareUrgency } from './priority';
import { AGENT_FOR_KIND, queueTask } from './queue';
import { assessStart } from './start-risk';
import { ROUND_START, lockTask, settleTask } from './store';

/** Problems no agent starts on by itself: a wish is the founder's to weigh, and an unclear one needs a person first. */
const NEVER_PLANNED = ['feature_request', 'unclear'];

const READY_FOR: Readonly<Record<ImprovementTaskKind, readonly ImprovementIssueStatus[]>> = {
  investigate: ['new', 'awaiting_investigation', 'confirmed', 'reopened'],
  fix: ['ready_for_engineering'],
};

interface PlannedRow {
  id: string;
  severity: ImprovementSeverity;
  accounts: number;
  kind: string;
  surfaces: ImprovementSurface[];
  components: string[];
  likely_files: string[];
  risk_class: ImprovementRiskClass | null;
}

/**
 * Problems that may get this kind of work with nobody asking. All of it is a fact in the
 * database: a signed-in person reported it and the report does not look made up; agents
 * have tries left in this round; and the last thing said about it was not a person's no.
 */
async function eligible(
  db: DatabaseAdapter,
  kind: ImprovementTaskKind,
  attempts: number,
  limit: number,
): Promise<PlannedRow[]> {
  return db.query<PlannedRow>(
    `with ready as (
       select i.id, i.kind, i.severity, i.surfaces, i.components, i.likely_files, i.risk_class,
              i.created_at, ${ROUND_START('i.id')} as round_start, ${TRUSTED_ACCOUNTS('i.id')} as accounts
         from public.improvement_issues i
        where i.status = any($1::text[]) and i.kind <> all($2::text[])
          and not exists (select 1 from public.improvement_tasks t
                           where t.issue_id = i.id and t.state in ('queued', 'running'))
     )
     select ready.id, ready.severity, ready.accounts, ready.kind, ready.surfaces, ready.components, ready.likely_files, ready.risk_class
       from ready
       left join lateral (
         select count(*) filter (where t.state in ('failed', 'blocked')) as tried,
                bool_or(t.state = 'succeeded') as done,
                (array_agg(t.state = 'blocked'
                           or (t.state = 'cancelled' and t.cancel_requested_by is distinct from $5)
                           order by t.created_at desc, t.id))[1] as a_person_decides
           from public.improvement_tasks t
          where t.issue_id = ready.id and t.kind = $3 and t.created_at >= ready.round_start
       ) before on true
      where ready.accounts > 0
        and before.tried < $4
        and before.done is not true
        and before.a_person_decides is not true
        and not exists (select 1 from public.improvement_fixes f
                         where $3 = 'fix' and f.issue_id = ready.id and f.created_at >= ready.round_start)
        and not exists (select 1 from public.improvement_approvals a
                         where a.issue_id = ready.id and a.action in ('start_fix', 'merge')
                           and a.state = 'rejected' and a.created_at >= ready.round_start)
      order by ${SEVERITY_RANK('ready.severity')}, ready.accounts desc, ready.created_at, ready.id
      limit $6`,
    [READY_FOR[kind], NEVER_PLANNED, kind, attempts, ENGINE_ID, limit],
  );
}

/** Ends queued work on a problem that closed while the task waited. */
async function dropClosed(db: DatabaseAdapter): Promise<void> {
  const rows = await db.query<{ id: string }>(
    `select t.id from public.improvement_tasks t
       join public.improvement_issues i on i.id = t.issue_id
      where t.state = 'queued' and i.status = any($1::text[]) limit 50`,
    [[...IMPROVEMENT_CLOSED_STATUSES]],
  );
  for (const { id } of rows) {
    await db.transaction(async (tx) => {
      const { task, issue } = await lockTask(tx, id);
      if (
        task.state !== 'queued' ||
        !(IMPROVEMENT_CLOSED_STATUSES as readonly string[]).includes(issue.status)
      ) {
        return;
      }
      const reason = 'The problem was closed before the task started.';
      await settleTask(tx, id, { state: 'cancelled', reason, stoppedBy: ENGINE_ID });
      await recordIssueEvent(tx, {
        issueId: issue.id,
        kind: 'task_cancelled',
        actor: ENGINE_ACTOR,
        note: reason,
        detail: { taskId: id, task: task.kind, attempt: task.attempt },
      });
    });
  }
}

/**
 * Queues the work the founder's autonomy setting lets agents start on their own, worst and
 * most widespread problems first. The queue is kept short, so the order stays current.
 */
export async function planTasks(db: DatabaseAdapter): Promise<{ queued: number }> {
  if (!(await improvementEngineOn(db))) return { queued: 0 };
  await dropClosed(db);
  const settings = await readImprovementSettings(db);
  if (settings.autonomy === 'triage') return { queued: 0 };
  const kinds: ImprovementTaskKind[] =
    settings.autonomy === 'fix' ? ['fix', 'investigate'] : ['investigate'];

  // A fix that waits for the CEO holds no place: a slow answer must not stop everything else.
  const [active] = await db.query<{ count: number }>(
    `select count(*)::int as count from public.improvement_tasks t
       join public.improvement_issues i on i.id = t.issue_id
      where t.state in ('queued', 'running') and i.status <> 'awaiting_approval'`,
  );
  const room = settings.openTasks * (1 + QUEUED_PER_OPEN_TASK) - (active?.count ?? 0);
  if (room <= 0) return { queued: 0 };

  const paused = await readPausedAreas(db);
  const candidates: (PlannedRow & { task: ImprovementTaskKind })[] = [];
  for (const task of kinds) {
    if (!(await readAgentPolicy(db, AGENT_FOR_KIND[task])).enabled) continue;
    // More than there is room for, because the next lines leave some out.
    for (const row of await eligible(db, task, settings.taskAttempts, room * 5)) {
      if (pausedAreasOf(row, paused).length > 0) continue;
      if (task === 'fix' && touchesForbiddenFiles(row)) continue;
      candidates.push({ ...row, task });
    }
  }
  let queued = 0;
  for (const { id, task } of candidates.sort(compareUrgency)) {
    if (queued >= room) break;
    try {
      await db.transaction((tx) => queueTask(tx, { issueId: id, kind: task, actor: ENGINE_ACTOR }));
      queued += 1;
    } catch (error) {
      // Somebody moved the problem or started a task since the list was read.
      logger.warn({ error, issueId: id, task }, '[improvement] a task was not planned');
    }
  }
  return { queued };
}

function touchesForbiddenFiles(row: PlannedRow): boolean {
  const { forbidden } = assessStart({
    kind: row.kind,
    surfaces: row.surfaces,
    likelyFiles: row.likely_files,
    riskClass: row.risk_class,
  });
  return forbidden.length > 0;
}
