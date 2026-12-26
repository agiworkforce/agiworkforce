import 'server-only';

import { after, type NextRequest } from 'next/server';
import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FeedbackClientSchema,
  type FeedbackReportType,
  type FeedbackSource,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  discardFeedbackScreenshot,
  insertFeedbackReport,
  storeFeedbackScreenshot,
  type FeedbackInsertRow,
} from '@/lib/server/feedback-screenshot-store';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { getNeonDb } from '@/lib/server/neon-db';
import { normalizeDiagnostics, safePath } from '@/lib/support/diagnostics/schema';
import { mailBugReportWithinLimits } from '@/lib/support/handoff/bug-report-mail';
import { redactReportText } from '@/lib/support/handoff/transcript';
import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';

export const MAX_FEEDBACK_LOGS_CHARS = 20_000;

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** What a report says about itself, under the names it is stored by. */
export interface FeedbackFacts {
  source: FeedbackSource;
  type?: FeedbackReportType;
  platform?: string;
  version?: string;
  user_agent?: string;
  page_path?: string;
  conversation_id?: string;
  feedback_context?: string;
  message_id?: string;
  run_id?: string;
  finish_reason?: string;
  rating?: 'up' | 'down';
  reason?: string;
  message_source?: 'comment' | 'note';
  claimed_user_id?: string;
  client?: Record<string, unknown>;
}

export interface IncomingFeedback {
  subject: string;
  message: string;
  facts: FeedbackFacts;
  /** The id the client made for this report; without one a repeat is a new report. */
  reportId?: string | null;
  /** As the client sent it: an unusable time loses the time and not the report. */
  occurredAt?: unknown;
}

interface FeedbackAttachments {
  logs?: string | null;
  screenshotKey?: string | null;
  diagnostics?: SupportDiagnostics | null;
}

/**
 * When the person wrote the report, by their own clock. Believed for as long as a client keeps an
 * unsent report and never ahead of now, so that a wrong clock cannot place a report before or
 * after a release it has nothing to do with.
 */
export function reportedOccurredAt(value: unknown, now: number = Date.now()): string | null {
  if (typeof value !== 'string') return null;
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return null;
  if (at > now + CLOCK_SKEW_MS) return null;
  if (now - at > FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS) return null;
  return new Date(Math.min(at, now)).toISOString();
}

/** The build and device a client describes, or nothing: a bad description never costs the report. */
export function reportedClient(value: unknown): Record<string, unknown> | undefined {
  const parsed = FeedbackClientSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const facts = Object.entries(parsed.data).filter(([, fact]) => fact != null);
  return facts.length > 0 ? Object.fromEntries(facts) : undefined;
}

/** The database takes no NUL and no half of a surrogate pair, and would refuse the row each time. */
function storable<T>(value: T): T {
  if (typeof value === 'string') return value.replaceAll('\0', '').toWellFormed() as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, storable(entry)]),
  ) as T;
}

/** The one row builder: whatever the route, the person's words and logs are cleared of secrets. */
export function feedbackRow(
  userId: string | null,
  { subject, message, facts, reportId, occurredAt }: IncomingFeedback,
  { logs, screenshotKey, diagnostics }: FeedbackAttachments = {},
): FeedbackInsertRow {
  // The deploy that served the report, which a browser build cannot state about itself.
  const serverRelease = releaseSha();
  const { page_path: pagePath, ...rest } = facts;
  const path = safePath(pagePath ?? null);
  return storable({
    userId,
    subject: redactReportText(subject),
    message: redactReportText(message),
    metadata: {
      ...rest,
      ...(serverRelease ? { server_release: serverRelease } : {}),
      ...(path ? { page_path: path } : {}),
      ...(logs ? { logs: redactReportText(logs).slice(0, MAX_FEEDBACK_LOGS_CHARS) } : {}),
      ...(screenshotKey ? { screenshot_key: screenshotKey } : {}),
      ...(diagnostics ? { diagnostics } : {}),
    },
    clientReportId: reportId ?? null,
    occurredAt: reportedOccurredAt(occurredAt),
  });
}

