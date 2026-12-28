import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { createError } from '@/lib/errors';
import {
  isRetentionSweepEnabled,
  listOrganizationsWithRetentionPolicy,
} from '@/lib/server/retention/enforcement';
import {
  HOLD_COLUMNS,
  countActiveLegalHolds,
  countHeldRows,
  countHoldsCovering,
  countUnheldRows,
  formatHold,
  legalHoldExclusion,
  type HoldRow,
  type LegalHold,
  type LegalHoldResourceType,
  type LegalHoldScope,
} from './legal-hold-gate';
import { serializeHoldPlacement } from './legal-hold-placement';

export {
  HOLD_COLUMNS,
  LEGAL_HOLD_RESOURCE_TYPES,
  countActiveLegalHolds,
  formatHold,
  heldSubjects,
  holdCovers,
  isLegalHoldResourceType,
  listLegalHolds,
  type HoldRow,
  type LegalHold,
  type LegalHoldResourceType,
  type LegalHoldScope,
} from './legal-hold-gate';

/** The store the workspace retention sweep deletes from. */
const SWEPT_RESOURCE: LegalHoldResourceType = 'conversation';

export type RetentionSweepOutcome = 'deleted' | 'nothing_due' | 'held' | 'aborted' | 'failed';

export interface RetentionSweepResult {
  organizationId: string;
  outcome: RetentionSweepOutcome;
  retentionDays: number;
  cutoff: string;
  conversationsDeleted: number;
  conversationsHeld: number;
  /** Finished runs of workspace routines deleted on the same window. */
  routineRunsDeleted: number;
  activeHolds: number;
  dryRun: boolean;
  error: string | null;
}

/** A workspace with no saved window, and no plan commitment to one, is not swept. */
export interface RetentionSkipped {
  organizationId: string;
  outcome: 'not_enforced';
}

export type RetentionSweep = RetentionSweepResult | RetentionSkipped;

export function isSwept(result: RetentionSweep): result is RetentionSweepResult {
  return result.outcome !== 'not_enforced';
}

/** Rows per DELETE, so one statement cannot hold locks on the live path. */
export const RETENTION_SWEEP_BATCH = 500;

/**
 * Batches per organization per run.
 *
 * One batch per run would be a defect rather than caution: a workspace that
 * switches on a 90-day window with a year of history behind it has tens of
 * thousands of rows past the cutoff, and at 500 a night the backlog outlives
 * the compliance promise the setting was made to keep. Looping to this ceiling
 * clears 5,000 a night while each individual statement stays small.
 */
export const RETENTION_SWEEP_MAX_BATCHES = 10;

// A conversation somebody is still working in has not been dormant, and deleting it would read as
// data loss. The last message is in updated_at, which orders the lists; every other change but a
// new name or a pin is in last_activity_at. $2 is the cutoff.
const CHAT_IS_DORMANT = `candidate.updated_at < $2
                 and (candidate.last_activity_at is null or candidate.last_activity_at < $2)`;

function toIso(value: string | Date | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : value;
}

/** Membership states a hold may name; a former member stays holdable after deprovisioning. */
const HOLDABLE_MEMBERSHIP_STATUSES = ['active', 'suspended', 'deprovisioned'] as const;

// The erasure gate honours every active hold that names an account, whichever
// organization placed it, so a hold may only name this organization's members.
async function requireHoldSubjectsAreMembers(
  tx: Pick<DatabaseAdapter, 'query'>,
  organizationId: string,
  userIds: string[],
): Promise<void> {
  if (userIds.length === 0) return;
  const rows = await tx.query<{ user_id: string }>(
    `select distinct user_id
       from public.organization_members
      where organization_id = $1
        and user_id = any($2::text[])
        and status = any($3::text[])`,
    [organizationId, userIds, [...HOLDABLE_MEMBERSHIP_STATUSES]],
  );
  const members = new Set(rows.map((row) => row.user_id));
  if (userIds.some((userId) => !members.has(userId))) {
    throw createError.validation(
      'A legal hold can only name people who are or were members of this workspace.',
    );
  }
}

