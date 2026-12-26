import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  MAX_FEEDBACK_LOGS_CHARS,
  feedbackRow,
  queueFeedbackAnalysis,
  reportedClient,
  submitFeedbackReport,
  type FeedbackFacts,
  type IncomingFeedback,
} from '@/lib/server/feedback-intake';
import {
  FeedbackScreenshotSchema,
  INSERT_FEEDBACK_SQL,
  feedbackInsertParams,
  type FeedbackInsertRow,
} from '@/lib/server/feedback-screenshot-store';
import { getOptionalAuthUser } from '@/lib/api-auth';
import {
  FEEDBACK_REPORT_MESSAGE_MAX,
  FEEDBACK_REPORT_SUBJECT_MAX,
  FEEDBACK_REPORT_TYPES,
  FEEDBACK_SOURCES,
  FeedbackReportIdSchema,
  RESPONSE_RATING_COMMENT_MAX_CHARS,
  RESPONSE_RATING_MESSAGE_MAX_CHARS,
  RESPONSE_RATING_REASONS,
  answerlessResponseRatingMessage,
} from '@agiworkforce/cloud-contracts';

const LOCK_RESPONSE_RATING_SQL = 'select pg_advisory_xact_lock(hashtextextended($1, 0))';

const DELETE_RESPONSE_RATING_SQL = `delete from public.feedback
        where user_id = $1
          and metadata->>'feedback_context' = 'response_rating'
          and metadata->>'message_id' = $2`;

const ResponseRatingTarget = z.object({
  message_id: z.string().trim().min(1).max(200),
});

/** A fact about the client that is cut, not refused: a long user agent never costs the report. */
const clipped = (max: number) =>
  z
    .string()
    .trim()
    .transform((value) => value.slice(0, max));

const FeedbackSchema = z.object({
  report_id: FeedbackReportIdSchema.nullish(),
  occurred_at: z.unknown().optional(),
  /**
   * The account the report was written under, null for none, from a client that keeps unsent
   * reports. Absent, whoever sends the request is the author.
   */
  written_by: z.string().trim().min(1).max(200).nullish(),
  subject: z.string().trim().min(1).max(FEEDBACK_REPORT_SUBJECT_MAX),
  message: z.string().trim().min(1).max(FEEDBACK_REPORT_MESSAGE_MAX),
  user_id: z.string().trim().max(200).nullish(),
  metadata: z
    .object({
      source: z.enum(FEEDBACK_SOURCES).optional(),
      type: z.enum(FEEDBACK_REPORT_TYPES).optional(),
      platform: clipped(100),
      version: clipped(100),
      user_agent: clipped(500),
      page_path: clipped(2_000).optional(),
      conversation_id: z.string().trim().max(200).optional(),
      client: z.unknown().optional(),
      feedback_context: z
        .enum(['safety_refusal', 'response_rating', 'task_feedback', 'article_feedback'])
        .optional(),
      message_id: z.string().trim().max(200).optional(),
      run_id: z.string().trim().max(200).optional(),
      finish_reason: z.enum(['refusal', 'content_filter']).optional(),
      rating: z.enum(['up', 'down']).optional(),
      reason: z.enum(RESPONSE_RATING_REASONS).optional(),
      comment: z.string().trim().min(1).max(RESPONSE_RATING_COMMENT_MAX_CHARS).optional(),
    })
    .superRefine((metadata, context) => {
      if (metadata.feedback_context !== 'response_rating') {
        for (const field of ['reason', 'comment'] as const) {
          if (metadata[field] !== undefined) {
            context.addIssue({
              code: 'custom',
              path: [field],
              message: `${field} belongs to a response rating`,
            });
          }
        }
      }
      // A rating with no message_id is an unattributable vote: it counts
      // towards a total nobody can trace back to an answer, which is worse
      // than not collecting it.
      if (metadata.feedback_context === 'response_rating') {
        if (!metadata.rating) {
          context.addIssue({
            code: 'custom',
            path: ['rating'],
            message: 'rating is required for a response rating',
          });
        }
        if (!metadata.message_id) {
          context.addIssue({
            code: 'custom',
            path: ['message_id'],
            message: 'message_id is required for a response rating',
          });
        }
        if ((metadata.reason || metadata.comment) && metadata.rating !== 'down') {
          context.addIssue({
            code: 'custom',
            path: ['rating'],
            message: 'a reason or comment comes with a thumbs-down rating',
          });
        }
        return;
      }
      // An AGI Work report that cannot name its run is untriageable: the whole
      // point of the control is that the task, not the message, is the subject.
      if (metadata.feedback_context === 'task_feedback') {
        if (!metadata.run_id) {
          context.addIssue({
            code: 'custom',
            path: ['run_id'],
            message: 'run_id is required for task feedback',
          });
        }
        return;
      }
      if (metadata.feedback_context !== 'safety_refusal') return;
      if (!metadata.message_id) {
        context.addIssue({
          code: 'custom',
          path: ['message_id'],
          message: 'message_id is required for a safety refusal report',
        });
      }
      if (!metadata.finish_reason) {
        context.addIssue({
          code: 'custom',
          path: ['finish_reason'],
          message: 'finish_reason is required for a safety refusal report',
        });
      }
    }),
  logs: z.string().max(MAX_FEEDBACK_LOGS_CHARS).nullish(),
  screenshot: FeedbackScreenshotSchema.nullish(),
  diagnostics: z.unknown().optional(),
});

