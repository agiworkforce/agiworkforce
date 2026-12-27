import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  RETENTION_DAYS_MIN,
  RETENTION_DOMAINS,
  isRetentionDomain,
  type DomainRetentionPolicy,
  type RetentionDomain,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { purgeDerivedRecords } from '@/lib/resources/purge-soft-deleted';
import { deleteStoredMediaObjects } from '@/lib/server/media-storage';
import { retireOwnedProjectInTransaction } from '@/lib/server/project-deletion';
import {
  holdCovers,
  legalHoldExclusion,
  legalHoldPredicate,
  listLegalHolds,
  projectContentHoldPredicate,
  type LegalHold,
  type LegalHoldResourceType,
} from './legal-hold-gate';
import type { RetentionSweepOutcome } from './retention-service';
import { readOrganizationPolicy, readWorkspaceCodeControls } from './organization-policy-service';

// A hold names resource types; a domain with no such type stays held by every hold.
const DOMAIN_HOLD_RESOURCE: Partial<Record<RetentionDomain, LegalHoldResourceType>> = {
  projects: 'project',
  work: 'work_run',
  files: 'file',
  artifacts: 'artifact',
  research: 'conversation',
};

function domainHoldResource(domain: RetentionDomain): LegalHoldResourceType | null {
  return DOMAIN_HOLD_RESOURCE[domain] ?? null;
}

function holdAppliesTo(hold: LegalHold, domain: RetentionDomain): boolean {
  if (domain === 'projects') return holdCovers(hold, 'project') || holdCovers(hold, 'project_file');
  const resource = DOMAIN_HOLD_RESOURCE[domain];
  return resource === undefined || holdCovers(hold, resource);
}

// $1 is the workspace and $3 the store, null for a domain no hold vocabulary
// names and therefore suspended by any hold over the person.
function heldPredicate(alias: string, negated: boolean): string {
  const render = negated ? legalHoldExclusion : legalHoldPredicate;
  return render(null, {
    alias,
    nextParamIndex: 3,
    coversParam: '$3',
    organization: '$1',
    owner: `${alias}.user_id`,
  }).sql;
}

function notHeld(alias: string): string {
  return heldPredicate(alias, true);
}

// The second statement of an object-backed sweep, where $1 is the id list:
// carried again so a hold placed during object deletion still wins.
function notHeldById(alias: string): string {
  return legalHoldExclusion(null, {
    alias,
    nextParamIndex: 3,
    coversParam: '$3',
    organization: '$2',
    owner: `${alias}.user_id`,
  }).sql;
}

function isHeld(alias: string): string {
  return heldPredicate(alias, false);
}

export const DOMAIN_RETENTION_BATCH = 200;
const DOMAIN_RETENTION_MAX_BATCHES = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DomainSweepContext {
  organizationId: string;
  cutoff: string;
  /** The store a hold must name to suspend this sweep, null for every store. */
  resourceType: LegalHoldResourceType | null;
  limit: number;
}

export interface DomainBatchResult {
  recordsDeleted: number;
  objectsDeleted: number;
  objectsFailed: number;
  candidates: number;
}

export interface DomainSweeper {
  countHeld(db: DatabaseAdapter, context: DomainSweepContext): Promise<number>;
  sweepBatch(db: DatabaseAdapter, context: DomainSweepContext): Promise<DomainBatchResult>;
}

export type RetentionWindowSource =
  'domain_policy' | 'workspace_code_control' | 'domain_policy_after_unreadable_workspace_policy';

export interface DomainSweepResult {
  organizationId: string;
  domain: RetentionDomain;
  retentionDays: number;
  /** Which rule produced retentionDays, so a dry run says why it chose it. */
  retentionSource: RetentionWindowSource;
  cutoff: string;
  outcome: RetentionSweepOutcome;
  recordsDeleted: number;
  recordsHeld: number;
  objectsDeleted: number;
  objectsFailed: number;
  activeHolds: number;
  error: string | null;
}

export type DomainObjectDeleter = (
  keys: readonly string[],
) => Promise<{ deleted: number; failedKeys: string[] }>;

