import { z } from 'zod';
import { FEEDBACK_SOURCES } from '@agiworkforce/cloud-contracts';
import type { SupportReportContext, TicketStatus } from '@agiworkforce/cloud-contracts/support';

import { FEEDBACK_TRIAGE_STATUSES, type FeedbackTriageStatus } from './feedback-triage';

/** A report waits for an answer; a rating is a thumb on an answer or a help article. */
export const FEEDBACK_LISTS = ['reports', 'ratings'] as const;
export type FeedbackList = (typeof FEEDBACK_LISTS)[number];

export const FEEDBACK_KINDS = ['bug', 'feature', 'general'] as const;

export const FEEDBACK_STATUS_FILTERS = [...FEEDBACK_TRIAGE_STATUSES, 'all'] as const;
export type FeedbackStatusFilter = (typeof FEEDBACK_STATUS_FILTERS)[number];

export const FEEDBACK_PAGE_SIZE = 50;

export const FeedbackInboxQuerySchema = z
  .object({
    list: z.enum(FEEDBACK_LISTS).default('reports'),
    status: z.enum(FEEDBACK_STATUS_FILTERS).default('new'),
    /** Reports only: a rating has no kind. */
    kind: z.enum(FEEDBACK_KINDS).optional(),
    source: z.enum(FEEDBACK_SOURCES).optional(),
    /** One item by id, whatever list and status it is in. */
    id: z.string().uuid().optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(FEEDBACK_PAGE_SIZE),
  })
  .strict();
export type FeedbackInboxQuery = z.infer<typeof FeedbackInboxQuerySchema>;

/** The support case a report was answered with; the report's status follows it. */
export interface FeedbackCase {
  ticketId: string;
  reference: string | null;
  status: TicketStatus;
}

export interface FeedbackRow {
  id: string;
  userId: string | null;
  email: string | null;
  subject: string | null;
  message: string;
  createdAt: string;
  /** When it was written, for one that waited in the app before it was sent. */
  writtenAt: string | null;
  pagePath: string | null;
  screenshotKey: string | null;
  context: SupportReportContext;
  diagnostics: string | null;
  triageStatus: FeedbackTriageStatus;
  supportCase: FeedbackCase | null;
}

export interface FeedbackInboxPage {
  feedback: FeedbackRow[];
  nextCursor: string | null;
  /** Over the chosen list and its kind and source filters, not only the rows on the page. */
  counts: Record<FeedbackStatusFilter, number>;
  /** How many of each there are under the source filter, and for reports the kind filter. */
  totals: Record<FeedbackList, number>;
}