// A custodian hold with an empty list reads as a hold while preserving nobody.
export async function createLegalHold(
  db: DatabaseAdapter,
  input: {
    organizationId: string;
    name: string;
    reason: string | null;
    scope: LegalHoldScope;
    subjectUserId: string | null;
    custodianUserIds?: string[];
    resourceTypes?: LegalHoldResourceType[] | null;
    createdByUserId: string;
  },
): Promise<LegalHold> {
  const custodians =
    input.scope === 'custodian' ? Array.from(new Set(input.custodianUserIds ?? [])) : [];
  if (input.scope === 'custodian' && custodians.length === 0) {
    throw new Error('A custodian-scoped legal hold needs at least one custodian.');
  }
  const resourceTypes = input.resourceTypes?.length
    ? Array.from(new Set(input.resourceTypes))
    : null;

  const namedUsers =
    input.scope === 'member' ? (input.subjectUserId ? [input.subjectUserId] : []) : custodians;

  return db.transaction(async (tx) => {
    await serializeHoldPlacement(tx, input.organizationId);
    await requireHoldSubjectsAreMembers(tx, input.organizationId, namedUsers);
    const [row] = await tx.query<{ id: string }>(
      `insert into public.legal_holds
         (organization_id, name, reason, scope, subject_user_id, resource_types, created_by_user_id)
       values ($1, $2, $3, $4, $5, $6::text[], $7)
       returning id`,
      [
        input.organizationId,
        input.name,
        input.reason,
        input.scope,
        input.scope === 'member' ? input.subjectUserId : null,
        resourceTypes,
        input.createdByUserId,
      ],
    );
    if (!row) throw new Error(`legal_holds insert returned no row for ${input.organizationId}`);

    for (const userId of custodians) {
      await tx.query(
        `insert into public.legal_hold_custodians (hold_id, user_id, added_by_user_id)
         values ($1, $2, $3)
         on conflict (hold_id, user_id) do nothing`,
        [row.id, userId, input.createdByUserId],
      );
    }

    const [created] = await tx.query<HoldRow>(
      `select ${HOLD_COLUMNS}
         from public.legal_holds h
        where h.id = $1 and h.organization_id = $2`,
      [row.id, input.organizationId],
    );
    if (!created) throw new Error(`legal_holds row ${row.id} disappeared during creation`);
    return formatHold(created);
  });
}

// Returns null for "not yours" and "already released" alike, so the endpoint
// cannot be used to probe which hold ids exist elsewhere.
export async function releaseLegalHold(
  db: DatabaseAdapter,
  organizationId: string,
  holdId: string,
  releasedByUserId: string,
): Promise<LegalHold | null> {
  const [released] = await db.query<{ id: string }>(
    `update public.legal_holds
        set released_at = now(), released_by_user_id = $3
      where id = $2 and organization_id = $1 and released_at is null
      returning id`,
    [organizationId, holdId, releasedByUserId],
  );
  if (!released) return null;

  const [row] = await db.query<HoldRow>(
    `select ${HOLD_COLUMNS}
       from public.legal_holds h
      where h.id = $1 and h.organization_id = $2`,
    [released.id, organizationId],
  );
  return row ? formatHold(row) : null;
}

interface RetentionPolicyRow {
  retention_days: number;
  retention_enforced: boolean;
}

