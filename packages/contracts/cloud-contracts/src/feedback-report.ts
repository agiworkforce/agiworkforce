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
/** A report older than this is not sent: what it describes has likely changed. */
export const FEEDBACK_REPORT_MAX_AGE_DAYS = 14;
/** The most unsent reports one installation keeps. The person is told when there is no room. */
export const FEEDBACK_REPORT_QUEUE_MAX = 20;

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