const FeedbackPayloadSchema = FeedbackSchema.superRefine((feedback, context) => {
  if (feedback.metadata.feedback_context !== 'response_rating') return;
  if (feedback.message.length > RESPONSE_RATING_MESSAGE_MAX_CHARS) {
    context.addIssue({
      code: 'custom',
      path: ['message'],
      message: `a response rating's message is at most ${RESPONSE_RATING_MESSAGE_MAX_CHARS} characters`,
    });
  }
  for (const field of ['logs', 'screenshot', 'diagnostics'] as const) {
    if (feedback[field] != null) {
      context.addIssue({
        code: 'custom',
        path: [field],
        message: `${field} cannot be sent with a response rating`,
      });
    }
  }
});

type Feedback = z.infer<typeof FeedbackPayloadSchema>;

function answerlessRatingMessage(metadata: Feedback['metadata']): string | undefined {
  if (metadata.feedback_context !== 'response_rating' || !metadata.source) return undefined;
  return answerlessResponseRatingMessage(metadata.source);
}

/** Says whose words a rating's message is, for a reader that must not take a fixed note for them. */
function ratingMessageSource(metadata: Feedback['metadata']): 'comment' | 'note' | undefined {
  if (metadata.comment) return 'comment';
  return answerlessRatingMessage(metadata) === undefined ? undefined : 'note';
}

function storedMessage({ message, metadata }: Feedback): string {
  return metadata.comment ?? answerlessRatingMessage(metadata) ?? message;
}

function incomingFeedback(feedback: Feedback): IncomingFeedback {
  const { subject, user_id: claimedUserId, metadata } = feedback;
  const { source, comment: _stored, client: described, ...facts } = metadata;
  const client = reportedClient(described);
  const messageSource = ratingMessageSource(metadata);
  return {
    subject,
    message: storedMessage(feedback),
    facts: {
      source: source ?? 'desktop',
      ...facts,
      ...(messageSource ? { message_source: messageSource } : {}),
      ...(claimedUserId ? { claimed_user_id: claimedUserId } : {}),
      ...(client ? { client } : {}),
    } satisfies FeedbackFacts,
    reportId: feedback.report_id,
    occurredAt: feedback.occurred_at,
  };
}