async function deleteMediaObjects(keys: readonly string[]) {
  const { deleted, failedPathnames } = await deleteStoredMediaObjects(keys);
  return { deleted, failedKeys: failedPathnames };
}

async function countRows(db: DatabaseAdapter, sql: string, params: unknown[]): Promise<number> {
  const [row] = await db.query<{ count: number | string }>(sql, params);
  return Number(row?.count ?? 0);
}

function memberScoped(alias: string): string {
  return `exists (
      select 1 from public.organization_members m
       where m.organization_id = $1 and m.user_id = ${alias}.user_id
    ) and ${notHeld(alias)}`;
}

function researchReportInWorkspace(alias: string): string {
  return `exists (
      select 1 from public.web_conversations c
       where c.id = ${alias}.conversation_id
         and c.user_id = ${alias}.user_id
         and c.organization_id = $1
    )`;
}

// A notification carries no workspace of its own; only one whose target is a
// resource of this workspace is the workspace's to delete. Settings, schedule
// and untargeted notices belong to the account.
function notificationInWorkspace(alias: string): string {
  return `(
      (${alias}.target_kind = 'chat' and exists (
        select 1 from public.web_conversations c
         where c.id::text = ${alias}.target_id
           and c.user_id = ${alias}.user_id
           and c.organization_id = $1))
      or (${alias}.target_kind = 'work' and exists (
        select 1 from public.cloud_agent_runs r
         where r.id::text = ${alias}.target_id
           and r.user_id = ${alias}.user_id
           and r.organization_id = $1))
      or (${alias}.target_kind = 'code-session' and exists (
        select 1 from public.cloud_code_sessions s
         where s.id::text = ${alias}.target_id
           and s.user_id = ${alias}.user_id
           and s.organization_id = $1))
      or (${alias}.target_kind = 'research' and exists (
        select 1 from public.research_reports rr
          join public.web_conversations c on c.id = rr.conversation_id
         where rr.id::text = ${alias}.target_id
           and rr.user_id = ${alias}.user_id
           and c.user_id = rr.user_id
           and c.organization_id = $1))
    )`;
}

function rowsOnlySweeper(options: { heldSql: string; deleteSql: string }): DomainSweeper {
  return {
    countHeld: (db, context) =>
      countRows(db, options.heldSql, [
        context.organizationId,
        context.cutoff,
        context.resourceType,
      ]),
    async sweepBatch(db, context) {
      const deleted = await db.query<{ id: string }>(options.deleteSql, [
        context.organizationId,
        context.cutoff,
        context.resourceType,
        context.limit,
      ]);
      return {
        recordsDeleted: deleted.length,
        objectsDeleted: 0,
        objectsFailed: 0,
        candidates: deleted.length,
      };
    },
  };
}

function objectBackedSweeper(options: {
  heldSql: string;
  candidatesSql: string;
  deleteSql: string;
  deleteObjects: DomainObjectDeleter;
  derivedFrom?: string;
}): DomainSweeper {
  return {
    countHeld: (db, context) =>
      countRows(db, options.heldSql, [
        context.organizationId,
        context.cutoff,
        context.resourceType,
      ]),
    async sweepBatch(db, context) {
      const candidates = await db.query<{ id: string; object_keys: string[] | null }>(
        options.candidatesSql,
        [context.organizationId, context.cutoff, context.resourceType, context.limit],
      );
      if (candidates.length === 0) {
        return { recordsDeleted: 0, objectsDeleted: 0, objectsFailed: 0, candidates: 0 };
      }
      const keys = candidates.flatMap((row) => (row.object_keys ?? []).filter(Boolean));
      const { deleted, failedKeys } = await options.deleteObjects(keys);
      const stillStored = new Set(failedKeys);
      const removable = candidates
        .filter((row) => !(row.object_keys ?? []).some((key) => stillStored.has(key)))
        .map((row) => row.id);
      const removed =
        removable.length === 0
          ? []
          : await db.query<{ id: string; user_id?: string }>(options.deleteSql, [
              removable,
              context.organizationId,
              context.resourceType,
            ]);
      if (options.derivedFrom) {
        await purgeDerivedRecords(
          db,
          options.derivedFrom,
          removed.flatMap((row) =>
            row.user_id ? [{ owner: row.user_id, key: String(row.id) }] : [],
          ),
        );
      }
      return {
        recordsDeleted: removed.length,
        objectsDeleted: deleted,
        objectsFailed: failedKeys.length,
        candidates: candidates.length,
      };
    },
  };
}

