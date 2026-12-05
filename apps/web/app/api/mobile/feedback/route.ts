import { NextRequest, NextResponse, after } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { checkRateLimit, withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getOptionalAuthUser } from '@/lib/api-auth';
import { normalizeDiagnostics } from '@/lib/support/diagnostics/schema';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { notifyTeamOfBugReport } from '@/lib/support/handoff/escalation-email';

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
  })
  .strict();

const FeedbackSchema = z.object({
  type: z.enum(['bug', 'feature', 'general']),
  message: z.string().trim().min(1).max(2000),
  diagnostics: z.unknown().optional(),
  client: z.unknown().optional(),
  context: SafetyRefusalContextSchema.optional(),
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
  const { type, message, context } = parsed.data;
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
  try {
    await db.query(
      `insert into public.feedback (user_id, subject, message, metadata)
       values ($1, $2, $3, $4::jsonb)`,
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
        }),
      ],
    );
  } catch (error) {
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
      conversationId: null,
      screenshotAttached: false,
      diagnostics,
    };
    after(async () => {
      const mailLimit = await checkRateLimit(request, 'bug-report-email', `user:${userId}`);
      if (!mailLimit.success) {
        logger.warn(
          { userId },
          '[mobile-feedback] bug report stored; its email to the team was rate limited',
        );
        return;
      }
      await notifyTeamOfBugReport(report);
    });
  }

  return NextResponse.json({ success: true });
}

export const POST = withErrorHandler(handleSubmitFeedback);