async function recordSweep(db: DatabaseAdapter, result: RetentionSweepResult): Promise<void> {
  await db.query(
    `insert into public.organization_retention_sweeps
       (organization_id, retention_days, cutoff, outcome, conversations_deleted,
        conversations_held, active_holds, dry_run, error)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      result.organizationId,
      result.retentionDays,
      result.cutoff,
      result.outcome,
      result.conversationsDeleted,
      result.conversationsHeld,
      result.activeHolds,
      result.dryRun,
      result.error,
    ],
  );
}

// Fails closed: an unreadable hold set deletes nothing and records `aborted`.
// The hold also rides inside the DELETE, so a hold placed mid-sweep still wins.
export async function sweepOrganizationRetention(
  db: DatabaseAdapter,
  organizationId: string,
  options: { dryRun?: boolean; now?: Date } = {},
): Promise<RetentionSweep> {
  const dryRun = options.dryRun ?? false;
  const now = options.now ?? new Date();

  const [policy] = await db.query<RetentionPolicyRow>(
    `select retention_days, retention_enforced
       from public.organization_admin_policies
      where organization_id = $1
      limit 1`,
    [organizationId],
  );

  if (
    !policy ||
    !isRetentionSweepEnabled({
      retentionDays: policy.retention_days,
      retentionEnforced: policy.retention_enforced,
    })
  ) {
    return { organizationId, outcome: 'not_enforced' };
  }

  const retentionDays = policy.retention_days;
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  const base = {
    organizationId,
    retentionDays,
    cutoff,
    conversationsDeleted: 0,
    conversationsHeld: 0,
    routineRunsDeleted: 0,
    activeHolds: 0,
    dryRun,
    error: null as string | null,
  };

  const due = `candidate.organization_id = $1 and ${CHAT_IS_DORMANT}`;
  const dueParams = [organizationId, cutoff];

  let activeHolds: number;
  let organizationHolds: number;
  try {
    activeHolds = await countActiveLegalHolds(db, organizationId);
    organizationHolds = await countHoldsCovering(db, organizationId, SWEPT_RESOURCE, {
      scope: 'organization',
    });
  } catch (error) {
    const result: RetentionSweepResult = {
      ...base,
      outcome: 'aborted',
      error: `Legal holds could not be read, so nothing was deleted: ${
        error instanceof Error ? error.message : String(error)
      }`,
    };
    await recordSweep(db, result).catch(() => undefined);
    return result;
  }

  if (organizationHolds > 0) {
    const result: RetentionSweepResult = {
      ...base,
      outcome: 'held',
      activeHolds,
      error: 'An organization-wide legal hold is active. No conversation was deleted.',
    };
    await recordSweep(db, result);
    return result;
  }

  try {
    const conversationsHeld = await countHeldRows(db, SWEPT_RESOURCE, {
      table: 'web_conversations',
      alias: 'candidate',
      where: due,
      params: dueParams,
    });

    if (dryRun) {
      const pending = await countUnheldRows(db, SWEPT_RESOURCE, {
        table: 'web_conversations',
        alias: 'candidate',
        where: due,
        params: dueParams,
      });
      const result: RetentionSweepResult = {
        ...base,
        outcome: pending > 0 ? 'deleted' : 'nothing_due',
        conversationsHeld,
        activeHolds,
        // A dry run reports what it WOULD remove; the table constraint keeps
        // that out of the deleted column so the evidence stays honest.
        error: `Dry run: ${pending} conversation(s) would be deleted, ${conversationsHeld} withheld by legal hold.`,
      };
      await recordSweep(db, result);
      return result;
    }

    // Batched so one statement never holds locks on the table serving live
    // chat, and the loop stops as soon as a batch comes back short.
    const exclusion = legalHoldExclusion(SWEPT_RESOURCE, {
      alias: 'candidate',
      nextParamIndex: 3,
    });
    let totalDeleted = 0;
    let remaining = false;
    for (let batch = 0; batch < RETENTION_SWEEP_MAX_BATCHES; batch++) {
      const deleted = await db.query<{ id: string }>(
        `with swept as (
           delete from public.web_conversations
            where id in (
              select candidate.id from public.web_conversations candidate
               where candidate.organization_id = $1
                 and ${CHAT_IS_DORMANT}
                 and ${exclusion.sql}
               limit $${3 + exclusion.params.length}
            )
            returning id
         ), revoked_shares as (
           delete from public.shared_sessions share
            using swept
            where share.conversation_id = swept.id
            returning share.id
         ), revoked_artifacts as (
           delete from public.published_artifacts artifact
            using swept
            where artifact.conversation_id = swept.id
            returning artifact.id
         )
         select id from swept`,
        [...dueParams, ...exclusion.params, RETENTION_SWEEP_BATCH],
      );
      totalDeleted += deleted.length;
      if (deleted.length < RETENTION_SWEEP_BATCH) break;
      remaining = batch === RETENTION_SWEEP_MAX_BATCHES - 1;
    }

    // A routine's run output holds what it fetched, connector data included,
    // so it keeps the conversation clock. Held workspaces keep every run: a
    // run carries no subject column for a hold to be matched against.
    const routineRunsDeleted =
      activeHolds === 0 ? await sweepRoutineRuns(db, organizationId, cutoff) : 0;

    const result: RetentionSweepResult = {
      ...base,
      outcome: totalDeleted > 0 || routineRunsDeleted > 0 ? 'deleted' : 'nothing_due',
      conversationsDeleted: totalDeleted,
      routineRunsDeleted,
      conversationsHeld,
      activeHolds,
      // Said out loud so a workspace clearing a large backlog can see it is
      // still working through it rather than assuming retention has caught up.
      error: remaining
        ? `Reached the per-run ceiling of ${RETENTION_SWEEP_MAX_BATCHES * RETENTION_SWEEP_BATCH} conversations. More remain past the cutoff and will be deleted on the next run.`
        : null,
    };
    await recordSweep(db, result);
    return result;
  } catch (error) {
    const result: RetentionSweepResult = {
      ...base,
      outcome: 'failed',
      activeHolds,
      error: error instanceof Error ? error.message : String(error),
    };
    await recordSweep(db, result).catch(() => undefined);
    return result;
  }
}

// Only settled runs: a running or awaiting_approval run is live work, and a
// status added later stays untouched until it is named here.
const TERMINAL_ROUTINE_RUN_STATUSES = ['success', 'failed', 'timeout', 'cancelled'] as const;

async function sweepRoutineRuns(
  db: DatabaseAdapter,
  organizationId: string,
  cutoff: string,
): Promise<number> {
  let deleted = 0;
  for (let batch = 0; batch < RETENTION_SWEEP_MAX_BATCHES; batch++) {
    const rows = await db.query<{ id: string }>(
      `delete from public.scheduled_task_runs
        where id in (
          select run.id from public.scheduled_task_runs run
            join public.scheduled_tasks task on task.id = run.task_id
           where task.organization_id = $1
             and run.status = any ($4::text[])
             and coalesce(run.completed_at, run.started_at) < $2
           limit $3
        )
        returning id`,
      [organizationId, cutoff, RETENTION_SWEEP_BATCH, TERMINAL_ROUTINE_RUN_STATUSES],
    );
    deleted += rows.length;
    if (rows.length < RETENTION_SWEEP_BATCH) break;
  }
  return deleted;
}

// Least-recently-swept first: ordered by id, the same head was swept nightly
// and nothing past the caller's cap was ever deleted.
export async function listOrganizationsWithRetentionEnforced(
  db: DatabaseAdapter,
): Promise<string[]> {
  const rows = await listOrganizationsWithRetentionPolicy(db);
  return rows.filter(isRetentionSweepEnabled).map((row) => row.organizationId);
}

export interface RetentionBacklog {
  organizationId: string;
  enforced: boolean;
  retentionDays: number | null;
  cutoff: string | null;
  pendingDeletions: number;
  heldFromDeletion: number;
  perRunCeiling: number;
  runsRemaining: number;
  lastSweptAt: string | null;
  estimatedCompletionAt: string | null;
}

const RETENTION_SWEEP_CEILING = RETENTION_SWEEP_MAX_BATCHES * RETENTION_SWEEP_BATCH;

// The estimate uses this workspace's own last two real sweeps: the cron's
// schedule is configuration this service cannot read.
export async function readRetentionBacklog(
  db: DatabaseAdapter,
  organizationId: string,
  options: { now?: Date } = {},
): Promise<RetentionBacklog> {
  const now = options.now ?? new Date();
  const empty: RetentionBacklog = {
    organizationId,
    enforced: false,
    retentionDays: null,
    cutoff: null,
    pendingDeletions: 0,
    heldFromDeletion: 0,
    perRunCeiling: RETENTION_SWEEP_CEILING,
    runsRemaining: 0,
    lastSweptAt: null,
    estimatedCompletionAt: null,
  };

  const [policy] = await db.query<RetentionPolicyRow>(
    `select retention_days, retention_enforced
       from public.organization_admin_policies
      where organization_id = $1
      limit 1`,
    [organizationId],
  );
  if (
    !policy ||
    !isRetentionSweepEnabled({
      retentionDays: policy.retention_days,
      retentionEnforced: policy.retention_enforced,
    })
  ) {
    return empty;
  }

  const retentionDays = policy.retention_days;
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();

  // Counted through the same predicate the sweep excludes on, never from a
  // capped list of holds.
  const scope = {
    table: 'web_conversations',
    alias: 'candidate',
    where: `candidate.organization_id = $1 and ${CHAT_IS_DORMANT}`,
    params: [organizationId, cutoff],
  };
  const pendingDeletions = await countUnheldRows(db, SWEPT_RESOURCE, scope);
  const heldFromDeletion = await countHeldRows(db, SWEPT_RESOURCE, scope);

  const sweeps = await db.query<{ created_at: string | Date }>(
    `select created_at
       from public.organization_retention_sweeps
      where organization_id = $1
        and dry_run = false
      order by created_at desc
      limit 2`,
    [organizationId],
  );
  const lastSweptAt = sweeps[0] ? toIso(sweeps[0].created_at) : null;
  const previousSweptAt = sweeps[1] ? toIso(sweeps[1].created_at) : null;

  const runsRemaining = Math.ceil(pendingDeletions / RETENTION_SWEEP_CEILING);
  const cadenceMs =
    lastSweptAt && previousSweptAt ? Date.parse(lastSweptAt) - Date.parse(previousSweptAt) : null;
  const estimatedCompletionAt =
    runsRemaining > 0 && lastSweptAt && cadenceMs && cadenceMs > 0
      ? new Date(Date.parse(lastSweptAt) + cadenceMs * runsRemaining).toISOString()
      : null;

  return {
    organizationId,
    enforced: true,
    retentionDays,
    cutoff,
    pendingDeletions,
    heldFromDeletion,
    perRunCeiling: RETENTION_SWEEP_CEILING,
    runsRemaining,
    lastSweptAt,
    estimatedCompletionAt,
  };
}

export interface RetentionSweepRecord {
  id: string;
  organizationId: string;
  retentionDays: number;
  cutoff: string;
  outcome: RetentionSweepOutcome;
  conversationsDeleted: number;
  conversationsHeld: number;
  activeHolds: number;
  dryRun: boolean;
  error: string | null;
  createdAt: string;
}

export async function listRetentionSweeps(
  db: DatabaseAdapter,
  organizationId: string,
  limit = 20,
): Promise<RetentionSweepRecord[]> {
  const rows = await db.query<{
    id: string;
    organization_id: string;
    retention_days: number;
    cutoff: string | Date;
    outcome: RetentionSweepOutcome;
    conversations_deleted: number;
    conversations_held: number;
    active_holds: number;
    dry_run: boolean;
    error: string | null;
    created_at: string | Date;
  }>(
    `select id, organization_id, retention_days, cutoff, outcome,
            conversations_deleted, conversations_held, active_holds, dry_run,
            error, created_at
       from public.organization_retention_sweeps
      where organization_id = $1
      order by created_at desc
      limit $2`,
    [organizationId, Math.min(Math.max(limit, 1), 100)],
  );

  return rows.map((row) => ({
    id: row.id,
    organizationId: row.organization_id,
    retentionDays: row.retention_days,
    cutoff: toIso(row.cutoff) ?? new Date(0).toISOString(),
    outcome: row.outcome,
    conversationsDeleted: row.conversations_deleted,
    conversationsHeld: row.conversations_held,
    activeHolds: row.active_holds,
    dryRun: row.dry_run,
    error: row.error,
    createdAt: toIso(row.created_at) ?? new Date(0).toISOString(),
  }));
}