function projectRetentionHold(nextParamIndex: number) {
  const project = projectContentHoldPredicate('project', { project: 'p.id', nextParamIndex });
  const sources = projectContentHoldPredicate('project_file', {
    project: 'p.id',
    nextParamIndex: nextParamIndex + project.params.length,
  });
  return {
    sql: `(${project.sql} or (exists (
      select 1 from public.project_knowledge_files k where k.project_id=p.id
    ) and ${sources.sql}))`,
    params: [...project.params, ...sources.params],
  };
}

// A chat, a source or a scheduled run does not touch the project row, and moving its clock would
// break the version checks of a settings save, so use is read from each. $2 is the cutoff; a
// teammate's chat counts, and so do putting a chat into the project and a schedule that is still
// on, however rarely it runs.
const PROJECT_IS_DORMANT = `p.updated_at<$2
              and not exists (
                select 1 from public.web_conversations c
                 where c.project_id=p.id::text and c.deleted_at is null
                   and (c.updated_at>=$2 or c.last_activity_at>=$2))
              and not exists (
                select 1 from public.project_knowledge_files k
                 where k.project_id=p.id and k.deleted_at is null and k.updated_at>=$2)
              and not exists (
                select 1 from public.scheduled_tasks s
                 where s.project_id=p.id
                   and ((s.is_enabled and s.status='active') or s.last_executed_at>=$2))`;

function projectsSweeper(): DomainSweeper {
  const held = projectRetentionHold(3);
  const exclusion = { ...held, sql: `not ${held.sql}` };
  const deletionHeld = projectRetentionHold(4);
  const deletionExclusion = { ...deletionHeld, sql: `not ${deletionHeld.sql}` };
  return {
    countHeld: (db, context) =>
      countRows(
        db,
        `select count(*)::int as count from public.user_projects p
          where p.organization_id=$1 and ${PROJECT_IS_DORMANT} and ${held.sql}`,
        [context.organizationId, context.cutoff, ...held.params],
      ),
    async sweepBatch(db, context) {
      return db.transaction(async (tx) => {
        const projects = await tx.query<{ id: string; user_id: string }>(
          `select p.id, p.user_id from public.user_projects p
            where p.organization_id=$1 and ${PROJECT_IS_DORMANT} and ${exclusion.sql}
            order by p.updated_at, p.id limit $5 for update of p skip locked`,
          [context.organizationId, context.cutoff, ...exclusion.params, context.limit],
        );
        let recordsDeleted = 0;
        for (const project of projects) {
          const scope = {
            projectId: project.id,
            userId: project.user_id,
            organizationId: context.organizationId,
          };
          if (!(await retireOwnedProjectInTransaction(tx, scope))) {
            throw new Error('A locked project could not be retired.');
          }
          const removed = await tx.query<{ id: string }>(
            `delete from public.user_projects p
              where p.id=$1 and p.user_id=$2 and p.organization_id=$3::uuid
                and p.deleted_at is not null and ${deletionExclusion.sql}
              returning p.id`,
            [project.id, project.user_id, context.organizationId, ...deletionExclusion.params],
          );
          if (removed.length !== 1) {
            throw new Error('A retired project became unavailable for retention cleanup.');
          }
          recordsDeleted++;
        }
        return {
          recordsDeleted,
          objectsDeleted: 0,
          objectsFailed: 0,
          candidates: projects.length,
        };
      });
    },
  };
}

