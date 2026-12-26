import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_ISSUE_STATUSES,
  isClosedIssueStatus,
  mayTransitionIssue,
  type ImprovementIssueKind,
  type ImprovementIssueStatus,
  type ImprovementSeverity,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';
import { HIGH_RISK_ISSUE_KINDS } from '@agiworkforce/cloud-contracts/improvement-risk';

/**
 * The one place an issue is created or changes status. A status that says something about
 * delivery (a pull request is open, a fix is merged, live or proven) is accepted only when
 * the rows that prove it exist, whoever asks: the engine, a runner or a person. Everything
 * here runs inside the caller's transaction and locks the issue row first.
 */

export type IssueActor =
  | { readonly kind: 'engine' }
  | { readonly kind: 'agent' | 'runner' | 'staff'; readonly id: string };

export const ENGINE_ACTOR: IssueActor = { kind: 'engine' };

export class ImprovementIssueNotFoundError extends Error {
  constructor(readonly issueId: string) {
    super('No such product problem');
    this.name = 'ImprovementIssueNotFoundError';
  }
}

export class StaleIssueVersionError extends Error {
  constructor(readonly currentVersion: number) {
    super('The product problem changed since it was read');
    this.name = 'StaleIssueVersionError';
  }
}

export class InvalidIssueTransitionError extends Error {
  constructor(
    readonly from: ImprovementIssueStatus,
    readonly to: ImprovementIssueStatus,
  ) {
    super(`A product problem cannot go from ${from} to ${to}`);
    this.name = 'InvalidIssueTransitionError';
  }
}

/** The status claims something no stored evidence shows. */
export class IssueEvidenceMissingError extends Error {
  constructor(
    readonly to: ImprovementIssueStatus,
    readonly missing: string,
  ) {
    super(`${to} needs ${missing}`);
    this.name = 'IssueEvidenceMissingError';
  }
}

/** Joining this problem to another would leave its pull request on a closed duplicate. */
export class IssueHasFixError extends Error {
  constructor(readonly pullRequestNumber: number) {
    super(`Pull request ${pullRequestNumber} belongs to this product problem`);
    this.name = 'IssueHasFixError';
  }
}

export interface IssueRecord {
  id: string;
  number: number;
  title: string;
  kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  status: ImprovementIssueStatus;
  surfaces: ImprovementSurface[];
  components: string[];
  /** Its text came from a report that tries to direct an agent: no agent starts on it yet. */
  agentsWaitForPerson: boolean;
  version: number;
  reopenedCount: number;
  duplicateOf: string | null;
  monitorUntil: string | null;
}

interface IssueRow {
  id: string;
  number: string | number;
  title: string;
  kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  status: ImprovementIssueStatus;
  surfaces: ImprovementSurface[];
  components: string[];
  agents_wait_for_person: boolean;
  version: number;
  reopened_count: number;
  duplicate_of: string | null;
  monitor_until: Date | string | null;
}

const ISSUE_COLUMNS = `id, number, title, kind, severity, status, surfaces, components,
         agents_wait_for_person, version, reopened_count, duplicate_of, monitor_until`;

function toRecord(row: IssueRow): IssueRecord {
  return {
    id: row.id,
    number: Number(row.number),
    title: row.title,
    kind: row.kind,
    severity: row.severity,
    status: row.status,
    surfaces: row.surfaces,
    components: row.components,
    agentsWaitForPerson: row.agents_wait_for_person,
    version: row.version,
    reopenedCount: row.reopened_count,
    duplicateOf: row.duplicate_of,
    monitorUntil: row.monitor_until ? new Date(row.monitor_until).toISOString() : null,
  };
}

export interface IssueEventInput {
  issueId: string;
  kind: string;
  actor: IssueActor;
  fromStatus?: ImprovementIssueStatus | null;
  toStatus?: ImprovementIssueStatus | null;
  note?: string | null;
  detail?: Record<string, unknown>;
}

const NOTE_MAX = 2_000;

