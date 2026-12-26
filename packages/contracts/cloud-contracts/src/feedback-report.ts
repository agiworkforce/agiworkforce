import { z } from 'zod';

import { FEEDBACK_SOURCES, type FeedbackSource } from './response-rating';

/**
 * A report a person writes about the product, as every surface sends it to
 * `POST /api/feedback`. `reportId` is made once per report by the client and kept across
 * retries and restarts, so a report whose answer was lost is stored once. Everything here
 * is optional on the wire: installed clients send bodies from before it existed.
 */

export const FEEDBACK_REPORT_TYPES = ['bug', 'feature', 'general'] as const;
export type FeedbackReportType = (typeof FEEDBACK_REPORT_TYPES)[number];

/** Letters, digits, `-` and `_`; a UUID fits. */
export const FeedbackReportIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{16,64}$/);

const FactSchema = z.string().trim().min(1).max(100);

/** What build on what device the report came from. Facts of the installation, never of the person. */
export const FeedbackClientSchema = z.object({
  appVersion: FactSchema.nullish(),
  appBuild: FactSchema.nullish(),
  os: FactSchema.nullish(),
  osVersion: FactSchema.nullish(),
  arch: FactSchema.nullish(),
  deviceModel: FactSchema.nullish(),
  /** `electron` for the desktop app that shows the web product, absent elsewhere. */
  shell: FactSchema.nullish(),
  /** The part of the product that was open: `chat`, `composer`, `settings.billing`. */
  component: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_.-]{0,79}$/)
    .nullish(),
});
export type FeedbackClient = z.infer<typeof FeedbackClientSchema>;

export const FEEDBACK_REPORT_SUBJECT_MAX = 200;
export const FEEDBACK_REPORT_MESSAGE_MAX = 10_000;
/**
 * A report older than this is not sent: what it describes has likely changed. A refused one is
 * kept for its author for as long, counted from the refusal.
 */
export const FEEDBACK_REPORT_MAX_AGE_DAYS = 14;
/** The most unsent reports one installation keeps. The person is told when there is no room. */
export const FEEDBACK_REPORT_QUEUE_MAX = 20;
/**
 * The hosting in front of the server refuses a body over 4.5 MB, and a picture grows by a third as
 * base64, so this is what arrives.
 */
export const FEEDBACK_PICTURE_MAX_BYTES = 3 * 1024 * 1024;
/** Megabytes on a slow line need longer than the words alone. */
export const FEEDBACK_PICTURE_TIMEOUT_MS = 90_000;

/** These answers are about the report itself, so the same report would only get them again. */
const FINAL_STATUSES: ReadonlySet<number> = new Set([400, 413, 415, 422]);
const TOO_LARGE = 413;
const REQUEST_TIMEOUT = 408;

/**
 * - `stored`: AGI has the report.
 * - `refused`: it is never taken as it is. A kept report stays, marked, until its author decides.
 * - `picture-refused`: too large with its picture, so it is sent once more without it.
 * - `waits`: not stored; it is sent again later.
 * - `unconfirmed`: sent again later too, but the server may already have stored it.
 */
export type FeedbackAnswer = 'stored' | 'refused' | 'picture-refused' | 'waits' | 'unconfirmed';

/** What an answer means for the report. A page a proxy put in the place of our answer is no yes. */
export function feedbackAnswer(status: number, body: unknown, withPicture = false): FeedbackAnswer {
  if (FINAL_STATUSES.has(status)) {
    return status === TOO_LARGE && withPicture ? 'picture-refused' : 'refused';
  }
  if (status >= 200 && status < 300) {
    return (body as { success?: unknown } | null | undefined)?.success === true
      ? 'stored'
      : 'unconfirmed';
  }
  return status >= 500 || status === REQUEST_TIMEOUT ? 'unconfirmed' : 'waits';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When the days of a kept report began, by the device's clock as it is now: when it was written,
 * or refused. Null once they are over. A time noted while the clock was ahead counts from now, or
 * the report would be kept for longer.
 */
export function keptReportSince(time: string, now: number): string | null {
  const since = Date.parse(time);
  if (since > now) return new Date(now).toISOString();
  return now - since < FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS ? time : null;
}

export const FEEDBACK_LONGEST_WAIT_MS = 60 * 60 * 1000;

export function feedbackWaitUntil(waitMs: number, now: number): number {
  return now + Math.min(waitMs, FEEDBACK_LONGEST_WAIT_MS);
}

/** A wait that ends further ahead than any wait can was noted by a clock corrected since. */
export function isFeedbackWaitOver(until: number, now: number): boolean {
  return until <= now || until > now + FEEDBACK_LONGEST_WAIT_MS;
}

export interface FeedbackReportInput {
  reportId: string;
  source: FeedbackSource;
  type: FeedbackReportType;
  subject: string;
  message: string;
  /** When the person wrote it, which a queued report sends later than it happened. */
  occurredAt: string;
  platform: string;
  version: string;
  userAgent: string;
  client?: FeedbackClient;
  pagePath?: string;
  conversationId?: string;
  diagnostics?: unknown;
}

/** The body of a report, the same from every surface. */
export function feedbackReportBody(input: FeedbackReportInput) {
  return {
    report_id: input.reportId,
    occurred_at: input.occurredAt,
    subject: input.subject.slice(0, FEEDBACK_REPORT_SUBJECT_MAX),
    message: input.message,
    metadata: {
      source: input.source,
      type: input.type,
      platform: input.platform.slice(0, 100),
      version: input.version.slice(0, 100),
      user_agent: input.userAgent.slice(0, 500),
      ...(input.client ? { client: input.client } : {}),
      ...(input.pagePath ? { page_path: input.pagePath } : {}),
      ...(input.conversationId ? { conversation_id: input.conversationId } : {}),
    },
    ...(input.diagnostics === undefined ? {} : { diagnostics: input.diagnostics }),
  };
}
export type FeedbackReportBody = ReturnType<typeof feedbackReportBody>;

export function isFeedbackSource(value: unknown): value is FeedbackSource {
  return typeof value === 'string' && (FEEDBACK_SOURCES as readonly string[]).includes(value);
}
