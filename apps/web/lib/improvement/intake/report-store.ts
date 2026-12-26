import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  ImprovementIssueKind,
  ImprovementReportState,
  ImprovementSeverity,
  ImprovementSurface,
  ImprovementVerdict,
} from '@agiworkforce/cloud-contracts/improvement';

/** The rows of `improvement_reports`: read, matched by their text, and settled once. */

/** How long an identical text is answered by an earlier reading. */
const SAME_TEXT_DAYS = 30;

export interface StoredReport {
  readonly id: string;
  readonly feedbackId: string | null;
  readonly ticketId: string | null;
  readonly state: ImprovementReportState;
  readonly surface: ImprovementSurface;
  readonly appVersion: string | null;
  readonly releaseSha: string | null;
  /** Whether a signed-in person sent it. */
  readonly fromAccount: boolean;
  readonly attempts: number;
  /** A person asked for a new reading: only that leaves a corrected report pending. */
  readonly correctedByPerson: boolean;
}

export interface SortedText {
  readonly state: 'analyzed' | 'needs_information';
  readonly kind: ImprovementIssueKind | null;
  readonly severity: ImprovementSeverity | null;
  readonly observed: string | null;
  readonly expected: string | null;
  readonly proposedByCustomer: string | null;
  readonly suspicious: boolean;
  readonly issueId: string | null;
}

export async function readReport(
  db: DatabaseAdapter,
  reportId: string,
): Promise<StoredReport | null> {
  const [row] = await db.query<{
    id: string;
    feedback_id: string | null;
    ticket_id: string | null;
    state: ImprovementReportState;
    surface: ImprovementSurface;
    app_version: string | null;
    release_sha: string | null;
    from_account: boolean;
    attempts: number;
    corrected: boolean;
  }>(
    `select r.id, r.feedback_id, r.ticket_id, r.state, r.surface, r.app_version, r.release_sha,
            r.attempts, r.corrected_by is not null as corrected,
            coalesce(f.user_id, t.user_id) is not null as from_account
       from public.improvement_reports r
       left join public.feedback f on f.id = r.feedback_id
       left join public.support_tickets t on t.id = r.ticket_id
      where r.id = $1::uuid`,
    [reportId],
  );
  return row
    ? {
        id: row.id,
        feedbackId: row.feedback_id,
        ticketId: row.ticket_id,
        state: row.state,
        surface: row.surface,
        appVersion: row.app_version,
        releaseSha: row.release_sha,
        fromAccount: row.from_account,
        attempts: row.attempts,
        correctedByPerson: row.corrected,
      }
    : null;
}

export async function rememberText(
  db: DatabaseAdapter,
  reportId: string,
  fingerprint: string,
): Promise<void> {
  await db.execute(
    `update public.improvement_reports set text_fingerprint = $2
      where id = $1::uuid and text_fingerprint is distinct from $2`,
    [reportId, fingerprint],
  );
}

/**
 * What became of the same words before, with any correction a person made since. A reading
 * whose problem was deleted answers nothing.
 */
export async function findSortedText(
  db: DatabaseAdapter,
  input: { fingerprint: string; exceptReportId: string },
): Promise<SortedText | null> {
  const [row] = await db.query<{
    state: 'analyzed' | 'needs_information';
    kind: ImprovementIssueKind | null;
    severity: ImprovementSeverity | null;
    observed: string | null;
    expected: string | null;
    proposed_by_customer: string | null;
    suspicious: boolean;
    issue_id: string | null;
  }>(
    `select state, kind, severity, observed, expected, proposed_by_customer, suspicious, issue_id
       from public.improvement_reports
      where text_fingerprint = $1
        and analyzed_at > now() - interval '${SAME_TEXT_DAYS} days'
        and id <> $2::uuid
        and ((state = 'analyzed' and issue_id is not null) or state = 'needs_information')
      order by analyzed_at desc
      limit 1`,
    [input.fingerprint, input.exceptReportId],
  );
  return row
    ? {
        state: row.state,
        kind: row.kind,
        severity: row.severity,
        observed: row.observed,
        expected: row.expected,
        proposedByCustomer: row.proposed_by_customer,
        suspicious: row.suspicious,
        issueId: row.issue_id,
      }
    : null;
}

export interface ReportResult {
  readonly reportId: string;
  readonly state: 'analyzed' | 'needs_information';
  readonly kind: ImprovementIssueKind | null;
  readonly severity: ImprovementSeverity | null;
  readonly confidence: number | null;
  readonly observed: string | null;
  readonly expected: string | null;
  readonly proposedByCustomer: string | null;
  readonly verdict: ImprovementVerdict;
  readonly verdictReason: string;
  readonly issueId: string | null;
  readonly suspicious: boolean;
  /** It asks a person something about its problem that it may not decide by itself. */
  readonly waitsForPerson: boolean;
  readonly modelKey: string | null;
  readonly promptStamp: string | null;
}

export async function writeResult(tx: DatabaseAdapter, result: ReportResult): Promise<void> {
  await tx.execute(
    `update public.improvement_reports
        set state = $2, kind = $3, severity = $4, confidence = $5, observed = $6, expected = $7,
            proposed_by_customer = $8, verdict = $9, verdict_reason = $10, issue_id = $11::uuid,
            suspicious = $12, waits_for_person = $13, model_key = $14, prompt_stamp = $15,
            failure_reason = null, analyzed_at = now()
      where id = $1::uuid and state = 'pending'`,
    [
      result.reportId,
      result.state,
      result.kind,
      result.severity,
      result.confidence,
      result.observed,
      result.expected,
      result.proposedByCustomer,
      result.verdict,
      result.verdictReason,
      result.issueId,
      result.suspicious,
      result.waitsForPerson,
      result.modelKey,
      result.promptStamp,
    ],
  );
}

/** Ends a report nobody could sort. It stays in the console until a person decides. */
export async function failReport(
  db: DatabaseAdapter,
  reportId: string,
  reason: string,
): Promise<void> {
  await db.execute(
    `update public.improvement_reports
        set state = 'failed', failure_reason = $2, reserved_microusd = 0, analyzed_at = now()
      where id = $1::uuid and state = 'pending'`,
    [reportId, reason],
  );
}