function artifactsSweeper(): DomainSweeper {
  return {
    countHeld: (db, context) =>
      countRows(
        db,
        `select
           (select count(*) from public.web_artifacts
             where organization_id = $1 and updated_at < $2 and ${isHeld('web_artifacts')})
           +
           (select count(*) from public.published_artifacts pa
              join public.web_conversations c on c.id = pa.conversation_id
             where c.organization_id = $1 and pa.updated_at < $2
               and ${isHeld('pa')}) as count`,
        [context.organizationId, context.cutoff, context.resourceType],
      ),
    async sweepBatch(db, context) {
      const params = [context.organizationId, context.cutoff, context.resourceType, context.limit];
      const published = await db.query<{ id: string }>(
        `delete from public.published_artifacts
          where id in (
            select pa.id from public.published_artifacts pa
              join public.web_conversations c on c.id = pa.conversation_id
             where c.organization_id = $1
               and pa.updated_at < $2
               and ${notHeld('pa')}
             order by pa.updated_at asc
             limit $4
          )
          returning id`,
        params,
      );
      const artifacts = await db.query<{ id: string }>(
        `delete from public.web_artifacts
          where id in (
            select id from public.web_artifacts
             where organization_id = $1
               and updated_at < $2
               and ${notHeld('web_artifacts')}
             order by updated_at asc
             limit $4
          )
          returning id`,
        params,
      );
      const recordsDeleted = published.length + artifacts.length;
      return {
        recordsDeleted,
        objectsDeleted: 0,
        objectsFailed: 0,
        candidates: Math.max(published.length, artifacts.length),
      };
    },
  };
}

