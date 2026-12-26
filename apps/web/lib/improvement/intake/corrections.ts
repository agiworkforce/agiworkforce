import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  improvementIssueRef,
  type ImprovementIssueKind,
  type ImprovementReportState,
  type ImprovementSeverity,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

import type { HoldsCapability } from '../capability';
import { pausedAreasOf, readPausedAreas } from '../delivery/areas';
import { coverReportedApps } from '../delivery/issue-path';
import { assertMayLeaveHighRisk } from '../high-risk-kind';
import {
  absorbSurfaces,
  canonicalIssueId,
  createIssue,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueActor,
  type IssueRecord,
} from '../issue-service';
import { lockIssueCreation, needsInvestigation, readMatchedIssue } from './apply-verdict';
import { enqueueAnalysis } from './queue-report';
import { cleanText } from './sanitize';
import { decideVerdict } from './verdict';

/**
 * What a person changes about how a report was sorted. The report says who corrected it, and
 * both problems say that it left and that it came. Each runs in the caller's transaction.
 * `holds` answers for the person who makes the change.
 */

interface Correction {
  readonly reportId: string;
  readonly actor: IssueActor;
  readonly holds: HoldsCapability;
}

/** The correction makes no sense for this report. The message is written for staff. */
export class ReportNotPossibleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportNotPossibleError';
  }
}

/** Another correction, or the analyst, moved the report while this one was being made. */
export class ReportChangedError extends Error {
  constructor(readonly reportId: string) {
    super('The report changed since it was read');
    this.name = 'ReportChangedError';
  }
}

interface CorrectedReport {
  readonly id: string;
  readonly state: ImprovementReportState;
  readonly surface: ImprovementSurface;
  readonly appVersion: string | null;
  readonly releaseSha: string | null;
  readonly kind: ImprovementIssueKind | null;
  readonly severity: ImprovementSeverity | null;
  readonly observed: string | null;
  readonly expected: string | null;
  readonly suspicious: boolean;
  readonly writtenAt: Date;
}

interface CorrectedReportRow {
  id: string;
  state: ImprovementReportState;
  issue_id: string | null;
  surface: ImprovementSurface;
  app_version: string | null;
  release_sha: string | null;
  kind: ImprovementIssueKind | null;
  severity: ImprovementSeverity | null;
  observed: string | null;
  expected: string | null;
  suspicious: boolean;
  written_at: Date | string;
}

const by = (actor: IssueActor): string => (actor.kind === 'engine' ? 'engine' : actor.id);

/**
 * Locks the problems a correction touches and then the report, the order a merge of two
 * problems takes them in, so the two wait for each other and never deadlock.
 */
async function lockForCorrection(
  tx: DatabaseAdapter,
  reportId: string,
  targetIssueId: string | null,
): Promise<{ report: CorrectedReport; from: IssueRecord | null; to: IssueRecord | null }> {
  const [seen] = await tx.query<{ issue_id: string | null }>(
    'select issue_id from public.improvement_reports where id = $1::uuid',
    [reportId],
  );
  if (!seen) throw new ReportNotPossibleError('That report no longer exists.');
  const locked = new Map<string, IssueRecord>();
  const ids = [seen.issue_id, targetIssueId].filter((id) => id !== null);
  for (const id of [...new Set(ids)].sort()) locked.set(id, await lockIssue(tx, id));

  const [row] = await tx.query<CorrectedReportRow>(
    `select r.id, r.state, r.issue_id, r.surface, r.app_version, r.release_sha, r.kind, r.severity,
            r.observed, r.expected, r.suspicious,
            coalesce(
              (select least(coalesce(f.written_at, f.created_at), f.created_at)
                 from public.feedback f where f.id = r.feedback_id),
              (select t.created_at from public.support_tickets t where t.id = r.ticket_id),
              r.created_at) as written_at
       from public.improvement_reports r where r.id = $1::uuid for update of r`,
    [reportId],
  );
  if (!row || row.issue_id !== seen.issue_id) throw new ReportChangedError(reportId);
  return {
    report: {
      id: row.id,
      state: row.state,
      surface: row.surface,
      appVersion: row.app_version,
      releaseSha: row.release_sha,
      kind: row.kind,
      severity: row.severity,
      observed: row.observed,
      expected: row.expected,
      suspicious: row.suspicious,
      writtenAt: new Date(row.written_at),
    },
    from: seen.issue_id ? (locked.get(seen.issue_id) ?? null) : null,
    to: targetIssueId ? (locked.get(targetIssueId) ?? null) : null,
  };
}

