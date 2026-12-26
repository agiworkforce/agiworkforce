import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isFeedbackSource, type FeedbackReportType } from '@agiworkforce/cloud-contracts';
import type { ImprovementSurface } from '@agiworkforce/cloud-contracts/improvement';

import { feedbackAppVersion, statedVersion } from '@/lib/support/feedback-report';
import {
  caseSenderSql,
  caseWrittenAtSql,
  engineeringWordsSql,
  linkedReportSql,
  REPORT_WRITTEN_AT_SQL,
} from '@/lib/support/tickets/case-words';

/**
 * Which stored rows are reports, and what a report row takes from them. A bare rating says
 * nothing a model could sort, and the message of a rating written before `message_source`
 * existed can be the assistant's answer rather than the person's words, so a rating counts
 * only when its comment is marked as one.
 */

/** Feedback written by a person about the product. Aliased `f`. */
export const FEEDBACK_COUNTS_SQL = `(
  (coalesce(f.metadata->>'feedback_context', '') in ('', 'task_feedback', 'safety_refusal')
    and coalesce(f.metadata->>'type', 'general') in ('bug', 'feature', 'general'))
  or (f.metadata->>'feedback_context' = 'response_rating'
    and f.metadata->>'rating' = 'down'
    and f.metadata->>'message_source' = 'comment'))`;

/** How far before a case its feedback can have been written, for a case opened from feedback. */
const LINKED_FEEDBACK_DAYS = 45;

/**
 * A technical support case, or any case support handed to engineering and engineering has not
 * closed, unless staff opened it from a feedback row that already counts. Aliased `t`. The
 * triage columns are named so the lookup uses the feedback table's index.
 */
export const TICKET_COUNTS_SQL = `(
  (t.category = 'technical'
    or exists (select 1 from public.support_ticket_escalations e
                where e.ticket_id = t.id and e.resolved_at is null))
  and not exists (
    select 1 from public.feedback f
     where f.triage_status in ('new', 'read', 'resolved')
       and f.created_at > now() - interval '${LINKED_FEEDBACK_DAYS} days'
       and f.support_ticket_id = t.id
       and ${FEEDBACK_COUNTS_SQL}))`;

/**
 * The signed-in person who sent a report, or null for nobody we could ask: everything a report
 * may do on somebody's word asks this. Aliased `r`.
 */
export const REPORT_SENDER_SQL = `coalesce(
  (select f.user_id from public.feedback f where f.id = r.feedback_id),
  (select ${caseSenderSql('t')} from public.support_tickets t where t.id = r.ticket_id))`;

/** When the words of a report were written. Aliased `r`. */
export const REPORT_WORDS_WRITTEN_AT_SQL = `coalesce(
  (select ${REPORT_WRITTEN_AT_SQL} from public.feedback f where f.id = r.feedback_id),
  (select ${caseWrittenAtSql('t')} from public.support_tickets t where t.id = r.ticket_id),
  r.created_at)`;

export interface SourceFacts {
  readonly surface: ImprovementSurface;
  readonly appVersion: string | null;
  readonly releaseSha: string | null;
}

export interface FeedbackFactsRow {
  readonly metadata: unknown;
}

export interface TicketFactsRow {
  readonly product_surface: string | null;
  readonly diagnostics: unknown;
  readonly report_metadata: unknown;
}

/** The facts of the app are read from the source; its text and its logs are not. */
const FEEDBACK_FACTS = `jsonb_build_object(
    'source', f.metadata->'source', 'version', f.metadata->'version', 'client', f.metadata->'client',
    'server_release', f.metadata->'server_release',
    'diagnostics', jsonb_build_object('appVersion', f.metadata#>'{diagnostics,appVersion}',
                                      'releaseSha', f.metadata#>'{diagnostics,releaseSha}'))`;

export const FEEDBACK_FACTS_SQL = `${FEEDBACK_FACTS} as metadata`;

export const TICKET_FACTS_SQL = `t.product_surface, t.diagnostics,
  ${linkedReportSql('t', FEEDBACK_FACTS)} as report_metadata`;

const RELEASE_SHA = /^[0-9a-f]{7,40}$/;

export function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function releaseSha(...candidates: readonly unknown[]): string | null {
  for (const candidate of candidates) {
    const value = text(candidate)?.toLowerCase();
    if (value && RELEASE_SHA.test(value)) return value;
  }
  return null;
}