export function createDomainSweepers(
  objectDeleters: {
    media?: DomainObjectDeleter;
  } = {},
): Readonly<Record<RetentionDomain, DomainSweeper>> {
  const media = objectDeleters.media ?? deleteMediaObjects;

  return {
    projects: projectsSweeper(),
    work: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.cloud_agent_runs
                 where organization_id = $1
                   and state in ('completed', 'partial', 'failed', 'cancelled', 'archived')
                   and coalesce(completed_at, updated_at) < $2
                   and ${isHeld('cloud_agent_runs')}`,
      deleteSql: `delete from public.cloud_agent_runs
                   where id in (
                     select id from public.cloud_agent_runs
                      where organization_id = $1
                        and state in ('completed', 'partial', 'failed', 'cancelled', 'archived')
                        and coalesce(completed_at, updated_at) < $2
                        and ${notHeld('cloud_agent_runs')}
                      order by updated_at asc
                      limit $4
                   )
                   returning id`,
    }),
    code_sessions: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.cloud_code_sessions
                 where organization_id = $1
                   and state in ('failed', 'closed')
                   and coalesce(closed_at, greatest(updated_at, archived_at)) < $2
                   and ${isHeld('cloud_code_sessions')}`,
      deleteSql: `delete from public.cloud_code_sessions
                   where id in (
                     select id from public.cloud_code_sessions
                      where organization_id = $1
                        and state in ('failed', 'closed')
                        and coalesce(closed_at, greatest(updated_at, archived_at)) < $2
                        and ${notHeld('cloud_code_sessions')}
                      order by updated_at asc
                      limit $4
                   )
                   returning id`,
    }),
    files: objectBackedSweeper({
      heldSql: `select count(*)::int as count from public.media_assets
                 where organization_id = $1 and created_at < $2
                   and ${isHeld('media_assets')}`,
      candidatesSql: `select id,
                             case when storage_pathname is null then '{}'::text[]
                                  else array[storage_pathname] end as object_keys
                        from public.media_assets
                       where organization_id = $1
                         and created_at < $2
                         and ${notHeld('media_assets')}
                       order by created_at asc
                       limit $4`,
      deleteSql: `delete from public.media_assets target
                   where target.id = any($1::uuid[])
                     and ${notHeldById('target')}
                   returning target.id, target.user_id`,
      deleteObjects: media,
      derivedFrom: 'media_assets',
    }),
    artifacts: artifactsSweeper(),
    connector_data: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.connector_oauth_grants t
                 where t.revoked_at is not null and t.revoked_at < $2
                   and exists (select 1 from public.organization_members m
                                where m.organization_id = $1 and m.user_id = t.user_id)
                   and ${isHeld('t')}`,
      deleteSql: `delete from public.connector_oauth_grants
                   where id in (
                     select t.id from public.connector_oauth_grants t
                      where t.revoked_at is not null
                        and t.revoked_at < $2
                        and ${memberScoped('t')}
                      order by t.revoked_at asc
                      limit $4
                   )
                   returning id`,
    }),
    remote_sessions: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.device_pairings t
                 where t.status in ('revoked', 'expired') and t.updated_at < $2
                   and exists (select 1 from public.organization_members m
                                where m.organization_id = $1 and m.user_id = t.user_id)
                   and ${isHeld('t')}`,
      deleteSql: `delete from public.device_pairings
                   where id in (
                     select t.id from public.device_pairings t
                      where t.status in ('revoked', 'expired')
                        and t.updated_at < $2
                        and ${memberScoped('t')}
                      order by t.updated_at asc
                      limit $4
                   )
                   returning id`,
    }),
    notifications: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.notifications t
                 where t.created_at < $2
                   and ${notificationInWorkspace('t')}
                   and ${isHeld('t')}`,
      deleteSql: `delete from public.notifications
                   where id in (
                     select t.id from public.notifications t
                      where t.created_at < $2
                        and ${notificationInWorkspace('t')}
                        and ${notHeld('t')}
                      order by t.created_at asc
                      limit $4
                   )
                   returning id`,
    }),
    // A research report outlives the chat that asked for it: it is saved, listed
    // and reopened on its own, and only a report still attached to a live
    // conversation is reached by that conversation's deletion. Swept on
    // created_at rather than completed_at so a run that never finished is
    // covered by the same window.
    research: rowsOnlySweeper({
      heldSql: `select count(*)::int as count from public.research_reports t
                 where t.created_at < $2
                   and ${researchReportInWorkspace('t')}
                   and ${isHeld('t')}`,
      deleteSql: `delete from public.research_reports
                   where id in (
                     select t.id from public.research_reports t
                      where t.created_at < $2
                        and ${researchReportInWorkspace('t')}
                        and ${notHeld('t')}
                      order by t.created_at asc
                      limit $4
                   )
                   returning id`,
    }),
  };
}

interface ResolvedRetentionWindow {
  retentionDays: number;
  source: RetentionWindowSource;
}

// A workspace's shorter Code session retention wins, floored so a typo cannot purge overnight.
// An unreadable policy keeps the longer window: deleting early on a read error cannot be undone.
async function resolveDomainRetentionWindow(
  db: DatabaseAdapter,
  organizationId: string,
  domain: RetentionDomain,
  retentionDays: number,
): Promise<ResolvedRetentionWindow> {
  if (domain !== 'code_sessions') return { retentionDays, source: 'domain_policy' };

  let codeRetention: number | null;
  try {
    const policy = await readOrganizationPolicy(db, organizationId);
    codeRetention = readWorkspaceCodeControls(policy?.metadata).sessionRetentionDays;
  } catch (error) {
    logger.error(
      { error, organizationId, domain },
      '[domain-retention] workspace Code retention unreadable; keeping the longer domain window',
    );
    return {
      retentionDays,
      source: 'domain_policy_after_unreadable_workspace_policy',
    };
  }

  if (codeRetention === null || codeRetention <= 0 || codeRetention >= retentionDays) {
    return { retentionDays, source: 'domain_policy' };
  }
  return {
    retentionDays: Math.max(codeRetention, RETENTION_DAYS_MIN),
    source: 'workspace_code_control',
  };
}

async function recordDomainSweep(db: DatabaseAdapter, result: DomainSweepResult): Promise<void> {
  await db.query(
    `insert into public.organization_domain_retention_sweeps
       (organization_id, domain, retention_days, cutoff, outcome, records_deleted,
        records_held, objects_deleted, objects_failed, active_holds, error)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      result.organizationId,
      result.domain,
      result.retentionDays,
      result.cutoff,
      result.outcome,
      result.recordsDeleted,
      result.recordsHeld,
      result.objectsDeleted,
      result.objectsFailed,
      result.activeHolds,
      result.error?.slice(0, 2000) ?? null,
    ],
  );
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function sweepOrganizationDomain(
  db: DatabaseAdapter,
  policy: { organizationId: string; domain: RetentionDomain; retentionDays: number },
  options: {
    now?: Date;
    sweepers?: Readonly<Record<RetentionDomain, DomainSweeper>>;
    readHolds?: (db: DatabaseAdapter, organizationId: string) => Promise<LegalHold[]>;
  } = {},
): Promise<DomainSweepResult> {
  const now = options.now ?? new Date();
  const sweeper = (options.sweepers ?? createDomainSweepers())[policy.domain];
  const readHolds = options.readHolds ?? ((handle, id) => listLegalHolds(handle, id));
  const window = await resolveDomainRetentionWindow(
    db,
    policy.organizationId,
    policy.domain,
    policy.retentionDays,
  );
  const base: DomainSweepResult = {
    organizationId: policy.organizationId,
    domain: policy.domain,
    retentionDays: window.retentionDays,
    retentionSource: window.source,
    cutoff: new Date(now.getTime() - window.retentionDays * DAY_MS).toISOString(),
    outcome: 'nothing_due',
    recordsDeleted: 0,
    recordsHeld: 0,
    objectsDeleted: 0,
    objectsFailed: 0,
    activeHolds: 0,
    error: null,
  };

  let holds: LegalHold[];
  try {
    holds = (await readHolds(db, policy.organizationId)).filter((hold) =>
      holdAppliesTo(hold, policy.domain),
    );
  } catch (error) {
    const result: DomainSweepResult = {
      ...base,
      outcome: 'aborted',
      error: `Legal holds could not be read, so nothing was deleted: ${describeError(error)}`,
    };
    await recordDomainSweep(db, result).catch(() => undefined);
    return result;
  }

  if (
    holds.some(
      (hold) =>
        hold.scope === 'organization' &&
        (policy.domain !== 'projects' || holdCovers(hold, 'project')),
    )
  ) {
    const result: DomainSweepResult = {
      ...base,
      outcome: 'held',
      activeHolds: holds.length,
      error: 'An organization-wide legal hold is active. Nothing was deleted.',
    };
    await recordDomainSweep(db, result);
    return result;
  }

  const context: DomainSweepContext = {
    organizationId: policy.organizationId,
    cutoff: base.cutoff,
    resourceType: domainHoldResource(policy.domain),
    limit: DOMAIN_RETENTION_BATCH,
  };

  const totals = { recordsDeleted: 0, objectsDeleted: 0, objectsFailed: 0 };
  try {
    const recordsHeld = await sweeper.countHeld(db, context);
    let remaining = false;
    for (let batch = 0; batch < DOMAIN_RETENTION_MAX_BATCHES; batch++) {
      const step = await sweeper.sweepBatch(db, context);
      totals.recordsDeleted += step.recordsDeleted;
      totals.objectsDeleted += step.objectsDeleted;
      totals.objectsFailed += step.objectsFailed;
      if (step.candidates < DOMAIN_RETENTION_BATCH || step.recordsDeleted === 0) break;
      remaining = batch === DOMAIN_RETENTION_MAX_BATCHES - 1;
    }
    const result: DomainSweepResult = {
      ...base,
      ...totals,
      outcome: totals.recordsDeleted > 0 ? 'deleted' : 'nothing_due',
      recordsHeld,
      activeHolds: holds.length,
      error: remaining
        ? `Reached the per-run ceiling of ${DOMAIN_RETENTION_MAX_BATCHES * DOMAIN_RETENTION_BATCH} records. More remain past the cutoff and will be deleted on the next run.`
        : totals.objectsFailed > 0
          ? `${totals.objectsFailed} stored object(s) could not be deleted; their records were kept and will be retried on the next run.`
          : null,
    };
    await recordDomainSweep(db, result);
    return result;
  } catch (error) {
    const result: DomainSweepResult = {
      ...base,
      ...totals,
      outcome: 'failed',
      activeHolds: holds.length,
      error: describeError(error),
    };
    await recordDomainSweep(db, result).catch(() => undefined);
    return result;
  }
}