async function recordMove(
  tx: DatabaseAdapter,
  input: { reportId: string; from: IssueRecord | null; to: IssueRecord | null; actor: IssueActor },
): Promise<void> {
  const { reportId, from, to, actor } = input;
  if (from) {
    await recordIssueEvent(tx, {
      issueId: from.id,
      kind: 'report_moved_out',
      actor,
      note: to
        ? `A report was moved to ${improvementIssueRef(to.number)}.`
        : 'A report was taken off.',
      detail: { reportId, ...(to ? { toIssueNumber: to.number } : {}) },
    });
  }
  if (to) {
    await recordIssueEvent(tx, {
      issueId: to.id,
      kind: 'report_moved_in',
      actor,
      note: from
        ? `A report was moved here from ${improvementIssueRef(from.number)}.`
        : 'A report was moved here.',
      detail: { reportId, ...(from ? { fromIssueNumber: from.number } : {}) },
    });
  }
}

/**
 * Puts a report on another problem. The verdict is worked out again for the record; it
 * reopens nothing, because the person who moved the report is looking at the problem.
 */
export async function moveReport(
  tx: DatabaseAdapter,
  input: Correction & { issueId: string },
): Promise<void> {
  const targetId = await canonicalIssueId(tx, input.issueId);
  const { report, from, to } = await lockForCorrection(tx, input.reportId, targetId);
  if (!to || (from?.id === to.id && report.state === 'analyzed')) return;
  assertMayLeaveHighRisk({ from: [from?.kind, report.kind], to: to.kind }, input.holds);

  const found = await readMatchedIssue(tx, to.id, { confidence: 1, sameCause: true });
  const decided = decideVerdict({
    report: { ...report, kind: report.kind ?? to.kind, enoughInformation: true },
    match: found?.match ?? null,
    threshold: 1,
  });
  await tx.execute(
    `update public.improvement_reports
        set state = 'analyzed', issue_id = $2::uuid, kind = coalesce(kind, $3), verdict = $4,
            verdict_reason = $5, failure_reason = null, customer_notified_at = null,
            waits_for_person = false, corrected_by = $6, corrected_at = now(), analyzed_at = coalesce(analyzed_at, now())
      where id = $1::uuid`,
    [
      report.id,
      to.id,
      to.kind,
      decided.verdict,
      `Moved here by a person. ${decided.reason}`,
      by(input.actor),
    ],
  );
  if (report.surface !== 'other') {
    await absorbSurfaces(tx, to.id, [report.surface], []);
    await coverReportedApps(tx, to.id);
  }
  await recordMove(tx, { reportId: report.id, from, to, actor: input.actor });
}

const TITLE_MAX = 140;

/** The first sentence of the description, which is all a report keeps to name a problem by. */
function titleFrom(observed: string): string {
  const [first = observed] = observed.split(/(?<=[.!?])\s/u);
  const title = cleanText(first.replace(/[.!?]+$/, ''), { max: TITLE_MAX });
  return title && title.length >= 3 ? title : `A reported problem: ${observed}`.slice(0, TITLE_MAX);
}