/** A signed-in person's rows are written as that person; a signed-out report has no owner to be. */
function feedbackDb(userId: string | null): DatabaseAdapter {
  const ownerDb = getNeonDb();
  return userId ? createClaimedUserScopedDb(ownerDb, { userId, organizationId: null }) : ownerDb;
}

export function queueFeedbackAnalysis(feedbackId: string): void {
  after(async () => {
    try {
      const { queueReportAnalysis } = await import('@/lib/improvement/intake');
      await queueReportAnalysis(getNeonDb(), { feedbackId });
    } catch (error) {
      logger.error(
        { error, feedbackId },
        'A stored feedback report was not queued for analysis; the sweep picks it up',
      );
    }
  });
}

export interface FeedbackSubmission extends IncomingFeedback {
  userId: string | null;
  screenshotDataUrl?: string | null;
  logs?: string | null;
  diagnostics?: unknown;
}

export interface FeedbackReceipt {
  id: string;
  /** Present when a picture was sent: whether the stored report holds one. */
  screenshot_stored?: boolean;
}

/**
 * Stores one report and starts what follows from it. Sent again with the same id it answers for
 * the first row: the new picture goes, and nobody is mailed a second time.
 */
export async function submitFeedbackReport(
  request: NextRequest,
  submission: FeedbackSubmission,
): Promise<FeedbackReceipt> {
  const { userId, facts, screenshotDataUrl, logs } = submission;
  // Validated, clamped and secret-redacted rather than trusted; a bundle that
  // fails validation is dropped, never the report.
  const diagnostics =
    submission.diagnostics == null
      ? null
      : normalizeDiagnostics(submission.diagnostics, {
          releaseSha: releaseSha() ?? null,
          deployEnv: deployEnvironment() ?? null,
        });

  const failed = (error: unknown) => {
    logger.error(
      {
        error,
        userId,
        feedbackContext: facts.feedback_context ?? null,
        source: facts.source,
      },
      'Failed to store feedback',
    );
    return createError.internal('Failed to submit feedback');
  };

  let db: DatabaseAdapter;
  try {
    db = feedbackDb(userId);
  } catch (error) {
    throw failed(error);
  }
  const screenshotKey = screenshotDataUrl
    ? await storeFeedbackScreenshot(db, screenshotDataUrl, userId)
    : null;

  const row = feedbackRow(userId, submission, { logs, screenshotKey, diagnostics });
  let stored: Awaited<ReturnType<typeof insertFeedbackReport>>;
  try {
    stored = await insertFeedbackReport(db, row, screenshotKey);
  } catch (error) {
    if (screenshotKey) await discardFeedbackScreenshot(db, screenshotKey, userId);
    throw failed(error);
  }

  if (stored.replayed) {
    if (screenshotKey) await discardFeedbackScreenshot(db, screenshotKey, userId);
  } else {
    // What readers say about a help article is counted and never read by a model.
    if (facts.feedback_context !== 'article_feedback') queueFeedbackAnalysis(stored.id);
    // Signed-out reports stay in the inbox only: the route takes anonymous
    // posts, and a mail per anonymous post would let anyone fill the inbox. The
    // mail goes after the response: the report is already stored, and a stalled
    // mail provider must not hold the reply until the sender retries.
    if (userId && facts.type === 'bug' && facts.feedback_context !== 'safety_refusal') {
      const report = {
        userId,
        source: facts.source,
        // What was stored, so the mail is cleared of the same secrets as the row.
        subject: row.subject,
        message: row.message,
        appVersion: facts.version ?? 'unknown',
        serverRelease: releaseSha() ?? null,
        pagePath: safePath(facts.page_path ?? null),
        conversationId: facts.conversation_id ?? null,
        screenshotAttached: screenshotKey !== null,
        diagnostics,
      };
      after(() => mailBugReportWithinLimits(request, report));
    }
  }

  return {
    id: stored.id,
    ...(screenshotDataUrl ? { screenshot_stored: stored.hasScreenshot } : {}),
  };
}