interface PolicyRow {
  organization_id: string;
  domain: string;
  retention_days: number;
  enforced: boolean;
  updated_at: string | Date | null;
}

export async function listEnforcedDomainPolicies(
  db: DatabaseAdapter,
): Promise<Array<{ organizationId: string; domain: RetentionDomain; retentionDays: number }>> {
  const rows = await db.query<PolicyRow>(
    `select policy.organization_id, policy.domain, policy.retention_days, policy.enforced,
            policy.updated_at
       from public.organization_domain_retention_policies policy
       left join lateral (
         select max(sweep.created_at) as last_swept_at
           from public.organization_domain_retention_sweeps sweep
          where sweep.organization_id = policy.organization_id
            and sweep.domain = policy.domain
       ) last_sweep on true
      where policy.enforced = true
      order by last_sweep.last_swept_at asc nulls first, policy.organization_id, policy.domain`,
    [],
  );
  return rows
    .filter((row) => isRetentionDomain(row.domain))
    .map((row) => ({
      organizationId: row.organization_id,
      domain: row.domain as RetentionDomain,
      retentionDays: row.retention_days,
    }));
}

function toIso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

export async function readDomainRetentionPolicies(
  db: DatabaseAdapter,
  organizationId: string,
): Promise<DomainRetentionPolicy[]> {
  const rows = await db.query<PolicyRow>(
    `select organization_id, domain, retention_days, enforced, updated_at
       from public.organization_domain_retention_policies
      where organization_id = $1`,
    [organizationId],
  );
  return RETENTION_DOMAINS.map((domain) => {
    const row = rows.find((candidate) => candidate.domain === domain);
    return {
      domain,
      retentionDays: row?.retention_days ?? 365,
      enforced: row?.enforced ?? false,
      updatedAt: toIso(row?.updated_at ?? null),
    };
  });
}