export function feedbackFacts(row: FeedbackFactsRow): SourceFacts {
  const metadata = record(row.metadata);
  const diagnostics = record(metadata['diagnostics']);
  const source = metadata['source'];
  return {
    surface: isFeedbackSource(source) ? source : 'other',
    appVersion: feedbackAppVersion(metadata),
    releaseSha: releaseSha(metadata['server_release'], diagnostics['releaseSha']),
  };
}

const TICKET_SURFACES: Readonly<Record<string, ImprovementSurface>> = {
  web: 'web',
  ios: 'mobile',
  android: 'mobile',
  mobile: 'mobile',
  desktop: 'desktop',
  chrome: 'chrome',
  'extension-chrome': 'chrome',
  vscode: 'vscode',
  'extension-vscode': 'vscode',
  cli: 'cli',
};

/** A case opened from a report is as old as the app that report came from, not as the case. */
export function ticketFacts(row: TicketFactsRow): SourceFacts {
  const diagnostics = record(row.diagnostics);
  const report = feedbackFacts({ metadata: row.report_metadata });
  const named = row.product_surface ?? text(diagnostics['surface']);
  return {
    surface: (named && TICKET_SURFACES[named]) || report.surface,
    appVersion: report.appVersion ?? statedVersion(diagnostics['appVersion']),
    releaseSha: report.releaseSha ?? releaseSha(diagnostics['releaseSha']),
  };
}

export interface ReportSourceText {
  /** Null when nobody signed in sent it. Used only for that person's routing rules. */
  readonly userId: string | null;
  readonly type:
    FeedbackReportType | 'task_feedback' | 'refusal' | 'answer_rating' | 'support_case';
  readonly subject: string | null;
  readonly message: string;
  readonly writtenAt: Date;
  readonly metadata: Record<string, unknown>;
  readonly client: Record<string, unknown>;
  readonly diagnostics: Record<string, unknown>;
}

interface FeedbackTextRow {
  user_id: string | null;
  subject: string | null;
  message: string;
  written_at: Date | string;
  metadata: unknown;
}

const FEEDBACK_TYPE_BY_CONTEXT: Readonly<Record<string, ReportSourceText['type']>> = {
  task_feedback: 'task_feedback',
  safety_refusal: 'refusal',
  response_rating: 'answer_rating',
};

function feedbackType(metadata: Record<string, unknown>): ReportSourceText['type'] {
  const context = text(metadata['feedback_context']);
  const byContext = context ? FEEDBACK_TYPE_BY_CONTEXT[context] : undefined;
  if (byContext) return byContext;
  const type = metadata['type'];
  return type === 'bug' || type === 'feature' ? type : 'general';
}

/**
 * The person's own words, read when they are needed and never copied into the engine's
 * tables.
 */
export async function readSourceText(
  db: DatabaseAdapter,
  source: { feedbackId: string | null; ticketId: string | null },
): Promise<ReportSourceText | null> {
  if (source.feedbackId) {
    const [row] = await db.query<FeedbackTextRow>(
      `select f.user_id, f.subject, f.message,
              ${REPORT_WRITTEN_AT_SQL} as written_at,
              case when jsonb_typeof(f.metadata) = 'object' then f.metadata - 'logs' end as metadata
         from public.feedback f where f.id = $1::uuid`,
      [source.feedbackId],
    );
    if (!row) return null;
    const metadata = record(row.metadata);
    return {
      userId: row.user_id,
      type: feedbackType(metadata),
      subject: row.subject,
      message: row.message,
      writtenAt: new Date(row.written_at),
      metadata,
      client: record(metadata['client']),
      diagnostics: record(metadata['diagnostics']),
    };
  }
  if (!source.ticketId) return null;
  const words = engineeringWordsSql('t');
  const [row] = await db.query<{
    sender_id: string | null;
    subject: string | null;
    message: string;
    written_at: Date | string;
    diagnostics: unknown;
  }>(
    `select ${caseSenderSql('t')} as sender_id, ${words.subject} as subject,
            ${words.message} as message, ${caseWrittenAtSql('t')} as written_at, t.diagnostics
       from public.support_tickets t where t.id = $1::uuid`,
    [source.ticketId],
  );
  if (!row) return null;
  return {
    userId: row.sender_id,
    type: 'support_case',
    subject: row.subject,
    message: row.message,
    writtenAt: new Date(row.written_at),
    metadata: {},
    client: {},
    diagnostics: record(row.diagnostics),
  };
}
