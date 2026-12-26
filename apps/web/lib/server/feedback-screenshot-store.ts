import 'server-only';

import { z } from 'zod';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  CLEAR_FEEDBACK_SCREENSHOT_SQL,
  RECORD_FEEDBACK_SCREENSHOT_SQL,
} from '@/lib/server/feedback-screenshot-cleanup';
import {
  deletePrivateObject,
  isPrivateObjectStorageConfigured,
  putPrivateObject,
} from '@/lib/server/object-storage';
import { secureFilenameSegment } from '@/lib/secure-random';

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
export const MAX_SCREENSHOT_DATA_URL_CHARS = Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 64;
const SCREENSHOT_DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/u;
const SCREENSHOT_KEY_PREFIX = 'feedback';

export const INSERT_FEEDBACK_SQL = `insert into public.feedback
         (user_id, subject, message, metadata, client_report_id, written_at)
       values ($1, $2, $3, $4::jsonb, $5, $6::timestamptz)
       on conflict do nothing
       returning id`;

// Written as the unique index of 0489 is, so it finds the row the insert ran into.
const FIND_SENT_REPORT_SQL = `select id, metadata->>'screenshot_key' is not null as has_screenshot
        from public.feedback
       where coalesce(user_id, '') = coalesce($1::text, '')
         and client_report_id = $2`;

export const FeedbackScreenshotSchema = z.object({
  data_url: z.string().max(MAX_SCREENSHOT_DATA_URL_CHARS),
});

/**
 * Stores the picture of a report and answers its key, or null when it could not be kept: the
 * report is worth more than its picture, so only a picture that is not one is refused.
 */
export async function storeFeedbackScreenshot(
  db: DatabaseAdapter,
  dataUrl: string,
  userId: string | null,
): Promise<string | null> {
  const match = SCREENSHOT_DATA_URL.exec(dataUrl);
  if (!match) throw createError.badRequest('Screenshot must be a PNG, JPEG or WebP data URL');
  const [, format, base64] = match as unknown as [string, string, string];
  const data = Buffer.from(base64, 'base64');
  if (data.byteLength === 0 || data.byteLength > MAX_SCREENSHOT_BYTES) {
    throw createError.badRequest('Screenshot must be under 4 MiB');
  }
  if (!isPrivateObjectStorageConfigured()) {
    logger.warn('feedback screenshot dropped: private object storage is not configured');
    return null;
  }
  const extension = format === 'jpeg' ? 'jpg' : format;
  const key = `${SCREENSHOT_KEY_PREFIX}/${userId ?? 'anonymous'}/${Date.now()}_${secureFilenameSegment()}.${extension}`;
  try {
    await db.execute(RECORD_FEEDBACK_SCREENSHOT_SQL, [key, userId]);
  } catch (error) {
    logger.error(
      { error, userId },
      'feedback screenshot dropped: its cleanup record could not be written',
    );
    return null;
  }
  try {
    await putPrivateObject({
      key,
      data,
      contentType: `image/${format}`,
      contentLength: data.byteLength,
    });
  } catch (error) {
    logger.error(
      { error, userId, objectKey: key },
      'feedback screenshot dropped: private object storage did not take it',
    );
    await discardFeedbackScreenshot(db, key, userId);
    return null;
  }
  return key;
}

export async function discardFeedbackScreenshot(
  db: DatabaseAdapter,
  key: string,
  userId: string | null,
): Promise<void> {
  try {
    await deletePrivateObject(key);
  } catch (error) {
    logger.error(
      { error, userId, objectKey: key },
      'Failed to discard the screenshot of a feedback report that was not stored; its cleanup record stays for the sweep',
    );
    return;
  }
  try {
    await db.execute(CLEAR_FEEDBACK_SCREENSHOT_SQL, [key]);
  } catch (error) {
    logger.warn(
      { error, userId, objectKey: key },
      'The cleanup record of a discarded feedback screenshot could not be cleared; the sweep clears it',
    );
  }
}

export interface FeedbackInsertRow {
  userId: string | null;
  subject: string;
  message: string;
  metadata: Record<string, unknown>;
  clientReportId: string | null;
  occurredAt: string | null;
}

export function feedbackInsertParams(row: FeedbackInsertRow): unknown[] {
  return [
    row.userId,
    row.subject,
    row.message,
    JSON.stringify(row.metadata),
    row.clientReportId,
    row.occurredAt,
  ];
}

export interface StoredFeedbackReport {
  id: string;
  /** The sender had already sent this report: the row is the first one and nothing was written. */
  replayed: boolean;
  hasScreenshot: boolean;
}

export async function insertFeedbackReport(
  db: DatabaseAdapter,
  row: FeedbackInsertRow,
  screenshotKey: string | null,
): Promise<StoredFeedbackReport> {
  return db.transaction(async (tx) => {
    const [inserted] = await tx.query<{ id: string }>(
      INSERT_FEEDBACK_SQL,
      feedbackInsertParams(row),
    );
    if (inserted) {
      if (screenshotKey) await tx.execute(CLEAR_FEEDBACK_SCREENSHOT_SQL, [screenshotKey]);
      return { id: inserted.id, replayed: false, hasScreenshot: screenshotKey !== null };
    }
    const [first] = await tx.query<{ id: string; has_screenshot: boolean }>(FIND_SENT_REPORT_SQL, [
      row.userId,
      row.clientReportId,
    ]);
    if (!first) throw new Error('A feedback report was neither stored nor found');
    return { id: first.id, replayed: true, hasScreenshot: first.has_screenshot };
  });
}