/** Puts `replacement` in the place of whatever this person said about the answer before. */
async function replaceResponseRating(
  userId: string,
  messageId: string,
  replacement: FeedbackInsertRow | null,
): Promise<string | null> {
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  return db.transaction(async (tx) => {
    await tx.execute(LOCK_RESPONSE_RATING_SQL, [`agi:response-rating:${userId}:${messageId}`]);
    await tx.execute(DELETE_RESPONSE_RATING_SQL, [userId, messageId]);
    if (!replacement) return null;
    const [stored] = await tx.query<{ id: string }>(
      INSERT_FEEDBACK_SQL,
      feedbackInsertParams(replacement),
    );
    if (!stored) throw new Error('A response rating was not stored');
    return stored.id;
  });
}

async function submitResponseRating(userId: string | null, feedback: Feedback) {
  if (!userId) throw createError.unauthorized('Sign in to rate a response');
  const { message_id: messageId } = ResponseRatingTarget.parse(feedback.metadata);
  const incoming = incomingFeedback(feedback);

  let id: string | null;
  try {
    // One row per answer is the rating's own identity, so a report id would only get in its way.
    id = await replaceResponseRating(
      userId,
      messageId,
      feedbackRow(userId, { ...incoming, reportId: null }),
    );
  } catch (error) {
    logger.error(
      {
        error,
        userId,
        feedbackContext: 'response_rating',
        source: incoming.facts.source,
      },
      'Failed to store feedback',
    );
    throw createError.internal('Failed to submit feedback');
  }
  // Only what the person wrote is worth reading; a bare thumb is counted.
  if (id && feedback.metadata.comment) queueFeedbackAnalysis(id);

  return NextResponse.json({ success: true });
}

async function submitReport(request: NextRequest, userId: string | null, feedback: Feedback) {
  const reportLimitResponse = await withRateLimit(request, 'mobile-feedback');
  if (reportLimitResponse) return reportLimitResponse;

  const receipt = await submitFeedbackReport(request, {
    ...incomingFeedback(feedback),
    userId,
    screenshotDataUrl: feedback.screenshot?.data_url,
    logs: feedback.logs,
    diagnostics: feedback.diagnostics,
  });
  return NextResponse.json({ success: true, ...receipt });
}

/**
 * A report kept in a browser or an app outlives the session it was written in. Stored for whoever
 * is signed in now it would become another person's words, so it waits for its author instead.
 */
function assertAuthorIsSender(writtenBy: string | null | undefined, userId: string | null): void {
  if (writtenBy === undefined || writtenBy === userId) return;
  if (userId === null) throw createError.unauthorized('Sign in again to send this');
  throw createError.conflict('This was written under another account');
}

async function handleSubmitFeedback(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'feedback');
  if (rateLimitResponse) return rateLimitResponse;

  const parsed = FeedbackPayloadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid feedback payload', parsed.error.flatten());
  }

  const userId = (await getOptionalAuthUser(request))?.userId ?? null;
  assertAuthorIsSender(parsed.data.written_by, userId);

  return parsed.data.metadata.feedback_context === 'response_rating'
    ? submitResponseRating(userId, parsed.data)
    : submitReport(request, userId, parsed.data);
}

async function handleRemoveResponseRating(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'feedback');
  if (rateLimitResponse) return rateLimitResponse;

  const userId = (await getOptionalAuthUser(request))?.userId;
  if (!userId) throw createError.unauthorized('Sign in to remove a rating');

  const target = ResponseRatingTarget.safeParse({
    message_id: new URL(request.url).searchParams.get('message_id'),
  });
  if (!target.success) {
    throw createError.badRequest('Invalid rating to remove', target.error.flatten());
  }

  try {
    await replaceResponseRating(userId, target.data.message_id, null);
  } catch (error) {
    logger.error({ error, userId }, 'Failed to remove response rating');
    throw createError.internal('Failed to remove rating');
  }

  return NextResponse.json({ success: true });
}

export const POST = withErrorHandler(handleSubmitFeedback);
export const DELETE = withErrorHandler(handleRemoveResponseRating);