export async function recordIssueEvent(tx: DatabaseAdapter, event: IssueEventInput): Promise<void> {
  const note = event.note?.trim().slice(0, NOTE_MAX);
  await tx.execute(
    `insert into public.improvement_issue_events
       (issue_id, kind, actor_kind, actor_id, from_status, to_status, note, detail)
     values ($1::uuid, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
    [
      event.issueId,
      event.kind,
      event.actor.kind,
      event.actor.kind === 'engine' ? null : event.actor.id,
      event.fromStatus ?? null,
      event.toStatus ?? null,
      note ? note : null,
      JSON.stringify(event.detail ?? {}),
    ],
  );
}

export async function lockIssue(tx: DatabaseAdapter, issueId: string): Promise<IssueRecord> {
  const [row] = await tx.query<IssueRow>(
    `select ${ISSUE_COLUMNS} from public.improvement_issues where id = $1::uuid for update`,
    [issueId],
  );
  if (!row) throw new ImprovementIssueNotFoundError(issueId);
  return toRecord(row);
}

/**
 * Both rows, always locked in one order, so two people joining problems in opposite directions
 * wait for each other instead of deadlocking.
 */
export async function lockTwoIssues(
  tx: DatabaseAdapter,
  firstId: string,
  secondId: string,
): Promise<[IssueRecord, IssueRecord]> {
  const locked = new Map<string, IssueRecord>();
  for (const id of [firstId, secondId].sort()) locked.set(id, await lockIssue(tx, id));
  return [locked.get(firstId)!, locked.get(secondId)!];
}

export interface NewIssue {
  title: string;
  kind: ImprovementIssueKind;
  severity: ImprovementSeverity;
  problem: string;
  expected?: string | null;
  reproduction?: string | null;
  surfaces: readonly ImprovementSurface[];
  components: readonly string[];
  /** Versions, error codes and the like that the first report named. No personal data. */
  observations?: readonly string[];
  /** The words above came from a report that tries to direct an agent. */
  agentsWaitForPerson?: boolean;
}

export async function createIssue(
  tx: DatabaseAdapter,
  issue: NewIssue,
  actor: IssueActor,
): Promise<IssueRecord> {
  const [row] = await tx.query<IssueRow>(
    `insert into public.improvement_issues
       (title, kind, severity, problem, expected, reproduction, surfaces, components, observations,
        agents_wait_for_person)
     values ($1, $2, $3, $4, $5, $6, $7::text[], $8::text[], $9::text[], $10)
     returning ${ISSUE_COLUMNS}`,
    [
      issue.title,
      issue.kind,
      issue.severity,
      issue.problem,
      issue.expected ?? null,
      issue.reproduction ?? null,
      [...new Set(issue.surfaces)],
      [...new Set(issue.components)],
      [...new Set(issue.observations ?? [])],
      issue.agentsWaitForPerson ?? false,
    ],
  );
  if (!row) throw new Error('The product problem was not stored');
  await recordIssueEvent(tx, { issueId: row.id, kind: 'created', actor, toStatus: row.status });
  return toRecord(row);
}

/**
 * What must already be stored for each delivery status, as one query that returns the
 * missing thing or nothing. `live` is every surface the merged fix is meant for serving a
 * build that holds it: a fix with no surface to serve it proves nothing.
 */
async function missingEvidence(
  tx: DatabaseAdapter,
  issueId: string,
  to: ImprovementIssueStatus,
): Promise<string | null> {
  if (to === 'pull_request_open') {
    const rows = await tx.query(
      `select 1 from public.improvement_fixes where issue_id = $1::uuid and state = 'open' limit 1`,
      [issueId],
    );
    return rows.length > 0 ? null : 'an open pull request';
  }
  if (to === 'merged' || to === 'awaiting_deployment') {
    const rows = await tx.query(
      `select 1 from public.improvement_fixes
        where issue_id = $1::uuid and state = 'merged' and merge_sha is not null limit 1`,
      [issueId],
    );
    return rows.length > 0 ? null : 'a merged fix';
  }
  if (to === 'deployed' || to === 'monitoring') {
    const [row] = await tx.query<{ expected: number; released: number }>(
      `with latest as (
         select id from public.improvement_fixes
          where issue_id = $1::uuid and state = 'merged' order by merged_at desc, id limit 1
       )
       select count(*)::int as expected,
              count(*) filter (where r.state = 'released')::int as released
         from public.improvement_fix_releases r join latest on latest.id = r.fix_id`,
      [issueId],
    );
    return row && row.expected > 0 && row.released === row.expected
      ? null
      : 'a build with the fix serving every affected app';
  }
  if (to === 'resolved') {
    const rows = await tx.query(
      `select 1 from public.improvement_issues
        where id = $1::uuid and monitor_until is not null and monitor_until <= now()`,
      [issueId],
    );
    return rows.length > 0 ? null : 'the watch time after the release to pass';
  }
  return null;
}

export interface IssueTransition {
  issueId: string;
  to: ImprovementIssueStatus;
  actor: IssueActor;
  note?: string | null;
  detail?: Record<string, unknown>;
  /** The version the person was shown; a machine that holds the lock may leave it out. */
  expectedVersion?: number;
  /** Required for `monitoring`: when the watch ends. */
  monitorUntil?: Date;
  /** What the resolution is, kept on the issue for the next person who meets the problem. */
  resolution?: string | null;
}

/** Moves an issue, or returns it unchanged when it is already there. */
export async function transitionIssue(
  tx: DatabaseAdapter,
  change: IssueTransition,
): Promise<IssueRecord> {
  const issue = await lockIssue(tx, change.issueId);
  if (change.expectedVersion !== undefined && change.expectedVersion !== issue.version) {
    throw new StaleIssueVersionError(issue.version);
  }
  if (issue.status === change.to) return issue;
  if (!mayTransitionIssue(issue.status, change.to)) {
    throw new InvalidIssueTransitionError(issue.status, change.to);
  }
  const missing = await missingEvidence(tx, issue.id, change.to);
  if (missing) throw new IssueEvidenceMissingError(change.to, missing);
  if (change.to === 'monitoring' && !change.monitorUntil) {
    throw new IssueEvidenceMissingError('monitoring', 'an end to the watch');
  }

  const reopened = change.to === 'reopened';
  const [row] = await tx.query<IssueRow>(
    `update public.improvement_issues
        set status = $2,
            status_changed_at = now(),
            version = version + 1,
            reopened_count = reopened_count + case when $3 then 1 else 0 end,
            duplicate_of = case when $3 then null else duplicate_of end,
            resolved_at = case when $2 = 'resolved' then now() else null end,
            monitor_until = case when $3 then null else coalesce($4::timestamptz, monitor_until) end,
            resolution = case when $3 then null else coalesce($5, resolution) end
      where id = $1::uuid
      returning ${ISSUE_COLUMNS}`,
    [
      issue.id,
      change.to,
      reopened,
      change.monitorUntil?.toISOString() ?? null,
      change.resolution ?? null,
    ],
  );
  if (!row) throw new ImprovementIssueNotFoundError(change.issueId);
  await recordIssueEvent(tx, {
    issueId: issue.id,
    kind: 'status_changed',
    actor: change.actor,
    fromStatus: issue.status,
    toStatus: change.to,
    note: change.note ?? null,
    ...(change.detail ? { detail: change.detail } : {}),
  });
  if (reopened) await settleAnsweredQuestions(tx, issue.id);
  return toRecord(row);
}

const quoted = (values: readonly string[]) => values.map((value) => `'${value}'`).join(', ');
const REOPENABLE = IMPROVEMENT_ISSUE_STATUSES.filter((status) =>
  mayTransitionIssue(status, 'reopened'),
);

/**
 * What a report that may not decide it by itself asks a person about its problem. Expects the
 * report as `r` and its problem as `ri`. A question ends by itself once it was answered on the
 * problem: it was reopened, or it is a high-risk one now.
 */
export const REPORT_ASKS_TO_REOPEN = `(r.waits_for_person and r.verdict = 'regression'
    and ri.status in (${quoted(REOPENABLE)}))`;
export const REPORT_ASKS_TO_RAISE = `(r.waits_for_person and r.kind in (${quoted(HIGH_RISK_ISSUE_KINDS)})
    and ri.kind not in (${quoted(HIGH_RISK_ISSUE_KINDS)}))`;

/** Ends the questions the problem has answered, so that a later change does not ask them again. */
export async function settleAnsweredQuestions(tx: DatabaseAdapter, issueId: string): Promise<void> {
  await tx.execute(
    `update public.improvement_reports r set waits_for_person = false
       from public.improvement_issues ri
      where ri.id = $1::uuid and r.issue_id = ri.id and r.waits_for_person
        and not ${REPORT_ASKS_TO_REOPEN} and not ${REPORT_ASKS_TO_RAISE}`,
    [issueId],
  );
}

/**
 * Folds one issue into another: its reports move, it closes as a duplicate and keeps its own
 * history. The target is read through its own duplicate link, so a chain never forms. An issue
 * with a fix stays: what becomes of the fix is told to its own issue and to nobody else.
 */
export async function mergeIssueInto(
  tx: DatabaseAdapter,
  input: { issueId: string; targetIssueId: string; actor: IssueActor; expectedVersion?: number },
): Promise<IssueRecord> {
  if (input.issueId === input.targetIssueId) {
    throw new InvalidIssueTransitionError('duplicate', 'duplicate');
  }
  const [, target] = await lockTwoIssues(tx, input.issueId, input.targetIssueId);
  if (target.status === 'duplicate') {
    throw new IssueEvidenceMissingError('duplicate', 'a target that is not itself a duplicate');
  }
  const [fix] = await tx.query<{ pull_request_number: number }>(
    `select pull_request_number from public.improvement_fixes
      where issue_id = $1::uuid and state <> 'closed' order by created_at desc limit 1`,
    [input.issueId],
  );
  if (fix) throw new IssueHasFixError(fix.pull_request_number);
  const moved = await transitionIssue(tx, {
    issueId: input.issueId,
    to: 'duplicate',
    actor: input.actor,
    ...(input.expectedVersion === undefined ? {} : { expectedVersion: input.expectedVersion }),
    detail: { targetNumber: target.number },
  });
  await tx.execute(
    `update public.improvement_issues set duplicate_of = $2::uuid
      where id = $1::uuid or duplicate_of = $1::uuid`,
    [moved.id, target.id],
  );
  await tx.execute(
    'update public.improvement_reports set issue_id = $2::uuid where issue_id = $1::uuid',
    [moved.id, target.id],
  );
  await absorbSurfaces(tx, target.id, moved.surfaces, moved.components);
  await recordIssueEvent(tx, {
    issueId: target.id,
    kind: 'duplicate_added',
    actor: input.actor,
    detail: { duplicateNumber: moved.number },
  });
  return { ...moved, duplicateOf: target.id };
}

const COMPONENTS_MAX = 20;
const OBSERVATIONS_MAX = 40;

/** What is there first and what is new after it, so that the ceiling only ever turns away the new. */
const joinedList = (column: string, added: string, max: number) =>
  `(select coalesce(array_agg(value order by place) filter (where place <= ${max}), '{}')
      from (select value, row_number() over (order by min(place)) as place
              from unnest(${column} || ${added}) with ordinality as entry(value, place)
             group by value) kept)`;

/**
 * Adds the surfaces and components a further report names, without a new version: nothing a
 * person decided changes. Agents are stopped by component, so a report can add one and never
 * push out another.
 */
export async function absorbSurfaces(
  tx: DatabaseAdapter,
  issueId: string,
  surfaces: readonly ImprovementSurface[],
  components: readonly string[],
  observations: readonly string[] = [],
): Promise<void> {
  await tx.execute(
    `update public.improvement_issues
        set surfaces = (select coalesce(array_agg(distinct s), '{}') from unnest(surfaces || $2::text[]) s),
            components = ${joinedList('components', '$3::text[]', COMPONENTS_MAX)},
            observations = ${joinedList('observations', '$4::text[]', OBSERVATIONS_MAX)}
      where id = $1::uuid`,
    [issueId, [...surfaces], [...components], [...observations]],
  );
}

/** The issue a duplicate points at, else the issue itself. */
export async function canonicalIssueId(db: DatabaseAdapter, issueId: string): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    'select coalesce(duplicate_of, id) as id from public.improvement_issues where id = $1::uuid',
    [issueId],
  );
  if (!row) throw new ImprovementIssueNotFoundError(issueId);
  return row.id;
}

export function issueIsOpen(status: ImprovementIssueStatus): boolean {
  return !isClosedIssueStatus(status);
}
