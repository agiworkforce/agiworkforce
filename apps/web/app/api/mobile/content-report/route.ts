/**
 * GenAI content-report intake.
 *
 * POST /api/mobile/content-report, and the web alias /api/content-report,
 * accept trust-and-safety reports of harmful / inaccurate AI-generated content,
 * including image and video output (`asset`) and content other users shared in
 * the app (`sharedItem`, with the sharer's id), with the kind of content and its
 * id (`subject`, optional because older apps never send it), and write them into
 * public.content_reports. The mobile client keeps its
 * on-device copy as an OFFLINE fallback only.
 *
 * user_id is intentionally optional: reporting is reachable from both Local and
 * Cloud mode, and a Local-only user with no Cloud account must still be able to
 * file a report, the table's user_id column is nullable for this reason. This
 * mirrors the /api/mobile/feedback convention exactly.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { alertNewContentReport } from '@/lib/server/content-report-alerts';
import { getNeonDb } from '@/lib/server/neon-db';
import { getOptionalAuthUser } from '@/lib/api-auth';
import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_EXCERPT_MAX_CHARS,
  CONTENT_REPORT_NOTE_MAX_CHARS,
  CONTENT_REPORT_SUBJECT_KINDS,
  MAX_CONTENT_REPORT_SUBJECT_ID_LENGTH,
} from '@agiworkforce/cloud-contracts';

const MOBILE_INTAKE_PATH = '/api/mobile/';

const ContentReportSchema = z.object({
  reportId: z.string().trim().min(1).max(128),
  messageId: z.string().trim().min(1).max(200),
  conversationId: z.string().trim().min(1).max(200),
  category: z.enum(CONTENT_REPORT_CATEGORIES),
  contentExcerpt: z.string().max(CONTENT_REPORT_EXCERPT_MAX_CHARS).default(''),
  userNote: z.string().max(CONTENT_REPORT_NOTE_MAX_CHARS).default(''),
  asset: z
    .object({
      kind: z.enum(['image', 'video']),
      url: z.string().trim().min(1).max(2048),
    })
    .strict()
    .optional(),
  sharedItem: z
    .object({
      kind: z.enum(['project', 'conversation', 'artifact', 'connector', 'agent']),
      id: z.string().trim().min(1).max(200),
      sharerId: z.string().trim().min(1).max(200),
    })
    .strict()
    .optional(),
  subject: z
    .object({
      kind: z.enum(CONTENT_REPORT_SUBJECT_KINDS),
      id: z.string().trim().min(1).max(MAX_CONTENT_REPORT_SUBJECT_ID_LENGTH),
    })
    .strict()
    .optional(),
});

async function handleSubmitContentReport(request: NextRequest) {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse;

  const rateLimitResponse = await withRateLimit(request, 'mobile-content-report');
  if (rateLimitResponse) return rateLimitResponse;

  const body = await request.json().catch(() => null);
  const parsed = ContentReportSchema.safeParse(body);
  if (!parsed.success) {
    throw createError.badRequest('Invalid content report payload', parsed.error.flatten());
  }
  const {
    reportId,
    messageId,
    conversationId,
    category,
    contentExcerpt,
    userNote,
    asset,
    sharedItem,
    subject,
  } = parsed.data;

  const userId = (await getOptionalAuthUser(request))?.userId ?? null;
  const source = new URL(request.url).pathname.startsWith(MOBILE_INTAKE_PATH) ? 'mobile' : 'web';

  const db = getNeonDb();
  let stored: { id: string } | undefined;
  try {
    [stored] = await db.query<{ id: string }>(
      `insert into public.content_reports
         (user_id, client_report_id, message_id, conversation_id, category, content_excerpt, user_note, metadata)
       values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       on conflict (client_report_id) do nothing
       returning id`,
      [
        userId ?? null,
        reportId,
        messageId,
        conversationId,
        category,
        contentExcerpt,
        userNote,
        JSON.stringify({
          source,
          category,
          ...(asset ? { asset } : {}),
          ...(sharedItem ? { sharedItem } : {}),
          ...(subject ? { subject } : {}),
        }),
      ],
    );
  } catch (error) {
    logger.error({ error, userId, category, source }, 'Failed to store content report');
    throw createError.internal('Failed to submit content report');
  }

  if (stored) {
    await alertNewContentReport(request, db, {
      id: stored.id,
      category,
      source,
      about: sharedItem ? `shared ${sharedItem.kind}` : (asset?.kind ?? subject?.kind ?? 'message'),
    });
  }

  return NextResponse.json({ success: true });
}

export const POST = withErrorHandler(handleSubmitContentReport);