export async function upsertDomainRetentionPolicies(
  db: DatabaseAdapter,
  organizationId: string,
  policies: ReadonlyArray<{ domain: RetentionDomain; retentionDays: number; enforced: boolean }>,
  userId: string,
): Promise<void> {
  for (const policy of policies) {
    await db.query(
      `insert into public.organization_domain_retention_policies
         (organization_id, domain, retention_days, enforced, updated_by)
       values ($1, $2, $3, $4, $5)
       on conflict (organization_id, domain) do update
         set retention_days = excluded.retention_days,
             enforced = excluded.enforced,
             updated_by = excluded.updated_by`,
      [organizationId, policy.domain, policy.retentionDays, policy.enforced, userId],
    );
  }
}

export interface DomainRetentionSweepRecord {
  id: string;
  domain: RetentionDomain;
  retentionDays: number;
  cutoff: string;
  outcome: RetentionSweepOutcome;
  recordsDeleted: number;
  recordsHeld: number;
  objectsDeleted: number;
  objectsFailed: number;
  activeHolds: number;
  error: string | null;
  createdAt: string;
}

export async function listDomainRetentionSweeps(
  db: DatabaseAdapter,
  organizationId: string,
  limit = 40,
): Promise<DomainRetentionSweepRecord[]> {
  const rows = await db.query<{
    id: string;
    domain: string;
    retention_days: number;
    cutoff: string | Date;
    outcome: RetentionSweepOutcome;
    records_deleted: number;
    records_held: number;
    objects_deleted: number;
    objects_failed: number;
    active_holds: number;
    error: string | null;
    created_at: string | Date;
  }>(
    `select id, domain, retention_days, cutoff, outcome, records_deleted, records_held,
            objects_deleted, objects_failed, active_holds, error, created_at
       from public.organization_domain_retention_sweeps
      where organization_id = $1
      order by created_at desc
      limit $2`,
    [organizationId, Math.min(Math.max(limit, 1), 100)],
  );
  return rows
    .filter((row) => isRetentionDomain(row.domain))
    .map((row) => ({
      id: row.id,
      domain: row.domain as RetentionDomain,
      retentionDays: row.retention_days,
      cutoff: toIso(row.cutoff) ?? '',
      outcome: row.outcome,
      recordsDeleted: row.records_deleted,
      recordsHeld: row.records_held,
      objectsDeleted: row.objects_deleted,
      objectsFailed: row.objects_failed,
      activeHolds: row.active_holds,
      error: row.error,
      createdAt: toIso(row.created_at) ?? '',
    }));
}
