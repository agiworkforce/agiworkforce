import { NextRequest, NextResponse, after } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { getNeonDb } from '@/lib/server/neon-db';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  FeedbackScreenshotSchema,
  INSERT_FEEDBACK_SQL,
  discardFeedbackScreenshot,
  insertFeedbackReport,
  storeFeedbackScreenshot,
} from '@/lib/server/feedback-screenshot-store';
import { redactTranscriptText } from '@/lib/support/handoff/transcript';
import { mailBugReportWithinLimits } from '@/lib/support/handoff/bug-report-mail';
import { normalizeDiagnostics } from '@/lib/support/diagnostics/schema';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import type { SupportDiagnostics } from '@agiworkforce/cloud-contracts/support';
import { getOptionalAuthUser } from '@/lib/api-auth';
import {
  FEEDBACK_SOURCES,
  RESPONSE_RATING_COMMENT_MAX_CHARS,
  RESPONSE_RATING_MESSAGE_MAX_CHARS,
  RESPONSE_RATING_REASONS,
  answerlessResponseRatingMessage,
} from '@agiworkforce/cloud-contracts';

const MAX_LOGS_CHARS = 20_000;
const FEEDBACK_TYPES = ['bug', 'feature', 'general'] as const;

const LOCK_RESPONSE_RATING_SQL = 'select pg_advisory_xact_lock(hashtextextended($1, 0))';

const DELETE_RESPONSE_RATING_SQL = `delete from public.feedback
        where user_id = $1
          and metadata->>'feedback_context' = 'response_rating'
          and metadata->>'message_id' = $2`;

const ResponseRatingTarget = z.object({
  message_id: z.string().trim().min(1).max(200),
});

const FeedbackSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(10_000),
  user_id: z.string().trim().max(200).nullish(),
  metadata: z
    .object({
      source: z.enum(FEEDBACK_SOURCES).optional(),
      type: z.enum(FEEDBACK_TYPES).optional(),
      platform: z.string().trim().max(100),
      version: z.string().trim().max(100),
      user_agent: z.string().trim().max(500),
      page_path: z.string().trim().max(2_000).optional(),
      conversation_id: z.string().trim().max(200).optional(),
      feedback_context: z.enum(['safety_refusal', 'response_rating', 'task_feedback']).optional(),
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
  logs: z.string().max(MAX_LOGS_CHARS).nullish(),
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

interface FeedbackAttachments {
  logs: string | null;
  screenshotKey: string | null;
  diagnostics: SupportDiagnostics | null;
}

const NO_ATTACHMENTS: FeedbackAttachments = { logs: null, screenshotKey: null, diagnostics: null };

function answerlessRatingMessage(metadata: Feedback['metadata']): string | undefined {
  if (metadata.feedback_context !== 'response_rating' || !metadata.source) return undefined;
  return answerlessResponseRatingMessage(metadata.source);
}

function isAnswerlessResponseRating(metadata: Feedback['metadata']): boolean {
  return answerlessRatingMessage(metadata) !== undefined;
}

function storedMessage({ message, metadata }: Feedback): string {
  if (metadata.comment) return metadata.comment;
  return answerlessRatingMessage(metadata) ?? message;
}

function feedbackRow(
  userId: string | null,
  feedback: Feedback,
  { logs, screenshotKey, diagnostics }: FeedbackAttachments,
): unknown[] {
  // The deploy that served the report, which a browser build cannot state about itself.
  const serverRelease = releaseSha() ?? null;
  const { subject, user_id: claimedUserId, metadata } = feedback;
  return [
    userId,
    redactTranscriptText(subject),
    redactTranscriptText(storedMessage(feedback)),
    JSON.stringify({
      source: metadata.source ?? 'desktop',
      ...(metadata.type ? { type: metadata.type } : {}),
      ...(serverRelease ? { server_release: serverRelease } : {}),
      platform: metadata.platform,
      version: metadata.version,
      user_agent: metadata.user_agent,
      ...(metadata.page_path ? { page_path: metadata.page_path } : {}),
      ...(metadata.conversation_id ? { conversation_id: metadata.conversation_id } : {}),
      ...(metadata.feedback_context ? { feedback_context: metadata.feedback_context } : {}),
      ...(metadata.message_id ? { message_id: metadata.message_id } : {}),
      ...(metadata.run_id ? { run_id: metadata.run_id } : {}),
      ...(metadata.rating ? { rating: metadata.rating } : {}),
      ...(metadata.reason ? { reason: metadata.reason } : {}),
      ...(isAnswerlessResponseRating(metadata)
        ? { message_source: metadata.comment ? 'comment' : 'note' }
        : {}),
      ...(metadata.finish_reason ? { finish_reason: metadata.finish_reason } : {}),
      ...(claimedUserId ? { claimed_user_id: claimedUserId } : {}),
      ...(logs ? { logs } : {}),
      ...(screenshotKey ? { screenshot_key: screenshotKey } : {}),
      ...(diagnostics ? { diagnostics } : {}),
    }),
  ];
}

async function replaceResponseRating(
  userId: string,
  messageId: string,
  replacement: unknown[] | null,
): Promise<void> {
  const db = createClaimedUserScopedDb(getNeonDb(), { userId, organizationId: null });
  await db.transaction(async (tx) => {
    await tx.execute(LOCK_RESPONSE_RATING_SQL, [`agi:response-rating:${userId}:${messageId}`]);
    await tx.execute(DELETE_RESPONSE_RATING_SQL, [userId, messageId]);
    if (replacement) await tx.execute(INSERT_FEEDBACK_SQL, replacement);
  });
}

async function submitResponseRating(request: NextRequest, feedback: Feedback) {
  const userId = (await getOptionalAuthUser(request))?.userId;
  if (!userId) throw createError.unauthorized('Sign in to rate a response');
  const { message_id: messageId } = ResponseRatingTarget.parse(feedback.metadata);

  try {
    await replaceResponseRating(userId, messageId, feedbackRow(userId, feedback, NO_ATTACHMENTS));
  } catch (error) {
    logger.error(
      {
        error,
        userId,
        feedbackContext: 'response_rating',
        source: feedback.metadata.source ?? 'desktop',
      },
      'Failed to store feedback',
    );
    throw createError.internal('Failed to submit feedback');
  }

  return NextResponse.json({ success: true });
}

function reportStoreFailure(error: unknown, userId: string | null, feedback: Feedback) {
  logger.error(
    {
      error,
      userId,
      feedbackContext: feedback.metadata.feedback_context ?? null,
      source: feedback.metadata.source ?? 'desktop',
    },
    'Failed to store feedback',
  );
  return createError.internal('Failed to submit feedback');
}

async function submitReport(request: NextRequest, feedback: Feedback) {
  const reportLimitResponse = await withRateLimit(request, 'mobile-feedback');
  if (reportLimitResponse) return reportLimitResponse;

  const logs =
    typeof feedback.logs === 'string'
      ? redactTranscriptText(feedback.logs).slice(0, MAX_LOGS_CHARS)
      : null;

  // Validated, clamped and secret-redacted rather than trusted, as on the
  // mobile route; a bundle that fails validation is dropped, never the report.
  const diagnostics =
    feedback.diagnostics === undefined
      ? null
      : normalizeDiagnostics(feedback.diagnostics, {
          releaseSha: releaseSha() ?? null,
          deployEnv: deployEnvironment() ?? null,
        });

  const userId = (await getOptionalAuthUser(request))?.userId ?? null;
  let db: DatabaseAdapter;
  try {
    const ownerDb = getNeonDb();
    db = userId ? createClaimedUserScopedDb(ownerDb, { userId, organizationId: null }) : ownerDb;
  } catch (error) {
    throw reportStoreFailure(error, userId, feedback);
  }
  const screenshotKey = feedback.screenshot
    ? await storeFeedbackScreenshot(db, feedback.screenshot.data_url, userId)
    : null;

  try {
    await insertFeedbackReport(
      db,
      feedbackRow(userId, feedback, { logs, screenshotKey, diagnostics }),
      screenshotKey,
    );
  } catch (error) {
    if (screenshotKey) await discardFeedbackScreenshot(db, screenshotKey, userId);
    throw reportStoreFailure(error, userId, feedback);
  }

  // Signed-out reports stay in the inbox only: this route takes anonymous
  // posts, and a mail per anonymous post would let anyone fill the inbox. The
  // mail goes after the response: the report is already stored, and a stalled
  // mail provider must not hold the reply until the sender retries and files
  // a duplicate.
  if (userId && feedback.metadata.type === 'bug') {
    const report = {
      userId,
      source: feedback.metadata.source ?? 'desktop',
      subject: feedback.subject,
      message: feedback.message,
      appVersion: feedback.metadata.version,
      serverRelease: releaseSha() ?? null,
      pagePath: feedback.metadata.page_path ?? null,
      conversationId: feedback.metadata.conversation_id ?? null,
      screenshotAttached: screenshotKey !== null,
      diagnostics,
    };
    after(() => mailBugReportWithinLimits(request, report));
  }

  return NextResponse.json({
    success: true,
    ...(feedback.screenshot ? { screenshot_stored: screenshotKey !== null } : {}),
  });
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

  return parsed.data.metadata.feedback_context === 'response_rating'
    ? submitResponseRating(request, parsed.data)
    : submitReport(request, parsed.data);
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
