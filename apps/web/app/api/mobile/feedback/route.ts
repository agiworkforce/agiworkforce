import { NextRequest, NextResponse, after } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getOptionalAuthUser } from '@/lib/api-auth';
import { normalizeDiagnostics } from '@/lib/support/diagnostics/schema';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { redactReportText } from '@/lib/support/handoff/transcript';
import { mailBugReportWithinLimits } from '@/lib/support/handoff/bug-report-mail';
import {
  FeedbackScreenshotSchema,
  discardFeedbackScreenshot,
  insertFeedbackReport,
  storeFeedbackScreenshot,
} from '@/lib/server/feedback-screenshot-store';

const SafetyRefusalContextSchema = z.object({
  kind: z.literal('safety_refusal'),
  conversationId: z.string().uuid().optional(),
  messageId: z.string().trim().min(1).max(200),
  finishReason: z.string().trim().min(1).max(40).optional(),
});

const ClientContextSchema = z
  .object({
    appVersion: z.string().trim().min(1).max(50).nullable(),
    appBuild: z.string().trim().min(1).max(50).nullable(),
    platform: z.enum(['ios', 'android']),
    osVersion: z.string().trim().min(1).max(50),
    deviceClass: z.enum(['phone', 'tablet']),
    appMode: z.enum(['local', 'cloud']),
    deviceModel: z.string().trim().min(1).max(100).nullable().optional(),
  })
  .strict();

// Only a reference, and only when the person turned the choice on: the
// conversation's content never travels with the report.
const ConversationReferenceSchema = z.object({
  id: z.string().uuid(),
  include: z.literal(true),
});

const FeedbackSchema = z.object({
  type: z.enum(['bug', 'feature', 'general']),
  message: z.string().trim().min(1).max(2000),
  diagnostics: z.unknown().optional(),
  client: z.unknown().optional(),
  context: SafetyRefusalContextSchema.optional(),
  screenshot: FeedbackScreenshotSchema.nullish(),
  conversation: ConversationReferenceSchema.optional(),
});

async function handleSubmitFeedback(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'mobile-feedback');
  if (rateLimitResponse) return rateLimitResponse;

  const body = await request.json().catch(() => null);
  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.badRequest('Invalid feedback payload', parsed.error.flatten());
  }
  const { type, context } = parsed.data;
  const message = redactReportText(parsed.data.message);
  // Validated, clamped and secret-redacted here rather than trusted: a mobile
  // build is a client. A bundle that fails validation is dropped, because
  // losing the machine context must not lose the feedback.
  const diagnostics = normalizeDiagnostics(parsed.data.diagnostics, {
    releaseSha: releaseSha() ?? null,
    deployEnv: deployEnvironment() ?? null,
  });
  const client = ClientContextSchema.safeParse(parsed.data.client);

  const userId = (await getOptionalAuthUser(request))?.userId ?? null;

  const db = getNeonDb();
  const conversationId =
    userId && parsed.data.conversation
      ? await ownedConversationId(db, parsed.data.conversation.id, userId)
      : null;
  const screenshotKey = parsed.data.screenshot
    ? await storeFeedbackScreenshot(db, parsed.data.screenshot.data_url, userId)
    : null;
  try {
    await insertFeedbackReport(
      db,
      [
        userId ?? null,
        context ? 'Incorrect safety refusal · Mobile chat' : type,
        message,
        JSON.stringify({
          type,
          source: 'mobile',
          ...(context
            ? {
                feedback_context: context.kind,
                message_id: context.messageId,
                ...(context.conversationId ? { conversation_id: context.conversationId } : {}),
                ...(context.finishReason ? { finish_reason: context.finishReason } : {}),
              }
            : {}),
          ...(client.success ? { client: client.data } : {}),
          ...(diagnostics ? { diagnostics } : {}),
          ...(screenshotKey ? { screenshot_key: screenshotKey } : {}),
          ...(conversationId && !context ? { conversation_id: conversationId } : {}),
        }),
      ],
      screenshotKey,
    );
  } catch (error) {
    if (screenshotKey) await discardFeedbackScreenshot(db, screenshotKey, userId);
    logger.error({ error, userId, type }, 'Failed to store mobile feedback');
    throw createError.internal('Failed to submit feedback');
  }

  // Signed-out reports stay in the inbox only, and the mail goes after the
  // response under its own fail-closed ceiling, as on /api/feedback.
  if (userId && type === 'bug' && !context) {
    const report = {
      userId,
      source: 'mobile',
      subject: 'Bug report · Mobile',
      message,
      appVersion: (client.success ? client.data.appVersion : null) ?? 'unknown',
      serverRelease: releaseSha() ?? null,
      pagePath: null,
      conversationId,
      screenshotAttached: screenshotKey !== null,
      diagnostics,
    };
    after(() => mailBugReportWithinLimits(request, report));
  }

  return NextResponse.json({ success: true });
}

async function ownedConversationId(
  db: ReturnType<typeof getNeonDb>,
  id: string,
  userId: string,
): Promise<string | null> {
  const rows = await db.query(
    `select 1 from web_conversations
        where id = $1 and user_id = $2 and deleted_at is null
        limit 1`,
    [id, userId],
  );
  return rows.length > 0 ? id : null;
}

export const POST = withErrorHandler(handleSubmitFeedback);