/** Gives a report a problem of its own, made from what the analyst wrote about it. */
export async function splitReport(tx: DatabaseAdapter, input: Correction): Promise<IssueRecord> {
  await lockIssueCreation(tx);
  const { report, from } = await lockForCorrection(tx, input.reportId, null);
  if (!report.observed || !report.kind || !report.severity) {
    throw new ReportNotPossibleError(
      'The analyst has not described this report yet, so there is nothing to make a problem from.',
    );
  }
  if (from) {
    const others = await tx.query(
      `select 1 from public.improvement_reports where issue_id = $1::uuid and id <> $2::uuid limit 1`,
      [from.id, report.id],
    );
    if (others.length === 0) {
      throw new ReportNotPossibleError('This is already the only report on its problem.');
    }
  }
  assertMayLeaveHighRisk({ from: [from?.kind], to: report.kind }, input.holds);
  // Agents stopped where the report was stay stopped where it goes.
  const paused = from
    ? pausedAreasOf({ components: from.components, surfaces: [] }, await readPausedAreas(tx))
    : [];
  const created = await createIssue(
    tx,
    {
      title: titleFrom(report.observed),
      kind: report.kind,
      severity: report.severity,
      problem: report.observed,
      expected: report.expected,
      surfaces: [report.surface],
      components: paused,
      agentsWaitForPerson: report.suspicious,
    },
    input.actor,
  );
  await tx.execute(
    `update public.improvement_reports
        set state = 'analyzed', issue_id = $2::uuid, verdict = $3,
            verdict_reason = 'A person gave it a problem of its own.', failure_reason = null,
            customer_notified_at = null, waits_for_person = false, corrected_by = $4,
            corrected_at = now()
      where id = $1::uuid`,
    [
      report.id,
      created.id,
      report.kind === 'feature_request' ? 'feature_request' : 'new_problem',
      by(input.actor),
    ],
  );
  await recordMove(tx, { reportId: report.id, from, to: created, actor: input.actor });
  return needsInvestigation(created.kind, report.suspicious)
    ? transitionIssue(tx, {
        issueId: created.id,
        to: 'awaiting_investigation',
        actor: input.actor,
      })
    : created;
}

/** Has the analyst read a report again from the start, whatever the same words led to before. */
export async function retryReport(tx: DatabaseAdapter, input: Correction): Promise<void> {
  const { report, from } = await lockForCorrection(tx, input.reportId, null);
  assertMayLeaveHighRisk({ from: [from?.kind], to: null }, input.holds);
  const [row] = await tx.query<{ occasion: string }>(
    `update public.improvement_reports
        set state = 'pending', issue_id = null, kind = null, severity = null, confidence = null,
            observed = null, expected = null, proposed_by_customer = null, verdict = null,
            verdict_reason = null, suspicious = false, waits_for_person = false, failure_reason = null, model_key = null,
            prompt_stamp = null, attempts = 0, analyzed_at = null,
            corrected_by = $2, corrected_at = clock_timestamp()
      where id = $1::uuid
      returning floor(extract(epoch from corrected_at) * 1000)::bigint::text as occasion`,
    [report.id, by(input.actor)],
  );
  await recordMove(tx, { reportId: report.id, from, to: null, actor: input.actor });
  await enqueueAnalysis(tx, { reportId: report.id, again: `retry-${row!.occasion}` });
}

/** Sets a report aside: it is no longer counted on any problem, and nobody reads it again. */
export async function skipReport(tx: DatabaseAdapter, input: Correction): Promise<void> {
  const { report, from } = await lockForCorrection(tx, input.reportId, null);
  if (report.state === 'skipped') return;
  assertMayLeaveHighRisk({ from: [from?.kind], to: null }, input.holds);
  await tx.execute(
    `update public.improvement_reports
        set state = 'skipped', issue_id = null, failure_reason = null, waits_for_person = false,
            corrected_by = $2, corrected_at = now()
      where id = $1::uuid`,
    [report.id, by(input.actor)],
  );
  await recordMove(tx, { reportId: report.id, from, to: null, actor: input.actor });
}

/** Answers what a report asked about its problem: nothing changes, and it is not asked again. */
export async function leaveAsIs(
  tx: DatabaseAdapter,
  input: Pick<Correction, 'reportId' | 'actor'>,
): Promise<void> {
  const { report, from } = await lockForCorrection(tx, input.reportId, null);
  const answered = await tx.execute(
    `update public.improvement_reports
        set waits_for_person = false, corrected_by = $2, corrected_at = now()
      where id = $1::uuid and waits_for_person`,
    [report.id, by(input.actor)],
  );
  if (answered === 0 || !from) return;
  await recordIssueEvent(tx, {
    issueId: from.id,
    kind: 'report_changed_nothing',
    actor: input.actor,
    note: 'A person read the report and left this as it is.',
    detail: { reportId: report.id },
  });
}
