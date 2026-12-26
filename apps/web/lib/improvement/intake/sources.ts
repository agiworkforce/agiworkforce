import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isFeedbackSource, type FeedbackReportType } from '@agiworkforce/cloud-contracts';
import type { ImprovementSurface } from '@agiworkforce/cloud-contracts/improvement';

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
 * closed, unless staff opened it from a feedback row that already counts. Aliased `t`. The triage columns are named so the lookup uses the feedback table's index.
 */
export const TICKET_COUNTS_SQL = `(
  (t.category = 'technical'
    or exists (select 1 from public.support_ticket_escalations e
                where e.ticket_id = t.id and e.resolved_at is null))
  and not exists (
    select 1 from public.feedback lf
     where lf.triage_status in ('new', 'read', 'resolved')
       and lf.created_at > now() - interval '${LINKED_FEEDBACK_DAYS} days'
       and lf.support_ticket_id = t.id))`;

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
}

const APP_VERSION_MAX = 100;
const RELEASE_SHA = /^[0-9a-f]{7,40}$/;
/** What clients send when they do not know their own version. */
const NOT_A_VERSION = new Set([
  '',
  'unknown',
  'web',
  'dev',
  'development',
  'local',
  'null',
  'undefined',
]);

export function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function version(...candidates: readonly unknown[]): string | null {
  for (const candidate of candidates) {
    const value = text(candidate)?.replace(/[\p{Cc}\p{Cf}]/gu, '');
    if (value && !NOT_A_VERSION.has(value.toLowerCase())) return value.slice(0, APP_VERSION_MAX);
  }
  return null;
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
  const client = record(metadata['client']);
  const diagnostics = record(metadata['diagnostics']);
  const source = metadata['source'];
  return {
    surface: isFeedbackSource(source) ? source : 'other',
    appVersion: version(client['appVersion'], metadata['version'], diagnostics['appVersion']),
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
  vscode: 'vscode',
  cli: 'cli',
};

export function ticketFacts(row: TicketFactsRow): SourceFacts {
  const diagnostics = record(row.diagnostics);
  const named = row.product_surface ?? text(diagnostics['surface']);
  return {
    surface: (named && TICKET_SURFACES[named]) || 'other',
    appVersion: version(diagnostics['appVersion']),
    releaseSha: releaseSha(diagnostics['releaseSha']),
  };
}

export interface ReportSourceText {
  /** Null when it was sent signed out. Used only for that person's routing rules. */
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
 * tables. A report cannot have been written after it arrived, whatever the device clock said.
 */
export async function readSourceText(
  db: DatabaseAdapter,
  source: { feedbackId: string | null; ticketId: string | null },
): Promise<ReportSourceText | null> {
  if (source.feedbackId) {
    const [row] = await db.query<FeedbackTextRow>(
      `select f.user_id, f.subject, f.message,
              least(coalesce(f.written_at, f.created_at), f.created_at) as written_at,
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
  const [row] = await db.query<{
    user_id: string | null;
    subject: string;
    message: string;
    created_at: Date | string;
    diagnostics: unknown;
  }>(
    `select t.user_id, t.subject, t.message, t.created_at, t.diagnostics
       from public.support_tickets t where t.id = $1::uuid`,
    [source.ticketId],
  );
  if (!row) return null;
  return {
    userId: row.user_id,
    type: 'support_case',
    subject: row.subject,
    message: row.message,
    writtenAt: new Date(row.created_at),
    metadata: {},
    client: {},
    diagnostics: record(row.diagnostics),
  };
}
