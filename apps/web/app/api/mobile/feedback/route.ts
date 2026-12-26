import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { getNeonDb } from '@/lib/server/neon-db';
import { getOptionalAuthUser } from '@/lib/api-auth';
import { submitFeedbackReport } from '@/lib/server/feedback-intake';
import { FeedbackScreenshotSchema } from '@/lib/server/feedback-screenshot-store';
import {
  FEEDBACK_REPORT_TYPES,
  FeedbackReportIdSchema,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';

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

/** The body installed apps send. Newer ones send the shared report body to `/api/feedback`. */
const FeedbackSchema = z.object({
  report_id: FeedbackReportIdSchema.nullish(),
  occurred_at: z.unknown().optional(),
  type: z.enum(FEEDBACK_REPORT_TYPES),
  message: z.string().trim().min(1).max(2000),
  diagnostics: z.unknown().optional(),
  client: z.unknown().optional(),
  context: SafetyRefusalContextSchema.optional(),
  screenshot: FeedbackScreenshotSchema.nullish(),
  conversation: ConversationReferenceSchema.optional(),
});

const SUBJECTS: Readonly<Record<FeedbackReportType, string>> = {
  bug: 'Bug report · Mobile',
  feature: 'Feature request · Mobile',
  general: 'General feedback · Mobile',
};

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
  const described = ClientContextSchema.safeParse(parsed.data.client);
  const client = described.success ? described.data : null;

  const userId = (await getOptionalAuthUser(request))?.userId ?? null;
  const conversationId = context
    ? context.conversationId
    : userId && parsed.data.conversation
      ? await ownedConversationId(getNeonDb(), parsed.data.conversation.id, userId)
      : null;

  const receipt = await submitFeedbackReport(request, {
    userId,
    subject: context ? 'Incorrect safety refusal · Mobile chat' : SUBJECTS[type],
    message,
    facts: {
      source: 'mobile',
      type,
      ...(client ? { platform: client.platform, client: { ...client, os: client.platform } } : {}),
      ...(client?.appVersion ? { version: client.appVersion } : {}),
      ...(conversationId ? { conversation_id: conversationId } : {}),
      ...(context
        ? {
            feedback_context: context.kind,
            message_id: context.messageId,
            ...(context.finishReason ? { finish_reason: context.finishReason } : {}),
          }
        : {}),
    },
    reportId: parsed.data.report_id,
    occurredAt: parsed.data.occurred_at,
    screenshotDataUrl: parsed.data.screenshot?.data_url,
    diagnostics: parsed.data.diagnostics,
  });

  return NextResponse.json({ success: true, ...receipt });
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
